import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { FIGHT_RESULTS } from "./chapter";
import type { Character } from "./character";
import { type Dice, type DiceRoll, diceRollSchema, rollDice } from "./dice";
import { drinkPotion, type Hero, healingSchema, rate } from "./hero";
import {
	isUnhurt,
	prepareSpell,
	restAfterFight,
	rollHealing,
	spendSlot,
} from "./magic";
import {
	CREATURES,
	type Creature,
	type CreatureKey,
	type Damage,
} from "./srd-gear";
import { SPELL_KEYS, SPELLS } from "./srd-spells";

/** What the hero can do on their turn. */
const ROUND_ACTIONS = ["attack", "cast", "flee"] as const;

/** What a Player asks for. */
export const roundRequestSchema = z
	.object({
		action: z.enum(ROUND_ACTIONS),
		/** What to cast, for that action alone. */
		spell: z.enum(SPELL_KEYS).optional(),
		/** Id of a potion that the hero carries, to drink first. */
		potion: z.string().optional(),
	})
	.refine(
		({ action, spell }) => (action === "cast") === (spell !== undefined),
		"A spell goes with the action to cast, and with no other",
	);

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
	/** What a spell adds to the damage of a hit. */
	extraDamage: diceRollSchema.optional(),
});

/** What a spell did by itself. Those that go with an attack show in the attack. */
const castSchema = z.object({
	/** The saving throw of the enemy, if the spell allows one. */
	save: z
		.object({
			roll: diceRollSchema,
			difficulty: z.int(),
			/** The enemy takes half of the damage, rounded down. */
			isSaved: z.boolean(),
		})
		.optional(),
	damage: diceRollSchema.optional(),
	/** What the enemy took of it. */
	dealt: z.int().optional(),
	healed: healingSchema.optional(),
});

/**
 * One exchange of a fight, as it is stored and as its Player sees it. What the next
 * one needs is here too: who acts first, the hit points of the enemy, and its mark.
 */
export const roundSchema = z.object({
	action: z.enum(ROUND_ACTIONS),
	/** The spell asked for, which the hero may have had no time or need to cast. */
	spell: z.enum(SPELL_KEYS).optional(),
	/** Only if it was cast. */
	cast: castSchema.optional(),
	/** The spell that makes each hit of the hero do more until the fight ends. */
	mark: z.enum(SPELL_KEYS).optional(),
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
export function isSameRound(
	{ action, spell, potion }: Round,
	request: RoundRequest,
) {
	return (
		action === request.action &&
		spell === request.spell &&
		potion?.id === request.potion
	);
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
 * cannot drink the potion or cast the spell.
 */
export function playRound(
	dice: Dice,
	{ hero: before, character, creature, lastRound, isDefeatDeadly }: Fight,
	{ action, spell, potion: potionId }: RoundRequest,
): { hero: Hero; round: Round } {
	const magic = spell && prepareSpell(before, character, spell);
	if (magic?.effect.kind === "mark" && lastRound?.mark) {
		throw new TRPCError({
			code: "CONFLICT",
			message: "The enemy is already marked",
		});
	}
	const drunk =
		potionId === undefined
			? null
			: drinkPotion(dice, before, character, potionId);
	let hero = drunk?.hero ?? before;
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
	const hurt = (target: Side, damage: number) => {
		hitPoints[target] = Math.max(0, hitPoints[target] - damage);
	};
	const strike = (by: Side, attacker: Attacker = sides[by], extra?: Damage) => {
		const target = by === "hero" ? "enemy" : "hero";
		const { armourClass } = sides[target];
		const attack = rollAttack(dice, attacker, armourClass, extra);
		attacks.push({ by, ...attack });
		const { damage, extraDamage } = attack;
		hurt(target, (damage?.total ?? 0) + (extraDamage?.total ?? 0));
		return attack;
	};

	let mark = lastRound?.mark;
	let cast: Round["cast"];
	const act = () => {
		if (!magic) {
			strike("hero", sides.hero, markDamage(mark));
			return;
		}
		const { effect, attackBonus, difficulty, modifier } = magic;
		// The potion was enough: the spell is for another time.
		if (effect.kind === "heal" && isUnhurt(hitPoints.hero, character)) return;
		cast = {};
		switch (effect.kind) {
			case "attack": {
				const { damage } = effect;
				const attacker = { attackBonus, damage, damageBonus: 0 };
				strike("hero", attacker);
				break;
			}
			case "save": {
				const bonus = sides.enemy.saves[effect.ability];
				const roll = rollDice(dice, D20, bonus);
				const isSaved = roll.total >= difficulty;
				const damage = rollDice(dice, effect.damage, 0);
				const dealt = isSaved ? Math.floor(damage.total / 2) : damage.total;
				cast = { save: { roll, difficulty, isSaved }, damage, dealt };
				hurt("enemy", dealt);
				break;
			}
			case "sure": {
				const damage = rollDice(dice, effect.damage, effect.damageBonus);
				cast = { damage, dealt: damage.total };
				hurt("enemy", damage.total);
				break;
			}
			case "heal": {
				const missing = character.sheet.hitPoints - hitPoints.hero;
				const healed = rollHealing(dice, effect, modifier, missing);
				cast = { healed };
				hitPoints.hero += healed.regained;
				break;
			}
			case "mark":
				mark = spell;
				strike("hero", sides.hero, markDamage(mark));
				break;
			case "smite":
				// A miss leaves the spell for another time.
				if (!strike("hero", sides.hero, effect.damage).isHit) cast = undefined;
				break;
		}
		if (cast) hero = spendSlot(hero);
	};

	let result: Round["result"] = null;
	for (const side of order) {
		const isFleeing = side === "hero" && action === "flee";
		// Whoever turns their back takes an attack.
		if (side === "enemy" || isFleeing) strike("enemy");
		else act();
		if (hitPoints.hero === 0) result = "defeat";
		else if (hitPoints.enemy === 0) result = "victory";
		else if (isFleeing) result = "flight";
		if (result) break;
	}
	if (result === "defeat" && !isDefeatDeadly) hitPoints.hero = 1;

	const left = { ...hero, hitPoints: hitPoints.hero };
	return {
		hero: result ? restAfterFight(left, character) : left,
		round: {
			action,
			...(spell && { spell }),
			...(cast && { cast }),
			...(mark && { mark }),
			potion: drunk?.potion ?? null,
			initiative,
			first,
			attacks,
			hitPoints,
			result,
		},
	};
}

/** What a mark adds to a hit. */
function markDamage(mark: Round["mark"]) {
	const effect = mark && SPELLS[mark].effect;
	return effect?.kind === "mark" ? effect.damage : undefined;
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

type Attacker = Pick<Creature, "attackBonus" | "damage" | "damageBonus">;

function rollAttack(
	dice: Dice,
	{ attackBonus, damage, damageBonus }: Attacker,
	armourClass: number,
	/** Dice to add to a hit. */
	extra?: Damage,
) {
	const roll = rollDice(dice, D20, attackBonus);
	const [die] = roll.values;
	const isCritical = die === 20;
	const isHit = isCritical || (die !== 1 && roll.total >= armourClass);
	const rollDamage = ({ count, sides }: Damage, bonus: number): DiceRoll => {
		const thrown = { count: isCritical ? count * 2 : count, sides };
		const rolled = rollDice(dice, thrown, bonus);
		return { ...rolled, total: Math.max(0, rolled.total) };
	};
	return {
		roll,
		armourClass,
		isHit,
		isCritical,
		damage: isHit ? rollDamage(damage, damageBonus) : null,
		...(isHit && extra && { extraDamage: rollDamage(extra, 0) }),
	};
}
