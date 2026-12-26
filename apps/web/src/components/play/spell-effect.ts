import { ABILITIES } from "@gardiens/api/srd";
import {
	SPELLS,
	type SpellEffect,
	type SpellKey,
} from "@gardiens/api/srd-spells";

import type { Magic } from "@/lib/adventures";
import { formatCount, formatDice, formatModifier } from "@/lib/format";

/** What a spell does in the rules, with the numbers of this hero. */
export function describeSpell(
	key: SpellKey,
	{ attackBonus, difficulty, modifier }: Magic,
) {
	const effect: SpellEffect = SPELLS[key].effect;
	switch (effect.kind) {
		case "attack":
			return `Attaque : ${formatModifier(attackBonus)}. Dégâts : ${formatDice(effect.damage)}`;
		case "save":
			return `Dégâts : ${formatDice(effect.damage)}, ou la moitié si l’ennemi résiste (${ABILITIES[effect.ability]}, ${difficulty} ou plus)`;
		case "sure":
			return `Touche toujours. Dégâts : ${formatDice(effect.damage, effect.damageBonus)}`;
		case "heal":
			return `Rend ${formatDice(effect.healing, modifier)} points de vie`;
		case "mark":
			return `Vous attaquez aussitôt. ${formatDice(effect.damage)} dégâts de plus à chaque coup porté, jusqu’à la fin du combat`;
		case "smite":
			return `Vous attaquez. ${formatDice(effect.damage)} dégâts de plus si vous touchez ; sinon, le sort n’est pas dépensé`;
	}
}

export function isHealing(key: SpellKey) {
	return SPELLS[key].effect.kind === "heal";
}

/** How many spells the hero can still cast, and when they come back. */
export function describeSlots({ slots, slotsLeft, rest }: Magic) {
	const end =
		rest === "fight" ? "la fin du combat" : "le début du prochain chapitre";
	return slotsLeft === 0
		? `Vous n’avez plus de sort à lancer avant ${end}.`
		: `Encore ${formatCount(slotsLeft, "sort", "sorts")} sur ${slots} à lancer avant ${end}.`;
}
