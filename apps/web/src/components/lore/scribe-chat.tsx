import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { trpc } from "@/utils/trpc";

import { invalidateLore, TAB_ID } from "./lore-queries";
import { ScribePanel } from "./scribe-panel";

/** Connects the Scribe panel to the API; every commit it causes also refreshes the Lore views. */
export function ScribeChat({ worldId }: { worldId: string }) {
	const queryClient = useQueryClient();
	const base = { worldId, sessionId: TAB_ID };
	const thread = useQuery(trpc.scribe.thread.queryOptions({ worldId }));
	const refresh = () => {
		void queryClient.invalidateQueries({
			queryKey: trpc.scribe.thread.queryKey(),
		});
		invalidateLore(queryClient);
	};
	const onError = (e: { message: string }) => toast.error(e.message);
	const send = useMutation(
		trpc.scribe.send.mutationOptions({ onSettled: refresh, onError }),
	);
	const undo = useMutation(
		trpc.scribe.undo.mutationOptions({ onSettled: refresh, onError }),
	);
	const apply = useMutation(
		trpc.scribe.applyProposal.mutationOptions({
			onSettled: refresh,
			onError,
		}),
	);
	const dismiss = useMutation(
		trpc.scribe.dismissProposal.mutationOptions({
			onSettled: refresh,
			onError,
		}),
	);
	return (
		<ScribePanel
			enabled={thread.data?.enabled ?? false}
			turns={thread.data?.turns ?? []}
			proposals={thread.data?.proposals ?? []}
			busy={send.isPending}
			onSend={(message) => send.mutate({ ...base, message })}
			onUndo={(turnId) => undo.mutate({ ...base, turnId })}
			onApply={(proposalId) => apply.mutate({ ...base, proposalId })}
			onDismiss={(proposalId) => dismiss.mutate({ ...base, proposalId })}
		/>
	);
}
