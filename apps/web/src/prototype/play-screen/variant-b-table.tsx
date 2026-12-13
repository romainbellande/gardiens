// PROTOTYPE — throwaway. Variant B, "Table": everything on screen at once, desktop first.
// Left: the Party (HP, ready/thinking) and the Round Timer. Centre: the Round log with a
// docked Action bar. Right: sheet and Journal tabs, always open, so nothing hides the Round.
import { cn } from "@gardiens/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import { COMPANIONS, DEFAULT_ACTION, ME, ROUND_TIMER } from "./data";
import {
	fmtTime,
	JournalView,
	NarrationText,
	RollLine,
	roundStatus,
	SheetView,
	StuckNotice,
	WaitNotice,
	WrittenAction,
} from "./pieces";
import { canCloseByHand, type Round } from "./sim";

export const name = "Table";

export function VariantB({ round }: { round: Round }) {
	const { s, sc, knobs } = round;
	const [tab, setTab] = useState<"sheet" | "journal">("journal");
	const log = useRef<HTMLDivElement>(null);

	useEffect(() => {
		log.current?.scrollTo({ top: log.current.scrollHeight });
	}, [s.phase, s.streamed, s.history.length]);

	return (
		<div className="grid h-full min-h-0 grid-cols-[15rem_1fr_20rem] overflow-hidden pb-24">
			{/* Left: Party + timer */}
			<aside className="flex min-h-0 flex-col gap-4 border-r p-4">
				<TimerBlock round={round} />
				<div className="space-y-2">
					<p className="text-muted-foreground text-xs tracking-wide uppercase">
						Le groupe
					</p>
					<PartyCard
						name={ME.name}
						klass={ME.klass}
						hp={ME.hp}
						hpMax={ME.hpMax}
						ready={s.ready}
						me
					/>
					{s.others.map((o) => {
						const c = COMPANIONS.find((x) => x.name === o.name);
						if (!c) return null;
						return (
							<PartyCard
								key={o.name}
								name={c.name}
								klass={c.klass}
								hp={c.hp}
								hpMax={c.hpMax}
								ready={o.ready}
							/>
						);
					})}
				</div>
				{canCloseByHand(s, knobs) && (
					<button
						type="button"
						onClick={round.closeNow}
						className="border border-amber-500 px-2 py-2 text-xs font-semibold text-amber-500"
					>
						Clore le Round
						<br />
						<span className="font-normal opacity-80">
							{s.others.find((o) => !o.ready)?.name} fera :{" "}
							{DEFAULT_ACTION[sc.mode].toLowerCase()}
						</span>
					</button>
				)}
			</aside>

			{/* Centre: log + Action dock */}
			<main className="flex min-h-0 flex-col">
				<div ref={log} className="min-h-0 flex-1 space-y-6 overflow-auto p-6">
					{s.history.map((h) => (
						<LogRound
							key={h.script.n}
							n={h.script.n}
							combat={h.script.mode === "combat"}
							text={h.script.narration}
							rolls={h.script.rolls}
							mine={h.mine}
							wasDefault={h.wasDefault}
							dim
						/>
					))}
					{s.phase === "resolving" || s.phase === "stuck" ? (
						<div className="space-y-3">
							<WaitNotice round={round} />
							<StuckNotice round={round} />
						</div>
					) : (
						<LogRound
							n={sc.n}
							combat={sc.mode === "combat"}
							text={round.text}
							streaming={s.phase === "narrating"}
							rolls={round.showRolls ? sc.rolls : []}
						/>
					)}
				</div>
				<ActionDock round={round} />
			</main>

			{/* Right: sheet / Journal */}
			<aside className="flex min-h-0 flex-col border-l">
				<div className="flex border-b text-xs">
					{(["journal", "sheet"] as const).map((t) => (
						<button
							key={t}
							type="button"
							onClick={() => setTab(t)}
							className={cn(
								"flex-1 py-2",
								tab === t
									? "border-b-2 border-amber-500 font-semibold"
									: "opacity-60",
							)}
						>
							{t === "journal" ? "Journal" : "Fiche"}
						</button>
					))}
				</div>
				<div className="min-h-0 flex-1 overflow-auto p-4">
					{tab === "journal" ? (
						<JournalView highlightSince={sc.n} />
					) : (
						<SheetView />
					)}
				</div>
			</aside>
		</div>
	);
}

function TimerBlock({ round }: { round: Round }) {
	const { s, sc, knobs } = round;
	const live = s.phase === "open" || s.phase === "closing";
	const total = ROUND_TIMER[sc.mode];
	const pct = live && knobs.timer ? s.secondsLeft / total : 0;
	const r = 34;
	const c = 2 * Math.PI * r;
	return (
		<div className="flex items-center gap-3">
			<svg width="80" height="80" viewBox="0 0 80 80" className="-rotate-90">
				<title>Round Timer</title>
				<circle
					cx="40"
					cy="40"
					r={r}
					className="fill-none stroke-zinc-800"
					strokeWidth="6"
				/>
				{knobs.timer && (
					<circle
						cx="40"
						cy="40"
						r={r}
						className={cn(
							"fill-none transition-all duration-100",
							s.secondsLeft <= 30 ? "stroke-rose-500" : "stroke-amber-500",
						)}
						strokeWidth="6"
						strokeDasharray={c}
						strokeDashoffset={c * (1 - pct)}
					/>
				)}
			</svg>
			<div className="text-sm">
				<p className="font-mono text-xl">
					{knobs.timer ? (live ? fmtTime(s.secondsLeft) : "—") : "∞"}
				</p>
				<p className="text-muted-foreground text-xs">
					Round {sc.n} {sc.mode === "combat" && "· combat"}
				</p>
				{!knobs.timer && (
					<p className="text-muted-foreground text-xs">sans minuteur</p>
				)}
			</div>
		</div>
	);
}

function PartyCard(p: {
	name: string;
	klass: string;
	hp: number;
	hpMax: number;
	ready: boolean;
	me?: boolean;
}) {
	return (
		<div className={cn("border p-2 text-xs", p.me && "border-amber-500/60")}>
			<div className="flex items-center justify-between">
				<span className="font-semibold">
					{p.name}
					{p.me && (
						<span className="text-muted-foreground font-normal"> (vous)</span>
					)}
				</span>
				<span
					className={
						p.ready ? "text-emerald-500" : "text-muted-foreground animate-pulse"
					}
				>
					{p.ready ? "✓ prêt" : "réfléchit…"}
				</span>
			</div>
			<p className="text-muted-foreground">{p.klass}</p>
			<div className="mt-1 h-1.5 bg-zinc-800">
				<div
					className="h-1.5 bg-emerald-600"
					style={{ width: `${(p.hp / p.hpMax) * 100}%` }}
				/>
			</div>
			<p className="text-muted-foreground mt-0.5 text-[10px]">
				{p.hp}/{p.hpMax} PV
			</p>
		</div>
	);
}

function LogRound(p: {
	n: number;
	combat: boolean;
	text: string;
	streaming?: boolean;
	rolls: {
		who: string;
		what: string;
		dice: string;
		total: number;
		against?: string;
		ok?: boolean;
	}[];
	mine?: string;
	wasDefault?: boolean;
	dim?: boolean;
}) {
	return (
		<div className={cn("space-y-3", p.dim && "opacity-60")}>
			<p className="text-muted-foreground text-xs">
				Round {p.n}{" "}
				{p.combat && <span className="text-rose-500">· combat</span>}
			</p>
			<div className="bg-muted/40 border-l-2 border-zinc-500 p-4">
				<NarrationText text={p.text} streaming={p.streaming} />
			</div>
			{p.rolls.length > 0 && (
				<div className="grid grid-cols-2 gap-x-6 gap-y-2 border border-dashed p-3">
					{p.rolls.map((r, i) => (
						<RollLine key={i} r={r} compact />
					))}
				</div>
			)}
			{p.mine && (
				<p className="ml-auto w-fit max-w-[80%] bg-amber-500/15 px-3 py-2 text-sm">
					<span className="text-muted-foreground text-xs">Vous · </span>
					{p.mine}
					{p.wasDefault && (
						<span className="text-muted-foreground text-xs"> (par défaut)</span>
					)}
				</p>
			)}
		</div>
	);
}

function ActionDock({ round }: { round: Round }) {
	const { s, sc, knobs, accepting } = round;
	return (
		<div className={cn("border-t p-4", !accepting && "opacity-50")}>
			<div className="mb-2 flex items-center gap-2 text-xs">
				<span className="font-semibold">Votre Action</span>
				<span className="text-muted-foreground">· {roundStatus(round)}</span>
				{!s.mine && accepting && (
					<span className="text-muted-foreground ml-auto">
						Sans Action : {DEFAULT_ACTION[sc.mode].toLowerCase()}
					</span>
				)}
			</div>
			<div className="grid grid-cols-[1fr_16rem] gap-4">
				<div className="flex flex-wrap content-start gap-2">
					{accepting &&
						sc.choices.map((c, i) => {
							const picked = s.mine?.kind === "choice" && s.mine.index === i;
							return (
								<button
									key={c}
									type="button"
									onClick={() => round.pick(i)}
									className={cn(
										"border px-3 py-2 text-left text-sm",
										picked
											? "border-amber-500 bg-amber-500/15"
											: "hover:border-foreground/50",
									)}
								>
									<span className="text-muted-foreground mr-2 font-mono text-xs">
										{i + 1}
									</span>
									{c}
								</button>
							);
						})}
					{!accepting && (
						<p className="text-muted-foreground text-sm italic">
							Les Actions ne sont pas acceptées pendant que le Maître du jeu
							résout et raconte.
						</p>
					)}
				</div>
				<div className="space-y-2">
					<WrittenAction round={round} rows={2} placeholder="Action écrite…" />
					{knobs.confirm === "button" && accepting && (
						<button
							type="button"
							disabled={!s.mine}
							onClick={() => round.setReady(!s.ready)}
							className={cn(
								"w-full py-2 text-sm font-semibold disabled:opacity-40",
								s.ready ? "border" : "bg-emerald-600 text-white",
							)}
						>
							{s.ready ? "Prête ✓ (annuler)" : "Je suis prête"}
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
