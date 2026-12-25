import type { DIFFICULTIES, OUTCOMES } from "./chapter";

type Difficulty = (typeof DIFFICULTIES)[number];
type Outcome = (typeof OUTCOMES)[number];
/** Where a Choice leads. For a Skill Test: its difficulty, success and failure. */
type Exit = string | [Difficulty, string, string];

/** What an Event is for, in any Lore, and then its Choices or what it ends on. */
type Step = [purpose: string, next: Exit[] | Outcome];

/**
 * Every Event and link of a Chapter, the start first, each Event after those that
 * lead to it. Without the links, the model spends its whole reply looking for a
 * graph that follows the rules.
 *
 * To keep in every frame: few Events with several ways in, because their text has
 * to fit all of them, and Endings that each follow from a single Event. The truth
 * comes out in the "victory" Endings only, after two clues at least.
 */
export type Frame = Record<string, Step>;

/** Two stories that never meet: the first decision picks a side. */
const TWO_ROADS: Frame = {
	"1a": [
		"The hero arrives, for a reason taken from the backstory, and learns what threatens and when. One person from each faction wants their help.",
		["2a", "2b", [10, "2a", "2b"]],
	],
	"2a": [
		"With the first faction, at its own place: who leads it, the task it gives the hero, and what that task will cost someone.",
		["3a", "3b", [10, "3a", "3b"]],
	],
	"2b": [
		"With the other faction, at its own place: who leads it, the task it gives the hero, and what that task will cost someone.",
		["3c", "3d", [10, "3d", "3c"]],
	],
	"3a": [
		"The task leads to a dangerous place. What the hero sees there proves the first faction right. A first clue.",
		["4a", "4b", [15, "4a", "4b"]],
	],
	"3b": [
		"Someone shows the hero what the first faction hides. A first clue.",
		["4a", "4b", [10, "4b", "4a"]],
	],
	"3c": [
		"The task leads to another dangerous place. What the hero sees there proves the other faction right. A first clue.",
		["4c", "4d", [15, "4d", "4c"]],
	],
	"3d": [
		"Someone shows the hero what the other faction hides. A first clue.",
		["4c", "4d", [10, "4c", "4d"]],
	],
	"4a": [
		"Where the conflict is decided, face to face with the villain. A second clue is in sight. The hero can use it, or finish the task.",
		["5a", "5b", [15, "5a", "5b"]],
	],
	"4b": [
		"Alone in front of the danger of the Lore, which is about to take one person whom the reader can care about.",
		["5c", "5c", [15, "5c", "5d"]],
	],
	"4c": [
		"Where the danger of the Lore comes from. A second clue is in sight. The hero can use it, or finish the task.",
		["5e", "5f", [15, "5e", "5f"]],
	],
	"4d": [
		"The villain has the hero brought in, knows what they did, and makes an offer that touches the backstory.",
		["5g", "5g", [15, "5g", "5h"]],
	],
	"5a": [
		"The villain has to face the truth, and the conflict ends there.",
		"victory",
	],
	"5b": ["The task is done, and the first faction wins. Who pays.", "other"],
	"5c": [
		"That person is saved, and the conflict goes on without the hero.",
		"other",
	],
	"5d": ["The danger of the Lore takes the hero.", "death"],
	"5e": ["The truth stops the danger where it was born.", "victory"],
	"5f": ["The task is done, and the other faction wins. Who pays.", "other"],
	"5g": [
		"The hero leaves with what the villain gave, and without something dearer.",
		"other",
	],
	"5h": ["The hero defied the villain, and dies of it.", "death"],
};

/** One long way to the villain, with an early Ending for whoever turns aside. */
const LONG_ROAD: Frame = {
	"1a": [
		"The hero arrives, for a reason taken from the backstory, and learns what threatens and when.",
		["2a", "2b", [10, "2a", "2b"]],
	],
	"2a": [
		"Someone with a goal of their own offers to help, for a price.",
		["3a", "3b", [10, "3b", "3a"]],
	],
	"2b": [
		"A place where strangers are not welcome, and what its people would rather hide.",
		["3a", "3b", [15, "3a", "3b"]],
	],
	"3a": [
		"A dangerous place, and a first clue. Someone offers the hero what they came for, if they stop here.",
		["4a", "4a", "4b"],
	],
	"3b": [
		"Another dangerous place, and the same clue in another form. Someone begs the hero to take them far from here.",
		["4a", "4a", "4c"],
	],
	"4a": [
		"Someone whom the villain has silenced knows more than they say. A second clue.",
		["5a", "5b", [10, "5a", "5b"]],
	],
	"4b": [
		"The hero has what they came for, and stops. What becomes of the others.",
		"other",
	],
	"4c": [
		"The hero is far away, with the one who begged. What they will never know.",
		"other",
	],
	"5a": [
		"The way on demands the special rule of the Lore, and its cost, paid from the backstory.",
		["6a", "6a", "6b"],
	],
	"5b": [
		"The danger of the Lore bars the way.",
		["6a", "6a", [15, "6a", "6c"]],
	],
	"6a": [
		"The threat begins, in front of everyone. A third clue, which goes with the others. The way to the villain is about to close.",
		["7a", "7a", [15, "7a", "7b"]],
	],
	"6b": [
		"The special rule took more than the hero could give. What is left of them.",
		"other",
	],
	"6c": ["The danger of the Lore takes the hero.", "death"],
	"7a": [
		"Face to face with the villain, who has reasons, and tells them.",
		["8a", "8b", [15, "8a", "8c"]],
	],
	"7b": ["The hero comes too late. What the villain has done.", "other"],
	"8a": ["The truth is told, and the conflict ends.", "victory"],
	"8b": ["The hero lets the villain win. What it is like after.", "other"],
	"8c": ["The hero dies, and leaves something behind.", "death"],
};

/** Three places to search, more or less deeply, before one scene for all. */
const GATHERING: Frame = {
	"1a": [
		"The hero arrives, for a reason taken from the backstory, and learns what threatens and when. Three places may hold an answer.",
		["2a", "2b", "2c"],
	],
	"2a": [
		"The first place, and the person who keeps it. A clue, and something hidden further in.",
		["3a", "4a", [10, "3a", "4a"]],
	],
	"2b": [
		"The second place, and the person who keeps it. A clue, and something hidden further in.",
		["3b", "4a", [10, "3b", "4a"]],
	],
	"2c": [
		"The third place, the most dangerous, and who is found there. A clue, and something hidden further in.",
		["3c", "4a", [15, "3c", "4a"]],
	],
	"3a": [
		"What the first place hid: a second clue, and a way to reach the villain alone.",
		["5a", "4a", [15, "5a", "4a"]],
	],
	"3b": [
		"What the second place hid: a second clue, and a way to the faction that is about to act.",
		["5b", "4a", [15, "5b", "4a"]],
	],
	"3c": [
		"What the third place hid: a second clue, and a way to where the danger comes from.",
		["5c", "4a", [15, "5c", "4a"]],
	],
	"4a": [
		"An alarm, a ceremony or a trial brings everyone to one place, both factions included, and the hero is in the crowd. Tell what happens there, and nothing about the road the hero took. Another clue is shown to all.",
		["5a", "5b", "5c"],
	],
	"5a": ["Alone with the villain.", ["6a", "6b", [15, "6a", "6b"]]],
	"5b": [
		"With the faction that is about to do something that cannot be undone.",
		["6c", "6d", [10, "6c", "6d"]],
	],
	"5c": [
		"Where the danger of the Lore comes from, beyond any help.",
		["6e", "6f", [15, "6e", "6g"]],
	],
	"6a": [
		"The villain has to face the truth, and the conflict ends there.",
		"victory",
	],
	"6b": ["The villain wins, with the hero’s consent.", "other"],
	"6c": ["The faction gives up its act. What peace costs everyone.", "other"],
	"6d": ["The act is done. What it saves, and what it destroys.", "other"],
	"6e": ["The truth stops the danger where it was born.", "victory"],
	"6f": [
		"The danger is held back for a time, by a sacrifice of the hero.",
		"other",
	],
	"6g": ["The danger of the Lore takes the hero.", "death"],
};

/** Three short stories behind the first decision. */
const THREE_DOORS: Frame = {
	"1a": [
		"The hero arrives, for a reason taken from the backstory, and learns what threatens and when. Three people each want something from them, and there is only time for one.",
		["2a", "2b", "2c"],
	],
	"2a": [
		"With the first person: someone humble, who saw something and does not know what it means. A first clue.",
		["3a", "4a", [10, "4a", "3a"]],
	],
	"2b": [
		"With the second person: someone who serves the villain and doubts. A first clue.",
		["3b", "4b", [15, "4b", "3b"]],
	],
	"2c": [
		"With the third person: someone who has lost everything and wants to act now. A first clue.",
		["3c", "4c", [10, "4c", "3c"]],
	],
	"3a": [
		"A detour through a dangerous place, which costs the hero something.",
		["4a", "4a", [10, "4a", "4d"]],
	],
	"3b": [
		"The hero is discovered, and someone else is about to pay for it.",
		["4b", "4b", "4e"],
	],
	"3c": [
		"The hero needs the special rule of the Lore, and its cost, paid from the backstory.",
		["4c", "4c", [15, "4c", "4f"]],
	],
	"4a": [
		"The first person faces the one who wronged them. A second clue.",
		["5a", "5b", [15, "5a", "5b"]],
	],
	"4b": [
		"In the villain’s own room, with a key item of the Lore within reach. A second clue.",
		["5c", "5d", [15, "5c", "5d"]],
	],
	"4c": [
		"Where the danger of the Lore comes from. A second clue.",
		["5e", "5f", [15, "5e", "5g"]],
	],
	"4d": ["The dangerous place keeps the hero.", "death"],
	"4e": [
		"The hero gives themselves up in place of the other, and the threat goes on.",
		"other",
	],
	"4f": [
		"The special rule took more than the hero could give. What is left of them.",
		"other",
	],
	"5a": [
		"The first person gets back what was taken, and the conflict ends with it.",
		"victory",
	],
	"5b": ["The first person is safe, and the villain wins.", "other"],
	"5c": ["The key item proves the truth in front of everyone.", "victory"],
	"5d": ["The hero takes the villain’s side, for a reason.", "other"],
	"5e": ["The truth stops the danger where it was born.", "victory"],
	"5f": [
		"The third person does what they wanted. What it saves, and what it destroys.",
		"other",
	],
	"5g": ["The danger of the Lore takes the hero.", "death"],
};

/** Clearly different shapes, so that playing again does not feel the same. */
export const FRAMES = [
	LONG_ROAD,
	TWO_ROADS,
	GATHERING,
	THREE_DOORS,
] as const satisfies Frame[];

/**
 * The "events" of a Chapter as the JSON to fill in. Given the links alone, the
 * model forgets Choices and fields, or changes where they lead.
 *
 * "purpose", "from", "where" and "hint" only help the model, and `readChapter`
 * drops them. Each comes before the text it is for, because the model writes in
 * that order: a Choice written before its destination led somewhere else.
 */
export function showFrame(frame: Frame): string {
	const waysIn = findWaysIn(frame);
	return Object.entries(frame)
		.map(([id, [purpose, next]]) => {
			const isEnding = typeof next === "string";
			const lines = [
				`"id": "${id}"`,
				`"purpose": ${JSON.stringify(purpose)}`,
				`"from": ${JSON.stringify(waysIn.get(id) ?? [])}`,
				`"ending": ${isEnding ? `"${next}"` : null}`,
				`"text": "..."`,
				isEnding
					? `"choices": []`
					: `"choices": [\n${showExits(frame, next)}\n      ]`,
			];
			return `    {\n      ${lines.join(",\n      ")}\n    }`;
		})
		.join(",\n");
}

function showExits(frame: Frame, exits: Exit[]) {
	const targets = exits.map((exit) =>
		typeof exit === "string" ? exit : exit[1],
	);
	return exits
		.map((exit, index) => {
			const target = targets[index] ?? "";
			const twin = targets.indexOf(target);
			const hints = [
				// Otherwise its Event has to cover causes that do not go together.
				twin < index && `the act of Choice ${twin + 1}, done in another way`,
				// Where the model gives the answer to the mystery away.
				frame[target]?.[1] === "victory" &&
					"acts on a clue, without saying what it proves",
			].filter(Boolean);
			const link =
				typeof exit === "string"
					? `"to": "${exit}"`
					: `"test": { "skill": "...", "difficulty": ${exit[0]}, "success": "${exit[1]}", "failure": "${exit[2]}" }`;
			const hint = hints.length > 0 ? `, "hint": "${hints.join("; ")}"` : "";
			return `        { ${link}, "where": "..."${hint}, "text": "..." }`;
		})
		.join(",\n");
}

/** For each Event, every Choice and result that leads to it, in words. */
function findWaysIn(frame: Frame) {
	const waysIn = new Map<string, string[]>();
	const add = (id: string, way: string) =>
		waysIn.set(id, [...(waysIn.get(id) ?? []), way]);
	for (const [id, [, next]] of Object.entries(frame)) {
		if (typeof next === "string") continue;
		for (const [index, exit] of next.entries()) {
			const choice = `${id}, Choice ${index + 1}`;
			if (typeof exit === "string") add(exit, choice);
			else {
				add(exit[1], `${choice} succeeds`);
				add(exit[2], `${choice} fails`);
			}
		}
	}
	return waysIn;
}
