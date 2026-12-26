import type { Frame } from "./frame";

/**
 * What the last Ending set going, seen from both sides: one gained from it, the other
 * paid for it.
 *
 * No purpose may count on more than the last Ending can be: any one that the hero
 * survived, with the conflict of the Lore still open.
 */
const TWO_SIDES_OF_AN_ENDING: Frame = {
	items: {
		i1: {
			kind: "story",
			purpose:
				"A trace of what the last Ending tells, which shows who is to blame for it. The villain would rather nobody saw it.",
		},
		i2: {
			kind: "story",
			purpose:
				"It belongs to those who live closest to the danger of the Lore. Whoever holds it can go near this danger, and those who guard the way let them pass.",
		},
		i3: { kind: "weapon" },
		i4: { kind: "armour" },
		i5: { kind: "potion" },
		i6: { kind: "potion" },
	},
	events: {
		"1a": {
			purpose:
				"Where the last Ending left the hero, after some rest. What it has changed for the people there. News comes of what threatens now, and when. Two people, whom the last Ending set against each other, both want the hero with them.",
			choices: [
				{ to: "2a" },
				{ to: "2b" },
				{
					difficulty: 10,
					success: { to: "3b" },
					failure: { to: "2b" },
				},
			],
		},
		"2a": {
			purpose:
				"With someone who gained from the last Ending: what they have made of it since, what they ask of the hero, and what they would rather not talk about. A clue.",
			choices: [
				{ to: "3a", loot: ["i3"] },
				{ to: "3b" },
				{
					difficulty: 10,
					success: { to: "4a", loot: ["i5"] },
					failure: { to: "3a" },
				},
			],
		},
		"2b": {
			purpose:
				"With someone who paid for the last Ending: what they have lost, what they hold against the hero or hope from them, and what they are about to do. A clue.",
			choices: [
				{ to: "3a", loot: ["i1"] },
				{ to: "3c", loot: ["i2"] },
				{
					difficulty: 10,
					success: { to: "3b", loot: ["i4"] },
					failure: { to: "3c", loot: ["i5"] },
				},
			],
		},
		"3a": {
			purpose:
				"A place that was safe before the last Ending, and is not any more. A clue. An enemy that this change has brought there bars the way, and the text ends as it attacks.",
			fight: {
				victory: { to: "4a", loot: ["i4"] },
				defeat: { to: "4b" },
				flight: { to: "4c" },
			},
		},
		"3b": {
			purpose:
				"What the villain has done since the last Ending, for the hero to see with their own eyes. A clue, which the people there take for something else.",
			choices: [
				{ to: "4a" },
				{ to: "4c", loot: ["i3"] },
				{
					difficulty: 15,
					success: { to: "5a", loot: ["i1"] },
					failure: { to: "4b" },
				},
			],
		},
		"3c": {
			purpose:
				"The way to where the danger of the Lore comes from, closed since the last Ending. An enemy guards it, and the text ends as it attacks.",
			fight: {
				victory: { to: "4c", loot: ["i3"] },
				defeat: { to: "4b" },
				flight: { to: "4a" },
			},
		},
		"4a": {
			purpose:
				"People have come together to settle what the last Ending left open. Both factions speak, and both turn to the hero. Another clue is shown to all.",
			choices: [
				{ to: "5a" },
				{ to: "5b" },
				{
					difficulty: 10,
					success: { to: "4c", loot: ["i6"] },
					failure: { to: "5b" },
				},
			],
		},
		"4b": {
			purpose:
				"The villain’s people hold the hero, and want to know what they know. One of them has not forgotten the last Ending, and wavers.",
			choices: [
				{ to: "5a" },
				{ to: "6d" },
				{
					difficulty: 10,
					success: { to: "4c", loot: ["i6"] },
					failure: { to: "5a" },
				},
				{ needs: "i2", to: "4c" },
			],
		},
		"4c": {
			purpose:
				"Where the danger of the Lore comes from, stronger than before. A clue is in sight. What each faction wants done could be done here, now.",
			choices: [
				{ to: "5b" },
				{ to: "6c" },
				{ difficulty: 10, success: { to: "6b" }, failure: { to: "6f" } },
				{
					needs: "i2",
					difficulty: 10,
					success: { to: "6b" },
					failure: { to: "5b" },
				},
			],
		},
		"5a": {
			purpose:
				"Face to face with the villain, who knows what the hero did in the last Ending, and has a use for them. A clue is in sight.",
			choices: [
				{ to: "6e" },
				{ to: "6d" },
				{ difficulty: 10, success: { to: "6a" }, failure: { to: "6h" } },
				{
					needs: "i1",
					difficulty: 10,
					success: { to: "6a" },
					failure: { to: "6e" },
				},
			],
		},
		"5b": {
			purpose:
				"One faction is about to do what cannot be undone, and the person who paid for the last Ending stands in the way.",
			choices: [
				{ to: "6d" },
				{ to: "6e" },
				{ difficulty: 10, success: { to: "6g" }, failure: { to: "6d" } },
				{ needs: "i1", to: "6g" },
			],
		},
		"6a": {
			purpose:
				"The villain has to face the truth, and the conflict ends there.",
			ending: "victory",
		},
		"6b": {
			purpose: "The truth stops the danger where it was born.",
			ending: "victory",
		},
		"6c": {
			purpose:
				"The danger is held back for a time. What the hero has given up for it, and what still waits.",
			ending: "other",
		},
		"6d": {
			purpose:
				"One faction has what it wanted. Who pays, and what the hero has become to the other.",
			ending: "other",
		},
		"6e": {
			purpose:
				"The hero and the villain strike a bargain. What each gives up, and what the villain can do now.",
			ending: "other",
		},
		"6f": {
			purpose: "The danger of the Lore takes the hero.",
			ending: "death",
		},
		"6g": {
			purpose:
				"That person is safe, and nobody does what cannot be undone. The hero is alone between the two factions, and the threat is still there.",
			ending: "other",
		},
		"6h": {
			purpose: "The hero defied the villain, and dies of it.",
			ending: "death",
		},
	},
};

/** For every Chapter but the first of an Adventure. Their first Event is no arrival. */
export const NEXT_CHAPTER_FRAMES = [
	TWO_SIDES_OF_AN_ENDING,
] as const satisfies Frame[];
