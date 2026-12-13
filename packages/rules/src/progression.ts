export const MAX_LEVEL = 5;
export type Level = 1 | 2 | 3 | 4 | 5;

/** Level-up is by milestone: the Game Master grants it, no XP is tracked. */
export function proficiencyBonus(level: number): number {
	assertLevel(level);
	return level <= 4 ? 2 : 3;
}

export function assertLevel(level: number): asserts level is Level {
	if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) {
		throw new Error(`Level must be 1-${MAX_LEVEL}`);
	}
}

export function milestoneLevelUp(level: number): Level {
	assertLevel(level);
	if (level === MAX_LEVEL) throw new Error("Already at the maximum level");
	return (level + 1) as Level;
}

/** Multiclassing is not permitted: a character has exactly one class. */
export function assertNoMulticlass(classIds: readonly string[]): void {
	if (classIds.length !== 1) throw new Error("Multiclassing is not permitted");
}

/** Ability Score Improvement levels within 1-5 (Fighter also gets one at 6). */
export const ASI_LEVELS: readonly number[] = [4];

export interface SpellcastingProgress {
	cantrips: number;
	/** Number of prepared level 1+ spells. */
	prepared: number;
	/** Spell slots by spell level: index 0 is level 1. */
	slots: readonly number[];
}
export type SpellcasterClassId = "cleric" | "wizard";

/** SRD 5.2.1 Cleric and Wizard feature tables, levels 1-5 (identical here). */
const FULL_CASTER: Record<Level, SpellcastingProgress> = {
	1: { cantrips: 3, prepared: 4, slots: [2] },
	2: { cantrips: 3, prepared: 5, slots: [3] },
	3: { cantrips: 3, prepared: 6, slots: [4, 2] },
	4: { cantrips: 4, prepared: 7, slots: [4, 3] },
	5: { cantrips: 4, prepared: 9, slots: [4, 3, 2] },
};
export const SPELLCASTING: Record<
	SpellcasterClassId,
	Record<Level, SpellcastingProgress>
> = { cleric: FULL_CASTER, wizard: FULL_CASTER };

export function spellcastingAt(
	classId: SpellcasterClassId,
	level: number,
): SpellcastingProgress {
	assertLevel(level);
	return SPELLCASTING[classId][level];
}

/**
 * Class features by level, as French labels only (SRD 5.2.1 FR). Mechanics
 * are deferred to the tickets that apply them.
 */
export const CLASS_FEATURES: Record<
	SpellcasterClassId,
	Record<Level, readonly string[]>
> = {
	cleric: {
		1: ["Sorts", "Ordre divin"],
		2: ["Conduit divin"],
		3: ["Sous-classe de Clerc"],
		4: ["Amélioration de caractéristique"],
		5: ["Calcination de Mort-vivant"],
	},
	wizard: {
		1: ["Sorts", "Savoir rituel", "Restauration magique"],
		2: ["Érudition"],
		3: ["Sous-classe de Magicien"],
		4: ["Amélioration de caractéristique"],
		5: ["Mémorisation de sort"],
	},
};
