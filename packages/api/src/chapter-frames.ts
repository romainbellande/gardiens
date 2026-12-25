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
 * To keep in every frame:
 * - A success never leads where a plain Choice of the same Event leads, or there
 *   would be no reason to take the risk. A failure may: its consequence says what
 *   it cost.
 * - The truth comes out in the "victory" Endings only, and these follow from a
 *   Skill Test only.
 * - No purpose tells how the hero came: several ways can lead to its Event.
 */
export type Frame = Record<string, Step>;

/** The first decision picks a side. Only a success crosses over to the other. */
const TWO_ROADS: Frame = {
	"1a": [
		"The hero arrives, for a reason taken from the backstory, and learns what threatens and when. One person from each faction wants their help.",
		["2a", "2b", [10, "3b", "2b"]],
	],
	"2a": [
		"With the first faction, at its own place: who leads it, the task it gives the hero, and what that task will cost someone.",
		["3a", "3b", [10, "4a", "3a"]],
	],
	"2b": [
		"With the other faction, at its own place: who leads it, the task it gives the hero, and what that task will cost someone.",
		["3c", "3d", [10, "4c", "3c"]],
	],
	"3a": [
		"A dangerous place. What the hero sees there proves the first faction right. A clue.",
		["4a", "4b", [15, "4c", "4b"]],
	],
	"3b": [
		"Someone shows the hero what the first faction hides. A clue.",
		["4a", "4b", [10, "4c", "4a"]],
	],
	"3c": [
		"Another dangerous place. What the hero sees there proves the other faction right. A clue.",
		["4c", "4d", [15, "4b", "4d"]],
	],
	"3d": [
		"Someone shows the hero what the other faction hides. A clue.",
		["4c", "4d", [10, "4a", "4d"]],
	],
	"4a": [
		"Where the conflict is decided, face to face with the villain, who still believes they can win the hero over. A clue is in sight.",
		["5b", "5g", [10, "5a", "5h"]],
	],
	"4b": [
		"Alone in front of the danger of the Lore, which is about to take one person whom the reader can care about.",
		["5i", "5d", [10, "5c", "5d"]],
	],
	"4c": [
		"Where the danger of the Lore comes from. A clue is in sight. What each faction wants done could be done here, now.",
		["5b", "5f", [10, "5e", "5d"]],
	],
	"4d": [
		"The hero is locked up. The villain comes in person, and makes an offer that touches the backstory.",
		["5g", "5f", [15, "5a", "5h"]],
	],
	"5a": [
		"The villain has to face the truth, and the conflict ends there.",
		"victory",
	],
	"5b": ["The first faction gets what it wanted. Who pays.", "other"],
	"5c": [
		"That person is saved, and the conflict goes on without the hero.",
		"other",
	],
	"5d": ["The danger of the Lore takes the hero.", "death"],
	"5e": ["The truth stops the danger where it was born.", "victory"],
	"5f": ["The other faction gets what it wanted. Who pays.", "other"],
	"5g": [
		"The hero leaves with what the villain gave, and without something dearer.",
		"other",
	],
	"5h": ["The hero defied the villain, and dies of it.", "death"],
	"5i": ["That person is lost. What the hero has to live with.", "other"],
};

/** One long way to the villain, which a success shortens, with early Endings. */
const LONG_ROAD: Frame = {
	"1a": [
		"The hero arrives, for a reason taken from the backstory, and learns what threatens and when.",
		["2a", "2b", [10, "3b", "2b"]],
	],
	"2a": [
		"Someone with a goal of their own offers to help, for a price.",
		["3a", "3b", [10, "4a", "3b"]],
	],
	"2b": [
		"A place where strangers are not welcome, and what its people would rather hide.",
		["3a", "3b", [15, "4a", "3a"]],
	],
	"3a": ["A dangerous place, and a clue.", ["4a", "5b", [10, "5a", "4a"]]],
	"3b": [
		"Another dangerous place, and the same clue in another form.",
		["4a", "5b", [10, "5a", "5b"]],
	],
	"4a": [
		"Someone whom the villain has silenced knows more than they say, and begs the hero to take them far from here. Another clue.",
		["5a", "4b", [10, "6a", "5b"]],
	],
	"4b": [
		"The hero is far away, with the one who begged. What they will never know.",
		"other",
	],
	"5a": [
		"The way on demands the special rule of the Lore, and its cost, paid from the backstory. What it takes is there.",
		["6a", "6a", "6b"],
	],
	"5b": [
		"The danger of the Lore bars the way. Someone offers the hero what they came for, if they stop here.",
		["6a", "5c", [15, "7a", "6c"]],
	],
	"5c": [
		"The hero has what they came for, and stops. What becomes of the others.",
		"other",
	],
	"6a": [
		"The threat begins, in front of everyone. A clue that goes with the others. The way to the villain is about to close, and people here need help.",
		["7a", "7b", [15, "8a", "7b"]],
	],
	"6b": [
		"The special rule took more than the hero could give. What is left of them.",
		"other",
	],
	"6c": ["The danger of the Lore takes the hero.", "death"],
	"7a": [
		"Face to face with the villain, who has reasons, and tells them.",
		["8b", "8d", [10, "8a", "8c"]],
	],
	"7b": [
		"The hero saw to something else, and comes too late to the villain. What the villain has done.",
		"other",
	],
	"8a": ["The truth is told, and the conflict ends.", "victory"],
	"8b": ["The hero lets the villain win. What it is like after.", "other"],
	"8c": ["The hero dies, and leaves something behind.", "death"],
	"8d": [
		"The hero and the villain strike a bargain. What each gives up, and who was not asked.",
		"other",
	],
};

/** Three places to search, more or less deeply, before one scene for all. */
const GATHERING: Frame = {
	"1a": [
		"The hero arrives, for a reason taken from the backstory, and learns what threatens and when. Three places may hold an answer.",
		["2a", "2b", "2c"],
	],
	"2a": [
		"The first place, and the person who keeps it. A clue, and something hidden further in.",
		["2b", "4a", [10, "3a", "4a"]],
	],
	"2b": [
		"The second place, and the person who keeps it. A clue, and something hidden further in.",
		["2c", "4a", [10, "3b", "4a"]],
	],
	"2c": [
		"The third place, the most dangerous, and who is found there. A clue, and something hidden further in.",
		["4a", "4a", [15, "3c", "4a"]],
	],
	"3a": [
		"What the first place hid: another clue, and a way to reach the villain alone.",
		["5a", "4a", [15, "5c", "4a"]],
	],
	"3b": [
		"What the second place hid: another clue, and a way to the faction that is about to act.",
		["5b", "4a", [15, "5a", "4a"]],
	],
	"3c": [
		"What the third place hid: another clue, and a way to where the danger comes from.",
		["5c", "4a", [15, "5b", "4a"]],
	],
	"4a": [
		"An alarm, a ceremony or a trial brings everyone to one place, both factions included, and the hero is in the crowd. Another clue is shown to all.",
		["5a", "5b", "5c"],
	],
	"5a": ["Alone with the villain.", ["6b", "6c", [10, "6a", "6b"]]],
	"5b": [
		"With the faction that is about to do something that cannot be undone.",
		["6d", "6f", [10, "6c", "6d"]],
	],
	"5c": [
		"Where the danger of the Lore comes from, beyond any help. What a faction wants done could be done here.",
		["6d", "6f", [10, "6e", "6g"]],
	],
	"6a": [
		"The villain has to face the truth, and the conflict ends there.",
		"victory",
	],
	"6b": ["The villain wins, and the hero lives with it.", "other"],
	"6c": [
		"Nobody does what cannot be undone, and nobody knows the truth. What this peace costs everyone.",
		"other",
	],
	"6d": [
		"What could not be undone is done. What it saves, and what it destroys.",
		"other",
	],
	"6e": ["The truth stops the danger where it was born.", "victory"],
	"6f": [
		"The danger is held back for a time, by a sacrifice of the hero.",
		"other",
	],
	"6g": ["The danger of the Lore takes the hero.", "death"],
};

/** Three short stories behind the first decision. A success opens a way between. */
const THREE_DOORS: Frame = {
	"1a": [
		"The hero arrives, for a reason taken from the backstory, and learns what threatens and when. Three people each want something from them, and there is only time for one.",
		["2a", "2b", "2c"],
	],
	"2a": [
		"With the first person: someone humble, who saw something and does not know what it means. A clue.",
		["4a", "3a", [10, "4b", "3a"]],
	],
	"2b": [
		"With the second person: someone who serves the villain and doubts. A clue.",
		["4b", "3b", [15, "4c", "3b"]],
	],
	"2c": [
		"With the third person: someone who has lost everything and wants to act now. A clue.",
		["4c", "3c", [10, "4b", "3c"]],
	],
	"3a": [
		"A dangerous place on the way, which takes something from whoever crosses it.",
		["4a", "4a", [10, "4c", "4d"]],
	],
	"3b": [
		"The villain’s people have found out that someone talks, and an innocent is about to pay for it.",
		["4b", "4b", "5h"],
	],
	"3c": [
		"The way on demands the special rule of the Lore, and its cost, paid from the backstory. What it takes is there.",
		["4c", "4c", [15, "4b", "5i"]],
	],
	"4a": [
		"The first person faces the one who wronged them. Another clue.",
		["5b", "5d", [10, "5a", "5b"]],
	],
	"4b": [
		"In the villain’s own room, with a key item of the Lore within reach. Another clue.",
		["5d", "5h", [10, "5c", "5h"]],
	],
	"4c": [
		"Where the danger of the Lore comes from. Another clue. What the third person wants done could be done here, and so could what the special rule of the Lore allows.",
		["5f", "5i", [10, "5e", "5g"]],
	],
	"4d": ["The dangerous place keeps the hero.", "death"],
	"5a": [
		"The first person gets back what was taken, and the conflict ends with it.",
		"victory",
	],
	"5b": ["The first person is safe, and the villain wins.", "other"],
	"5c": ["The key item proves the truth in front of everyone.", "victory"],
	"5d": ["The hero takes the villain’s side, for a reason.", "other"],
	"5e": ["The truth stops the danger where it was born.", "victory"],
	"5f": [
		"The third person gets what they wanted. What it saves, and what it destroys.",
		"other",
	],
	"5g": ["The danger of the Lore takes the hero.", "death"],
	"5h": [
		"The villain holds the hero, someone else goes free, and the threat goes on.",
		"other",
	],
	"5i": [
		"The special rule took more than the hero could give. What is left of them.",
		"other",
	],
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
 *
 * Nothing goes deeper than the results of a Skill Test. In deeper objects, the
 * model loses count of the braces and can then write blanks until it is cut off.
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
					: `"choices": [\n${next.map((exit) => showExit(frame, exit)).join(",\n")}\n      ]`,
			];
			return `    {\n      ${lines.join(",\n      ")}\n    }`;
		})
		.join(",\n");
}

function showExit(frame: Frame, exit: Exit) {
	if (typeof exit === "string") {
		return `        { "to": "${exit}", "where": "...", "text": "...", "consequence": "..." }`;
	}
	const [difficulty, success, failure] = exit;
	// Where the model gives the answer to the mystery away.
	const hint =
		frame[success]?.[1] === "victory"
			? ` "hint": "acts on a clue. Neither the Choice nor its success says what the clue proves",`
			: "";
	return `        { "skill": "...", "difficulty": ${difficulty},${hint} "text": "...",
          "success": { "to": "${success}", "where": "...", "consequence": "..." },
          "failure": { "to": "${failure}", "where": "...", "consequence": "..." } }`;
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
