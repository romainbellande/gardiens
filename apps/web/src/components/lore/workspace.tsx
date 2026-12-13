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

const TABS = [
	"Éditer",
	"Promotion",
	"En attente d'un Auteur",
	"Rounds",
] as const;

type Props = {
	worldId: string;
	worldName: string;
	meId: string;
	/** Only World scope exists in the UI today; Campaign scope shows the folder-tier warning. */
	scope?: "world" | "campaign";
};

/** Author workspace: tree left, CodeMirror centre, inspector right (layout A, issue #23). */
export function Workspace({
	worldId,
	worldName,
	meId,
	scope = "world",
}: Props) {
	const queryClient = useQueryClient();
	const [selected, setSelected] = useState<string>();
	const [changeSignal, setChangeSignal] = useState(0);
	const entries = useQuery(trpc.world.entries.queryOptions({ worldId }));
	const locks = useQuery(trpc.world.locks.queryOptions({ worldId }));

	// "Entry changed" push: every commit refreshes the tree, a reader's open Entry reloads,
	// an Author editing that Entry gets the stale banner instead (see EditorPane).
	useSubscription(
		trpc.world.events.subscriptionOptions(
			{ worldId },
			{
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
			},
		),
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
				<label className="flex items-center gap-2">
					Portée
					<select
						className="bg-background border-input rounded-sm border px-1 py-0.5"
						aria-label="Portée"
					>
						<option>Monde : {worldName}</option>
					</select>
				</label>
				<div role="tablist" className="flex gap-3">
					{TABS.map((tab, i) => (
						<button
							key={tab}
							type="button"
							role="tab"
							aria-selected={i === 0}
							disabled={i !== 0}
							title={i === 0 ? undefined : "Bientôt disponible"}
							className={`font-display tracking-wide ${i === 0 ? "text-gold-hi border-gold border-b-2 font-semibold" : "text-muted-foreground"}`}
						>
							{tab}
						</button>
					))}
				</div>
			</div>
			<div>
				<IndexTierWarning scope={scope} entries={rows} />
			</div>
			<div className="grid min-h-0 grid-cols-[16rem_1fr]">
				<div className="min-h-0 overflow-y-auto border-r">
					<EntryTree
						entries={rows}
						locks={locks.data ?? []}
						meId={meId}
						selected={selected}
						onSelect={setSelected}
						onCreate={(path) => {
							const folder = path.split("/")[0] ?? "";
							create.mutate({
								worldId,
								path,
								frontmatter: { title: titleFromPath(path), summary: "" },
								body: templateFor(folder),
							});
						}}
					/>
				</div>
				{selected ? (
					<EditorPane
						key={selected}
						worldId={worldId}
						path={selected}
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
		</div>
	);
}
