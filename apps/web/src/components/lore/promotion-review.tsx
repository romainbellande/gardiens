import { Button } from "@gardiens/ui/components/button";
import { Label } from "@gardiens/ui/components/label";
import { Textarea } from "@gardiens/ui/components/textarea";
import { useState } from "react";

export type ConflictReason = "world-changed" | "kept-text" | "entry-exists";

/** One chunk as `promotion.chunks` returns it. */
export type PromotionChunkView = {
	id: string;
	path: string;
	kind: "change" | "new";
	before: string[];
	after: string[];
	conflict: { reason: ConflictReason; world: string[] } | null;
};

export type PromotionChoice =
	{ type: "campaign" } | { type: "world" } | { type: "custom"; text: string };

type Props = {
	chunks: PromotionChunkView[];
	isLoading?: boolean;
	/** An ended Campaign: its text cannot be replaced or opened for editing. */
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

/**
 * French text for a refused promotion: someone else holds the edit lock, or the chunk's text
 * moved since the review was loaded. Anything else keeps the server's message.
 */
export function promotionNotice(code: string | undefined, message: string) {
	if (code === "CONFLICT") {
		const holder = message
			.replace(/ is editing$/, "")
			.replace("(another tab)", "(autre onglet)");
		return `${holder} modifie cette entrée : réessayez quand il aura terminé.`;
	}
	if (code === "NOT_FOUND" || / changed since/.test(message)) return STALE;
	return message;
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
									? "Campagne terminée : son texte ne change plus."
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
								disabled={busy}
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
