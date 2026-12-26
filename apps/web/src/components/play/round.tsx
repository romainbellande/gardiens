import type { Round } from "@gardiens/api/combat";
import { ABILITIES } from "@gardiens/api/srd";
import { SPELLS, type SpellEffect } from "@gardiens/api/srd-spells";
import { cn } from "@gardiens/ui/lib/utils";
import { Fragment } from "react";

import type { Turn } from "@/lib/adventures";
import { formatCount } from "@/lib/format";
import { DiceRollResult } from "./dice-roll";

export type FightState = NonNullable<Turn["fight"]>;
type Attack = Round["attacks"][number];
type Result = NonNullable<Round["result"]>;

const RESULTS: Record<
	Result,
	{ label: string; sentence: string; className?: string }
> = {
	victory: {
		label: "Combat gagné",
		sentence: "vous gagnez le combat",
		className: "text-primary",
	},
	defeat: {
		label: "Combat perdu",
		sentence: "vous perdez le combat",
		className: "text-destructive",
	},
	flight: {
		label: "Vous avez pris la fuite",
		sentence: "vous prenez la fuite",
	},
};

/** Every die of a Round, in the order that things happened. */
export function RoundResult({
	round,
	number,
	enemy,
	isRolling = false,
}: {
	round: Round;
	/** From 1 in each fight. */
	number: number;
	/** Name of the enemy. */
	enemy: string;
	/** Rolls all the dice, and keeps the rest for later. */
	isRolling?: boolean;
}) {
	const { potion, initiative, first, attacks } = round;
	const spellAt = placeSpell(round);
	const spell = (
		<SpellResult round={round} enemy={enemy} isRolling={isRolling} />
	);

	return (
		<div className="flex flex-col gap-1.5 leading-snug">
			<h4 className="font-heading text-lg/snug font-medium">Round {number}</h4>
			{potion && (
				<Step title={`Vous buvez : ${potion.name}`} isHidden={isRolling}>
					<DiceRollResult roll={potion.healing} isRolling={isRolling}>
						{" "}
						{describeRegained(potion)}
					</DiceRollResult>
				</Step>
			)}
			{initiative && (
				<Step
					title={`Initiative : ${first === "hero" ? "vous commencez" : `${enemy} commence`}`}
					isHidden={isRolling}
				>
					<div className="flex flex-wrap gap-x-5 gap-y-1">
						<DiceRollResult roll={initiative.hero} isRolling={isRolling}>
							{" "}
							pour vous
						</DiceRollResult>
						<DiceRollResult roll={initiative.enemy} isRolling={isRolling}>
							{" "}
							pour {enemy}
						</DiceRollResult>
					</div>
					{initiative.hero.total === initiative.enemy.total && (
						<p
							className={cn("text-muted-foreground", isRolling && "invisible")}
						>
							À égalité, c’est à vous de commencer.
						</p>
					)}
				</Step>
			)}
			{attacks.map((attack, index) => (
				<Fragment key={index}>
					{index === spellAt && spell}
					<Step
						title={`${nameAttack(round, index, enemy)} : ${nameHit(attack)}`}
						isHidden={isRolling}
					>
						<DiceRollResult roll={attack.roll} isRolling={isRolling}>
							,{" "}
							<span className="text-muted-foreground">
								classe d’armure : {attack.armourClass}
							</span>
						</DiceRollResult>
						{attack.damage && (
							<DiceRollResult roll={attack.damage} isRolling={isRolling}>
								{" "}
								{attack.damage.total > 1 ? "dégâts" : "dégât"}
							</DiceRollResult>
						)}
						{isSmiteKept(round) && attack.by === "hero" && (
							<p
								className={cn(
									"text-muted-foreground",
									isRolling && "invisible",
								)}
							>
								Le sort n’est pas dépensé.
							</p>
						)}
						{attack.extraDamage && (
							<DiceRollResult roll={attack.extraDamage} isRolling={isRolling}>
								{" "}
								de plus, grâce au sort
							</DiceRollResult>
						)}
					</Step>
				</Fragment>
			))}
			{spellAt === attacks.length && spell}
		</div>
	);
}

/** Where the spell of a Round comes among its attacks: before that of the hero, if any. */
function placeSpell({ first, attacks }: Round) {
	const own = attacks.findIndex(({ by }) => by === "hero");
	if (own >= 0) return own;
	return first === "hero" ? 0 : attacks.length;
}

/** What a spell did by itself. One that is an attack shows among the attacks. */
function SpellResult({
	round: { spell, cast, result },
	enemy,
	isRolling,
}: {
	round: Round;
	enemy: string;
	isRolling: boolean;
}) {
	if (!spell) return null;
	const { label } = SPELLS[spell];
	const effect: SpellEffect = SPELLS[spell].effect;
	if (effect.kind === "attack" || effect.kind === "smite") return null;
	if (!cast) {
		// Whoever falls first has no time to cast.
		return effect.kind === "heal" && result !== "defeat" ? (
			<Step
				title={`${label} : inutile, vous n’êtes plus blessé. Le sort n’est pas dépensé`}
				isHidden={isRolling}
			/>
		) : null;
	}
	const { save, damage, dealt, healed } = cast;
	return (
		<Step
			title={`Vous lancez ${label}${save ? `, ${enemy} ${save.isSaved ? "résiste" : "ne résiste pas"}` : ""}`}
			isHidden={isRolling}
		>
			{save && effect.kind === "save" && (
				<DiceRollResult roll={save.roll} isRolling={isRolling}>
					,{" "}
					<span className="text-muted-foreground">
						pour résister : {save.difficulty} ({ABILITIES[effect.ability]})
					</span>
				</DiceRollResult>
			)}
			{damage && (
				<DiceRollResult roll={damage} isRolling={isRolling}>
					{" "}
					{damage.total > 1 ? "dégâts" : "dégât"}
					{save?.isSaved && `, réduits de moitié : ${dealt}`}
				</DiceRollResult>
			)}
			{healed && (
				<DiceRollResult roll={healed.healing} isRolling={isRolling}>
					{" "}
					{describeRegained(healed)}
				</DiceRollResult>
			)}
		</Step>
	);
}

/** What follows the total of a potion: less than that is given back when it is too much. */
export function describeRegained({
	healing: { total },
	regained,
}: {
	healing: { total: number };
	regained: number;
}) {
	const points = "points de vie";
	return regained < total
		? `${points}, ${regained} ${regained > 1 ? "rendus" : "rendu"}`
		: `${points} rendus`;
}

/** A fight that is over: how it ended, and its Rounds or only the last of them. */
export function FoughtFight({
	fight: { enemy, rounds, result },
	isLastRoundOnly = false,
}: {
	fight: FightState;
	isLastRoundOnly?: boolean;
}) {
	const { label, className } = RESULTS[result as Result];
	const last = rounds.length - 1;
	const isSpared = result === "defeat" && rounds[last]?.hitPoints.hero !== 0;

	return (
		<div className="bg-card max-w-measure flex flex-col gap-4 border p-4">
			<div className="flex flex-col gap-1">
				<h3 className="text-xl font-medium wrap-anywhere">
					Combat : {enemy.name}
				</h3>
				<p className={cn("font-heading text-lg font-medium", className)}>
					{label}
					{isSpared && ", mais vous êtes en vie"}
				</p>
			</div>
			{rounds.map(
				(round, index) =>
					(!isLastRoundOnly || index === last) && (
						<div key={index} className="flex flex-col gap-2 border-t pt-4">
							<RoundResult
								round={round}
								number={index + 1}
								enemy={enemy.name}
							/>
							<p className="wrap-anywhere">
								Points de vie après ce Round : {round.hitPoints.hero} pour vous,{" "}
								{round.hitPoints.enemy} pour {enemy.name}.
							</p>
						</div>
					),
			)}
		</div>
	);
}

/** The last Round in one sentence, to be heard, with the hit points it left. */
export function describeRound(
	{ enemy, rounds }: FightState,
	maxHitPoints: number,
) {
	const round = rounds.at(-1);
	if (!round) return "";
	const { potion, initiative, first, attacks, hitPoints, result } = round;
	const spell = describeCast(round, enemy.name);
	const events = [
		potion &&
			`vous buvez une potion et regagnez ${formatCount(potion.regained, "point de vie", "points de vie")}`,
		initiative &&
			(first === "hero" ? "vous commencez" : `${enemy.name} commence`),
		...attacks
			.map((attack) => describeAttack(attack, enemy.name, round))
			.toSpliced(placeSpell(round), 0, spell),
		result && RESULTS[result].sentence,
		result === "defeat" && hitPoints.hero > 0 && "mais vous êtes en vie",
	].filter(Boolean);
	return `Round ${rounds.length} : ${events.join(", ")} ; points de vie : ${hitPoints.hero} sur ${maxHitPoints} pour vous, ${hitPoints.enemy} sur ${enemy.maxHitPoints} pour ${enemy.name}.`;
}

/** The spell of a Round, to be heard, or nothing if none was cast. */
function describeCast({ spell, cast, result }: Round, enemy: string) {
	if (!spell) return "";
	const { label, effect } = SPELLS[spell];
	if (!cast) {
		return effect.kind === "heal" && result !== "defeat"
			? `vous n’êtes plus blessé et gardez votre sort ${label}`
			: "";
	}
	const spoken = `vous lancez ${label}`;
	const { save, dealt, healed } = cast;
	if (healed) {
		return `${spoken} et regagnez ${formatCount(healed.regained, "point de vie", "points de vie")}`;
	}
	// The others are told with their attack.
	if (dealt === undefined) return effect.kind === "mark" ? spoken : "";
	const harm = formatCount(dealt, "dégât", "dégâts");
	return save?.isSaved
		? `${spoken}, ${enemy} résiste et subit ${harm}`
		: `${spoken} et infligez ${harm}`;
}

function describeAttack(
	{ by, isHit, isCritical, damage, extraDamage }: Attack,
	enemy: string,
	round: Round,
) {
	const isHero = by === "hero";
	const { spell } = round;
	const isMeans = isHero && spell && SPELLS[spell].effect.kind !== "mark";
	const means = isMeans ? ` avec ${SPELLS[spell].label}` : "";
	const kept = isSmiteKept(round) ? ", sans dépenser le sort" : "";
	if (!isHit)
		return isHero
			? `vous ratez votre attaque${means}${kept}`
			: `${enemy} vous rate`;
	const blow = isCritical ? "coup critique, " : "";
	const harm = formatCount(
		(damage?.total ?? 0) + (extraDamage?.total ?? 0),
		"dégât",
		"dégâts",
	);
	return isHero
		? `${blow}vous touchez${means} et infligez ${harm}`
		: `${blow}${enemy} vous touche et vous inflige ${harm}`;
}

/** Whether a smite missed, which leaves it for another time. */
function isSmiteKept({ spell, cast }: Round) {
	return !!spell && !cast && SPELLS[spell].effect.kind === "smite";
}

function nameAttack(
	{ action, spell, first, attacks }: Round,
	index: number,
	enemy: string,
) {
	if (attacks[index]?.by === "hero") {
		if (!spell) return "Vous attaquez";
		const { label, effect } = SPELLS[spell];
		switch (effect.kind) {
			case "attack":
				return `Vous lancez ${label}`;
			case "smite":
				return `Vous attaquez avec ${label}`;
			default:
				return "Vous attaquez";
		}
	}
	// An enemy that acts first has had its own turn before the hero runs.
	const isParting = action === "flee" && index === (first === "hero" ? 0 : 1);
	return isParting
		? `${enemy} attaque pendant votre fuite`
		: `${enemy} attaque`;
}

function nameHit({ roll, armourClass, isHit, isCritical }: Attack) {
	if (isCritical) return "coup critique, dés doublés";
	if (isHit) return "touché";
	return roll.total >= armourClass ? "raté, comme toujours sur un 1" : "raté";
}

function Step({
	title,
	isHidden,
	children,
}: {
	title: string;
	/** Keeps the title for later, and its place. */
	isHidden: boolean;
	children?: React.ReactNode;
}) {
	return (
		<div className="flex flex-col gap-1">
			<p className={cn("font-medium wrap-anywhere", isHidden && "invisible")}>
				{title}
			</p>
			{children}
		</div>
	);
}
