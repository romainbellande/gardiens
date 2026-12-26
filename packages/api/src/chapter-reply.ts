import { z } from "zod";

import { FIGHT_RESULTS } from "./chapter";
import type { StoryReply } from "./story-model";
import { cleanText, typeset } from "./text";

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
				capacity: z.unknown().optional(),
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
			fight: z
				.object({
					enemy: looseText,
					victory: looseExit.nullish(),
					defeat: looseExit.nullish(),
					flight: looseExit.nullish(),
				})
				.nullish()
				.transform((fight) => fight ?? null),
		}),
	),
});

export type LooseChapter = z.infer<typeof looseSchema>;
export type LooseEvent = LooseChapter["events"][number];
export type LooseChoice = LooseEvent["choices"][number];
export type LooseFight = NonNullable<LooseEvent["fight"]>;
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
		// Without the word of the story that it can end with, because this is logged.
		const [reason] = (error as Error).message.split(/ ["']/);
		return [`The reply is not valid JSON: ${reason}`];
	}
	const loose = looseSchema.safeParse(data);
	if (loose.success) return loose.data;
	return loose.error.issues.map(
		({ path, message }) =>
			`The JSON has not the expected shape at "${path.join(".")}": ${message}`,
	);
}

/** Some models put their JSON in a Markdown code block. */
export function withoutFence(reply: string) {
	return /^\s*```(?:json)?\s*\n([\s\S]*)\n\s*```\s*$/.exec(reply)?.[1] ?? reply;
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

/** One way out of a Choice, or of a fight. */
type LooseWay = {
	/** Its key in the JSON. Null for the exit of a plain Choice, which has none. */
	result: string | null;
	exit: LooseExit;
};

export function exitsOf(choice: LooseChoice): LooseWay[] {
	if (!isSkillTest(choice)) return [{ result: null, exit: choice }];
	return [
		{ result: "success", exit: choice.success ?? NO_EXIT },
		{ result: "failure", exit: choice.failure ?? NO_EXIT },
	];
}

export function exitsOfFight(fight: LooseFight): LooseWay[] {
	return FIGHT_RESULTS.map((result) => ({
		result,
		exit: fight[result] ?? NO_EXIT,
	}));
}

/** Every way out of an Event, and what to call it in a problem. */
export function waysOutOf({
	id,
	choices,
	fight,
}: LooseEvent): { name: string; exit: LooseExit }[] {
	return [
		...choices.flatMap((choice, index) =>
			exitsOf(choice).map(({ result, exit }) => ({
				name: `Event "${id}", Choice ${index + 1}${result ? `, ${result}` : ""}`,
				exit,
			})),
		),
		...(fight ? exitsOfFight(fight) : []).map(({ result, exit }) => ({
			name: `Event "${id}", ${result}`,
			exit,
		})),
	];
}
