import {
	type ChapterDraft,
	DIFFICULTIES,
	draftSchema,
	findEnemy,
	OUTCOMES,
} from "./chapter";
import { findItemProblems } from "./chapter-item-rules";
import { CHAPTER_LIMITS, isOneOf, isWithin } from "./chapter-limits";
import { explore } from "./chapter-paths";
import {
	exitsOf,
	exitsOfFight,
	isSkillTest,
	type LooseChapter,
	type LooseChoice,
	type LooseEvent,
	type LooseFight,
	parseReply,
	waysOutOf,
} from "./chapter-reply";
import type { Character } from "./character";
import type { Hero } from "./hero";
import type { Lore } from "./lores";
import { SKILL_KEYS } from "./srd";
import type { StoryReply } from "./story-model";

/**
 * The Chapter, or the full list of what is wrong with it, for the model to repair.
 * `hero` is the one it was written for, as they were then. The list is logged too, so it
 * names what is wrong by its field and the ids around it, and never quotes any other
 * value: the model can write its story anywhere.
 */
export function readChapter(
	reply: StoryReply,
	lore: Lore,
	character: Character,
	hero: Hero,
): ChapterDraft | string[] {
	const chapter = parseReply(reply);
	if (Array.isArray(chapter)) return chapter;
	const problems = findProblems(chapter, lore, character, hero);
	return problems.length > 0 ? problems : draftSchema.parse(chapter);
}

function findProblems(
	chapter: LooseChapter,
	{ enemies }: Lore,
	character: Character,
	hero: Hero,
): string[] {
	const { title, start, events } = chapter;
	const { path, fights, ...limits } = CHAPTER_LIMITS;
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
		problems.push(...findEventProblems(event, name, byId, enemies));
	}

	const endings = events.filter(({ ending }) => ending);
	if (endings.length < limits.endings.min) {
		problems.push(
			`The Chapter has ${endings.length} Endings. It needs at least ${limits.endings.min}.`,
		);
	}
	const fightCount = events.filter(({ fight }) => fight).length;
	if (fightCount < fights.min) {
		problems.push(
			`The Chapter has ${fightCount} fights. It needs at least ${fights.min}.`,
		);
	}
	const tests = events.flatMap(({ choices }) => choices.filter(isSkillTest));
	if (tests.length < limits.skillTests.min) {
		problems.push(
			`The Chapter has ${tests.length} Skill Tests. It needs at least ${limits.skillTests.min}.`,
		);
	}

	const linksOf = (id: string) => {
		const event = byId.get(id);
		const targets = event ? waysOutOf(event).map(({ exit }) => exit.to) : [];
		return [...new Set(targets)].filter((target) => byId.has(target));
	};
	const isFight = (id: string) => !!byId.get(id)?.fight;
	problems.push(...findItemProblems(chapter, character, hero, linksOf));

	if (!byId.has(start)) {
		problems.push(`"start" is "${start}", which is not the id of an Event.`);
		return problems;
	}
	const { loops, paths } = explore(start, linksOf, isFight);
	for (const loop of loops) {
		problems.push(`The story goes round in a loop: ${show(loop)}.`);
	}
	for (const [id, event] of byId) {
		const reached = paths.get(id);
		if (!reached) {
			problems.push(`Nothing leads from the start to Event "${id}".`);
			continue;
		}
		const { shortest, longest, hardest } = reached;
		const metCount = hardest.filter(isFight).length;
		if (event.fight && metCount > fights.maxOnPath) {
			problems.push(
				`A path to the fight "${id}" has ${metCount} fights. It can have at most ${fights.maxOnPath}: ${show(hardest)}.`,
			);
		}
		if (!event.ending) continue;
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
	enemies: Lore["enemies"],
): string[] {
	const { choices: limit, destinations } = CHAPTER_LIMITS;
	const { text, ending, choices, fight } = event;
	const problems: string[] = [];

	if (!text) problems.push(`${name} has no text.`);
	if (ending) {
		if (!isOneOf(OUTCOMES, ending)) {
			problems.push(
				`${name} has an unknown "ending". Use one of: ${OUTCOMES.join(", ")}.`,
			);
		}
		if (choices.length > 0) {
			problems.push(`${name} is an Ending, so it cannot have Choices.`);
		}
		if (fight) {
			problems.push(`${name} is an Ending, so it cannot be a fight.`);
		}
	} else if (fight) {
		if (choices.length > 0) {
			problems.push(`${name} is a fight, so it cannot have Choices.`);
		}
	} else if (!isWithin(choices.length, limit)) {
		problems.push(
			`${name} has ${choices.length} Choices. It needs ${limit.min} to ${limit.max}, or to be a fight or an Ending.`,
		);
	}
	for (const [index, choice] of choices.entries()) {
		for (const problem of findChoiceProblems(choice, byId)) {
			problems.push(`${name}, Choice ${index + 1}: ${problem}`);
		}
	}
	for (const problem of fight ? findFightProblems(fight, byId, enemies) : []) {
		problems.push(`${name}: ${problem}`);
	}
	// A hero without any Item goes on too, and still has a decision to make.
	const free = choices.filter(({ needs }) => !needs);
	if (isWithin(choices.length, limit) && free.length < limit.min) {
		problems.push(
			`${name} has only ${free.length} Choices without "needs". It needs at least ${limit.min}.`,
		);
	}
	const targets = [
		...new Set(free.flatMap(exitsOf).map(({ exit }) => exit.to)),
	];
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
				`its "skill" is unknown. Use one of: ${SKILL_KEYS.join(", ")}.`,
			);
		}
		if (!isOneOf(DIFFICULTIES, difficulty)) {
			problems.push(
				`its "difficulty" is unknown. Use one of: ${DIFFICULTIES.join(", ")}.`,
			);
		}
	}
	problems.push(...findExitProblems(exitsOf(choice), byId));
	if (success?.to && success.to === failure?.to) {
		problems.push("success and failure lead to the same Event.");
	}
	return problems;
}

function findFightProblems(
	fight: LooseFight,
	byId: ReadonlyMap<string, LooseEvent>,
	enemies: Lore["enemies"],
): string[] {
	const { enemy, victory, defeat, flight } = fight;
	const problems: string[] = [];
	if (!findEnemy(enemies, enemy)) {
		problems.push(
			`its "enemy" is not in the Lore. Use one of: ${enemies.map(({ name }) => name).join(", ")}.`,
		);
	}
	problems.push(...findExitProblems(exitsOfFight(fight), byId));
	if (victory?.to && [defeat?.to, flight?.to].includes(victory.to)) {
		problems.push(
			"victory leads to the same Event as defeat or flight. It needs another one.",
		);
	}
	return problems;
}

function findExitProblems(
	exits: ReturnType<typeof exitsOf>,
	byId: ReadonlyMap<string, LooseEvent>,
): string[] {
	return exits.flatMap(({ result, exit: { to, consequence } }) => {
		const path = result ? `${result}.` : "";
		return [
			...(to ? [] : [`"${path}to" is missing.`]),
			...(to && !byId.has(to)
				? [`"${path}to" is "${to}", which is not an Event.`]
				: []),
			...(consequence ? [] : [`"${path}consequence" is missing.`]),
		];
	});
}

function show(path: string[]) {
	return path.map((id) => `"${id}"`).join(" → ");
}
