import type { AppRouter } from "@gardiens/api/routers/index";
import { Button } from "@gardiens/ui/components/button";
import type { inferRouterOutputs } from "@trpc/server";
import type { ReactNode } from "react";

type Outputs = inferRouterOutputs<AppRouter>["history"];
export type RoundRecordView = Outputs["record"];
export type RoundSummaryView = Outputs["list"][number];
export type RevertView = Outputs["revert"];

export const CLOSED_BY = {
	"all-ready": "Clos : tous prêts",
	timer: "Clos par le minuteur",
	manual: "Clos par un Joueur",
} as const;

const ACTION_KIND = {
	choice: "Choix",
	written: "Action écrite",
	default: "Action par défaut",
} as const;

const PHASE = {
	start: "avant le début",
	resolve: "résolution",
	narrate: "narration",
} as const;

/** Short French labels for a Round's flags, as the list and the record show them. */
export function flagLabels(flags: RoundSummaryView["flags"]): string[] {
	const out: string[] = [];
	if (flags.stuck) out.push("Bloqué");
	if (flags.budgetExhausted) out.push("Budget atteint");
	if (flags.chronicleFailed) out.push("Chronique en échec");
	if (flags.srd)
		out.push(flags.srd.acknowledged ? "Hors SRD (vu)" : "Hors SRD");
	return out;
}

const tokens = (u: { inputTokens: number; outputTokens: number }) =>
	`${u.inputTokens} en entrée, ${u.outputTokens} en sortie`;

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section aria-label={title} className="grid gap-1.5">
			<h3 className="eyebrow">{title}</h3>
			{children}
		</section>
	);
}

/** The Narration with every denylisted term marked, as the Players read it. */
function Highlighted({ text, terms }: { text: string; terms: string[] }) {
	if (terms.length === 0) return <>{text}</>;
	const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
	const parts = text.split(new RegExp(`(${escaped.join("|")})`, "gi"));
	return (
		<>
			{parts.map((part, i) =>
				i % 2 === 1 ? (
					<mark key={i} className="bg-oxblood/20 rounded-sm px-0.5">
						{part}
					</mark>
				) : (
					part
				),
			)}
		</>
	);
}

type Props = {
	record: RoundRecordView;
	/** The Campaign has ended: the record stays readable, nothing can be acted on. */
	readOnly: boolean;
	busy: boolean;
	revertResult?: RevertView | null;
	onRevert: () => void;
	onRetry: () => void;
	onReopen: () => void;
	onRerunChronicle: () => void;
	onDismissChronicle: (exit: "hand-fixed" | "as-is") => void;
	onAcknowledge: () => void;
};

/**
 * One Round's audit record for Authors (issue #22): read-only, with the remedies its flags offer.
 * Reverting touches Lore only; the game state stays as the Round left it.
 */
export function RoundRecord({
	record: r,
	readOnly,
	busy,
	revertResult,
	onRevert,
	onRetry,
	onReopen,
	onRerunChronicle,
	onDismissChronicle,
	onAcknowledge,
}: Props) {
	const terms = r.flags.srd?.hits.map((h) => h.term) ?? [];
	const defaults = r.actions.filter((a) => a.kind === "default").length;
	const act = !readOnly && !busy;
	return (
		<article
			aria-label={`Round ${r.number}`}
			className="grid content-start gap-5 p-4 text-sm"
		>
			<header className="grid gap-1">
				<h2 className="font-display text-lg">Round {r.number}</h2>
				<p className="text-muted-foreground">
					{r.closedBy ? CLOSED_BY[r.closedBy] : "Clôture non enregistrée"}
					{defaults > 0 &&
						` · ${defaults} action${defaults > 1 ? "s" : ""} par défaut`}
					{r.closedBy === "timer" &&
						defaults === r.actions.length &&
						" · aucune Action soumise"}
				</p>
				{flagLabels(r.flags).length > 0 && (
					<ul aria-label="Signalements" className="flex flex-wrap gap-2">
						{flagLabels(r.flags).map((f) => (
							<li
								key={f}
								className="border-oxblood text-oxblood rounded-sm border px-1.5 text-xs"
							>
								{f}
							</li>
						))}
					</ul>
				)}
			</header>

			{r.flags.stuck && r.diagnosis && (
				<section
					role="alert"
					aria-label="Diagnostic"
					className="frame-restrained grid gap-2 p-3"
				>
					<h3 className="eyebrow">Le Maître du jeu est bloqué</h3>
					<dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
						<dt>Phase</dt>
						<dd>{PHASE[r.diagnosis.phase]}</dd>
						<dt>Tentatives</dt>
						<dd>{r.diagnosis.attempts}</dd>
						<dt>Erreur</dt>
						<dd className="font-mono text-xs">{r.diagnosis.error}</dd>
						{r.diagnosis.lastRejected && (
							<>
								<dt>Dernier appel refusé</dt>
								<dd className="font-mono text-xs">
									{r.diagnosis.lastRejected.name}(
									{r.diagnosis.lastRejected.input}) →{" "}
									{r.diagnosis.lastRejected.output}
								</dd>
							</>
						)}
					</dl>
					<div className="flex flex-wrap gap-2">
						<Button type="button" disabled={!act} onClick={onRetry}>
							Réessayer
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled={!act}
							onClick={onReopen}
						>
							Rouvrir aux Actions
						</Button>
					</div>
					<p className="text-muted-foreground text-xs">
						Rouvrir garde les Actions soumises comme point de départ et relance
						le minuteur.
					</p>
				</section>
			)}

			{r.flags.chronicleFailed && (
				<section
					role="alert"
					aria-label="Chronique en échec"
					className="frame-restrained grid gap-2 p-3"
				>
					<h3 className="eyebrow">La Chronique a échoué</h3>
					<p>
						La Narration et l'état de jeu sont enregistrés, mais aucun
						changement de Lore. Le prochain Round attend votre choix avant
						d'être résolu.
					</p>
					{r.chronicle.error && (
						<p className="font-mono text-xs">{r.chronicle.error}</p>
					)}
					{r.chronicle.running ? (
						<p role="status">Chronique en cours…</p>
					) : (
						<div className="flex flex-wrap gap-2">
							<Button type="button" disabled={!act} onClick={onRerunChronicle}>
								Relancer la Chronique
							</Button>
							<Button
								type="button"
								variant="outline"
								disabled={!act}
								onClick={() => onDismissChronicle("hand-fixed")}
							>
								Corrigée à la main, clore
							</Button>
							<Button
								type="button"
								variant="outline"
								disabled={!act}
								onClick={() => onDismissChronicle("as-is")}
							>
								Clore sans changement de Lore
							</Button>
						</div>
					)}
				</section>
			)}

			{r.flags.srd && (
				<section
					aria-label="Termes hors SRD"
					className="frame-restrained grid gap-2 p-3"
				>
					<h3 className="eyebrow">Termes hors SRD dans la Narration</h3>
					<p>
						{[...new Set(terms)].join(", ")}. La Narration reste telle que les
						Joueurs l'ont lue&nbsp;; le signalement reste au dossier.
					</p>
					{r.flags.srd.acknowledged ? (
						<p className="text-muted-foreground">Pris en compte.</p>
					) : (
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={onAcknowledge}
						>
							Prendre connaissance
						</Button>
					)}
				</section>
			)}

			<Section title="Actions">
				<ul className="grid gap-1">
					{r.actions.map((a) => (
						<li key={a.characterId}>
							<span className="font-semibold">{a.characterName}</span> (
							{ACTION_KIND[a.kind]}) : {a.text}
						</li>
					))}
				</ul>
			</Section>

			<Section title="Narration">
				{r.narration ? (
					<p className="font-serif whitespace-pre-wrap">
						<Highlighted text={r.narration} terms={terms} />
					</p>
				) : (
					<p className="text-muted-foreground">Aucune Narration.</p>
				)}
			</Section>

			{r.choices.length > 0 && (
				<Section title="Choix proposés">
					<ul className="grid gap-1">
						{r.choices.map((c) => (
							<li key={c.characterId}>
								<span className="font-semibold">{c.characterName}</span> :{" "}
								{c.choices.join(" / ")}
							</li>
						))}
					</ul>
				</Section>
			)}

			<Section title="Jets et changements d'état">
				{r.rolls.length + r.stateChanges.length === 0 ? (
					<p className="text-muted-foreground">Aucun.</p>
				) : (
					<ul className="grid gap-1 font-mono text-xs">
						{r.rolls.map((roll, i) => (
							<li key={`roll-${i}-${roll.label}`}>
								{roll.label} : {roll.rolls.join(" + ")} = {roll.total}
								{roll.dc !== undefined && ` (DD ${roll.dc})`}
								{roll.success !== undefined &&
									(roll.success ? " réussite" : " échec")}
							</li>
						))}
						{r.stateChanges.map((c, i) => (
							<li key={`state-${i}-${c.name}`}>
								{c.name}({c.input})
							</li>
						))}
					</ul>
				)}
			</Section>

			<Section title="Journal des outils">
				<details>
					<summary>{r.toolCalls.length} appels</summary>
					<ol className="mt-2 grid gap-1 font-mono text-xs">
						{r.toolCalls.map((c, i) => (
							<li
								key={`tool-${i}-${c.name}`}
								className={c.rejected ? "text-oxblood" : undefined}
							>
								[{c.phase}] {c.name}({c.input}) → {c.output}
								{c.rejected && " (refusé)"}
							</li>
						))}
					</ol>
				</details>
			</Section>

			<Section title="Lore">
				{r.lore.commit ? (
					<>
						<p>
							Commit du Round{" "}
							<code className="font-mono text-xs">
								{r.lore.commit.slice(0, 7)}
							</code>
						</p>
						{r.lore.diff && (
							<pre className="max-h-64 overflow-auto rounded-sm bg-black/5 p-2 font-mono text-xs">
								{r.lore.diff}
							</pre>
						)}
						<p className="text-muted-foreground text-xs">
							Annuler crée un nouveau commit de Lore. L'état de jeu (PV, états,
							inventaire, créatures) n'est pas modifié&nbsp;: le Lore peut alors
							le contredire, à vous de le réconcilier dans l'éditeur.
						</p>
						<div>
							<Button
								type="button"
								variant="outline"
								disabled={!act}
								onClick={onRevert}
							>
								Annuler les changements de Lore
							</Button>
						</div>
						{revertResult && <RevertOutcome result={revertResult} />}
					</>
				) : (
					<p className="text-muted-foreground">
						{r.chronicle.status === "pending"
							? "Chronique en attente."
							: "Aucun changement de Lore pour ce Round."}
					</p>
				)}
			</Section>

			<Section title="Jetons">
				<ul className="grid gap-1">
					{r.usage.round && (
						<li>
							Résolution et Narration ({r.usage.attempts} tentative
							{r.usage.attempts > 1 ? "s" : ""}) : {tokens(r.usage.round)}
						</li>
					)}
					{r.usage.chronicle && (
						<li>Chronique : {tokens(r.usage.chronicle)}</li>
					)}
					{r.usage.failures.map((f, i) => (
						<li key={f.at} className="text-muted-foreground">
							Échec {i + 1} ({PHASE[f.phase]}, {f.attempts} tentative
							{f.attempts > 1 ? "s" : ""}) : {tokens(f.usage)} — {f.error}
						</li>
					))}
					{r.usage.chronicleFailures.map((f, i) => (
						<li key={f.at} className="text-muted-foreground">
							Chronique en échec {i + 1} ({f.attempts} tentative
							{f.attempts > 1 ? "s" : ""}) : {tokens(f.usage)} — {f.error}
						</li>
					))}
				</ul>
			</Section>
		</article>
	);
}

/** What a revert did: the Entries reverted and, listed, the text later work built on and kept. */
function RevertOutcome({ result }: { result: RevertView }) {
	return (
		<div role="status" className="grid gap-1">
			{result.commitId ? (
				<p>
					Lore rétabli dans {result.reverted.length} entrée
					{result.reverted.length > 1 ? "s" : ""}. L'état de jeu est inchangé.
				</p>
			) : (
				<p>Rien à annuler&nbsp;: le Lore de ce Round est déjà rétabli.</p>
			)}
			{result.kept.length > 0 && (
				<>
					<p>Conservé, car modifié depuis :</p>
					<ul aria-label="Passages conservés" className="grid gap-1 text-xs">
						{result.kept.map((k) => (
							<li key={`${k.path}:${k.at}`}>
								<code className="font-mono">{k.path}</code>
								{k.whole
									? " (entrée entière)"
									: ` ligne ${k.at + 1} : ${k.lines.join(" ").trim()}`}
							</li>
						))}
					</ul>
				</>
			)}
		</div>
	);
}
