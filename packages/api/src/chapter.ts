import { z } from "zod";

import type { Roll } from "./skill-test";
import { SKILL_KEYS } from "./srd";

export const DIFFICULTIES = [5, 10, 15, 20] as const;
export const OUTCOMES = ["victory", "death", "other"] as const;

const id = z.string().min(1);
const text = z.string().min(1);

const exitSchema = z.object({
	/** Id of the next Event. */
	to: id,
	/**
	 * What happens at once because of the Choice, or of the result of its test, and
	 * brings the hero to the next Event. That one only describes what is true for
	 * everyone who arrives, because several exits can lead to it.
	 */
	consequence: text,
});

/** Plain, or a Skill Test. */
const choiceSchema = z.union([
	exitSchema.extend({ text }),
	z.object({
		text,
		skill: z.enum(SKILL_KEYS),
		difficulty: z.literal(DIFFICULTIES),
		success: exitSchema,
		failure: exitSchema,
	}),
]);

const eventSchema = z.object({
	id,
	text,
	/** What an Ending brings. Null for any other Event. */
	ending: z.enum(OUTCOMES).nullable(),
});

export const draftSchema = z.object({
	title: text,
	/** Id of the first Event. */
	start: id,
	events: z.array(eventSchema.extend({ choices: z.array(choiceSchema) })),
});

/** A Chapter that follows every rule, as the model wrote it. */
export type ChapterDraft = z.infer<typeof draftSchema>;

/**
 * A Chapter as it is stored, secrets included: only the Event a Player has
 * reached may leave the server, without its id and without what its Choices hold
 * beyond their id, text and skill. The consequence that did happen may follow, once
 * the Choice is played.
 */
export const chapterSchema = draftSchema.extend({
	events: z.array(
		eventSchema.extend({
			choices: z.array(z.intersection(z.object({ id }), choiceSchema)),
		}),
	),
});

export type Chapter = z.infer<typeof chapterSchema>;

/**
 * Gives every Choice a random id, and sorts the Choices by it. Models tend to
 * write the best Choice first or the risky one last, and to number Events in the
 * order of the Choices that lead to them.
 */
export function sealChapter(draft: ChapterDraft): Chapter {
	return {
		...draft,
		events: draft.events.map((event) => ({
			...event,
			choices: event.choices
				.map((choice) => ({ ...choice, id: crypto.randomUUID() }))
				.sort((a, b) => (a.id < b.id ? -1 : 1)),
		})),
	};
}

export function findEvent({ events }: Chapter, id: string | null) {
	const event = events.find((candidate) => candidate.id === id);
	if (!event) throw new Error(`The Chapter has no Event "${id}"`);
	return event;
}

/** What a Choice did, and the Event it led to. The roll is that of its test, if any. */
export function followChoice(
	choice: Chapter["events"][number]["choices"][number],
	roll: Roll | null,
) {
	if ("to" in choice) return choice;
	return roll?.isSuccess ? choice.success : choice.failure;
}
