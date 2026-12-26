import { TRPCError } from "@trpc/server";

import type { Character } from "./character";
import { type Dice, rollDice } from "./dice";
import type { Hero } from "./hero";
import {
	CLASS_MAGIC,
	SPELLS,
	type SpellEffect,
	type SpellKey,
} from "./srd-spells";

/** What the hero can cast and how well, or null for a class without magic. */
export function rateMagic(
	{ spentSlots = 0 }: Hero,
	{ class: key, sheet }: Character,
) {
	const magic = CLASS_MAGIC[key];
	if (!magic) return null;
	const { ability, slots, rest, spells } = magic;
	const modifier = sheet.abilities[ability].modifier;
	return {
		ability,
		modifier,
		attackBonus: modifier + sheet.proficiencyBonus,
		/** What the saving throw of an enemy has to reach. */
		difficulty: 8 + modifier + sheet.proficiencyBonus,
		slots,
		slotsLeft: Math.max(0, slots - spentSlots),
		rest,
		spells: [...spells],
	};
}

/**
 * What the hero needs to cast this spell now. Throws BAD_REQUEST when their class never
 * can, and CONFLICT when the state of the hero does not allow it.
 */
export function prepareSpell(hero: Hero, character: Character, key: SpellKey) {
	const magic = rateMagic(hero, character);
	if (!magic?.spells.includes(key)) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "The hero does not know this spell",
		});
	}
	if (magic.slotsLeft === 0) {
		throw new TRPCError({ code: "CONFLICT", message: "No spell slot left" });
	}
	const effect: SpellEffect = SPELLS[key].effect;
	if (effect.kind === "heal" && isUnhurt(hero.hitPoints, character)) {
		throw new TRPCError({
			code: "CONFLICT",
			message: "The hero is not wounded",
		});
	}
	return { ...magic, effect };
}

export function isUnhurt(hitPoints: number, { sheet }: Character) {
	return hitPoints >= sheet.hitPoints;
}

/** Rolls a spell that heals. It gives back no more than the hero lost. */
export function rollHealing(
	dice: Dice,
	{ healing: thrown }: Extract<SpellEffect, { kind: "heal" }>,
	modifier: number,
	missing: number,
) {
	const rolled = rollDice(dice, thrown, modifier);
	const healing = { ...rolled, total: Math.max(0, rolled.total) };
	return { healing, regained: Math.min(missing, healing.total) };
}

export function spendSlot(hero: Hero): Hero {
	return { ...hero, spentSlots: (hero.spentSlots ?? 0) + 1 };
}

/** The hero once a fight is over: some get their slots back. */
export function restAfterFight(hero: Hero, { class: key }: Character): Hero {
	return CLASS_MAGIC[key]?.rest === "fight" ? { ...hero, spentSlots: 0 } : hero;
}

/**
 * The hero once they cast this spell outside a fight. `number` is that of the spell since
 * they last rested, from 1: asking again for the last one changes nothing. Throws before
 * any roll, as `prepareSpell` does, and CONFLICT for another number than the next.
 */
export function castSpell(
	dice: Dice,
	hero: Hero,
	character: Character,
	key: SpellKey,
	number: number,
): Hero {
	const { casts = [], spentSlots = 0 } = hero;
	const last = casts.at(-1);
	if (last?.number === number && last.spell === key && number === spentSlots) {
		return hero;
	}
	if (SPELLS[key].effect.kind !== "heal") {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "This spell is only for a fight",
		});
	}
	const { effect, modifier } = prepareSpell(hero, character, key);
	if (number !== spentSlots + 1) {
		throw new TRPCError({
			code: "CONFLICT",
			message: "This is not the next spell",
		});
	}
	if (effect.kind !== "heal") throw new Error("Not a spell that heals");
	const missing = character.sheet.hitPoints - hero.hitPoints;
	const healed = rollHealing(dice, effect, modifier, missing);
	return {
		...spendSlot(hero),
		hitPoints: hero.hitPoints + healed.regained,
		casts: [...casts, { number, spell: key, ...healed }],
	};
}
