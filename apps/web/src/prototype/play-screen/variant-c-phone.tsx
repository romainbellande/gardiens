// PROTOTYPE — throwaway. Variant C, "Téléphone": mobile first, one thing at a time.
// A top bar always holds the Round Timer and the Party's dots; tabs switch between the
// Narration, the Journal and the sheet; Actions live in a bottom sheet behind one "Agir" button.
import { cn } from "@gardiens/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import { DEFAULT_ACTION, ME, ROUND_TIMER } from "./data";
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
import { actionLabel, canCloseByHand, type Round } from "./sim";

export const name = "Téléphone";

type Tab = "story" | "journal" | "sheet";

export function VariantC({ round }: { round: Round }) {
	const { s, sc, knobs } = round;
	const [tab, setTab] = useState<Tab>("story");
	const [sheetOpen, setSheetOpen] = useState(false);
	const [back, setBack] = useState(0); // how many Rounds back the story tab shows
	const [rollsOpen, setRollsOpen] = useState(false);
	const [unseen, setUnseen] = useState(false);
	const lastN = useRef(sc.n);

	// A new Round arrived while the Player was elsewhere: badge the story tab.
	useEffect(() => {
		if (sc.n !== lastN.current) {
			lastN.current = sc.n;
			setBack(0);
			setRollsOpen(false);
			if (tab !== "story") setUnseen(true);
		}
	}, [sc.n, tab]);
	useEffect(() => {
		if (!round.accepting) setSheetOpen(false);
	}, [round.accepting]);

	const live = s.phase === "open" || s.phase === "closing";
	const past = back > 0 ? s.history[s.history.length - back] : null;

	return (
		<div className="flex min-h-full items-start justify-center bg-zinc-900 pt-6 pb-28">
			<div className="bg-background relative flex h-[760px] w-[380px] flex-col overflow-hidden rounded-[2rem] border-4 border-zinc-700 shadow-2xl">
				{/* Top bar */}
				<header className="flex items-center gap-3 border-b px-4 py-2 text-xs">
					<TimerPill round={round} />
					<span className="text-muted-foreground">
						Round {sc.n}
						{sc.mode === "combat" && (
							<span className="text-rose-500"> · ⚔</span>
						)}
					</span>
					<div className="ml-auto flex gap-1.5" title="prêt / réfléchit">
						<Dot ready={s.ready} label={ME.name} />
						{s.others.map((o) => (
							<Dot key={o.name} ready={o.ready} label={o.name} />
						))}
					</div>
				</header>

				{/* Body */}
				<div className="min-h-0 flex-1 overflow-auto px-5 py-4">
					{tab === "story" && (
						<>
							{s.history.length > 0 && (
								<div className="text-muted-foreground mb-3 flex justify-between text-xs">
									<button
										type="button"
										disabled={back >= s.history.length}
										onClick={() => setBack(back + 1)}
										className="disabled:opacity-30"
									>
										← Round précédent
									</button>
									{back > 0 && (
										<button
											type="button"
											onClick={() => setBack(0)}
											className="text-amber-500"
										>
											Round en cours →
										</button>
									)}
								</div>
							)}
							{past ? (
								<>
									<NarrationText text={past.script.narration} />
									<p className="mt-4 border-l-2 border-amber-500 pl-2 text-sm italic">
										Vous : {past.mine}
									</p>
									<Rolls
										rolls={past.script.rolls}
										open={rollsOpen}
										toggle={() => setRollsOpen(!rollsOpen)}
									/>
								</>
							) : s.phase === "resolving" || s.phase === "stuck" ? (
								<div className="flex h-full flex-col justify-center gap-4">
									<WaitNotice round={round} />
									<StuckNotice round={round} />
									{s.history.length > 0 && (
										<p className="text-muted-foreground text-xs">
											Votre Action : {s.history[s.history.length - 1].mine}
										</p>
									)}
								</div>
							) : (
								<>
									<NarrationText
										text={round.text}
										streaming={s.phase === "narrating"}
										className="text-[15px]"
									/>
									{round.showRolls && (
										<Rolls
											rolls={sc.rolls}
											open={rollsOpen}
											toggle={() => setRollsOpen(!rollsOpen)}
										/>
									)}
								</>
							)}
							<div className="h-20" />
						</>
					)}
					{tab === "journal" && <JournalView compact highlightSince={sc.n} />}
					{tab === "sheet" && <SheetView compact />}
				</div>

				{/* Agir button (all tabs, so the Round is never lost) */}
				{live && !sheetOpen && (
					<div className="absolute right-4 bottom-16 left-4">
						<button
							type="button"
							onClick={() => setSheetOpen(true)}
							className={cn(
								"w-full px-4 py-3 text-left text-sm font-semibold shadow-lg",
								s.ready
									? "border border-emerald-500 bg-emerald-950 text-emerald-300"
									: s.mine
										? "border border-amber-500 bg-amber-950 text-amber-300"
										: "bg-amber-500 text-black",
							)}
						>
							{actionLabel(s) ? (
								<>
									{s.ready ? "✓ " : "… "}
									<span className="font-normal">
										{truncate(actionLabel(s) ?? "", 38)}
									</span>
									<span className="float-right text-xs font-normal underline">
										modifier
									</span>
								</>
							) : (
								<>
									Agir
									{knobs.timer && (
										<span className="float-right font-mono">
											{fmtTime(s.secondsLeft)}
										</span>
									)}
								</>
							)}
						</button>
						{canCloseByHand(s, knobs) && (
							<button
								type="button"
								onClick={round.closeNow}
								className="mt-2 w-full border border-amber-500 bg-black py-2 text-xs text-amber-500"
							>
								Clore le Round ({s.others.find((o) => !o.ready)?.name} :{" "}
								{DEFAULT_ACTION[sc.mode].toLowerCase()})
							</button>
						)}
					</div>
				)}

				{/* Bottom sheet with Choices + Written Action */}
				{sheetOpen && live && (
					<div className="absolute inset-0 z-10 flex flex-col justify-end bg-black/50">
						<button
							type="button"
							aria-label="Fermer"
							className="flex-1"
							onClick={() => setSheetOpen(false)}
						/>
						<div className="bg-background max-h-[80%] space-y-3 overflow-auto border-t p-4 pb-20">
							<div className="mx-auto h-1 w-10 rounded bg-zinc-600" />
							<p className="text-muted-foreground text-xs">
								{roundStatus(round)}
							</p>
							{sc.choices.map((c, i) => {
								const picked = s.mine?.kind === "choice" && s.mine.index === i;
								return (
									<button
										key={c}
										type="button"
										onClick={() => {
											round.pick(i);
											if (knobs.confirm === "click" && !picked)
												setSheetOpen(false);
										}}
										className={cn(
											"w-full border px-3 py-3 text-left font-serif text-[15px]",
											picked ? "border-amber-500 bg-amber-500/15" : "",
										)}
									>
										{c}
									</button>
								);
							})}
							<WrittenAction
								round={round}
								rows={3}
								placeholder="Ou écrivez ce que fait Maëlle…"
							/>
							{knobs.confirm === "button" && (
								<button
									type="button"
									disabled={!s.mine}
									onClick={() => {
										round.setReady(!s.ready);
										if (!s.ready) setSheetOpen(false);
									}}
									className={cn(
										"w-full py-3 text-sm font-semibold disabled:opacity-40",
										s.ready ? "border" : "bg-emerald-600 text-white",
									)}
								>
									{s.ready ? "Je ne suis plus prête" : "Je suis prête"}
								</button>
							)}
							<p className="text-muted-foreground text-center text-xs">
								Sans Action : {DEFAULT_ACTION[sc.mode].toLowerCase()}
							</p>
						</div>
					</div>
				)}

				{/* Tab bar */}
				<nav className="absolute right-0 bottom-0 left-0 z-20 grid grid-cols-3 border-t bg-zinc-950 text-xs">
					{(
						[
							["story", "Récit"],
							["journal", "Journal"],
							["sheet", "Fiche"],
						] as const
					).map(([t, label]) => (
						<button
							key={t}
							type="button"
							onClick={() => {
								setTab(t);
								setSheetOpen(false);
								if (t === "story") setUnseen(false);
							}}
							className={cn(
								"relative py-3",
								tab === t ? "font-semibold text-amber-500" : "opacity-60",
							)}
						>
							{label}
							{t === "story" &&
								(unseen || (tab !== "story" && s.phase === "narrating")) && (
									<span className="absolute top-2 ml-1 inline-block size-2 rounded-full bg-amber-500" />
								)}
						</button>
					))}
				</nav>
			</div>
		</div>
	);
}

function TimerPill({ round }: { round: Round }) {
	const { s, sc, knobs } = round;
	const live = s.phase === "open" || s.phase === "closing";
	if (!knobs.timer)
		return <span className="text-muted-foreground font-mono">∞</span>;
	const pct = live ? s.secondsLeft / ROUND_TIMER[sc.mode] : 0;
	return (
		<span
			className={cn(
				"relative overflow-hidden rounded-full border px-2 py-0.5 font-mono",
				s.secondsLeft <= 30 && live && "border-rose-500 text-rose-400",
			)}
		>
			<span
				className="absolute inset-y-0 left-0 bg-amber-500/25"
				style={{ width: `${pct * 100}%` }}
			/>
			<span className="relative">{live ? fmtTime(s.secondsLeft) : "—"}</span>
		</span>
	);
}

function Dot({ ready, label }: { ready: boolean; label: string }) {
	return (
		<span
			title={`${label} : ${ready ? "prêt" : "réfléchit"}`}
			className={cn(
				"flex size-6 items-center justify-center rounded-full text-[10px] font-semibold",
				ready
					? "bg-emerald-600 text-white"
					: "animate-pulse bg-zinc-700 text-zinc-300",
				label === ME.name && "ring-1 ring-amber-500",
			)}
		>
			{label[0]}
		</span>
	);
}

function Rolls({
	rolls,
	open,
	toggle,
}: {
	rolls: {
		who: string;
		what: string;
		dice: string;
		total: number;
		against?: string;
		ok?: boolean;
	}[];
	open: boolean;
	toggle: () => void;
}) {
	if (!rolls.length) return null;
	return (
		<div className="mt-4 border-t pt-2">
			<button
				type="button"
				onClick={toggle}
				className="text-muted-foreground text-xs"
			>
				🎲 {rolls.length} jet{rolls.length > 1 ? "s" : ""} {open ? "▴" : "▾"}
			</button>
			{open && (
				<div className="mt-2 space-y-2">
					{rolls.map((r, i) => (
						<RollLine key={i} r={r} />
					))}
				</div>
			)}
		</div>
	);
}

const truncate = (t: string, n: number) =>
	t.length > n ? `${t.slice(0, n - 1)}…` : t;
