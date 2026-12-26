import { z } from "zod";

import type { StoryReply } from "./story-model";
import { cleanText } from "./text";

/** An id, or "" when there is none. A number is as good as a text. */
const looseId = z
	.union([z.string(), z.number()])
	.transform((value) => String(value).trim())
	.catch("");

/** A text, or "" when there is nothing to read, like the "..." of the prompt. */
const looseText = z
	.string()
	.transform((value) => (/\p{L}/u.test(value) ? typeset(cleanText(value)) : ""))
	.catch("");

const looseIds = z
	.array(looseId)
	.nullish()
	.transform((ids) => ids ?? []);

const looseExit = z.object({
	to: looseId,
	consequence: looseText,
	loot: looseIds,
});

/**
 * The outline of a Chapter, whatever its mistakes, so that all of them can be
 * listed at once. Fields nobody asked for are dropped.
 */
const looseSchema = z.object({
	title: looseText,
	start: looseId,
	items: z
		.array(
			z.object({
				id: looseId,
				kind: z.unknown().optional(),
				key: z.unknown().optional(),
				name: looseText,
				description: looseText,
			}),
		)
		.nullish()
		.transform((items) => items ?? []),
	events: z.array(
		z.object({
			id: looseId,
			text: looseText,
			ending: z
				.unknown()
				.optional()
				.transform((value) => value || null),
			choices: z
				.array(
					looseExit.extend({
						text: looseText,
						needs: looseId.transform((id) => id || null),
						skill: z.unknown().optional(),
						difficulty: z.unknown().optional(),
						success: looseExit.nullish(),
						failure: looseExit.nullish(),
					}),
				)
				.nullish()
				.transform((choices) => choices ?? []),
		}),
	),
});

export type LooseChapter = z.infer<typeof looseSchema>;
export type LooseEvent = LooseChapter["events"][number];
export type LooseChoice = LooseEvent["choices"][number];
export type LooseExit = z.infer<typeof looseExit>;

/** What the model wrote, or why it cannot be read at all. */
export function parseReply(reply: StoryReply): LooseChapter | string[] {
	if (reply.isCutOff) {
		return [
			"The reply reached its maximum length and was cut off. Write a shorter Chapter.",
		];
	}
	let data: unknown;
	try {
		data = JSON.parse(withoutFence(reply.text));
	} catch (error) {
		return [`The reply is not valid JSON: ${(error as Error).message}`];
	}
	const loose = looseSchema.safeParse(data);
	if (loose.success) return loose.data;
	return loose.error.issues.map(
		({ path, message }) =>
			`The JSON has not the expected shape at "${path.join(".")}": ${message}`,
	);
}

/** Some models put their JSON in a Markdown code block. */
function withoutFence(reply: string) {
	return /^\s*```(?:json)?\s*\n([\s\S]*)\n\s*```\s*$/.exec(reply)?.[1] ?? reply;
}

/** The spaces and apostrophes of French, which models only get right at times. */
function typeset(french: string) {
	return french
		.replace(/ (?=[:;?!»])/g, "\u00a0")
		.replace(/« /g, "«\u00a0")
		.replace(/(?<=\p{L})'(?=\p{L})/gu, "’");
}

/** Any field of a Skill Test makes it one, whatever else is missing. */
export function isSkillTest({
	skill,
	difficulty,
	success,
	failure,
}: LooseChoice) {
	return [skill, difficulty, success, failure].some((value) => value != null);
}

const NO_EXIT: LooseExit = { to: "", consequence: "", loot: [] };

/** Every exit of a Choice, with what comes before its fields in the JSON. */
export function exitsOf(
	choice: LooseChoice,
): { path: string; exit: LooseExit }[] {
	if (!isSkillTest(choice)) return [{ path: "", exit: choice }];
	return [
		{ path: "success.", exit: choice.success ?? NO_EXIT },
		{ path: "failure.", exit: choice.failure ?? NO_EXIT },
	];
}
