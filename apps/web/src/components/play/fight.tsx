import type { Round, RoundRequest } from "@gardiens/api/combat";
import { HEALING_POTION } from "@gardiens/api/srd-gear";
import { SPELLS } from "@gardiens/api/srd-spells";
import {
	AlertDialog,
	AlertDialogClose,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@gardiens/ui/components/alert-dialog";
import { Button } from "@gardiens/ui/components/button";
import { cn } from "@gardiens/ui/lib/utils";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { Hero, Magic } from "@/lib/adventures";
import { formatCount, formatDice } from "@/lib/format";
import { ignoreHeldEnter } from "@/lib/held-key";
import { useRecentChange } from "@/lib/recent-change";
import { ROLL_DURATION } from "./dice-roll";
import { type FightState, RoundResult } from "./round";
import { describeSlots, describeSpell, isHealing } from "./spell-effect";

/**
 * A fight that goes on: both sides, what to do, and the last Round. The actions come
 * before the Round, so that they stay in the same place from one Round to the next.
 */
export function Fight({
	fight: { enemy, rounds },
	hero,
	turn,
	rolling,
	onSettled,
	onPlay,
	isPending,
	alert,
}: {
	fight: FightState;
	hero: Hero;
	/** The Turn to play next. */
	turn: number;
	/** The Round that follows those of the fight, while its dice roll. */
	rolling: Round | null;
	/** The dice have stopped, or the Player did not wait for them. */
	onSettled: () => void;
	onPlay: (round: RoundRequest) => void;
	isPending: boolean;
	/** What went wrong with the last action. */
	alert?: string;
}) {
	const isRolling = rolling !== null;
	const settle = useEffectEvent(onSettled);
	useEffect(() => {
		if (!isRolling) return;
		const timer = setTimeout(settle, ROLL_DURATION);
		return () => clearTimeout(timer);
	}, [isRolling]);

	const round = rolling ?? rounds.at(-1);
	const number = rounds.length + (isRolling ? 1 : 0);

	// Both sides, the actions and the Round fit on the screen of a phone: show them all,
	// with what went wrong, but leave the page alone when it opens.
	const board = useRef<HTMLDivElement>(null);
	const mainButton = useRef<HTMLButtonElement>(null);
	const lastShown = useRef({ number, alert });
	useEffect(() => {
		const last = lastShown.current;
		if (last.number === number && last.alert === alert) return;
		lastShown.current = { number, alert };
		board.current?.scrollIntoView({ block: "nearest" });
		// A panel that was open went away with the focus, if another tab played.
		if (document.activeElement === document.body)
			mainButton.current?.focus({ preventScroll: true });
	}, [number, alert]);

	const isJustPlayed = useRecentChange(turn);

	const potions = hero.carried.filter(({ kind }) => kind === "potion");
	const [potion] = potions;
	const isWounded = hero.hitPoints < hero.maxHitPoints;
	/** The Turn that the potion was added to. */
	const [drinksOn, setDrinksOn] = useState<number>();
	const isDrinking = drinksOn === turn && isWounded && !!potion;
	const isBusy = isPending || isRolling;

	// A second click on any of these buttons would play the Turn after the one meant, even
	// before this one is shown: the dialog of the flight stays there while it fades.
	function play(move: Pick<RoundRequest, "action" | "spell">) {
		if (isBusy || isJustPlayed()) return;
		onPlay({ ...move, potion: isDrinking ? potion.id : undefined });
	}

	return (
		<section className="flex flex-col gap-5">
			<div className="flex flex-col gap-1">
				<h3 className="text-xl font-medium wrap-anywhere">
					Combat : {enemy.name}
				</h3>
				<p className="text-muted-foreground max-w-measure font-serif wrap-anywhere">
					{enemy.description}
				</p>
			</div>
			<div
				ref={board}
				className="max-w-measure flex scroll-my-2 flex-col gap-3"
			>
				<HitPoints
					name="Vous"
					hitPoints={hero.hitPoints}
					maxHitPoints={hero.maxHitPoints}
					className="bg-primary"
				/>
				<HitPoints
					name={enemy.name}
					hitPoints={enemy.hitPoints}
					maxHitPoints={enemy.maxHitPoints}
					className="bg-destructive"
				/>
				<label className="has-disabled:text-muted-foreground flex cursor-pointer gap-3 leading-snug has-disabled:cursor-not-allowed">
					<input
						type="checkbox"
						checked={isDrinking}
						disabled={!isWounded || !potion || isBusy}
						onChange={({ target }) =>
							setDrinksOn(target.checked ? turn : undefined)
						}
						aria-labelledby="potion"
						aria-describedby="potion-note"
						className="accent-primary focus-visible:ring-ring focus-visible:ring-offset-background size-5 shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
					/>
					<span className="min-w-0 wrap-anywhere">
						<span id="potion" className="font-medium">
							Boire d’abord : {potion?.name ?? "une potion"}
						</span>
						<span
							id="potion-note"
							className="text-muted-foreground block text-sm/snug"
						>
							{!potion
								? "Vous n’en avez plus."
								: !isWounded
									? "Vos points de vie sont au maximum."
									: `Rend ${formatDice(HEALING_POTION.healing, HEALING_POTION.healingBonus)} points de vie. Il vous reste ${formatCount(potions.length, "potion", "potions")}.`}
						</span>
					</span>
				</label>
				<div className="flex flex-wrap gap-3">
					{/* One button for both, so that it never loses the focus. */}
					<Button
						ref={mainButton}
						size="lg"
						className="max-w-xs flex-1"
						disabled={isPending}
						focusableWhenDisabled
						onClick={() => {
							if (isRolling) onSettled();
							else play({ action: "attack" });
						}}
						// A key held down would play Round after Round.
						onKeyDown={ignoreHeldEnter}
					>
						{isPending
							? "Un instant…"
							: isRolling
								? "Passer l’animation"
								: "Attaquer"}
					</Button>
					<Flight
						enemy={enemy.name}
						first={round?.first}
						isDrinking={isDrinking}
						isDisabled={isBusy}
						mainButton={mainButton}
						onConfirm={() => play({ action: "flee" })}
					/>
				</div>
				{hero.magic && (
					<SpellButtons
						magic={hero.magic}
						mark={rounds.at(-1)?.mark}
						isWounded={isWounded}
						isDisabled={isBusy}
						onCast={(spell) => play({ action: "cast", spell })}
					/>
				)}
				{alert && (
					<p role="alert" className="text-destructive">
						{alert}
					</p>
				)}
				{round && (
					// Room for almost any Round, or a short one would shorten the page and move
					// the actions under the pointer.
					<div className="min-h-88">
						<div className="bg-card overflow-hidden border px-3 py-2">
							<RoundResult
								key={number}
								round={round}
								number={number}
								enemy={enemy.name}
								isRolling={isRolling}
							/>
						</div>
					</div>
				)}
			</div>
		</section>
	);
}

/** Each casts its spell at once, in place of the attack. */
function SpellButtons({
	magic,
	mark,
	isWounded,
	isDisabled,
	onCast,
}: {
	magic: Magic;
	/** The spell that already works on the enemy, if any. */
	mark: Round["mark"];
	isWounded: boolean;
	isDisabled: boolean;
	onCast: (spell: Magic["spells"][number]) => void;
}) {
	return (
		<section
			aria-labelledby="spells"
			className="flex flex-col gap-2 border-t pt-3"
		>
			<p className="leading-snug">
				<span id="spells" className="font-medium">
					Ou lancer un sort
				</span>
				. <span className="text-muted-foreground">{describeSlots(magic)}</span>
			</p>
			<ul className="flex flex-col gap-3">
				{magic.spells.map((key) => {
					const useless =
						key === mark
							? "L’ennemi est déjà marqué, jusqu’à la fin du combat."
							: isHealing(key) && !isWounded
								? "Vos points de vie sont au maximum."
								: undefined;
					return (
						<li
							key={key}
							className="flex flex-wrap items-center gap-x-3 gap-y-1"
						>
							<Button
								variant="outline"
								disabled={isDisabled || magic.slotsLeft === 0 || !!useless}
								focusableWhenDisabled
								aria-describedby={`${key}-note`}
								onClick={() => onCast(key)}
								onKeyDown={ignoreHeldEnter}
							>
								{SPELLS[key].label}
							</Button>
							<span
								id={`${key}-note`}
								className="text-muted-foreground min-w-0 flex-1 basis-48 text-sm/snug tabular-nums"
							>
								{useless ?? `${describeSpell(key, magic)}.`}
							</span>
						</li>
					);
				})}
			</ul>
		</section>
	);
}

function HitPoints({
	name,
	hitPoints,
	maxHitPoints,
	className,
}: {
	name: string;
	hitPoints: number;
	maxHitPoints: number;
	/** Colour of the bar. */
	className: string;
}) {
	return (
		<div className="flex flex-col gap-1 leading-snug">
			<div className="flex flex-wrap items-baseline justify-between gap-x-4">
				<p className="min-w-0 font-medium wrap-anywhere">{name}</p>
				<p className="tabular-nums">
					{hitPoints} sur {maxHitPoints} points de vie
				</p>
			</div>
			<div aria-hidden className="bg-secondary border-input h-2 border">
				<div
					className={cn("h-full", className)}
					style={{ width: `${(hitPoints / maxHitPoints) * 100}%` }}
				/>
			</div>
		</div>
	);
}

/** The way out of a fight. It cannot be taken back, so it asks first. */
function Flight({
	enemy,
	first,
	isDrinking,
	isDisabled,
	mainButton,
	onConfirm,
}: {
	enemy: string;
	/** Who acts first, once it is known. */
	first?: Round["first"];
	isDrinking: boolean;
	isDisabled: boolean;
	/** Gets the focus once the hero runs: this one is no use any more. */
	mainButton: React.RefObject<HTMLButtonElement | null>;
	onConfirm: () => void;
}) {
	const stay = useRef<HTMLButtonElement>(null);

	return (
		<AlertDialog>
			<AlertDialogTrigger
				render={<Button variant="outline" size="lg" />}
				disabled={isDisabled}
			>
				Fuir
			</AlertDialogTrigger>
			<AlertDialogContent
				initialFocus={stay}
				finalFocus={() => (isDisabled ? (mainButton.current ?? false) : true)}
			>
				<AlertDialogTitle>Fuir le combat ?</AlertDialogTitle>
				<AlertDialogDescription className="wrap-anywhere">
					{isDrinking && "Vous boirez d’abord votre potion. "}
					{explainRisk(enemy, first)} Si vous tombez, le combat est perdu.
				</AlertDialogDescription>
				<div className="flex flex-wrap gap-3">
					<AlertDialogClose
						ref={stay}
						render={<Button variant="outline" size="lg" />}
					>
						Rester
					</AlertDialogClose>
					<AlertDialogClose render={<Button size="lg" />} onClick={onConfirm}>
						Fuir
					</AlertDialogClose>
				</div>
			</AlertDialogContent>
		</AlertDialog>
	);
}

function explainRisk(enemy: string, first?: Round["first"]) {
	switch (first) {
		case "hero":
			return "Vous subirez une attaque en partant.";
		case "enemy":
			return `Vous subirez deux attaques : ${enemy} agit avant vous, puis frappe quand vous partez.`;
		default:
			return `Vous subirez une attaque en partant, et une autre avant si ${enemy} agit en premier.`;
	}
}
