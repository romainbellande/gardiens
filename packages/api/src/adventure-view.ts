import {
	type Chapter,
	chapterSchema,
	findEvent,
	followChoice,
} from "./chapter";
import { characterSchema } from "./character";
import type { Context } from "./context";
import type { Found } from "./routers/adventure";
import { rollSchema } from "./skill-test";

/** An Adventure outlives its Lore, whose file someone may remove. */
export function describeLore(lores: Context["lores"], slug: string) {
	return { slug, title: lores.get(slug)?.title ?? slug };
}

/** An Adventure as its Player may see it now. */
export function showAdventure(lores: Context["lores"], found: Found) {
	return {
		id: found.id,
		status: found.statusNow,
		lore: describeLore(lores, found.lore),
		character: characterSchema.parse(found.character),
		chapter: showChapter(found),
	};
}

/**
 * The part of a Chapter that may leave the server. Where the Choices lead and the
 * difficulty of the tests still to roll stay behind, and so does the id of the
 * Events, which the model chose and which can tell where in the story they stand.
 */
function showChapter({ chapters: [stored], turns, currentEvent }: Found) {
	if (!stored) return null;
	const chapter = chapterSchema.parse(stored.document);
	const { text, ending, choices } = findEvent(chapter, currentEvent);
	return {
		title: chapter.title,
		/** Number of the Turn to play next, from 1. */
		turn: nextNumber(turns.at(-1)),
		/** What led to the Event, from the first Turn of this Chapter to the last. */
		pastTurns: turns
			.filter((played) => played.chapter === stored.number)
			.map((played) => showTurn(chapter, played)),
		event: {
			text,
			/** What the Ending brings, or null for any other Event. */
			ending,
			choices: choices.map((choice) => ({
				id: choice.id,
				text: choice.text,
				/** The skill it puts to the test, if any. */
				skill: "skill" in choice ? choice.skill : null,
			})),
		},
	};
}

/**
 * A Turn to reread. The Choices the Player did not take stay out of it, and so does
 * what another roll would have brought.
 */
function showTurn(chapter: Chapter, played: Found["turns"][number]) {
	const { text, choices } = findEvent(chapter, played.event);
	const choice = choices.find(({ id }) => id === played.choice);
	if (!choice) throw new Error("The Chapter lacks a Choice that was played");
	const roll = rollSchema.nullable().parse(played.roll);
	return {
		number: played.number,
		/** Text of the Event. */
		event: text,
		/** Text of the Choice. */
		choice: choice.text,
		/** Null for a plain Choice. */
		roll,
		/** What happened then, on the way to the next Event. */
		consequence: followChoice(choice, roll).consequence,
	};
}

export function nextNumber(lastTurn: { number: number } | undefined) {
	return (lastTurn?.number ?? 0) + 1;
}
