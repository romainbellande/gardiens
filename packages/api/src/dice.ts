import { randomInt } from "node:crypto";

export type Dice = {
	/** From 1 to 20. */
	rollD20: () => number;
};

/** Fair dice: every face is as likely, and no roll can be foreseen. */
export const dice: Dice = { rollD20: () => randomInt(1, 21) };
