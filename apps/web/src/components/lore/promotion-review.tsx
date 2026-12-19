import type { AppRouter } from "@gardiens/api/routers/index";
import { Button } from "@gardiens/ui/components/button";
import { Label } from "@gardiens/ui/components/label";
import { Textarea } from "@gardiens/ui/components/textarea";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { useState } from "react";

import type { ErrorData } from "./trpc-error";

/** One chunk as `promotion.chunks` returns it. */
export type PromotionChunkView =
	inferRouterOutputs<AppRouter>["promotion"]["chunks"][number];
export type ConflictReason = NonNullable<
	PromotionChunkView["conflict"]
>["reason"];
export type PromotionChoice =
	inferRouterInputs<AppRouter>["promotion"]["resolve"]["choice"];

type Props = {
	chunks: PromotionChunkView[];
	isLoading?: boolean;
	/** An ended Campaign: its text never changes, so only the Campaign's text settles a conflict. */
	ended: boolean;
	/** A choice is being applied: every chunk waits, the next ones may shift. */
	busy?: boolean;
	/** A refusal tied to one chunk. */
	notice?: { chunkId: string; text: string };
	onApply: (chunkId: string) => void;
	onResolve: (chunkId: string, choice: PromotionChoice) => void;
	onDismiss: (chunkId: string) => void;
};

const REASONS: Record<ConflictReason, string> = {
	"world-changed": "Conflit : le Monde a changé ces lignes depuis.",
	"kept-text": "Conflit : la Campagne a gardé son texte contre le Monde.",
	"entry-exists": "Conflit : le Monde a déjà une entrée à ce chemin.",
};

const STALE = "Ce texte n'est plus trouvé : la revue a été rechargée.";
const ENDED = "Campagne terminée : son texte ne change plus.";

/**
 * French text for a refused promotion, from the error's code and structured data (never its
 * English message): someone holds the edit lock, the chunk's text moved since the review was
 * loaded, or the Campaign has ended. Anything else gets a generic French message.
 */
export function promotionNotice(data: ErrorData | undefined) {
	if (data?.lock)
		return data.lock.ownTab
			? "Vous modifiez cette entrée dans un autre onglet : terminez-y la modification, puis réessayez."
			: `${data.lock.holder} modifie cette entrée : réessayez une fois la modification terminée.`;
	if (
		data?.code === "NOT_FOUND" ||
		data?.fieldErrors?.some((e) => e.field === "path")
	)
		return STALE;
	if (data?.code === "PRECONDITION_FAILED") return ENDED;
	return "La promotion a échoué : rechargez la revue puis réessayez.";
}

function Lines({
	label,
	lines,
	sign,
	tone,
}: {
	label: string;
	lines: string[];
	sign: string;
	tone: string;
}) {
	return (
		<figure className="grid min-w-0 gap-1">
			<figcaption className="text-muted-foreground text-xs">{label}</figcaption>
			<pre
				className={`overflow-x-auto border px-2 py-1 font-mono text-xs whitespace-pre-wrap ${tone}`}
			>
				{lines.length === 0 ? (
					<span className="text-muted-foreground italic">(vide)</span>
				) : (
					lines.map((line, i) => (
						<div key={i}>
							<span aria-hidden className="opacity-60 select-none">
								{sign}{" "}
							</span>
							<span>{line}</span>
						</div>
					))
				)}
			</pre>
		</figure>
	);
}

function Chunk({
	chunk,
	ended,
	busy,
	notice,
	onApply,
	onResolve,
	onDismiss,
}: Omit<Props, "chunks" | "isLoading" | "busy" | "notice"> & {
	chunk: PromotionChunkView;
	busy: boolean;
	notice?: string;
}) {
	const [writing, setWriting] = useState(false);
	const [text, setText] = useState(() => chunk.after.join("\n"));
	const { conflict } = chunk;
	const textId = `own-${chunk.id}`;
	return (
		<article
			aria-label={chunk.path}
			className="frame-restrained grid gap-3 p-3 text-sm"
		>
			<header className="flex flex-wrap items-center gap-2">
				<span className="font-mono">{chunk.path}</span>
				<span className="text-muted-foreground text-xs">
					{chunk.kind === "new" ? "Nouvelle entrée" : "Modification"}
				</span>
				{conflict && (
					<span className="text-gold-hi ml-auto text-xs">
						{REASONS[conflict.reason]}
					</span>
				)}
			</header>
			<div
				className={`grid gap-2 ${conflict ? "grid-cols-3" : chunk.kind === "new" ? "grid-cols-1" : "grid-cols-2"}`}
			>
				{chunk.kind === "change" && (
					<Lines
						label="Avant"
						lines={chunk.before}
						sign="-"
						tone="text-destructive"
					/>
				)}
				<Lines
					label="Campagne"
					lines={chunk.after}
					sign="+"
					tone="text-chart-2"
				/>
				{conflict && (
					<Lines
						label="Monde"
						lines={conflict.world}
						sign="="
						tone="text-gold-hi"
					/>
				)}
			</div>
			{notice && (
				<p role="alert" className="text-gold-hi">
					{notice}
				</p>
			)}
			{writing && conflict && (
				<form
					className="grid gap-1"
					onSubmit={(e) => {
						e.preventDefault();
						onResolve(chunk.id, { type: "custom", text });
					}}
				>
					<Label htmlFor={textId}>Mon texte</Label>
					<Textarea
						id={textId}
						className="font-mono"
						value={text}
						onChange={(e) => setText(e.target.value)}
					/>
					<div className="flex gap-1">
						<Button type="submit" size="sm" disabled={busy}>
							Appliquer mon texte
						</Button>
						<Button
							type="button"
							size="sm"
							variant="ghost"
							onClick={() => setWriting(false)}
						>
							Annuler
						</Button>
					</div>
				</form>
			)}
			<div className="flex flex-wrap gap-1">
				{conflict ? (
					<>
						<Button
							size="sm"
							disabled={busy}
							onClick={() => onResolve(chunk.id, { type: "campaign" })}
						>
							Garder le texte de la Campagne
						</Button>
						<Button
							size="sm"
							variant="outline"
							disabled={busy || ended}
							title={
								ended
									? ENDED
									: "Remplace ce texte dans la Campagne et ouvre l'entrée dans l'éditeur."
							}
							onClick={() => onResolve(chunk.id, { type: "world" })}
						>
							Prendre le texte du Monde
						</Button>
						{!writing && (
							<Button
								size="sm"
								variant="outline"
								disabled={busy || ended}
								title={
									ended
										? ENDED
										: "Écrit votre texte dans le Monde et dans la Campagne."
								}
								onClick={() => setWriting(true)}
							>
								Écrire mon texte
							</Button>
						)}
					</>
				) : (
					<Button size="sm" disabled={busy} onClick={() => onApply(chunk.id)}>
						Appliquer au Monde
					</Button>
				)}
				<Button
					size="sm"
					variant="ghost"
					className="ml-auto"
					disabled={busy}
					onClick={() => onDismiss(chunk.id)}
				>
					Pas pour le Monde
				</Button>
			</div>
		</article>
	);
}

/**
 * Promotion review (issue #82): the Campaign's changes against the World, chunk by chunk.
 * A clean chunk applies as is; a conflict only goes through an explicit choice.
 */
export function PromotionReview({
	chunks,
	isLoading,
	busy = false,
	notice,
	...rest
}: Props) {
	if (isLoading)
		return <p className="text-muted-foreground p-6 text-sm">Chargement…</p>;
	if (chunks.length === 0)
		return (
			<p className="text-muted-foreground p-6 text-sm">
				Rien à promouvoir : le Monde a déjà tout ce que cette Campagne a changé.
			</p>
		);
	return (
		<section
			aria-label="Promotion"
			className="grid min-h-0 content-start gap-3 overflow-y-auto p-4"
		>
			<p className="text-muted-foreground text-sm">
				{chunks.length} changement(s) de la Campagne à promouvoir vers le Monde.
				Les entrées du Journal n'y figurent jamais.
			</p>
			{chunks.map((chunk) => (
				<Chunk
					key={chunk.id}
					chunk={chunk}
					busy={busy}
					notice={notice?.chunkId === chunk.id ? notice.text : undefined}
					{...rest}
				/>
			))}
		</section>
	);
}
