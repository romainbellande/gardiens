import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSubscription } from "@trpc/tanstack-react-query";
import { useState } from "react";
import { toast } from "sonner";

import { templateFor, titleFromPath } from "@/lib/lore-ui";
import { trpc } from "@/utils/trpc";

import { EditorPane } from "./editor-pane";
import { EntryTree } from "./entry-tree";
import { IndexTierWarning } from "./index-tier-warning";
import { invalidateLore, TAB_ID } from "./lore-queries";
import { ScopeSelect } from "./scope-select";
import { WaitingList } from "./waiting-list";

type Tab = "edit" | "promotion" | "waiting" | "rounds";
const TABS: [Tab, string][] = [
	["edit", "Éditer"],
	["promotion", "Promotion"],
	["waiting", "En attente d'un Auteur"],
	["rounds", "Rounds"],
];

type Props = {
	worldId: string;
	worldName: string;
	meId: string;
};

/** Author workspace: tree left, CodeMirror centre, inspector right (layout A, issue #23). */
export function Workspace({ worldId, worldName, meId }: Props) {
	const queryClient = useQueryClient();
	const [selected, setSelected] = useState<string>();
	const [changeSignal, setChangeSignal] = useState(0);
	const [campaignId, setCampaignId] = useState<string>();
	const [tab, setTab] = useState<Tab>("edit");
	// Open this Entry in the editor once (after "Take the World's text"); cleared on navigation.
	const [editRequest, setEditRequest] = useState<{ path: string; n: number }>();
	const campaigns = useQuery(trpc.campaign.forWorld.queryOptions({ worldId }));
	const campaign = campaigns.data?.find((c) => c.id === campaignId);
	const readOnly = campaign?.status === "ended";
	const target = { worldId, campaignId };
	const scope = campaignId ? "campaign" : "world";
	const entries = useQuery(trpc.world.entries.queryOptions(target));
	const locks = useQuery(trpc.world.locks.queryOptions(target));
	const waiting = useQuery({
		...trpc.promotion.waiting.queryOptions({ campaignId: campaignId ?? "" }),
		enabled: !!campaignId,
	});
	// Every navigation drops a pending edit request.
	const showTab = (id: Tab) => {
		setTab(id);
		setEditRequest(undefined);
	};
	const select = (path: string | undefined) => {
		setSelected(path);
		showTab("edit");
	};

	// "Entry changed" push: every commit refreshes the tree, a reader's open Entry reloads,
	// an Author editing that Entry gets the stale banner instead (see EditorPane).
	useSubscription(
		trpc.world.events.subscriptionOptions(target, {
			onData: (e) => {
				if (e.type !== "committed") {
					void queryClient.invalidateQueries({
						queryKey: trpc.world.locks.queryKey(),
					});
					return;
				}
				invalidateLore(queryClient);
				if (selected && e.paths.includes(selected) && e.by !== meId)
					setChangeSignal((n) => n + 1);
			},
		}),
	);

	const create = useMutation(
		trpc.world.createEntry.mutationOptions({
			onSuccess: (_r, vars) => {
				void queryClient.invalidateQueries({
					queryKey: trpc.world.entries.queryKey(),
				});
				select(vars.path);
			},
			onError: (e) => toast.error(e.message),
		}),
	);

	const resolveConflict = useMutation(
		trpc.promotion.resolveConflict.mutationOptions({
			onSuccess: (r) => {
				invalidateLore(queryClient);
				if (!r.session) return;
				select(r.path);
				setEditRequest({ path: r.path, n: Date.now() });
			},
			onError: (e) => toast.error(e.message),
		}),
	);
	const resolve = (conflictId: string, action: "keep" | "take") => {
		if (campaignId)
			resolveConflict.mutate({
				campaignId,
				conflictId,
				action,
				sessionId: TAB_ID,
			});
	};

	const rows = entries.data ?? [];
	return (
		// Fills the root layout's content row, under the top bar.
		<div className="frame-restrained grid h-full min-h-0 grid-rows-[auto_auto_1fr] overflow-hidden">
			<div className="flex items-center gap-4 border-b px-3 py-1.5 text-sm">
				<ScopeSelect
					worldName={worldName}
					campaigns={campaigns.data ?? []}
					value={campaignId}
					onChange={(id) => {
						setCampaignId(id);
						select(undefined);
					}}
				/>
				<div role="tablist" className="flex gap-3">
					{TABS.map(([id, label]) => {
						// "Waiting for an Author" is per Campaign; the other tabs are still to come.
						const available =
							id === "edit" || (id === "waiting" && !!campaignId);
						return (
							<button
								key={id}
								type="button"
								role="tab"
								aria-selected={tab === id}
								disabled={!available}
								title={available ? undefined : "Bientôt disponible"}
								onClick={() => showTab(id)}
								className={`font-display tracking-wide ${tab === id ? "text-gold-hi border-gold border-b-2 font-semibold" : "text-muted-foreground"}`}
							>
								{label}
								{id === "waiting" && waiting.data
									? ` (${waiting.data.count})`
									: ""}
							</button>
						);
					})}
				</div>
			</div>
			<IndexTierWarning scope={scope} entries={rows} />
			<div className="grid min-h-0 grid-cols-[16rem_1fr]">
				<div className="min-h-0 overflow-y-auto border-r">
					<EntryTree
						entries={rows}
						locks={locks.data ?? []}
						meId={meId}
						selected={selected}
						onSelect={select}
						scope={scope}
						readOnly={readOnly}
						waiting={campaignId ? waiting.data?.byPath : undefined}
						onCreate={(path) => {
							const folder = path.split("/")[0] ?? "";
							create.mutate({
								worldId,
								campaignId,
								path,
								frontmatter: { title: titleFromPath(path), summary: "" },
								body: templateFor(folder),
							});
						}}
					/>
				</div>
				{tab === "waiting" ? (
					<WaitingList
						items={waiting.data?.items ?? []}
						readOnly={readOnly}
						busy={resolveConflict.isPending}
						onKeep={(id) => resolve(id, "keep")}
						onTake={(id) => resolve(id, "take")}
						onOpen={select}
					/>
				) : selected ? (
					<EditorPane
						key={`${campaignId ?? "world"}:${selected}`}
						worldId={worldId}
						campaignId={campaignId}
						readOnly={readOnly}
						path={selected}
						meId={meId}
						locks={locks.data ?? []}
						existing={new Set(rows.map((r) => r.path))}
						changeSignal={changeSignal}
						editRequest={
							editRequest?.path === selected ? editRequest.n : undefined
						}
						onMoved={(path) => {
							invalidateLore(queryClient);
							select(path);
						}}
					/>
				) : (
					<p className="text-muted-foreground p-6 text-sm">
						Choisissez une entrée dans l'arborescence.
					</p>
				)}
			</div>
		</div>
	);
}
