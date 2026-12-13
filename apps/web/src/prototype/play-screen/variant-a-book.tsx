// PROTOTYPE — throwaway. Variant A, "Livre": one reading column like a gamebook page.
// Rolls sit in the margin, Choices read as "→ si vous…" links, the Party and the Round
// Timer are a thin strip on top, and the Journal and sheet slide over from the right.
import { cn } from "@gardiens/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import { DEFAULT_ACTION, ME, ROUND_TIMER, type Roll } from "./data";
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

export const name = "Livre";

export function VariantA({ round }: { round: Round }) {
	const { s, sc, knobs } = round;
	const [drawer, setDrawer] = useState<"journal" | "sheet" | null>(null);
	const bottom = useRef<HTMLDivElement>(null);

	// Open on the current Round, below the earlier pages.
	useEffect(() => bottom.current?.scrollIntoView({ block: "end" }), []);

	// Follow the page as the Narration streams in.
	useEffect(() => {
		if (s.phase === "narrating" || s.phase === "resolving")
			bottom.current?.scrollIntoView({ block: "end" });
	}, [s.phase, s.streamed]);

	const total = ROUND_TIMER[sc.mode];
	const showTimer =
		knobs.timer && (s.phase === "open" || s.phase === "closing");

	return (
		<div className="relative min-h-full">
			{/* Top strip: timer bar + Party presence + drawers */}
			<div className="bg-background/95 sticky top-0 z-20 border-b backdrop-blur">
				<div className="h-1 w-full bg-zinc-800">
					{showTimer && (
						<div
							className={cn(
								"h-1 transition-all duration-100",
								s.secondsLeft <= 30 ? "bg-rose-500" : "bg-amber-500",
							)}
							style={{ width: `${(s.secondsLeft / total) * 100}%` }}
						/>
					)}
				</div>
				<div className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-2 text-xs">
					<span className="font-mono">
						{showTimer
							? fmtTime(s.secondsLeft)
							: knobs.timer
								? "—"
								: "sans minuteur"}
					</span>
					<div className="flex gap-3">
						<Presence name={ME.name} ready={s.ready} me />
						{s.others.map((o) => (
							<Presence key={o.name} name={o.name} ready={o.ready} />
						))}
					</div>
					<div className="ml-auto flex gap-3">
						<button
							type="button"
							onClick={() => setDrawer(drawer === "journal" ? null : "journal")}
							className="hover:text-primary underline-offset-2 hover:underline"
						>
							Journal
						</button>
						<button
							type="button"
							onClick={() => setDrawer(drawer === "sheet" ? null : "sheet")}
							className="hover:text-primary underline-offset-2 hover:underline"
						>
							Fiche
						</button>
					</div>
				</div>
			</div>

			{/* The page */}
			<article className="mx-auto max-w-3xl px-4 py-8">
				{s.history.map((h) => (
					<section key={h.script.n} className="mb-10 opacity-60">
						<PageHeading n={h.script.n} combat={h.script.mode === "combat"} />
						<WithMargin rolls={h.script.rolls}>
							<NarrationText text={h.script.narration} />
						</WithMargin>
						<p className="mt-4 border-l-2 border-amber-500/60 pl-3 font-serif text-sm italic">
							Vous : {h.mine}
							{h.wasDefault && (
								<span className="text-muted-foreground not-italic">
									{" "}
									(Action par défaut)
								</span>
							)}
						</p>
					</section>
				))}

				{s.phase === "resolving" || s.phase === "stuck" ? (
					<section className="space-y-4">
						<WaitNotice round={round} />
						<StuckNotice round={round} />
					</section>
				) : (
					<section>
						<PageHeading n={sc.n} combat={sc.mode === "combat"} />
						<WithMargin rolls={round.showRolls ? sc.rolls : []}>
							<NarrationText
								text={round.text}
								streaming={s.phase === "narrating"}
								className="text-lg"
							/>
						</WithMargin>

						{round.accepting && (
							<div className="mt-8 space-y-4">
								<ul className="space-y-2 font-serif text-lg">
									{sc.choices.map((c, i) => {
										const picked =
											s.mine?.kind === "choice" && s.mine.index === i;
										return (
											<li key={c}>
												<button
													type="button"
													onClick={() => round.pick(i)}
													className={cn(
														"group flex w-full items-baseline gap-3 text-left",
														picked ? "text-amber-500" : "hover:text-primary",
													)}
												>
													<span className="font-sans text-sm opacity-60">
														{picked ? "✦" : "→"}
													</span>
													<span
														className={cn(
															"underline-offset-4 group-hover:underline",
															picked && "underline decoration-2",
														)}
													>
														{c}
													</span>
												</button>
											</li>
										);
									})}
								</ul>
								<WrittenAction
									round={round}
									rows={2}
									placeholder={
										sc.choices.length
											? "… ou écrivez autre chose."
											: "Que fait Maëlle ?"
									}
								/>
								<StatusLine round={round} />
							</div>
						)}
					</section>
				)}
				<div ref={bottom} className="h-24" />
			</article>

			{/* Slide-over drawer: the Round stays visible on the left */}
			{drawer && (
				<aside className="bg-background fixed top-12 right-0 bottom-0 z-30 w-full max-w-md overflow-auto border-l p-5 shadow-2xl">
					<div className="mb-4 flex items-center justify-between gap-2 border-b pb-3 text-xs">
						<span className="text-muted-foreground">
							Round {sc.n}
							{showTimer && <> · {fmtTime(s.secondsLeft)}</>} ·{" "}
							{roundStatus(round)}
						</span>
						<button
							type="button"
							onClick={() => setDrawer(null)}
							className="underline"
						>
							Retour au récit
						</button>
					</div>
					{drawer === "journal" ? (
						<JournalView highlightSince={sc.n} />
					) : (
						<SheetView />
					)}
				</aside>
			)}
		</div>
	);
}

function StatusLine({ round }: { round: Round }) {
	const { s, knobs, sc } = round;
	return (
		<div className="flex flex-wrap items-center gap-3 border-t pt-3 text-sm">
			<span className="text-muted-foreground">{roundStatus(round)}</span>
			{knobs.confirm === "button" && s.mine && (
				<button
					type="button"
					onClick={() => round.setReady(!s.ready)}
					className={cn(
						"px-3 py-1 text-xs font-semibold",
						s.ready ? "border" : "bg-primary text-primary-foreground",
					)}
				>
					{s.ready ? "Je ne suis plus prête" : "Je suis prête"}
				</button>
			)}
			{knobs.confirm === "click" && s.mine?.kind === "choice" && (
				<button
					type="button"
					className="text-xs underline"
					onClick={round.withdraw}
				>
					Retirer mon choix
				</button>
			)}
			{canCloseByHand(s, knobs) && (
				<button
					type="button"
					onClick={round.closeNow}
					className="border border-amber-500 px-3 py-1 text-xs font-semibold text-amber-500"
				>
					Clore le Round ({s.others.find((o) => !o.ready)?.name} :{" "}
					{DEFAULT_ACTION[sc.mode].toLowerCase()})
				</button>
			)}
			{!s.mine && (
				<span className="text-muted-foreground ml-auto text-xs">
					Sans Action : {DEFAULT_ACTION[sc.mode].toLowerCase()}
				</span>
			)}
		</div>
	);
}

function PageHeading({ n, combat }: { n: number; combat: boolean }) {
	return (
		<h2 className="text-muted-foreground mb-4 flex items-center gap-3 text-xs tracking-[0.3em] uppercase">
			<span>§ {n}</span>
			{combat && (
				<span className="tracking-normal text-rose-500">⚔ combat</span>
			)}
			<span className="h-px flex-1 bg-current opacity-30" />
		</h2>
	);
}

/** Narration on the left, rolls as margin notes on the right (stacked below on narrow screens). */
function WithMargin({
	rolls,
	children,
}: {
	rolls: Roll[];
	children: React.ReactNode;
}) {
	return (
		<div className="grid gap-6 md:grid-cols-[1fr_13rem]">
			<div>{children}</div>
			{rolls.length > 0 && (
				<aside className="text-muted-foreground space-y-3 border-l pl-3 md:pt-1">
					{rolls.map((r, i) => (
						<RollLine key={i} r={r} />
					))}
				</aside>
			)}
		</div>
	);
}

function Presence({
	name,
	ready,
	me,
}: {
	name: string;
	ready: boolean;
	me?: boolean;
}) {
	return (
		<span className={cn("flex items-center gap-1", me && "font-semibold")}>
			<span
				className={cn(
					"inline-block size-2 rounded-full",
					ready ? "bg-emerald-500" : "animate-pulse bg-zinc-500",
				)}
			/>
			{name}
		</span>
	);
}
