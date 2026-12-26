/** Size and shape of a Chapter. Starting values, to tune by playing. */
export const CHAPTER_LIMITS = {
	events: { min: 12, max: 20 },
	/** For an Event that is neither an Ending nor a fight. */
	choices: { min: 3, max: 6 },
	/** Different Events the Choices of one Event lead to. */
	destinations: { min: 2 },
	/** Events on any path from the start to an Ending, both included. */
	path: { min: 4, max: 8 },
	endings: { min: 2 },
	skillTests: { min: 1 },
	/** Combat Events in the Chapter, and on any path. */
	fights: { min: 1, maxOnPath: 2 },
	items: { min: 3, max: 12 },
	bags: { max: 1 },
	/** Items that one exit brings. */
	loot: { max: 3 },
} as const;

export function isWithin(
	value: number,
	{ min, max }: { min: number; max: number },
) {
	return value >= min && value <= max;
}

export function isOneOf(values: readonly unknown[], value: unknown) {
	return values.includes(value);
}
