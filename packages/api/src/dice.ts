import { randomInt } from "node:crypto";

export type Dice = {
	/** A die with this many sides: from 1 to that number. */
	roll: (sides: number) => number;
};

/** Fair dice: every face is as likely, and no roll can be foreseen. */
export const dice: Dice = { roll: (sides) => randomInt(1, sides + 1) };
