import { z } from "zod";

import { DIFFICULTIES } from "./chapter";
import type { Sheet } from "./character";
import type { Dice } from "./dice";
import { SKILL_KEYS, SKILLS, type Skill } from "./srd";

/** A Skill Test that was rolled, as it is stored and as its Player sees it. */
export const rollSchema = z.object({
	skill: z.enum(SKILL_KEYS),
	/** What the die shows, from 1 to 20. */
	die: z.int(),
	abilityModifier: z.int(),
	/** 0 when the Character is not proficient in the skill. */
	proficiencyBonus: z.int(),
	/** The three above, added up. */
	total: z.int(),
	difficulty: z.literal(DIFFICULTIES),
	isSuccess: z.boolean(),
});

export type Roll = z.infer<typeof rollSchema>;

/** Rolls the die once. As in the SRD, a 1 or a 20 decides nothing by itself. */
export function rollSkillTest(
	dice: Dice,
	sheet: Sheet,
	{ skill, difficulty }: { skill: Skill; difficulty: Roll["difficulty"] },
): Roll {
	const die = dice.rollD20();
	const abilityModifier = sheet.abilities[SKILLS[skill].ability].modifier;
	const proficiencyBonus = sheet.skills.includes(skill)
		? sheet.proficiencyBonus
		: 0;
	const total = die + abilityModifier + proficiencyBonus;
	return {
		skill,
		die,
		abilityModifier,
		proficiencyBonus,
		total,
		difficulty,
		isSuccess: total >= difficulty,
	};
}
