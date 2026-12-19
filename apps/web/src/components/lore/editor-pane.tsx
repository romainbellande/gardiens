import { parseEntry } from "@gardiens/lore/frontmatter";
import { wordCount } from "@gardiens/lore/links";
import { Button } from "@gardiens/ui/components/button";
import { useEffect } from "react";

import { CodeEditor } from "./code-editor";
import type { LockRow } from "./entry-tree";
import { Inspector } from "./inspector";
import { useEditSession } from "./use-edit-session";

type Props = {
	worldId: string;
	campaignId?: string;
	/** An ended Campaign: no edit, rename or delete. */
	readOnly?: boolean;
	path: string;
	meId: string;
	locks: LockRow[];
	existing: Set<string>;
	/** Bumps when another user's commit touched this Entry. */
	changeSignal: number;
	/** Set (and bumped) to open the editor, e.g. after taking the World's text under the lock. */
	editRequest?: number;
	onMoved: (path: string | undefined) => void;
};

const bodyOf = (content: string) => {
	try {
		return parseEntry(content).body;
	} catch {
		return content;
	}
};

export function EditorPane({
	worldId,
	campaignId,
	readOnly = false,
	path,
	meId,
	locks,
	existing,
	changeSignal,
	editRequest,
	onMoved,
}: Props) {
	const s = useEditSession(worldId, campaignId, path);
	const { markChanged, startEdit } = s;
	// biome-ignore lint/correctness/useExhaustiveDependencies: react to each new signal only
	useEffect(() => {
		if (changeSignal > 0) markChanged();
	}, [changeSignal]);
	// The lock is already ours: re-opening is idempotent and loads the new text.
	// biome-ignore lint/correctness/useExhaustiveDependencies: react to each new request only
	useEffect(() => {
		if (editRequest !== undefined) startEdit();
	}, [editRequest]);

	const lock = locks.find((l) => l.path === path);
	const heldByOther = !!lock && lock.holderId !== meId;
	const lockedBy = heldByOther ? lock.holder : s.lockedBy;
	const linkErrors = s.warnings.filter((w) => w.field === "links");
	const denylist = s.warnings.filter((w) => w.field === "denylist");
	const other = s.warnings.filter(
		(w) => w.field !== "links" && w.field !== "denylist",
	);
	const words = wordCount(bodyOf(s.content));

	return (
		<div className="grid min-h-0 grid-cols-[1fr_20rem]">
			<section className="flex min-h-0 flex-col" aria-label="Éditeur">
				<div className="flex items-center gap-2 border-b px-3 py-1.5 text-sm">
					<span className="truncate font-mono">{path}</span>
					<span className="ml-auto">
						{s.editing ? (
							<Button size="sm" onClick={s.stopEdit} disabled={s.busy}>
								Terminer l'édition
							</Button>
						) : (
							<Button
								size="sm"
								onClick={s.startEdit}
								disabled={s.busy || heldByOther || readOnly}
							>
								Modifier
							</Button>
						)}
					</span>
				</div>
				{readOnly && (
					<p
						role="status"
						className="bg-muted text-muted-foreground border-b px-3 py-1 text-sm"
					>
						Campagne terminée : lecture seule.
					</p>
				)}
				{lockedBy && !s.editing && (
					<p
						role="status"
						className="bg-muted text-gold-hi border-b px-3 py-1 text-sm"
					>
						{lockedBy} modifie cette entrée : lecture seule.
					</p>
				)}
				{s.lost && (
					<p
						role="alert"
						className="bg-muted text-gold-hi border-b px-3 py-1 text-sm"
					>
						Le verrou a expiré (5 minutes d'inactivité) : votre session
						enregistrée a été validée.
					</p>
				)}
				{s.stale && (
					<p
						role="alert"
						className="bg-muted text-chart-5 flex items-center gap-2 border-b px-3 py-1 text-sm"
					>
						Cette entrée a changé.
						<Button
							size="xs"
							variant="outline"
							onClick={() => void s.refresh()}
						>
							Actualiser
						</Button>
					</p>
				)}
				<div className="min-h-0 flex-1">
					{s.isLoading ? (
						<p className="text-muted-foreground p-3 text-sm">Chargement…</p>
					) : (
						<CodeEditor
							value={s.content}
							readOnly={!s.editing}
							onChange={s.setContent}
						/>
					)}
				</div>
				<footer className="flex flex-wrap gap-x-4 border-t px-3 py-1 text-xs">
					<span>{words} mots</span>
					<span className={linkErrors.length ? "text-gold-hi" : ""}>
						{linkErrors.length} lien(s) brisé(s)
					</span>
					<span className={denylist.length ? "text-gold-hi" : ""}>
						{denylist.length} alerte(s) de liste interdite
					</span>
					{other.map((w) => (
						<span key={`${w.field}-${w.message}`} className="text-gold-hi">
							{w.field} : {w.message}
						</span>
					))}
					{s.editing && (
						<span
							className={
								s.blocked.length ? "text-destructive" : "text-muted-foreground"
							}
						>
							{s.blocked.length
								? `Non enregistrable : ${s.blocked.map((b) => `${b.field} ${b.message}`).join(" ; ")}`
								: "Enregistrable · un commit à la fin de la session"}
						</span>
					)}
				</footer>
			</section>
			<Inspector
				worldId={worldId}
				campaignId={campaignId}
				path={path}
				content={s.content}
				onContentChange={s.editing ? s.setContent : undefined}
				existing={existing}
				canMove={!s.editing && !heldByOther && !readOnly}
				onMoved={onMoved}
			/>
		</div>
	);
}
