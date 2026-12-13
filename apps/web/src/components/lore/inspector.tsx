import {
	parseEntry,
	SUMMARY_SOFT_LIMIT,
	serializeEntry,
} from "@gardiens/lore/frontmatter";
import { extractLinks } from "@gardiens/lore/links";
import { Button } from "@gardiens/ui/components/button";
import { Input } from "@gardiens/ui/components/input";
import { Label } from "@gardiens/ui/components/label";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { trpc } from "@/utils/trpc";

import { TAB_ID } from "./lore-queries";

type Fm = Record<string, unknown>;
type Props = {
	worldId: string;
	campaignId?: string;
	path: string;
	content: string;
	/** Present only while the Author holds the lock. */
	onContentChange?: (content: string) => void;
	existing: Set<string>;
	canMove: boolean;
	onMoved: (path: string | undefined) => void;
};

function parse(content: string): { fm?: Fm; body: string; error?: string } {
	try {
		const { data, body } = parseEntry(content);
		return { fm: (data as Fm | undefined) ?? undefined, body };
	} catch (error) {
		return {
			body: content,
			error: error instanceof Error ? error.message : "YAML invalide",
		};
	}
}

const list = (v: unknown) => (Array.isArray(v) ? v.join(", ") : "");

function FrontmatterForm({
	content,
	onContentChange,
}: Pick<Props, "content" | "onContentChange">) {
	const { fm, body, error } = parse(content);
	const readOnly = !onContentChange;
	const update = (patch: Fm) => {
		if (!fm || !onContentChange) return;
		const next: Fm = { ...fm, ...patch };
		for (const key of Object.keys(next)) {
			const v = next[key];
			if (v === undefined || (Array.isArray(v) && v.length === 0))
				delete next[key];
		}
		onContentChange(serializeEntry(next as never, body));
	};
	const split = (text: string) =>
		text
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);

	if (error || !fm)
		return (
			<p role="alert" className="text-destructive text-sm">
				Frontmatter illisible : {error ?? "bloc YAML manquant"}
			</p>
		);
	return (
		<form className="grid gap-2" onSubmit={(e) => e.preventDefault()}>
			<Label htmlFor="fm-title">Titre</Label>
			<Input
				id="fm-title"
				disabled={readOnly}
				value={String(fm.title ?? "")}
				onChange={(e) => update({ title: e.target.value })}
			/>
			<Label htmlFor="fm-summary">Résumé</Label>
			<Input
				id="fm-summary"
				disabled={readOnly}
				placeholder="le MJ remplira"
				value={String(fm.summary ?? "")}
				onChange={(e) => update({ summary: e.target.value })}
			/>
			{String(fm.summary ?? "").length > SUMMARY_SOFT_LIMIT && (
				<p role="status" className="text-gold-hi text-xs">
					Résumé de plus de {SUMMARY_SOFT_LIMIT} caractères : une ligne courte
					garde l'index du MJ léger. L'enregistrement n'est pas bloqué.
				</p>
			)}
			<Label htmlFor="fm-aliases">Alias</Label>
			<Input
				id="fm-aliases"
				disabled={readOnly}
				defaultValue={list(fm.aliases)}
				key={`a-${list(fm.aliases)}`}
				onBlur={(e) => update({ aliases: split(e.target.value) })}
			/>
			<Label htmlFor="fm-tags">Étiquettes</Label>
			<Input
				id="fm-tags"
				disabled={readOnly}
				defaultValue={list(fm.tags)}
				key={`t-${list(fm.tags)}`}
				onBlur={(e) => update({ tags: split(e.target.value) })}
			/>
			<label className="flex items-center gap-2 text-sm">
				<input
					type="checkbox"
					disabled={readOnly}
					checked={fm.protected === true}
					onChange={(e) => update({ protected: e.target.checked || undefined })}
				/>
				Protégé (lecture seule pour le MJ et le Scribe)
			</label>
		</form>
	);
}

function LinksPanel({
	worldId,
	campaignId,
	path,
	content,
	existing,
}: Pick<Props, "worldId" | "campaignId" | "path" | "content" | "existing">) {
	const inbound = useQuery(
		trpc.world.inbound.queryOptions({ worldId, campaignId, path }),
	);
	const outbound = extractLinks(content);
	return (
		<div className="grid gap-3 text-sm">
			<div>
				<h4 className="font-medium">Liens sortants</h4>
				{outbound.length === 0 && (
					<p className="text-muted-foreground">Aucun</p>
				)}
				<ul>
					{outbound.map((p) => (
						<li key={p} className={existing.has(p) ? "" : "text-gold-hi"}>
							/{p} {existing.has(p) ? "· OK" : "· brisé"}
						</li>
					))}
				</ul>
			</div>
			<div>
				<h4 className="font-medium">Liens entrants</h4>
				{!inbound.data?.length && (
					<p className="text-muted-foreground">Aucun</p>
				)}
				<ul>
					{inbound.data?.map((p) => (
						<li key={p}>/{p}</li>
					))}
				</ul>
			</div>
		</div>
	);
}

function FileActions({
	worldId,
	campaignId,
	path,
	canMove,
	onMoved,
}: Pick<Props, "worldId" | "campaignId" | "path" | "canMove" | "onMoved">) {
	const [renaming, setRenaming] = useState(false);
	const [target, setTarget] = useState(path);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const inbound = useQuery({
		...trpc.world.inbound.queryOptions({ worldId, campaignId, path }),
		enabled: confirmDelete,
	});
	const rename = useMutation(
		trpc.world.renameEntry.mutationOptions({
			onSuccess: (r) => {
				toast.success(
					`Déplacé, ${r.rewritten.length} entrée(s) mise(s) à jour`,
				);
				onMoved(target);
			},
			onError: (e) => toast.error(e.message),
		}),
	);
	const remove = useMutation(
		trpc.world.deleteEntry.mutationOptions({
			onSuccess: () => {
				toast.success("Entrée supprimée");
				onMoved(undefined);
			},
			onError: (e) => toast.error(e.message),
		}),
	);
	const isOverview = path === "overview.md";
	if (isOverview) return null;
	return (
		<div className="grid gap-2 text-sm">
			<h4 className="font-medium">Fichier</h4>
			{!canMove && (
				<p className="text-muted-foreground">
					Terminez l'édition pour renommer ou supprimer.
				</p>
			)}
			{renaming ? (
				<form
					className="grid gap-1"
					onSubmit={(e) => {
						e.preventDefault();
						rename.mutate({
							worldId,
							campaignId,
							from: path,
							to: target,
							sessionId: TAB_ID,
						});
					}}
				>
					<Label htmlFor="rename-to">Nouveau chemin</Label>
					<Input
						id="rename-to"
						value={target}
						onChange={(e) => setTarget(e.target.value)}
					/>
					<div className="flex gap-1">
						<Button type="submit" size="sm" disabled={rename.isPending}>
							Déplacer
						</Button>
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={() => setRenaming(false)}
						>
							Annuler
						</Button>
					</div>
				</form>
			) : (
				<Button
					variant="outline"
					size="sm"
					disabled={!canMove}
					onClick={() => {
						setTarget(path);
						setRenaming(true);
					}}
				>
					Renommer / déplacer
				</Button>
			)}
			{confirmDelete ? (
				<div
					role="alertdialog"
					aria-label="Confirmer la suppression"
					className="grid gap-1 border p-2"
				>
					<p>
						{inbound.data?.length
							? "Ces entrées contiennent un lien vers celle-ci et seront brisées :"
							: "Aucune entrée ne pointe vers celle-ci."}
					</p>
					<ul className="text-gold-hi">
						{inbound.data?.map((p) => (
							<li key={p}>/{p}</li>
						))}
					</ul>
					<div className="flex gap-1">
						<Button
							variant="destructive"
							size="sm"
							disabled={remove.isPending || inbound.isLoading}
							onClick={() =>
								remove.mutate({ worldId, campaignId, path, sessionId: TAB_ID })
							}
						>
							Supprimer
						</Button>
						<Button
							variant="ghost"
							size="sm"
							onClick={() => setConfirmDelete(false)}
						>
							Annuler
						</Button>
					</div>
				</div>
			) : (
				<Button
					variant="outline"
					size="sm"
					disabled={!canMove}
					onClick={() => setConfirmDelete(true)}
				>
					Supprimer…
				</Button>
			)}
		</div>
	);
}

export function Inspector(props: Props) {
	const [tab, setTab] = useState<"props" | "scribe">("props");
	return (
		<aside className="flex min-h-0 flex-col border-l" aria-label="Inspecteur">
			<div role="tablist" className="flex border-b text-sm">
				{(
					[
						["props", "Propriétés"],
						["scribe", "Scribe"],
					] as const
				).map(([id, label]) => (
					<button
						key={id}
						type="button"
						role="tab"
						aria-selected={tab === id}
						onClick={() => setTab(id)}
						className={`px-3 py-1.5 ${tab === id ? "border-primary border-b-2 font-medium" : "text-muted-foreground"}`}
					>
						{label}
					</button>
				))}
			</div>
			<div className="grid min-h-0 gap-4 overflow-y-auto p-3">
				{tab === "scribe" ? (
					<p className="text-muted-foreground text-sm">
						Le Scribe sera disponible dans une prochaine version.
					</p>
				) : (
					<>
						<FrontmatterForm
							content={props.content}
							onContentChange={props.onContentChange}
						/>
						<LinksPanel {...props} />
						<FileActions {...props} />
					</>
				)}
			</div>
		</aside>
	);
}
