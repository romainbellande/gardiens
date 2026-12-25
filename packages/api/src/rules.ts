import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { Sheet } from "./character";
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
	/** As `skillChoice` allows. */
	classSkills: readonly Skill[];
};

export type SkillChoice = {
	/** How many of the options to pick, no more and no less. */
	count: number;
	/** What the class can teach, without what the background already gives. */
	options: Skill[];
	backgroundSkills: Skill[];
};

/** Every method throws SERVICE_UNAVAILABLE when the rules service lets us down. */
export type Rules = {
	/** The skills left to pick for a class, given a background. */
	skillChoice(
		picks: Pick<SheetPicks, "class" | "background">,
	): Promise<SkillChoice>;
	/**
	 * The same picks always give the same sheet. Throws BAD_REQUEST when the class
	 * skills are not what `skillChoice` allows.
	 */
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

	const skillChoice: Rules["skillChoice"] = async (picks) => {
		const [taught, backgroundSkills] = await Promise.all([
			call(
				"get_class_details",
				{ class_name: nameOf(picks.class) },
				classSchema(picks.class),
			),
			call(
				"get_background_details",
				{ background_name: nameOf(picks.background) },
				backgroundSchema(picks.background),
			),
		]);
		return {
			count: taught.count,
			options: taught.skills.filter(
				(skill) => !backgroundSkills.includes(skill),
			),
			backgroundSkills,
		};
	};

	return {
		skillChoice,
		computeSheet: async (picks) => {
			const { count, options, backgroundSkills } = await skillChoice(picks);
			const classSkills = new Set(picks.classSkills);
			if (
				picks.classSkills.length !== count ||
				classSkills.size !== count ||
				!picks.classSkills.every((skill) => options.includes(skill))
			) {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: `Pick ${count} different skills among: ${options.join(", ")}`,
				});
			}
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
				skills: SKILL_KEYS.filter(
					(skill) => classSkills.has(skill) || backgroundSkills.includes(skill),
				),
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

/**
 * Reads the names of skills. Open5e has some with a space too many, such as
 * "Na ture", so only letters count. An unknown name makes the answer unusable,
 * rather than leave the Player with a shorter list.
 */
const skillNamesSchema = z
	.array(
		z
			.string()
			.transform((name) =>
				SKILL_KEYS.find((key) => lettersOf(key) === lettersOf(name)),
			)
			.pipe(z.enum(SKILL_KEYS)),
	)
	.refine((skills) => new Set(skills).size === skills.length, "Named twice");

function lettersOf(name: string) {
	return name.toLowerCase().replace(/[^a-z]/g, "");
}

/** "Choose 2: History, Insight, or Religion", or "Choose any 3 skills" */
const classSkillsSchema = z
	.string()
	.transform((sentence, ctx) => {
		const any = sentence.match(/^Choose any (\d+) skills$/);
		if (any) return { count: Number(any[1]), skills: [...SKILL_KEYS] };
		const some = sentence.match(/^Choose (\d+): (.+)$/);
		if (some?.[2]) {
			return {
				count: Number(some[1]),
				skills: some[2].split(/,\s*(?:or\s+)?|\s+or\s+/),
			};
		}
		ctx.addIssue(`Not a choice of skills: ${sentence}`);
		return z.NEVER;
	})
	.pipe(z.object({ count: z.int().positive(), skills: skillNamesSchema }))
	.refine(({ count, skills }) => count <= skills.length, "Too few skills");

/** The skills a class can teach, and how many of them. */
function classSchema(key: Class) {
	return z
		.object({
			key: z.literal(key),
			proficiencies: z.object({ skills: classSkillsSchema }),
		})
		.transform(({ proficiencies }) => proficiencies.skills);
}

/** The two skills a background gives: "Sleight of Hand and Stealth". */
function backgroundSchema(key: Background) {
	return z
		.object({
			key: z.literal(key),
			benefits: z.array(z.object({ type: z.string(), desc: z.string() })),
		})
		.transform(({ benefits }) =>
			benefits
				.find(({ type }) => type === "skill_proficiency")
				?.desc.split(" and "),
		)
		.pipe(skillNamesSchema.length(2));
}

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
		background: z.object({ key: z.literal(picks.background) }),
		abilityScores: z.object({
			atFirstLevel: z.record(z.enum(ABILITY_KEYS), z.int().min(1).max(20)),
			modifiers: z.record(z.enum(ABILITY_KEYS), z.int().min(-5).max(5)),
		}),
		hitPoints: z.object({ atLevel: z.int().positive() }),
		proficiencyBonus: z.int().positive(),
	});
}
