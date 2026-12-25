import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { CallTool } from "./dnd-mcp";
import {
	ABILITY_KEYS,
	type Ability,
	type Background,
	type Class,
	SKILL_KEYS,
	type Skill,
	type Species,
} from "./srd";

export type SheetPicks = {
	class: Class;
	species: Species;
	background: Background;
	/** Every ability, the one that matters most to the Player first. */
	ranking: readonly Ability[];
};

/** What a Character is worth in the rules, at level 1. */
export type Sheet = {
	abilities: Record<Ability, { score: number; modifier: number }>;
	hitPoints: number;
	proficiencyBonus: number;
	/** The two skills the background trains. */
	backgroundSkills: Skill[];
};

/** Every method throws SERVICE_UNAVAILABLE when the rules service lets us down. */
export type Rules = {
	/** The same picks always give the same sheet. */
	computeSheet(picks: SheetPicks): Promise<Sheet>;
};

const DOCUMENT = "srd-2024";

/** The game's rules, computed by dnd-mcp. Nothing else reads its responses. */
export function createRules(callTool: CallTool): Rules {
	async function call<T>(
		tool: string,
		args: Record<string, unknown>,
		schema: z.ZodType<T>,
	): Promise<T> {
		try {
			const result = await callTool(tool, { ...args, sources: [DOCUMENT] });
			return schema.parse(parseContent(result));
		} catch (cause) {
			throw new TRPCError({
				code: "SERVICE_UNAVAILABLE",
				message: "The rules service did not give a usable answer",
				cause,
			});
		}
	}

	return {
		computeSheet: async (picks) => {
			const build = await call(
				"generate_character_build",
				{
					preferred_class: nameOf(picks.class),
					preferred_race: nameOf(picks.species),
					preferred_background: nameOf(picks.background),
					focus_level: 1,
					preferred_ability_scores: picks.ranking,
				},
				buildSchema(picks),
			);
			const { atFirstLevel: scores, modifiers } = build.abilityScores;
			return {
				abilities: Object.fromEntries(
					ABILITY_KEYS.map((ability) => [
						ability,
						{ score: scores[ability], modifier: modifiers[ability] },
					]),
				) as Sheet["abilities"],
				hitPoints: build.hitPoints.atLevel,
				proficiencyBonus: build.proficiencyBonus,
				backgroundSkills: build.background.skillProficiencies,
			};
		},
	};
}

/** dnd-mcp looks things up by English name, in any case: "srd-2024_elf" is "elf". */
function nameOf(key: Class | Species | Background) {
	return key.slice(DOCUMENT.length + 1);
}

const resultSchema = z.object({
	isError: z.boolean().optional(),
	content: z.tuple([z.object({ type: z.literal("text"), text: z.string() })]),
});

/** The tools answer with JSON written in a text, or with an error in English. */
function parseContent(result: unknown): unknown {
	const { isError, content } = resultSchema.parse(result);
	const [{ text }] = content;
	if (isError) throw new Error(`dnd-mcp: ${text}`);
	return JSON.parse(text);
}

/** "Sleight of Hand and Stealth" */
const skillListSchema = z
	.string()
	.transform((list) =>
		list.split(" and ").map((name) => name.toLowerCase().replaceAll(" ", "-")),
	)
	.pipe(z.array(z.enum(SKILL_KEYS)).length(2));

/**
 * Checks that the build is the one asked for, because dnd-mcp also accepts names
 * that only match in part.
 *
 * It also reports saving throws, which are wrong for some classes at the commit
 * we use, so they stay out of here.
 */
function buildSchema(picks: SheetPicks) {
	return z.object({
		level: z.literal(1),
		class: z.object({ key: z.literal(picks.class) }),
		race: z.object({ key: z.literal(picks.species) }),
		background: z.object({
			key: z.literal(picks.background),
			skillProficiencies: skillListSchema,
		}),
		abilityScores: z.object({
			atFirstLevel: z.record(z.enum(ABILITY_KEYS), z.int().min(1).max(20)),
			modifiers: z.record(z.enum(ABILITY_KEYS), z.int().min(-5).max(5)),
		}),
		hitPoints: z.object({ atLevel: z.int().positive() }),
		proficiencyBonus: z.int().positive(),
	});
}
