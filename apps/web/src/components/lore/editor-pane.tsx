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
	path: string;
	meId: string;
	locks: LockRow[];
	existing: Set<string>;
	/** Bumps when another user's commit touched this Entry. */
	changeSignal: number;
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
	path,
	meId,
	locks,
	existing,
	changeSignal,
	onMoved,
}: Props) {
	const s = useEditSession(worldId, path);
	const { markChanged } = s;
	// biome-ignore lint/correctness/useExhaustiveDependencies: react to each new signal only
	useEffect(() => {
		if (changeSignal > 0) markChanged();
	}, [changeSignal]);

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
								disabled={s.busy || heldByOther}
							>
								Modifier
							</Button>
						)}
					</span>
				</div>
				{lockedBy && !s.editing && (
					<p
						role="status"
						className="border-b bg-amber-50 px-3 py-1 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200"
					>
						{lockedBy} modifie cette entrée : lecture seule.
					</p>
				)}
				{s.lost && (
					<p
						role="alert"
						className="border-b bg-amber-50 px-3 py-1 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200"
					>
						Le verrou a expiré (5 minutes d'inactivité) : votre session
						enregistrée a été validée.
					</p>
				)}
				{s.stale && (
					<p
						role="alert"
						className="flex items-center gap-2 border-b bg-sky-50 px-3 py-1 text-sm text-sky-800 dark:bg-sky-950 dark:text-sky-200"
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
					<span className={linkErrors.length ? "text-amber-600" : ""}>
						{linkErrors.length} lien(s) brisé(s)
					</span>
					<span className={denylist.length ? "text-amber-600" : ""}>
						{denylist.length} alerte(s) de liste interdite
					</span>
					{other.map((w) => (
						<span key={`${w.field}-${w.message}`} className="text-amber-600">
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
				path={path}
				content={s.content}
				onContentChange={s.editing ? s.setContent : undefined}
				existing={existing}
				canMove={!s.editing && !heldByOther}
				onMoved={onMoved}
			/>
		</div>
	);
}
