import type { HistoryState, RouterHistory } from "@tanstack/react-router";

import {
	type CharacterDraft,
	checkIdentity,
	hasSkills,
} from "./character-draft";
import type { StoryQuestion } from "./characters";

/** What the Player goes through, in order. The story is one step per question. */
export const SECTIONS = [
	"race",
	"class",
	"background",
	"story",
	"skills",
	"identity",
	"sheet",
] as const;

export type Section = (typeof SECTIONS)[number];

export type Step = {
	/** In the address: the section, or the key of the story question. */
	name: string;
	section: Section;
	question?: StoryQuestion;
};

export function listSteps(questions: StoryQuestion[]): Step[] {
	return SECTIONS.flatMap((section): Step[] =>
		section === "story"
			? questions.map((question) => ({ name: question.key, section, question }))
			: [{ name: section, section }],
	);
}

declare module "@tanstack/react-router" {
	interface HistoryState {
		/** On a step of the creation: index, in the history, of the one it began on. */
		creationStart?: number;
	}
}

type EntryState = RouterHistory["location"]["state"];

/** The `state` of every link from one step to another, for `returnToStart`. */
export const keepStart = (state: EntryState): HistoryState => ({
	creationStart: startOf(state),
});

const startOf = ({ creationStart, __TSR_index }: EntryState) =>
	creationStart ?? __TSR_index;

/**
 * Goes back to the first step in the history, for the page that follows the creation
 * to replace it. The steps lead nowhere once the draft is gone, and the browser's
 * Back would have to go through them all.
 */
export async function returnToStart(history: RouterHistory) {
	const { state } = history.location;
	const offset = startOf(state) - state.__TSR_index;
	if (offset === 0) return;
	await new Promise<void>((resolve) => {
		const unsubscribe = history.subscribe(() => {
			unsubscribe();
			resolve();
		});
		history.go(offset);
	});
}

/** Whether the Player has nothing left to do on this step. */
export function isDone({ section, question }: Step, draft: CharacterDraft) {
	switch (section) {
		case "race":
		case "class":
		case "background":
			return draft[section] !== undefined;
		case "story":
			return !!question?.answers.some(
				({ key }) => key === draft.answers?.[question.key],
			);
		case "skills":
			return hasSkills(draft);
		case "identity":
			return Object.keys(checkIdentity(draft)).length === 0;
		case "sheet":
			return false;
	}
}

/**
 * The step after or before this one. A Player who only came to change something,
 * on the step `revised`, goes back to the sheet once the section is over. When the
 * change undid other choices the sheet is out of reach: they go forward to those,
 * or back to what they changed.
 */
export function neighbourOf(
	step: Step,
	steps: Step[],
	offset: 1 | -1,
	draft: CharacterDraft,
	revised?: Step,
): Step | undefined {
	const neighbour = steps[steps.indexOf(step) + offset];
	if (!revised || neighbour?.section === step.section) return neighbour;

	const unfinished = steps.filter((other) => !isDone(other, draft));
	if (offset === 1) return unfinished.find((other) => other !== step);
	if (unfinished[0]?.section === "sheet") return unfinished[0];
	return steps.indexOf(revised) < steps.indexOf(step) ? revised : neighbour;
}
