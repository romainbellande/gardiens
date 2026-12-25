import { z } from "zod";

import { ABILITY_KEYS, BACKGROUND_KEYS, CLASS_KEYS, SKILL_KEYS } from "./srd";

export const NAME_MAX_LENGTH = 60;
export const BACKSTORY_MAX_LENGTH = 4000;

/** What a Character is worth in the rules, at level 1. */
const sheetSchema = z.object({
	abilities: z.record(
		z.enum(ABILITY_KEYS),
		z.object({ score: z.int(), modifier: z.int() }),
	),
	hitPoints: z.int(),
	proficiencyBonus: z.int(),
	/** Every skill the Character is proficient in: from the background and from the class. */
	skills: z.array(z.enum(SKILL_KEYS)),
});

export type Sheet = z.infer<typeof sheetSchema>;

/** A Character as its Player sees it. It is saved whole and never changes. */
export const characterSchema = z.object({
	id: z.string(),
	/** Slug of the Lore. */
	lore: z.string(),
	/** Name of the race within the Lore. */
	race: z.string(),
	class: z.enum(CLASS_KEYS),
	background: z.enum(BACKGROUND_KEYS),
	name: z.string(),
	backstory: z.string(),
	sheet: sheetSchema,
});

export type Character = z.infer<typeof characterSchema>;
