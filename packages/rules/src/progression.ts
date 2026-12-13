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
