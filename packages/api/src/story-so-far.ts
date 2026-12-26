import type { chapter } from "@gardiens/db/schema/adventure";

import { type Chapter, chapterSchema, findEvent } from "./chapter";
import { type Passage, readTurns, type Turn } from "./passages";

/** A Chapter that ended, as its Player lived it. */
export type PastChapter = {
	/** Secrets included. */
	chapter: Chapter;
	number: number;
	passages: Passage[];
	/** The Ending that the Player reached. */
	ending: Chapter["events"][number];
	/** Null as long as nobody asked for the next Chapter. */
	summary: string | null;
};

/** `turns` can have those of other Chapters too. */
export function readPastChapter(
	{ number, document, summary }: typeof chapter.$inferSelect,
	turns: Turn[],
): PastChapter {
	const chapter = chapterSchema.parse(document);
	const played = turns.filter((turn) => turn.chapter === number);
	return {
		chapter,
		number,
		passages: readTurns(chapter, played).passages,
		ending: findEvent(chapter, played.at(-1)?.nextEvent ?? null),
		summary,
	};
}

/** What a next Chapter follows from. */
export type StorySoFar = {
	/** Of all the earlier Chapters. */
	titles: string[];
	/**
	 * Of the earlier Chapters, in order. One that was continued before Summaries
	 * existed is missing.
	 */
	summaries: { chapter: number; summary: string }[];
	/** The text of the last Ending. */
	ending: string;
	/** Whether an earlier Chapter ended in victory, which settles the conflict of the Lore. */
	isSettled: boolean;
};

/** Null when there is no earlier Chapter. */
export function recallStory(past: PastChapter[]): StorySoFar | null {
	const last = past.at(-1);
	if (!last) return null;
	return {
		titles: past.map(({ chapter: { title } }) => title),
		summaries: past.flatMap(({ number, summary }) =>
			summary === null ? [] : [{ chapter: number, summary }],
		),
		ending: last.ending.text,
		isSettled: past.some(({ ending }) => ending.ending === "victory"),
	};
}
