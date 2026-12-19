import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSubscription } from "@trpc/tanstack-react-query";
import { useState } from "react";
import { toast } from "sonner";

import { templateFor, titleFromPath } from "@/lib/lore-ui";
import { trpc } from "@/utils/trpc";

import { EditorPane } from "./editor-pane";
import { EntryTree } from "./entry-tree";
import { IndexTierWarning } from "./index-tier-warning";
import { invalidateLore } from "./lore-queries";
import { PromotionPane } from "./promotion-pane";
import { ScopeSelect } from "./scope-select";

const TABS = [
	"Éditer",
	"Promotion",
	"En attente d'un Auteur",
	"Rounds",
] as const;
type Tab = (typeof TABS)[number];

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
	const [tab, setTab] = useState<Tab>("Éditer");
	/** Entry the editor opens in edit mode: its lock is already ours ("Take the World's text"). */
	const [resumeEdit, setResumeEdit] = useState<string>();
	const campaigns = useQuery(trpc.campaign.forWorld.queryOptions({ worldId }));
	const campaign = campaigns.data?.find((c) => c.id === campaignId);
	const readOnly = campaign?.status === "ended";
	const target = { worldId, campaignId };
	const scope = campaignId ? "campaign" : "world";
	const entries = useQuery(trpc.world.entries.queryOptions(target));
	const locks = useQuery(trpc.world.locks.queryOptions(target));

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
				setSelected(vars.path);
			},
			onError: (e) => toast.error(e.message),
		}),
	);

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
						setSelected(undefined);
						setTab("Éditer");
					}}
				/>
				<div role="tablist" className="flex gap-3">
					{TABS.map((t) => {
						const enabled =
							t === "Éditer" || (t === "Promotion" && !!campaignId);
						const title =
							t === "Promotion" && !campaignId
								? "Choisissez une Campagne pour la promouvoir vers le Monde"
								: enabled
									? undefined
									: "Bientôt disponible";
						return (
							<button
								key={t}
								type="button"
								role="tab"
								aria-selected={tab === t}
								disabled={!enabled}
								title={title}
								onClick={() => {
									setTab(t);
									setResumeEdit(undefined);
								}}
								className={`font-display tracking-wide ${tab === t ? "text-gold-hi border-gold border-b-2 font-semibold" : "text-muted-foreground"}`}
							>
								{t}
							</button>
						);
					})}
				</div>
			</div>
			<IndexTierWarning scope={scope} entries={rows} />
			{tab === "Promotion" && campaignId ? (
				<PromotionPane
					campaignId={campaignId}
					ended={readOnly}
					onOpenEntry={(path) => {
						setSelected(path);
						setResumeEdit(path);
						setTab("Éditer");
					}}
				/>
			) : (
				<div className="grid min-h-0 grid-cols-[16rem_1fr]">
					<div className="min-h-0 overflow-y-auto border-r">
						<EntryTree
							entries={rows}
							locks={locks.data ?? []}
							meId={meId}
							selected={selected}
							onSelect={(path) => {
								setSelected(path);
								setResumeEdit(undefined);
							}}
							scope={scope}
							readOnly={readOnly}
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
					{selected ? (
						<EditorPane
							key={`${campaignId ?? "world"}:${selected}`}
							worldId={worldId}
							campaignId={campaignId}
							readOnly={readOnly}
							path={selected}
							resumeEdit={resumeEdit === selected}
							meId={meId}
							locks={locks.data ?? []}
							existing={new Set(rows.map((r) => r.path))}
							changeSignal={changeSignal}
							onMoved={(path) => {
								invalidateLore(queryClient);
								setSelected(path);
							}}
						/>
					) : (
						<p className="text-muted-foreground p-6 text-sm">
							Choisissez une entrée dans l'arborescence.
						</p>
					)}
				</div>
			)}
		</div>
	);
}
