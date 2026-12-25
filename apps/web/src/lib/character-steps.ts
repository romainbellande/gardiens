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
 * The step after or before this one. A Player who only came to change something
 * goes back to the sheet once the section is over.
 */
export function neighbourOf(
	step: Step,
	steps: Step[],
	offset: 1 | -1,
	isRevising: boolean,
): Step | undefined {
	const neighbour = steps[steps.indexOf(step) + offset];
	return isRevising && neighbour?.section !== step.section
		? steps.at(-1)
		: neighbour;
}
