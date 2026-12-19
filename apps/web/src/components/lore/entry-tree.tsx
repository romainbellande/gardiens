import { Button } from "@gardiens/ui/components/button";
import { Input } from "@gardiens/ui/components/input";
import { cn } from "@gardiens/ui/lib/utils";
import { FileText, Lock, Plus, ShieldCheck } from "lucide-react";
import { useState } from "react";

import {
	buildTree,
	type EntryRow,
	entryPath,
	type TreeNode,
} from "@/lib/lore-ui";

export type LockRow = { path: string; holder: string; holderId: string };

type Props = {
	entries: EntryRow[];
	locks: LockRow[];
	meId: string;
	selected?: string;
	onSelect: (path: string) => void;
	onCreate: (path: string) => void;
	/** Default "world"; Campaign Lore also shows `campaign/` and `characters/`. */
	scope?: "world" | "campaign";
	/** An ended Campaign: nothing can be created. */
	readOnly?: boolean;
	/** Per-Entry count of items waiting for an Author (Campaign scope). */
	waiting?: Record<string, number>;
};

const waitingLabel = (n: number) =>
	`${n} élément${n > 1 ? "s" : ""} en attente d'un Auteur`;

function Badges({
	entry,
	lock,
	meId,
	waiting = 0,
}: {
	entry: EntryRow;
	lock?: LockRow;
	meId: string;
	waiting?: number;
}) {
	return (
		<span className="ml-auto flex shrink-0 items-center gap-1">
			{waiting > 0 && (
				<span
					role="img"
					aria-label={waitingLabel(waiting)}
					title={waitingLabel(waiting)}
					className="bg-gold-hi text-background rounded-full px-1.5 text-xs leading-4 font-semibold"
				>
					{waiting}
				</span>
			)}
			{lock && (
				<span
					className="text-gold-hi flex items-center gap-0.5 text-xs"
					title={`${lock.holder} modifie`}
				>
					<Lock className="size-3" aria-hidden />
					{lock.holderId === meId ? "vous" : `${lock.holder} modifie`}
				</span>
			)}
			{entry.protected && (
				<ShieldCheck
					className="text-chart-5 size-3"
					aria-label="Protégé"
					role="img"
				/>
			)}
		</span>
	);
}

export function EntryTree({
	entries,
	locks,
	meId,
	selected,
	onSelect,
	onCreate,
	scope = "world",
	readOnly = false,
	waiting = {},
}: Props) {
	const tree = buildTree(entries, scope);
	const lockOf = (path: string) => locks.find((l) => l.path === path);
	const [creating, setCreating] = useState<string>();
	const [name, setName] = useState("");

	const leaf = (entry: EntryRow, label: string, depth: number) => (
		<button
			type="button"
			key={entry.path}
			onClick={() => onSelect(entry.path)}
			aria-current={selected === entry.path}
			style={{ paddingLeft: `${depth * 0.75 + 0.5}rem` }}
			className={cn(
				"hover:bg-muted flex w-full items-center gap-1.5 py-1 pr-2 text-left text-sm",
				selected === entry.path && "bg-muted font-medium",
			)}
		>
			<FileText className="size-3.5 shrink-0" aria-hidden />
			<span className="truncate">{label}</span>
			<Badges
				entry={entry}
				lock={lockOf(entry.path)}
				meId={meId}
				waiting={waiting[entry.path]}
			/>
		</button>
	);

	const renderNode = (node: TreeNode, depth: number) => (
		<div key={node.path}>
			{node.entry && !node.children.length ? (
				leaf(node.entry, node.entry.title || node.name, depth)
			) : (
				<>
					<div
						style={{ paddingLeft: `${depth * 0.75 + 0.5}rem` }}
						className="text-muted-foreground py-1 text-xs"
					>
						{node.label ?? node.name}/
					</div>
					{node.children.map((c) => renderNode(c, depth + 1))}
				</>
			)}
		</div>
	);

	return (
		<nav aria-label="Entrées du Lore" className="overflow-y-auto">
			{tree.overview && leaf(tree.overview, "★ Vue d'ensemble", 0)}
			{tree.folders.map(({ folder, label, nodes }) => (
				<section key={folder} aria-label={label}>
					<div className="flex items-center justify-between px-2 pt-3 pb-1">
						<h3 className="text-xs font-semibold tracking-wide uppercase">
							{label}{" "}
							<span className="text-muted-foreground font-normal normal-case">
								{folder}/
							</span>
						</h3>
						{folder !== "journal" && !readOnly && (
							<Button
								variant="ghost"
								size="xs"
								onClick={() => {
									setCreating(creating === folder ? undefined : folder);
									setName("");
								}}
							>
								<Plus aria-hidden /> Entrée
							</Button>
						)}
					</div>
					{creating === folder && (
						<form
							className="flex gap-1 px-2 pb-1"
							onSubmit={(event) => {
								event.preventDefault();
								const path = entryPath(folder, name);
								if (!path) return;
								onCreate(path);
								setCreating(undefined);
							}}
						>
							<Input
								autoFocus
								value={name}
								onChange={(e) => setName(e.target.value)}
								placeholder="nom ou sous-dossier/nom"
								aria-label={`Nom de la nouvelle entrée (${label})`}
							/>
							<Button type="submit" size="sm">
								Créer
							</Button>
						</form>
					)}
					{nodes.map((n) => renderNode(n, 0))}
				</section>
			))}
		</nav>
	);
}
