import { z } from "zod";

import { FIGHT_RESULTS } from "./chapter";
import type { Character } from "./character";
import { type Dice, type DiceRoll, diceRollSchema, rollDice } from "./dice";
import { drinkPotion, type Hero, healingSchema, rate } from "./hero";
import { CREATURES, type Creature, type CreatureKey } from "./srd-gear";

/** What the hero can do on their turn. */
const ROUND_ACTIONS = ["attack", "flee"] as const;

/** What a Player asks for. */
export const roundRequestSchema = z.object({
	action: z.enum(ROUND_ACTIONS),
	/** Id of a potion that the hero carries, to drink first. */
	potion: z.string().optional(),
});

export type RoundRequest = z.infer<typeof roundRequestSchema>;

const sideSchema = z.enum(["hero", "enemy"]);

type Side = z.infer<typeof sideSchema>;

const attackSchema = z.object({
	by: sideSchema,
	roll: diceRollSchema,
	/** What the total had to reach. */
	armourClass: z.int(),
	/** A 20 on the die always hits, and a 1 never does. */
	isHit: z.boolean(),
	/** A 20: the damage has twice the dice. */
	isCritical: z.boolean(),
	/** Null for a miss. */
	damage: diceRollSchema.nullable(),
});

/**
 * One exchange of a fight, as it is stored and as its Player sees it. What the next
 * one needs is here too: who acts first, and the hit points of the enemy.
 */
export const roundSchema = z.object({
	action: z.enum(ROUND_ACTIONS),
	/** Drunk before anything else, if any. */
	potion: healingSchema.extend({ id: z.string(), name: z.string() }).nullable(),
	/** Only in the first Round of a fight. */
	initiative: z
		.object({ hero: diceRollSchema, enemy: diceRollSchema })
		.nullable(),
	/** Who acts first, for the whole fight. */
	first: sideSchema,
	/** In the order they were made. */
	attacks: z.array(attackSchema),
	/** After the Round. A hero who was knocked out has 1 again. */
	hitPoints: z.object({ hero: z.int(), enemy: z.int() }),
	/** How the fight ended, or null when it goes on. */
	result: z.enum(FIGHT_RESULTS).nullable(),
});

export type Round = z.infer<typeof roundSchema>;

/** Whether this Round is what was asked for, and not another one. */
export function isSameRound({ action, potion }: Round, request: RoundRequest) {
	return action === request.action && potion?.id === request.potion;
}

/** The last Round of the fight that goes on, or null when none does. */
export function findOngoingRound(
	lastTurn: { round: unknown } | undefined,
): Round | null {
	const round = roundSchema.nullable().parse(lastTurn?.round ?? null);
	return round?.result === null ? round : null;
}

const D20 = { count: 1, sides: 20 };

type Fight = {
	hero: Hero;
	character: Character;
	creature: CreatureKey;
	/** Null when the fight starts. */
	lastRound: Round | null;
	/** Whether the hero dies of a defeat. Otherwise they go on with 1 hit point. */
	isDefeatDeadly: boolean;
};

/**
 * Plays a Round, and gives the hero it leaves. Throws before any roll when the hero
 * cannot drink the potion.
 */
export function playRound(
	dice: Dice,
	{ hero: before, character, creature, lastRound, isDefeatDeadly }: Fight,
	{ action, potion: potionId }: RoundRequest,
): { hero: Hero; round: Round } {
	const drunk =
		potionId === undefined
			? null
			: drinkPotion(dice, before, character, potionId);
	const hero = drunk?.hero ?? before;
	const sides = { hero: rate(hero, character), enemy: CREATURES[creature] };

	const { initiative, first } = lastRound
		? { initiative: null, first: lastRound.first }
		: rollInitiative(dice, character, sides.enemy);
	const order: Side[] =
		first === "hero" ? ["hero", "enemy"] : ["enemy", "hero"];
	const hitPoints = {
		hero: hero.hitPoints,
		enemy: lastRound?.hitPoints.enemy ?? sides.enemy.hitPoints,
	};
	const attacks: Round["attacks"] = [];
	const strike = (by: Side) => {
		const target = by === "hero" ? "enemy" : "hero";
		const attack = rollAttack(dice, sides[by], sides[target].armourClass);
		attacks.push({ by, ...attack });
		hitPoints[target] = Math.max(
			0,
			hitPoints[target] - (attack.damage?.total ?? 0),
		);
	};

	let result: Round["result"] = null;
	for (const side of order) {
		const isFleeing = side === "hero" && action === "flee";
		// Whoever turns their back takes an attack.
		strike(isFleeing ? "enemy" : side);
		if (hitPoints.hero === 0) result = "defeat";
		else if (hitPoints.enemy === 0) result = "victory";
		else if (isFleeing) result = "flight";
		if (result) break;
	}
	if (result === "defeat" && !isDefeatDeadly) hitPoints.hero = 1;

	return {
		hero: { ...hero, hitPoints: hitPoints.hero },
		round: {
			action,
			potion: drunk?.potion ?? null,
			initiative,
			first,
			attacks,
			hitPoints,
			result,
		},
	};
}

/** The hero wins a tie. */
function rollInitiative(
	dice: Dice,
	{ sheet }: Character,
	enemy: Creature,
): { initiative: Round["initiative"]; first: Side } {
	const initiative = {
		hero: rollDice(dice, D20, sheet.abilities.dexterity.modifier),
		enemy: rollDice(dice, D20, enemy.initiativeBonus),
	};
	const { hero, enemy: other } = initiative;
	return { initiative, first: hero.total >= other.total ? "hero" : "enemy" };
}

function rollAttack(
	dice: Dice,
	{
		attackBonus,
		damage: { count, sides },
		damageBonus,
	}: Pick<Creature, "attackBonus" | "damage" | "damageBonus">,
	armourClass: number,
) {
	const roll = rollDice(dice, D20, attackBonus);
	const [die] = roll.values;
	const isCritical = die === 20;
	const isHit = isCritical || (die !== 1 && roll.total >= armourClass);
	const rollDamage = (): DiceRoll => {
		const thrown = { count: isCritical ? count * 2 : count, sides };
		const damage = rollDice(dice, thrown, damageBonus);
		return { ...damage, total: Math.max(0, damage.total) };
	};
	return {
		roll,
		armourClass,
		isHit,
		isCritical,
		damage: isHit ? rollDamage() : null,
	};
}
