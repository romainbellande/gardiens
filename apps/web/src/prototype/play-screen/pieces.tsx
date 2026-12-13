// PROTOTYPE — throwaway. Content pieces reused by the variants (rolls, Journal, sheet,
// stuck notice, state panel). Each variant owns its layout and where these go.
import { cn } from "@gardiens/ui/lib/utils";
import { type ReactNode, useState } from "react";

import { JOURNAL, type JournalEntry, ME, type Roll } from "./data";
import {
	actionLabel,
	canCloseByHand,
	notReady,
	type Round,
	SLOW_HINT_AFTER,
} from "./sim";

export const fmtTime = (s: number) =>
	`${Math.floor(s / 60)}:${String(Math.ceil(s % 60) === 60 ? 0 : Math.ceil(s % 60)).padStart(2, "0")}`;

/* ---------- Narration text ---------- */

export function NarrationText({
	text,
	streaming,
	className,
}: {
	text: string;
	streaming?: boolean;
	className?: string;
}) {
	const paras = text.split(/\n\n+/);
	return (
		<div className={cn("space-y-4 font-serif leading-relaxed", className)}>
			{paras.map((p, i) => (
				<p key={i}>
					{highlightMe(p)}
					{streaming && i === paras.length - 1 && (
						<span className="ml-0.5 inline-block h-4 w-2 animate-pulse bg-current align-middle opacity-60" />
					)}
				</p>
			))}
		</div>
	);
}

function highlightMe(p: string): ReactNode[] {
	return p.split(new RegExp(`(${ME.name})`)).map((part, i) =>
		part === ME.name ? (
			<strong key={i} className="font-semibold text-amber-500">
				{part}
			</strong>
		) : (
			part
		),
	);
}

/* ---------- Rolls ---------- */

export function RollLine({ r, compact }: { r: Roll; compact?: boolean }) {
	return (
		<div
			className={cn(
				"flex items-baseline gap-2 font-mono text-xs",
				r.who === ME.name && "text-amber-500",
			)}
		>
			<span className="shrink-0">🎲</span>
			<span className="min-w-0">
				<span className="font-semibold">{r.who}</span>
				{compact ? " · " : <br />}
				<span className="opacity-80">{r.what}</span>{" "}
				<span className="opacity-60">({r.dice})</span>{" "}
				<span className="font-semibold">= {r.total}</span>
				{r.against && <span className="opacity-60"> vs {r.against}</span>}
				{r.ok !== undefined && (
					<span className={r.ok ? "text-emerald-500" : "text-rose-500"}>
						{" "}
						{r.ok ? "réussite" : "échec"}
					</span>
				)}
			</span>
		</div>
	);
}

/* ---------- Waiting, closing and stuck ---------- */

export function WaitNotice({ round }: { round: Round }) {
	const { s } = round;
	if (s.phase !== "resolving") return null;
	return (
		<div className="text-muted-foreground flex items-center gap-2 text-sm italic">
			<span className="inline-block size-2 animate-ping rounded-full bg-current" />
			Le Maître du jeu réfléchit…
			{s.failNext && s.phaseTime > SLOW_HINT_AFTER && (
				<span className="not-italic opacity-70">
					(c'est plus long que d'habitude)
				</span>
			)}
		</div>
	);
}

export function StuckNotice({ round }: { round: Round }) {
	const { s, knobs, retry } = round;
	if (s.phase !== "stuck") return null;
	const canRetry =
		knobs.retry === "anyone" || (knobs.retry === "host" && knobs.host);
	return (
		<div className="space-y-2 border border-rose-500/40 bg-rose-500/10 p-3 text-sm">
			<p className="font-semibold">Le Maître du jeu est bloqué.</p>
			<p className="text-muted-foreground">
				Vos Actions sont conservées. Aucun dé n'a été gardé.
				{knobs.retry === "author" &&
					" Un Auteur a été prévenu et relancera ce Round."}
				{knobs.retry === "host" &&
					!knobs.host &&
					" L'Hôte peut relancer le Round."}
			</p>
			{canRetry && (
				<button
					type="button"
					onClick={retry}
					className="bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500"
				>
					Réessayer
				</button>
			)}
		</div>
	);
}

/** One line telling the Player where the Round stands. Variants place it differently. */
export function roundStatus(round: Round): string {
	const { s, knobs } = round;
	const waiting = notReady(s);
	switch (s.phase) {
		case "narrating":
			return "Le Maître du jeu raconte…";
		case "resolving":
			return "Round clos. Le Maître du jeu réfléchit…";
		case "stuck":
			return "Le Maître du jeu est bloqué.";
		case "closing":
			return "Tout le monde est prêt. Clôture dans un instant…";
		default:
			if (!s.ready)
				return actionLabel(s)
					? "Action choisie, pas encore validée."
					: "À vous d'agir.";
			if (canCloseByHand(s, knobs))
				return "Il ne reste qu'un joueur. Vous pouvez clore le Round.";
			return `Prête. En attente de ${waiting} joueur${waiting > 1 ? "s" : ""}.`;
	}
}

/* ---------- Written Action box ---------- */

export function WrittenAction({
	round,
	rows = 3,
	placeholder = "Ou décrivez ce que fait Maëlle…",
	className,
}: {
	round: Round;
	rows?: number;
	placeholder?: string;
	className?: string;
}) {
	const { s, accepting, setDraft, send, edit, withdraw } = round;
	if (s.mine?.kind === "written")
		return (
			<div
				className={cn(
					"border border-amber-500/60 bg-amber-500/10 p-2 text-sm",
					className,
				)}
			>
				<p className="text-muted-foreground mb-1 text-xs">
					Votre Action écrite
				</p>
				<p className="font-serif italic">« {s.mine.text} »</p>
				{accepting && (
					<div className="mt-2 flex gap-3 text-xs">
						<button type="button" className="underline" onClick={edit}>
							Modifier
						</button>
						<button type="button" className="underline" onClick={withdraw}>
							Retirer
						</button>
					</div>
				)}
			</div>
		);
	return (
		<div className={cn("space-y-1", className)}>
			<textarea
				rows={rows}
				disabled={!accepting}
				value={s.draft}
				placeholder={placeholder}
				onChange={(e) => setDraft(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
				}}
				className="bg-background w-full resize-none border p-2 font-serif text-sm disabled:opacity-50"
			/>
			<div className="flex items-center justify-between text-xs">
				<span className="text-muted-foreground">
					{s.draft.length}/400 · Ctrl+Entrée
				</span>
				<button
					type="button"
					disabled={!accepting || !s.draft.trim()}
					onClick={send}
					className="bg-primary text-primary-foreground px-3 py-1 font-semibold disabled:opacity-40"
				>
					Envoyer
				</button>
			</div>
		</div>
	);
}

/* ---------- Journal (read-only, Journal Entries only) ---------- */

export function JournalView({
	compact,
	highlightSince,
}: {
	compact?: boolean;
	highlightSince?: number;
}) {
	const [openId, setOpenId] = useState<string | null>(null);
	const entry = JOURNAL.find((j) => j.id === openId);
	if (entry)
		return (
			<div className="space-y-3 text-sm">
				<button
					type="button"
					onClick={() => setOpenId(null)}
					className="text-muted-foreground text-xs underline"
				>
					← Journal
				</button>
				<p className="text-muted-foreground text-xs tracking-wide uppercase">
					{entry.kind}
				</p>
				<h3 className="font-serif text-lg font-semibold">{entry.title}</h3>
				<p className="font-serif leading-relaxed">
					{withLinks(entry, setOpenId)}
				</p>
				<p className="text-muted-foreground text-xs">
					Mise à jour au Round {entry.updatedRound}
				</p>
			</div>
		);
	const kinds = [...new Set(JOURNAL.map((j) => j.kind))];
	return (
		<div className={cn("space-y-4 text-sm", compact && "space-y-2")}>
			{kinds.map((k) => (
				<div key={k}>
					<p className="text-muted-foreground mb-1 text-xs tracking-wide uppercase">
						{k}
					</p>
					<ul className="space-y-0.5">
						{JOURNAL.filter((j) => j.kind === k).map((j) => (
							<li key={j.id}>
								<button
									type="button"
									onClick={() => setOpenId(j.id)}
									className="hover:text-primary text-left font-serif"
								>
									{j.title}
									{highlightSince !== undefined &&
										j.updatedRound >= highlightSince && (
											<span className="ml-2 bg-amber-500/20 px-1 font-sans text-[10px] text-amber-500">
												nouveau
											</span>
										)}
								</button>
							</li>
						))}
					</ul>
				</div>
			))}
		</div>
	);
}

function withLinks(entry: JournalEntry, open: (id: string) => void) {
	return entry.body.split(/(\[\[[^\]]+\]\])/).map((part, i) => {
		const m = part.match(/^\[\[([^|]+)\|([^\]]+)\]\]$/);
		if (!m) return part;
		return (
			<button
				key={i}
				type="button"
				onClick={() => open(m[1])}
				className="text-primary underline decoration-dotted underline-offset-2"
			>
				{m[2]}
			</button>
		);
	});
}

/* ---------- Character sheet (read-only during play) ---------- */

export function SheetView({ compact }: { compact?: boolean }) {
	const mod = (v: number) => {
		const m = Math.floor((v - 10) / 2);
		return m >= 0 ? `+${m}` : `${m}`;
	};
	return (
		<div className="space-y-4 text-sm">
			<div>
				<h3 className="font-serif text-lg font-semibold">{ME.name}</h3>
				<p className="text-muted-foreground text-xs">
					{ME.klass} niv. {ME.level} · {ME.species} · {ME.background}
				</p>
			</div>
			<div className="grid grid-cols-3 gap-2 text-center">
				<Stat label="PV" value={`${ME.hp}/${ME.hpMax}`} />
				<Stat label="CA" value={ME.ac} />
				<Stat label="Vitesse" value={ME.speed} />
			</div>
			<div className="grid grid-cols-6 gap-1 text-center">
				{ME.abilities.map(([k, v]) => (
					<div key={k} className="border p-1">
						<p className="text-muted-foreground text-[10px]">{k}</p>
						<p className="font-semibold">{mod(v)}</p>
						<p className="text-muted-foreground text-[10px]">{v}</p>
					</div>
				))}
			</div>
			<Section title="Compétences">{ME.skills.join(" · ")}</Section>
			<Section title="Capacités">
				<ul className="list-disc pl-4">
					{ME.features.map((f) => (
						<li key={f}>{f}</li>
					))}
				</ul>
			</Section>
			{!compact && (
				<Section title="Équipement">{ME.inventory.join(" · ")}</Section>
			)}
			<p className="text-muted-foreground text-xs">
				Pendant la Campagne, seuls les sorts préparés et les réactions se
				modifient.
			</p>
		</div>
	);
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
	return (
		<div className="border p-1">
			<p className="text-muted-foreground text-[10px]">{label}</p>
			<p className="font-semibold">{value}</p>
		</div>
	);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div>
			<p className="text-muted-foreground mb-1 text-xs tracking-wide uppercase">
				{title}
			</p>
			<div>{children}</div>
		</div>
	);
}

/* ---------- State panel (rule: surface the state) ---------- */

export function StatePanel({ round }: { round: Round }) {
	const { s, sc, knobs } = round;
	return (
		<pre className="fixed top-14 right-2 z-40 max-h-[70vh] w-72 overflow-auto border border-zinc-700 bg-zinc-950/95 p-2 font-mono text-[10px] text-zinc-300 shadow-xl">
			{JSON.stringify(
				{
					round: sc.n,
					mode: sc.mode,
					phase: s.phase,
					phaseTime: +s.phaseTime.toFixed(1),
					timer: knobs.timer ? fmtTime(s.secondsLeft) : "off",
					mine: actionLabel(s),
					ready: s.ready,
					others: Object.fromEntries(
						s.others.map((o) => [o.name, o.ready ? "prêt" : "réfléchit"]),
					),
					notReady: notReady(s),
					canCloseByHand: canCloseByHand(s, knobs),
					failNext: s.failNext,
					closedBy: s.closedBy,
					knobs,
					history: s.history.map(
						(h) =>
							`R${h.script.n}: ${h.mine}${h.wasDefault ? " (défaut)" : ""}`,
					),
				},
				null,
				1,
			)}
		</pre>
	);
}
