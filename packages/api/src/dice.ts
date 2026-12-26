import { randomInt } from "node:crypto";
import { z } from "zod";

import type { Damage } from "./srd-gear";

export type Dice = {
	/** A die with this many sides: from 1 to that number. */
	roll: (sides: number) => number;
};

/** Fair dice: every face is as likely, and no roll can be foreseen. */
export const dice: Dice = { roll: (sides) => randomInt(1, sides + 1) };

/** Dice of one kind rolled together, as they are stored and as their Player sees them. */
export const diceRollSchema = z.object({
	sides: z.int(),
	/** What each die shows. */
	values: z.array(z.int()),
	bonus: z.int(),
	/** The dice and the bonus, added up. Never below 0 for damage. */
	total: z.int(),
});

export type DiceRoll = z.infer<typeof diceRollSchema>;

export function rollDice(
	dice: Dice,
	{ count, sides }: Damage,
	bonus: number,
): DiceRoll {
	const values = Array.from({ length: count }, () => dice.roll(sides));
	const total = values.reduce((sum, value) => sum + value, bonus);
	return { sides, values, bonus, total };
}
