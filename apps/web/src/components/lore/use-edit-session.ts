import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useCallback, useEffect, useRef, useState } from "react";

import { trpc, trpcClient } from "@/utils/trpc";

import { invalidateLore, TAB_ID } from "./lore-queries";

type Warning = { field: string; message: string };
const AUTOSAVE_MS = 700;
const HEARTBEAT_MS = 60_000;

type ErrorData = { code?: string; fieldErrors?: Warning[] };
const errorData = (error: unknown): ErrorData | undefined =>
	error instanceof TRPCClientError
		? (error.data as ErrorData | undefined)
		: undefined;

/** Read/edit state of one Entry: edit lock, autosave, heartbeat and stale detection. */
export function useEditSession(
	worldId: string,
	campaignId: string | undefined,
	path: string,
) {
	const queryClient = useQueryClient();
	const entry = useQuery(
		trpc.world.entry.queryOptions({ worldId, campaignId, path }),
	);
	const [editing, setEditing] = useState(false);
	const [content, setContent] = useState("");
	const [warnings, setWarnings] = useState<Warning[]>([]);
	const [blocked, setBlocked] = useState<Warning[]>([]);
	const [lockedBy, setLockedBy] = useState<string>();
	const [lost, setLost] = useState(false);
	const [stale, setStale] = useState(false);
	const saved = useRef("");
	const editingRef = useRef(false);
	editingRef.current = editing;
	const contentRef = useRef("");
	contentRef.current = content;

	const refreshAll = useCallback(
		() => invalidateLore(queryClient),
		[queryClient],
	);

	const open = useMutation(
		trpc.world.openEdit.mutationOptions({
			onSuccess: ({ entry: e }) => {
				saved.current = e.content;
				setContent(e.content);
				setWarnings([]);
				setBlocked([]);
				setLockedBy(undefined);
				setLost(false);
				setStale(false);
				setEditing(true);
				refreshAll();
			},
			onError: (error) => {
				if (errorData(error)?.code === "CONFLICT") {
					setLockedBy(error.message.replace(/ is editing$/, ""));
					refreshAll();
				}
			},
		}),
	);

	const loseLock = (error: unknown) => {
		const code = errorData(error)?.code;
		if (code === "PRECONDITION_FAILED" || code === "CONFLICT") {
			setLost(true);
			setEditing(false);
			refreshAll();
			return true;
		}
		return false;
	};

	const save = useMutation(
		trpc.world.saveDraft.mutationOptions({
			onSuccess: (result) => {
				setWarnings(result.warnings);
				setBlocked([]);
			},
			onError: (error) => {
				if (loseLock(error)) return;
				setBlocked(
					errorData(error)?.fieldErrors ?? [
						{ field: "frontmatter", message: error.message },
					],
				);
			},
		}),
	);
	const heartbeat = useMutation(
		trpc.world.heartbeat.mutationOptions({ onError: loseLock }),
	);
	const close = useMutation(
		trpc.world.closeEdit.mutationOptions({
			onSuccess: () => {
				setEditing(false);
				refreshAll();
			},
		}),
	);

	// Autosave: writes the working file (no commit); typing also renews the lease.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `save` is a stable mutation handle
	useEffect(() => {
		if (!editing || content === saved.current) return;
		const timer = setTimeout(() => {
			saved.current = content;
			save.mutate({ worldId, campaignId, path, content, sessionId: TAB_ID });
		}, AUTOSAVE_MS);
		return () => clearTimeout(timer);
	}, [editing, content, worldId, campaignId, path]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `heartbeat` is a stable mutation handle
	useEffect(() => {
		if (!editing) return;
		const timer = setInterval(
			() => heartbeat.mutate({ worldId, campaignId, path, sessionId: TAB_ID }),
			HEARTBEAT_MS,
		);
		return () => clearInterval(timer);
	}, [editing, worldId, campaignId, path]);

	// Leaving the page while editing ends the session (the lease lapse covers a dead tab).
	useEffect(
		() => () => {
			if (editingRef.current)
				void trpcClient.world.closeEdit
					.mutate({
						worldId,
						campaignId,
						path,
						sessionId: TAB_ID,
						content: contentRef.current,
					})
					.catch(() => {});
		},
		[worldId, campaignId, path],
	);

	/** Another commit touched this Entry: banner for an editor, plain refetch for a reader. */
	const markChanged = useCallback(() => {
		if (editingRef.current) setStale(true);
	}, []);

	/** "Refresh": jump to the latest saved text (the working file, which includes our own autosave). */
	const refresh = async () => {
		const latest = await queryClient.fetchQuery(
			trpc.world.entry.queryOptions(
				{ worldId, campaignId, path },
				{ staleTime: 0 },
			),
		);
		saved.current = latest.content;
		setContent(latest.content);
		setStale(false);
	};

	return {
		entry: entry.data,
		isLoading: entry.isLoading,
		editing,
		content: editing ? content : (entry.data?.content ?? ""),
		setContent,
		warnings,
		blocked,
		lockedBy,
		lost,
		stale,
		markChanged,
		refresh,
		startEdit: () =>
			open.mutate({ worldId, campaignId, path, sessionId: TAB_ID }),
		// The final buffer rides along: typing from the last debounce window is not lost.
		stopEdit: () =>
			close.mutate({
				worldId,
				campaignId,
				path,
				sessionId: TAB_ID,
				content: contentRef.current,
			}),
		busy: open.isPending || close.isPending,
	};
}
