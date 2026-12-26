import { z } from "zod";

import {
	type ChapterDraft,
	DIFFICULTIES,
	draftSchema,
	OUTCOMES,
} from "./chapter";
import { explore } from "./chapter-paths";
import { SKILL_KEYS } from "./srd";
import type { StoryReply } from "./story-model";
import { cleanText } from "./text";

/** Size and shape of a Chapter. Starting values, to tune by playing. */
export const CHAPTER_LIMITS = {
	events: { min: 12, max: 20 },
	/** For an Event that is not an Ending. */
	choices: { min: 3, max: 6 },
	/** Different Events the Choices of one Event lead to. */
	destinations: { min: 2 },
	/** Events on any path from the start to an Ending, both included. */
	path: { min: 4, max: 8 },
	endings: { min: 2 },
	skillTests: { min: 1 },
} as const;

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

const looseExit = z.object({ to: looseId, consequence: looseText });

/**
 * The outline of a Chapter, whatever its mistakes, so that all of them can be
 * listed at once. Fields nobody asked for are dropped.
 */
const looseSchema = z.object({
	title: looseText,
	start: looseId,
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

type LooseChapter = z.infer<typeof looseSchema>;
type LooseEvent = LooseChapter["events"][number];
type LooseChoice = LooseEvent["choices"][number];
type LooseExit = z.infer<typeof looseExit>;

/** The Chapter, or the full list of what is wrong with it, for the model to repair. */
export function readChapter(reply: StoryReply): ChapterDraft | string[] {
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
	if (!loose.success) {
		return loose.error.issues.map(
			({ path, message }) =>
				`The JSON has not the expected shape at "${path.join(".")}": ${message}`,
		);
	}
	const problems = findProblems(loose.data);
	return problems.length > 0 ? problems : draftSchema.parse(loose.data);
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

function findProblems({ title, start, events }: LooseChapter): string[] {
	const { path, ...limits } = CHAPTER_LIMITS;
	const problems: string[] = [];
	const byId = new Map<string, LooseEvent>();

	if (!title) problems.push("The Chapter has no title.");
	if (!isWithin(events.length, limits.events)) {
		problems.push(
			`The Chapter has ${events.length} Events. It needs ${limits.events.min} to ${limits.events.max}.`,
		);
	}
	for (const [index, event] of events.entries()) {
		if (!event.id)
			problems.push(`The Event at position ${index + 1} has no id.`);
		else if (byId.has(event.id)) {
			problems.push(`Several Events have the id "${event.id}".`);
		} else byId.set(event.id, event);
	}
	for (const [index, event] of events.entries()) {
		const name = event.id
			? `Event "${event.id}"`
			: `The Event at position ${index + 1}`;
		problems.push(...findEventProblems(event, name, byId));
	}

	const endings = events.filter(({ ending }) => ending);
	if (endings.length < limits.endings.min) {
		problems.push(
			`The Chapter has ${endings.length} Endings. It needs at least ${limits.endings.min}.`,
		);
	}
	const tests = events.flatMap(({ choices }) => choices.filter(isSkillTest));
	if (tests.length < limits.skillTests.min) {
		problems.push(
			`The Chapter has ${tests.length} Skill Tests. It needs at least ${limits.skillTests.min}.`,
		);
	}

	if (!byId.has(start)) {
		problems.push(`"start" is "${start}", which is not the id of an Event.`);
		return problems;
	}
	const { loops, paths } = explore(start, (id) =>
		targetsOf(byId.get(id)).filter((target) => byId.has(target)),
	);
	for (const loop of loops) {
		problems.push(`The story goes round in a loop: ${show(loop)}.`);
	}
	for (const [id, event] of byId) {
		const reached = paths.get(id);
		if (!reached) {
			problems.push(`Nothing leads from the start to Event "${id}".`);
			continue;
		}
		if (!event.ending) continue;
		const { shortest, longest } = reached;
		if (shortest.length < path.min) {
			problems.push(
				`A path to the Ending "${id}" has only ${shortest.length} Events. It needs at least ${path.min}: ${show(shortest)}.`,
			);
		}
		if (longest.length > path.max) {
			problems.push(
				`A path to the Ending "${id}" has ${longest.length} Events. It can have at most ${path.max}: ${show(longest)}.`,
			);
		}
	}
	return problems;
}

function findEventProblems(
	event: LooseEvent,
	name: string,
	byId: ReadonlyMap<string, LooseEvent>,
): string[] {
	const { choices: limit, destinations } = CHAPTER_LIMITS;
	const { text, ending, choices } = event;
	const problems: string[] = [];

	if (!text) problems.push(`${name} has no text.`);
	if (ending) {
		if (!isOneOf(OUTCOMES, ending)) {
			problems.push(
				`${name} has an unknown ending, ${JSON.stringify(ending)}. Use one of: ${OUTCOMES.join(", ")}.`,
			);
		}
		if (choices.length > 0) {
			problems.push(`${name} is an Ending, so it cannot have Choices.`);
		}
	} else if (!isWithin(choices.length, limit)) {
		problems.push(
			`${name} has ${choices.length} Choices. It needs ${limit.min} to ${limit.max}, or to be an Ending.`,
		);
	}
	for (const [index, choice] of choices.entries()) {
		for (const problem of findChoiceProblems(choice, byId)) {
			problems.push(`${name}, Choice ${index + 1}: ${problem}`);
		}
	}
	const targets = targetsOf(event);
	if (
		choices.length >= limit.min &&
		targets.every((target) => byId.has(target)) &&
		targets.length < destinations.min
	) {
		problems.push(
			`All the Choices of ${name} lead to the same Event. They need at least ${destinations.min} different ones.`,
		);
	}
	return problems;
}

function findChoiceProblems(
	choice: LooseChoice,
	byId: ReadonlyMap<string, LooseEvent>,
): string[] {
	const { text, to, skill, difficulty, success, failure } = choice;
	const problems: string[] = [];
	const checkExit = (exit: LooseExit | null | undefined, path = "") => {
		if (!exit?.to) problems.push(`"${path}to" is missing.`);
		else if (!byId.has(exit.to)) {
			problems.push(`"${path}to" is "${exit.to}", which is not an Event.`);
		}
		if (!exit?.consequence) {
			problems.push(`"${path}consequence" is missing.`);
		}
	};

	if (!text) problems.push("it has no text.");
	if (!isSkillTest(choice)) {
		checkExit(choice);
		return problems;
	}
	if (to) {
		problems.push(
			'it has both its own "to" and those of a Skill Test. Keep one kind.',
		);
	}
	if (!isOneOf(SKILL_KEYS, skill)) {
		problems.push(
			`${JSON.stringify(skill)} is not a skill. Use one of: ${SKILL_KEYS.join(", ")}.`,
		);
	}
	if (!isOneOf(DIFFICULTIES, difficulty)) {
		problems.push(
			`the difficulty is ${JSON.stringify(difficulty)}. Use one of: ${DIFFICULTIES.join(", ")}.`,
		);
	}
	checkExit(success, "success.");
	checkExit(failure, "failure.");
	if (success?.to && success.to === failure?.to) {
		problems.push("success and failure lead to the same Event.");
	}
	return problems;
}

/** Any field of a Skill Test makes it one, whatever else is missing. */
function isSkillTest({ skill, difficulty, success, failure }: LooseChoice) {
	return [skill, difficulty, success, failure].some((value) => value != null);
}

/** The ids an Event leads to, each once. */
function targetsOf(event: LooseEvent | undefined) {
	const targets = event?.choices.flatMap((choice) =>
		isSkillTest(choice)
			? [choice.success?.to ?? "", choice.failure?.to ?? ""]
			: [choice.to],
	);
	return [...new Set(targets)];
}

function show(path: string[]) {
	return path.map((id) => `"${id}"`).join(" → ");
}

function isWithin(value: number, { min, max }: { min: number; max: number }) {
	return value >= min && value <= max;
}

function isOneOf(values: readonly unknown[], value: unknown) {
	return values.includes(value);
}
