/**
 * Every die is rolled here, server-side. Nothing in this package accepts a
 * die result from a client or from the model; tests may inject `Rng`.
 */
export type Rng = () => number; // uniform in [0, 1)

export const secureRng: Rng = () =>
	(crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32;

export function rollDie(sides: number, rng: Rng = secureRng): number {
	if (!Number.isInteger(sides) || sides < 2) throw new Error("Bad die");
	return Math.floor(rng() * sides) + 1;
}

export interface DiceExpr {
	count: number;
	sides: number;
	bonus?: number;
}

export interface DiceRoll {
	rolls: number[];
	total: number;
}

export function rollDice(expr: DiceExpr, rng: Rng = secureRng): DiceRoll {
	if (!Number.isInteger(expr.count) || expr.count < 0) {
		throw new Error("Bad dice count");
	}
	const rolls = Array.from({ length: expr.count }, () =>
		rollDie(expr.sides, rng),
	);
	return { rolls, total: rolls.reduce((a, b) => a + b, 0) + (expr.bonus ?? 0) };
}

export type RollMode = "normal" | "advantage" | "disadvantage";

export interface D20Roll {
	rolls: number[];
	natural: number;
}

export function rollD20(
	mode: RollMode = "normal",
	rng: Rng = secureRng,
): D20Roll {
	const rolls =
		mode === "normal"
			? [rollDie(20, rng)]
			: [rollDie(20, rng), rollDie(20, rng)];
	const natural =
		mode === "advantage"
			? Math.max(...rolls)
			: mode === "disadvantage"
				? Math.min(...rolls)
				: (rolls[0] ?? 0);
	return { rolls, natural };
}
