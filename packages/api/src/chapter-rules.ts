import {
	type ChapterDraft,
	DIFFICULTIES,
	draftSchema,
	OUTCOMES,
} from "./chapter";
import { findItemProblems } from "./chapter-item-rules";
import { CHAPTER_LIMITS, isOneOf, isWithin } from "./chapter-limits";
import { explore } from "./chapter-paths";
import {
	exitsOf,
	isSkillTest,
	type LooseChapter,
	type LooseChoice,
	type LooseEvent,
	parseReply,
} from "./chapter-reply";
import type { Character } from "./character";
import type { Hero } from "./hero";
import { SKILL_KEYS } from "./srd";
import type { StoryReply } from "./story-model";

/**
 * The Chapter, or the full list of what is wrong with it, for the model to repair.
 * `hero` is the one it was written for, as they were then.
 */
export function readChapter(
	reply: StoryReply,
	character: Character,
	hero: Hero,
): ChapterDraft | string[] {
	const chapter = parseReply(reply);
	if (Array.isArray(chapter)) return chapter;
	const problems = findProblems(chapter, character, hero);
	return problems.length > 0 ? problems : draftSchema.parse(chapter);
}

function findProblems(
	chapter: LooseChapter,
	character: Character,
	hero: Hero,
): string[] {
	const { title, start, events } = chapter;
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

	const linksOf = (id: string) =>
		targetsOf(byId.get(id)?.choices).filter((target) => byId.has(target));
	problems.push(...findItemProblems(chapter, character, hero, linksOf));

	if (!byId.has(start)) {
		problems.push(`"start" is "${start}", which is not the id of an Event.`);
		return problems;
	}
	const { loops, paths } = explore(start, linksOf);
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
	// A hero without any Item goes on too, and still has a decision to make.
	const free = choices.filter(({ needs }) => !needs);
	if (isWithin(choices.length, limit) && free.length < limit.min) {
		problems.push(
			`${name} has only ${free.length} Choices without "needs". It needs at least ${limit.min}.`,
		);
	}
	const targets = targetsOf(free);
	if (
		free.length >= limit.min &&
		targets.every((target) => byId.has(target)) &&
		targets.length < destinations.min
	) {
		problems.push(
			`All the Choices of ${name} without "needs" lead to the same Event. They need at least ${destinations.min} different ones.`,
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
	if (!text) problems.push("it has no text.");
	if (isSkillTest(choice)) {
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
	}
	for (const { path, exit } of exitsOf(choice)) {
		if (!exit.to) problems.push(`"${path}to" is missing.`);
		else if (!byId.has(exit.to)) {
			problems.push(`"${path}to" is "${exit.to}", which is not an Event.`);
		}
		if (!exit.consequence) problems.push(`"${path}consequence" is missing.`);
	}
	if (success?.to && success.to === failure?.to) {
		problems.push("success and failure lead to the same Event.");
	}
	return problems;
}

/** The ids these Choices lead to, each once. */
function targetsOf(choices: LooseChoice[] = []) {
	const exits = choices.flatMap(exitsOf);
	return [...new Set(exits.map(({ exit }) => exit.to))];
}

function show(path: string[]) {
	return path.map((id) => `"${id}"`).join(" → ");
}
