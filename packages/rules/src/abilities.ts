export const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;
export type Ability = (typeof ABILITIES)[number];
export type AbilityScores = Record<Ability, number>;

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;
export const POINT_BUY_BUDGET = 27;
const POINT_BUY_COST: Record<number, number> = {
	8: 0,
	9: 1,
	10: 2,
	11: 3,
	12: 4,
	13: 5,
	14: 7,
	15: 9,
};

export function abilityModifier(score: number): number {
	return Math.floor((score - 10) / 2);
}

/** Assigns the standard array; each value must be used exactly once. */
export function fromStandardArray(
	assignment: Record<Ability, number>,
): AbilityScores {
	const used = ABILITIES.map((a) => assignment[a]).sort((a, b) => b - a);
	if (used.join() !== STANDARD_ARRAY.join()) {
		throw new Error("Standard array: each of 15,14,13,12,10,8 exactly once");
	}
	return { ...assignment };
}

export function pointBuyCost(scores: AbilityScores): number {
	let total = 0;
	for (const a of ABILITIES) {
		const cost = POINT_BUY_COST[scores[a]];
		if (cost === undefined) {
			throw new Error(`Point buy: score ${scores[a]} out of range 8-15`);
		}
		total += cost;
	}
	return total;
}

export function fromPointBuy(scores: AbilityScores): AbilityScores {
	if (pointBuyCost(scores) > POINT_BUY_BUDGET) {
		throw new Error(`Point buy: over the ${POINT_BUY_BUDGET} point budget`);
	}
	return { ...scores };
}
