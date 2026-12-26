import { z } from "zod";

import { chapterSchema, FIGHT_RESULTS } from "../src/chapter";

const exit = z.object({ to: z.string(), consequence: z.string() });

/** A stored Chapter as the first version of the game wrote it, and nothing newer. */
const mvpChapterSchema = z.object({
	title: z.string(),
	start: z.string(),
	events: z.array(
		z.object({
			id: z.string(),
			text: z.string(),
			ending: z.string().nullable(),
			choices: z.array(
				z.union([
					exit.extend({ id: z.string(), text: z.string() }),
					z.object({
						id: z.string(),
						text: z.string(),
						skill: z.string(),
						difficulty: z.number(),
						success: exit,
						failure: exit,
					}),
				]),
			),
		}),
	),
});

/**
 * The same Chapter, with the same ids, without what that version did not know. A fight
 * becomes three Choices, with its texts and exits.
 */
export function toMvpChapter(document: unknown) {
	const { events, ...chapter } = chapterSchema.parse(document);
	return mvpChapterSchema.parse({
		...chapter,
		events: events.map((event) => ({
			...event,
			choices: event.fight
				? FIGHT_RESULTS.map((result) => ({
						id: `${event.id}-${result}`,
						text: result,
						...event.fight?.[result],
					}))
				: event.choices.filter(({ needs }) => !needs),
		})),
	});
}
