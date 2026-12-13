import { Parchment } from "@gardiens/ui/components/frame";
import { cn } from "@gardiens/ui/lib/utils";
import { useEffect, useRef } from "react";

import type { PlayState } from "./types";

type Roll = PlayState["log"][number]["rolls"][number];

/** Rolls boxed under a finished Narration: never shown while it streams. */
function RollBox({ rolls }: { rolls: Roll[] }) {
	if (rolls.length === 0) return null;
	return (
		<aside
			aria-label="Jets de dés"
			className="border-border my-3 rounded-sm border bg-black/5 p-3 text-sm"
		>
			<p className="eyebrow mb-2">Jets</p>
			<ul className="grid gap-1">
				{rolls.map((r, i) => (
					<li key={`${i}-${r.label}`} className="flex flex-wrap gap-x-2">
						<span className="font-semibold">{r.label}</span>
						<span className="tabular-nums">
							{r.rolls.join(" + ")} = {r.total}
						</span>
						{r.dc !== undefined && <span>(DD {r.dc})</span>}
						{r.success !== undefined && (
							<span
								className={
									r.success ? "font-semibold" : "text-oxblood font-semibold"
								}
							>
								{r.success ? "réussite" : "échec"}
							</span>
						)}
					</li>
				))}
			</ul>
		</aside>
	);
}

/** What a Player did in an earlier Round, marked when it was the Default Action. */
function YourAction({
	action,
}: {
	action: NonNullable<PlayState["log"][number]["myAction"]>;
}) {
	return (
		<p className="text-muted-foreground mt-2 text-sm italic">
			Vous : {action.text}
			{action.kind === "default" && " (action par défaut)"}
		</p>
	);
}

/**
 * The Round log: earlier Rounds dimmed with the Player's own Action, the latest finished Narration
 * with its rolls, and the Narration being streamed at the bottom.
 */
export function RoundLog({ state }: { state: PlayState }) {
	const end = useRef<HTMLDivElement>(null);
	const last = state.log.length;
	const streamed = state.streaming?.length ?? 0;
	// biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever the log grows or the stream advances.
	useEffect(() => {
		end.current?.scrollIntoView?.({ block: "end" });
	}, [last, streamed]);

	return (
		<Parchment
			variant="ornate"
			className="min-h-0 flex-1 overflow-y-auto px-5 py-4"
			aria-label="Récit"
			tabIndex={0}
		>
			{state.log.length === 0 && state.streaming === null && (
				<p className="text-muted-foreground italic">
					L'aventure commence. Décrivez ce que fait votre personnage.
				</p>
			)}
			{state.log.map((r, i) => {
				const current = i === state.log.length - 1 && state.streaming === null;
				return (
					<article
						key={r.number}
						aria-label={`Round ${r.number}`}
						className={cn(
							"mb-4 border-b pb-4 last:border-b-0",
							!current && "opacity-70",
						)}
					>
						<p className="eyebrow mb-1">Round {r.number}</p>
						<p className="font-serif text-lg leading-relaxed whitespace-pre-wrap">
							{r.narration}
						</p>
						<RollBox rolls={r.rolls} />
						{r.myAction && <YourAction action={r.myAction} />}
					</article>
				);
			})}
			{state.phase === "resolving" && (
				<article aria-label="Narration en cours" aria-live="polite">
					<p className="eyebrow mb-1">Round {state.roundNumber}</p>
					<p className="font-serif text-lg leading-relaxed whitespace-pre-wrap">
						{state.streaming}
					</p>
				</article>
			)}
			<div ref={end} />
		</Parchment>
	);
}
