import type { DIFFICULTIES, OUTCOMES } from "./chapter";

type Difficulty = (typeof DIFFICULTIES)[number];
type Outcome = (typeof OUTCOMES)[number];

/** Where a plain Choice leads, or one result of a Skill Test. */
type Exit = { to: string };

type Choice = Exit | { difficulty: Difficulty; success: Exit; failure: Exit };

/** What an Event is for, in any Lore, and then its Choices or what it ends on. */
type Step = { purpose: string } & ({ choices: Choice[] } | { ending: Outcome });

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
	"1a": {
		purpose:
			"The hero arrives, for a reason taken from the backstory, and learns what threatens and when. One person from each faction wants their help.",
		choices: [
			{ to: "2a" },
			{ to: "2b" },
			{ difficulty: 10, success: { to: "3b" }, failure: { to: "2b" } },
		],
	},
	"2a": {
		purpose:
			"With the first faction, at its own place: who leads it, the task it gives the hero, and what that task will cost someone.",
		choices: [
			{ to: "3a" },
			{ to: "3b" },
			{ difficulty: 10, success: { to: "4a" }, failure: { to: "3a" } },
		],
	},
	"2b": {
		purpose:
			"With the other faction, at its own place: who leads it, the task it gives the hero, and what that task will cost someone.",
		choices: [
			{ to: "3c" },
			{ to: "3d" },
			{ difficulty: 10, success: { to: "4c" }, failure: { to: "3c" } },
		],
	},
	"3a": {
		purpose:
			"A dangerous place. What the hero sees there proves the first faction right. A clue.",
		choices: [
			{ to: "4a" },
			{ to: "4b" },
			{ difficulty: 15, success: { to: "4c" }, failure: { to: "4b" } },
		],
	},
	"3b": {
		purpose: "Someone shows the hero what the first faction hides. A clue.",
		choices: [
			{ to: "4a" },
			{ to: "4b" },
			{ difficulty: 10, success: { to: "4c" }, failure: { to: "4a" } },
		],
	},
	"3c": {
		purpose:
			"Another dangerous place. What the hero sees there proves the other faction right. A clue.",
		choices: [
			{ to: "4c" },
			{ to: "4d" },
			{ difficulty: 15, success: { to: "4b" }, failure: { to: "4d" } },
		],
	},
	"3d": {
		purpose: "Someone shows the hero what the other faction hides. A clue.",
		choices: [
			{ to: "4c" },
			{ to: "4d" },
			{ difficulty: 10, success: { to: "4a" }, failure: { to: "4d" } },
		],
	},
	"4a": {
		purpose:
			"Where the conflict is decided, face to face with the villain, who still believes they can win the hero over. A clue is in sight.",
		choices: [
			{ to: "5b" },
			{ to: "5g" },
			{ difficulty: 10, success: { to: "5a" }, failure: { to: "5h" } },
		],
	},
	"4b": {
		purpose:
			"Alone in front of the danger of the Lore, which is about to take one person whom the reader can care about.",
		choices: [
			{ to: "5i" },
			{ to: "5d" },
			{ difficulty: 10, success: { to: "5c" }, failure: { to: "5d" } },
		],
	},
	"4c": {
		purpose:
			"Where the danger of the Lore comes from. A clue is in sight. What each faction wants done could be done here, now.",
		choices: [
			{ to: "5b" },
			{ to: "5f" },
			{ difficulty: 10, success: { to: "5e" }, failure: { to: "5d" } },
		],
	},
	"4d": {
		purpose:
			"The hero is locked up. The villain comes in person, and makes an offer that touches the backstory.",
		choices: [
			{ to: "5g" },
			{ to: "5f" },
			{ difficulty: 15, success: { to: "5a" }, failure: { to: "5h" } },
		],
	},
	"5a": {
		purpose: "The villain has to face the truth, and the conflict ends there.",
		ending: "victory",
	},
	"5b": {
		purpose: "The first faction gets what it wanted. Who pays.",
		ending: "other",
	},
	"5c": {
		purpose: "That person is saved, and the conflict goes on without the hero.",
		ending: "other",
	},
	"5d": {
		purpose: "The danger of the Lore takes the hero.",
		ending: "death",
	},
	"5e": {
		purpose: "The truth stops the danger where it was born.",
		ending: "victory",
	},
	"5f": {
		purpose: "The other faction gets what it wanted. Who pays.",
		ending: "other",
	},
	"5g": {
		purpose:
			"The hero leaves with what the villain gave, and without something dearer.",
		ending: "other",
	},
	"5h": {
		purpose: "The hero defied the villain, and dies of it.",
		ending: "death",
	},
	"5i": {
		purpose: "That person is lost. What the hero has to live with.",
		ending: "other",
	},
};

/** One long way to the villain, which a success shortens, with early Endings. */
const LONG_ROAD: Frame = {
	"1a": {
		purpose:
			"The hero arrives, for a reason taken from the backstory, and learns what threatens and when.",
		choices: [
			{ to: "2a" },
			{ to: "2b" },
			{ difficulty: 10, success: { to: "3b" }, failure: { to: "2b" } },
		],
	},
	"2a": {
		purpose: "Someone with a goal of their own offers to help, for a price.",
		choices: [
			{ to: "3a" },
			{ to: "3b" },
			{ difficulty: 10, success: { to: "4a" }, failure: { to: "3b" } },
		],
	},
	"2b": {
		purpose:
			"A place where strangers are not welcome, and what its people would rather hide.",
		choices: [
			{ to: "3a" },
			{ to: "3b" },
			{ difficulty: 15, success: { to: "4a" }, failure: { to: "3a" } },
		],
	},
	"3a": {
		purpose: "A dangerous place, and a clue.",
		choices: [
			{ to: "4a" },
			{ to: "5b" },
			{ difficulty: 10, success: { to: "5a" }, failure: { to: "4a" } },
		],
	},
	"3b": {
		purpose: "Another dangerous place, and the same clue in another form.",
		choices: [
			{ to: "4a" },
			{ to: "5b" },
			{ difficulty: 10, success: { to: "5a" }, failure: { to: "5b" } },
		],
	},
	"4a": {
		purpose:
			"Someone whom the villain has silenced knows more than they say, and begs the hero to take them far from here. Another clue.",
		choices: [
			{ to: "5a" },
			{ to: "4b" },
			{ difficulty: 10, success: { to: "6a" }, failure: { to: "5b" } },
		],
	},
	"4b": {
		purpose:
			"The hero is far away, with the one who begged. What they will never know.",
		ending: "other",
	},
	"5a": {
		purpose:
			"The way on demands the special rule of the Lore, and its cost, paid from the backstory. What it takes is there.",
		choices: [{ to: "6a" }, { to: "6a" }, { to: "6b" }],
	},
	"5b": {
		purpose:
			"The danger of the Lore bars the way. Someone offers the hero what they came for, if they stop here.",
		choices: [
			{ to: "6a" },
			{ to: "5c" },
			{ difficulty: 15, success: { to: "7a" }, failure: { to: "6c" } },
		],
	},
	"5c": {
		purpose:
			"The hero has what they came for, and stops. What becomes of the others.",
		ending: "other",
	},
	"6a": {
		purpose:
			"The threat begins, in front of everyone. A clue that goes with the others. The way to the villain is about to close, and people here need help.",
		choices: [
			{ to: "7a" },
			{ to: "7b" },
			{ difficulty: 15, success: { to: "8a" }, failure: { to: "7b" } },
		],
	},
	"6b": {
		purpose:
			"The special rule took more than the hero could give. What is left of them.",
		ending: "other",
	},
	"6c": {
		purpose: "The danger of the Lore takes the hero.",
		ending: "death",
	},
	"7a": {
		purpose: "Face to face with the villain, who has reasons, and tells them.",
		choices: [
			{ to: "8b" },
			{ to: "8d" },
			{ difficulty: 10, success: { to: "8a" }, failure: { to: "8c" } },
		],
	},
	"7b": {
		purpose:
			"The hero saw to something else, and comes too late to the villain. What the villain has done.",
		ending: "other",
	},
	"8a": {
		purpose: "The truth is told, and the conflict ends.",
		ending: "victory",
	},
	"8b": {
		purpose: "The hero lets the villain win. What it is like after.",
		ending: "other",
	},
	"8c": {
		purpose: "The hero dies, and leaves something behind.",
		ending: "death",
	},
	"8d": {
		purpose:
			"The hero and the villain strike a bargain. What each gives up, and who was not asked.",
		ending: "other",
	},
};

/** Three places to search, more or less deeply, before one scene for all. */
const GATHERING: Frame = {
	"1a": {
		purpose:
			"The hero arrives, for a reason taken from the backstory, and learns what threatens and when. Three places may hold an answer.",
		choices: [{ to: "2a" }, { to: "2b" }, { to: "2c" }],
	},
	"2a": {
		purpose:
			"The first place, and the person who keeps it. A clue, and something hidden further in.",
		choices: [
			{ to: "2b" },
			{ to: "4a" },
			{ difficulty: 10, success: { to: "3a" }, failure: { to: "4a" } },
		],
	},
	"2b": {
		purpose:
			"The second place, and the person who keeps it. A clue, and something hidden further in.",
		choices: [
			{ to: "2c" },
			{ to: "4a" },
			{ difficulty: 10, success: { to: "3b" }, failure: { to: "4a" } },
		],
	},
	"2c": {
		purpose:
			"The third place, the most dangerous, and who is found there. A clue, and something hidden further in.",
		choices: [
			{ to: "4a" },
			{ to: "4a" },
			{ difficulty: 15, success: { to: "3c" }, failure: { to: "4a" } },
		],
	},
	"3a": {
		purpose:
			"What the first place hid: another clue, and a way to reach the villain alone.",
		choices: [
			{ to: "5a" },
			{ to: "4a" },
			{ difficulty: 15, success: { to: "5c" }, failure: { to: "4a" } },
		],
	},
	"3b": {
		purpose:
			"What the second place hid: another clue, and a way to the faction that is about to act.",
		choices: [
			{ to: "5b" },
			{ to: "4a" },
			{ difficulty: 15, success: { to: "5a" }, failure: { to: "4a" } },
		],
	},
	"3c": {
		purpose:
			"What the third place hid: another clue, and a way to where the danger comes from.",
		choices: [
			{ to: "5c" },
			{ to: "4a" },
			{ difficulty: 15, success: { to: "5b" }, failure: { to: "4a" } },
		],
	},
	"4a": {
		purpose:
			"An alarm, a ceremony or a trial brings everyone to one place, both factions included, and the hero is in the crowd. Another clue is shown to all.",
		choices: [{ to: "5a" }, { to: "5b" }, { to: "5c" }],
	},
	"5a": {
		purpose: "Alone with the villain.",
		choices: [
			{ to: "6b" },
			{ to: "6c" },
			{ difficulty: 10, success: { to: "6a" }, failure: { to: "6b" } },
		],
	},
	"5b": {
		purpose:
			"With the faction that is about to do something that cannot be undone.",
		choices: [
			{ to: "6d" },
			{ to: "6f" },
			{ difficulty: 10, success: { to: "6c" }, failure: { to: "6d" } },
		],
	},
	"5c": {
		purpose:
			"Where the danger of the Lore comes from, beyond any help. What a faction wants done could be done here.",
		choices: [
			{ to: "6d" },
			{ to: "6f" },
			{ difficulty: 10, success: { to: "6e" }, failure: { to: "6g" } },
		],
	},
	"6a": {
		purpose: "The villain has to face the truth, and the conflict ends there.",
		ending: "victory",
	},
	"6b": {
		purpose: "The villain wins, and the hero lives with it.",
		ending: "other",
	},
	"6c": {
		purpose:
			"Nobody does what cannot be undone, and nobody knows the truth. What this peace costs everyone.",
		ending: "other",
	},
	"6d": {
		purpose:
			"What could not be undone is done. What it saves, and what it destroys.",
		ending: "other",
	},
	"6e": {
		purpose: "The truth stops the danger where it was born.",
		ending: "victory",
	},
	"6f": {
		purpose: "The danger is held back for a time, by a sacrifice of the hero.",
		ending: "other",
	},
	"6g": {
		purpose: "The danger of the Lore takes the hero.",
		ending: "death",
	},
};

/** Three short stories behind the first decision. A success opens a way between. */
const THREE_DOORS: Frame = {
	"1a": {
		purpose:
			"The hero arrives, for a reason taken from the backstory, and learns what threatens and when. Three people each want something from them, and there is only time for one.",
		choices: [{ to: "2a" }, { to: "2b" }, { to: "2c" }],
	},
	"2a": {
		purpose:
			"With the first person: someone humble, who saw something and does not know what it means. A clue.",
		choices: [
			{ to: "4a" },
			{ to: "3a" },
			{ difficulty: 10, success: { to: "4b" }, failure: { to: "3a" } },
		],
	},
	"2b": {
		purpose:
			"With the second person: someone who serves the villain and doubts. A clue.",
		choices: [
			{ to: "4b" },
			{ to: "3b" },
			{ difficulty: 15, success: { to: "4c" }, failure: { to: "3b" } },
		],
	},
	"2c": {
		purpose:
			"With the third person: someone who has lost everything and wants to act now. A clue.",
		choices: [
			{ to: "4c" },
			{ to: "3c" },
			{ difficulty: 10, success: { to: "4b" }, failure: { to: "3c" } },
		],
	},
	"3a": {
		purpose:
			"A dangerous place on the way, which takes something from whoever crosses it.",
		choices: [
			{ to: "4a" },
			{ to: "4a" },
			{ difficulty: 10, success: { to: "4c" }, failure: { to: "4d" } },
		],
	},
	"3b": {
		purpose:
			"The villain’s people have found out that someone talks, and an innocent is about to pay for it.",
		choices: [{ to: "4b" }, { to: "4b" }, { to: "5h" }],
	},
	"3c": {
		purpose:
			"The way on demands the special rule of the Lore, and its cost, paid from the backstory. What it takes is there.",
		choices: [
			{ to: "4c" },
			{ to: "4c" },
			{ difficulty: 15, success: { to: "4b" }, failure: { to: "5i" } },
		],
	},
	"4a": {
		purpose: "The first person faces the one who wronged them. Another clue.",
		choices: [
			{ to: "5b" },
			{ to: "5d" },
			{ difficulty: 10, success: { to: "5a" }, failure: { to: "5b" } },
		],
	},
	"4b": {
		purpose:
			"In the villain’s own room, with a key item of the Lore within reach. Another clue.",
		choices: [
			{ to: "5d" },
			{ to: "5h" },
			{ difficulty: 10, success: { to: "5c" }, failure: { to: "5h" } },
		],
	},
	"4c": {
		purpose:
			"Where the danger of the Lore comes from. Another clue. What the third person wants done could be done here, and so could what the special rule of the Lore allows.",
		choices: [
			{ to: "5f" },
			{ to: "5i" },
			{ difficulty: 10, success: { to: "5e" }, failure: { to: "5g" } },
		],
	},
	"4d": {
		purpose: "The dangerous place keeps the hero.",
		ending: "death",
	},
	"5a": {
		purpose:
			"The first person gets back what was taken, and the conflict ends with it.",
		ending: "victory",
	},
	"5b": {
		purpose: "The first person is safe, and the villain wins.",
		ending: "other",
	},
	"5c": {
		purpose: "The key item proves the truth in front of everyone.",
		ending: "victory",
	},
	"5d": {
		purpose: "The hero takes the villain’s side, for a reason.",
		ending: "other",
	},
	"5e": {
		purpose: "The truth stops the danger where it was born.",
		ending: "victory",
	},
	"5f": {
		purpose:
			"The third person gets what they wanted. What it saves, and what it destroys.",
		ending: "other",
	},
	"5g": {
		purpose: "The danger of the Lore takes the hero.",
		ending: "death",
	},
	"5h": {
		purpose:
			"The villain holds the hero, someone else goes free, and the threat goes on.",
		ending: "other",
	},
	"5i": {
		purpose:
			"The special rule took more than the hero could give. What is left of them.",
		ending: "other",
	},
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
		.map(([id, step]) => {
			const lines = [
				`"id": "${id}"`,
				`"purpose": ${JSON.stringify(step.purpose)}`,
				`"from": ${JSON.stringify(waysIn.get(id) ?? [])}`,
				`"ending": ${"ending" in step ? `"${step.ending}"` : null}`,
				`"text": "..."`,
				"ending" in step
					? `"choices": []`
					: `"choices": [\n${step.choices.map((choice) => showChoice(frame, choice)).join(",\n")}\n      ]`,
			];
			return `    {\n      ${lines.join(",\n      ")}\n    }`;
		})
		.join(",\n");
}

function showChoice(frame: Frame, choice: Choice) {
	if ("to" in choice) {
		return `        { "to": "${choice.to}", "where": "...", "text": "...", "consequence": "..." }`;
	}
	const { difficulty, success, failure } = choice;
	const next = frame[success.to];
	// Where the model gives the answer to the mystery away.
	const hint =
		next && "ending" in next && next.ending === "victory"
			? ` "hint": "acts on a clue. Neither the Choice nor its success says what the clue proves",`
			: "";
	return `        { "skill": "...", "difficulty": ${difficulty},${hint} "text": "...",
          "success": { "to": "${success.to}", "where": "...", "consequence": "..." },
          "failure": { "to": "${failure.to}", "where": "...", "consequence": "..." } }`;
}

/** For each Event, every Choice and result that leads to it, in words. */
function findWaysIn(frame: Frame) {
	const waysIn = new Map<string, string[]>();
	const add = ({ to }: Exit, way: string) =>
		waysIn.set(to, [...(waysIn.get(to) ?? []), way]);
	for (const [id, step] of Object.entries(frame)) {
		if ("ending" in step) continue;
		for (const [index, choice] of step.choices.entries()) {
			const name = `${id}, Choice ${index + 1}`;
			if ("to" in choice) add(choice, name);
			else {
				add(choice.success, `${name} succeeds`);
				add(choice.failure, `${name} fails`);
			}
		}
	}
	return waysIn;
}
