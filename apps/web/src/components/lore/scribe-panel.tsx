import { Button } from "@gardiens/ui/components/button";
import { Textarea } from "@gardiens/ui/components/textarea";
import { useState } from "react";

export type ScribeTurnView = {
	id: string;
	userMessage: string;
	reply: string;
	summary: string[];
	failed: boolean;
	commitId: string | null;
	undone: boolean;
	stoppedBy: "tool-calls" | "time" | null;
	warnings: string[];
};

export type ScribeProposalView = {
	id: string;
	kind: "overview" | "journal";
	path: string;
	title: string;
	summary: string;
	body: string;
};

type Props = {
	enabled: boolean;
	turns: ScribeTurnView[];
	proposals: ScribeProposalView[];
	busy: boolean;
	onSend: (message: string) => void;
	onUndo: (turnId: string) => void;
	onApply: (proposalId: string) => void;
	onDismiss: (proposalId: string) => void;
};

const STOPPED = {
	"tool-calls":
		"Le Scribe s'est arrêté : limite de 30 appels d'outils atteinte.",
	time: "Le Scribe s'est arrêté : limite de 3 minutes atteinte.",
} as const;

function Turn({
	turn,
	onUndo,
}: {
	turn: ScribeTurnView;
	onUndo: (id: string) => void;
}) {
	return (
		<li className="flex flex-col gap-1.5">
			<p className="bg-muted/40 self-end rounded-sm px-2 py-1 text-sm">
				{turn.userMessage}
			</p>
			{turn.failed ? (
				<p role="alert" className="text-destructive text-sm">
					Le Scribe n'a pas pu terminer ce tour. Rien n'a été modifié.
				</p>
			) : (
				<>
					{turn.reply && (
						<p className="font-serif text-sm whitespace-pre-wrap">
							{turn.reply}
						</p>
					)}
					{turn.stoppedBy && (
						<p className="text-gold-hi text-xs">{STOPPED[turn.stoppedBy]}</p>
					)}
					{turn.summary.length > 0 && (
						<ul
							aria-label="Résumé du tour"
							className="text-muted-foreground list-disc pl-5 text-xs"
						>
							{turn.summary.map((line) => (
								<li key={line}>{line}</li>
							))}
						</ul>
					)}
					{turn.warnings.map((w) => (
						<p key={w} className="text-gold-hi text-xs">
							Avertissement : {w}
						</p>
					))}
					{turn.commitId &&
						(turn.undone ? (
							<p className="text-muted-foreground text-xs">Tour annulé.</p>
						) : (
							<Button
								size="sm"
								variant="outline"
								className="self-start"
								onClick={() => onUndo(turn.id)}
							>
								Annuler ce tour
							</Button>
						))}
				</>
			)}
		</li>
	);
}

function Proposal({
	proposal,
	onApply,
	onDismiss,
}: {
	proposal: ScribeProposalView;
	onApply: (id: string) => void;
	onDismiss: (id: string) => void;
}) {
	const overview = proposal.kind === "overview";
	return (
		<li className="border-gold/40 flex flex-col gap-1 border p-2 text-sm">
			<p className="font-display font-semibold">
				{overview
					? "Révision de l'Aperçu du Monde"
					: `Entrée de Journal : ${proposal.title}`}
			</p>
			<p className="text-muted-foreground text-xs">{proposal.path}</p>
			<p className="max-h-32 overflow-y-auto font-serif text-sm whitespace-pre-wrap">
				{proposal.body}
			</p>
			<div className="flex gap-2">
				<Button size="sm" onClick={() => onApply(proposal.id)}>
					{overview ? "Appliquer" : "Oui, l'écrire"}
				</Button>
				<Button
					size="sm"
					variant="outline"
					onClick={() => onDismiss(proposal.id)}
				>
					Ignorer
				</Button>
			</div>
		</li>
	);
}

/** The Scribe's private chat for one World (issue #43): messages, turn summaries, undo, proposals. */
export function ScribePanel({
	enabled,
	turns,
	proposals,
	busy,
	onSend,
	onUndo,
	onApply,
	onDismiss,
}: Props) {
	const [draft, setDraft] = useState("");
	const send = () => {
		const message = draft.trim();
		if (!message || busy) return;
		onSend(message);
		setDraft("");
	};
	return (
		<section
			aria-label="Scribe"
			className="flex h-full min-h-0 flex-col border-l"
		>
			<h2 className="font-display border-b px-3 py-2 text-sm font-semibold">
				Scribe
			</h2>
			<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
				{!enabled && (
					<p className="text-muted-foreground text-sm">
						Le Scribe n'est pas configuré sur ce serveur.
					</p>
				)}
				{enabled && turns.length === 0 && (
					<p className="text-muted-foreground text-sm">
						Décrivez ce que vous voulez écrire, ou demandez une interview pour
						bâtir l'Aperçu du Monde.
					</p>
				)}
				<ul className="flex flex-col gap-4">
					{turns.map((t) => (
						<Turn key={t.id} turn={t} onUndo={onUndo} />
					))}
				</ul>
				{busy && (
					<p role="status" className="text-muted-foreground text-sm">
						Le Scribe écrit…
					</p>
				)}
				{proposals.length > 0 && (
					<ul aria-label="Propositions" className="flex flex-col gap-2">
						{proposals.map((p) => (
							<Proposal
								key={p.id}
								proposal={p}
								onApply={onApply}
								onDismiss={onDismiss}
							/>
						))}
					</ul>
				)}
			</div>
			<form
				className="flex flex-col gap-2 border-t p-3"
				onSubmit={(e) => {
					e.preventDefault();
					send();
				}}
			>
				<Textarea
					aria-label="Message au Scribe"
					value={draft}
					disabled={!enabled || busy}
					onChange={(e) => setDraft(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
					}}
					placeholder="Parlez au Scribe…"
				/>
				<Button type="submit" disabled={!enabled || busy || !draft.trim()}>
					Envoyer
				</Button>
			</form>
		</section>
	);
}
