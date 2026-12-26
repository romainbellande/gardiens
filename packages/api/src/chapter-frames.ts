import type { Frame } from "./frame";

/** The first decision picks a side. Only a success crosses over to the other. */
const TWO_ROADS: Frame = {
	items: {
		i1: {
			kind: "story",
			purpose:
				"Something of the first faction’s. It can shield one person from the danger of the Lore, and is not used up.",
		},
		i2: {
			kind: "story",
			purpose:
				"What the other faction hides. The villain would not want it shown, and people there would step aside for whoever holds it.",
		},
		i3: { kind: "weapon" },
		i4: { kind: "armour" },
		i5: { kind: "potion" },
		i6: { kind: "potion" },
	},
	events: {
		"1a": {
			purpose:
				"The hero arrives, for a reason taken from the backstory, and learns what threatens and when. One person from each faction wants their help.",
			choices: [
				{ to: "2a" },
				{ to: "2b" },
				{
					difficulty: 10,
					success: { to: "3b", loot: ["i6"] },
					failure: { to: "2b" },
				},
			],
		},
		"2a": {
			purpose:
				"With the first faction, at its own place: who leads it, the task it gives the hero, and what that task will cost someone.",
			choices: [
				{ to: "3a", loot: ["i1"] },
				{ to: "3b" },
				{
					difficulty: 10,
					success: { to: "4a" },
					failure: { to: "3a", loot: ["i5"] },
				},
			],
		},
		"2b": {
			purpose:
				"With the other faction, at its own place: who leads it, the task it gives the hero, and what that task will cost someone.",
			choices: [
				{ to: "3c", loot: ["i3"] },
				{ to: "3d", loot: ["i2"] },
				{
					difficulty: 10,
					success: { to: "4c" },
					failure: { to: "3c", loot: ["i5"] },
				},
			],
		},
		"3a": {
			purpose:
				"A dangerous place. What the hero sees there proves the first faction right. A clue. An enemy bars the way, and the text ends as it attacks.",
			fight: {
				victory: { to: "4b", loot: ["i3"] },
				defeat: { to: "4d" },
				flight: { to: "4a" },
			},
		},
		"3b": {
			purpose: "Someone shows the hero what the first faction hides. A clue.",
			choices: [
				{ to: "4a" },
				{ to: "4b", loot: ["i4"] },
				{ difficulty: 10, success: { to: "4c" }, failure: { to: "4a" } },
			],
		},
		"3c": {
			purpose:
				"Another dangerous place. What the hero sees there proves the other faction right. A clue. An enemy bars the way, and the text ends as it attacks.",
			fight: {
				victory: { to: "4b", loot: ["i4"] },
				defeat: { to: "4d" },
				flight: { to: "4c" },
			},
		},
		"3d": {
			purpose: "Someone shows the hero what the other faction hides. A clue.",
			choices: [
				{ to: "4c", loot: ["i4"] },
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
				{ needs: "i1", to: "5c" },
			],
		},
		"4c": {
			purpose:
				"Where the danger of the Lore comes from. A clue is in sight. What each faction wants done could be done here, now.",
			choices: [
				{ to: "5b" },
				{ to: "5f" },
				{ difficulty: 10, success: { to: "5e" }, failure: { to: "5d" } },
				{
					needs: "i2",
					difficulty: 10,
					success: { to: "5e" },
					failure: { to: "5b" },
				},
			],
		},
		"4d": {
			purpose:
				"The hero is locked up. The villain comes in person, and makes an offer that touches the backstory.",
			choices: [
				{ to: "5g" },
				{ to: "5f" },
				{ difficulty: 15, success: { to: "5a" }, failure: { to: "5h" } },
				{
					needs: "i2",
					difficulty: 10,
					success: { to: "5a" },
					failure: { to: "5g" },
				},
			],
		},
		"5a": {
			purpose:
				"The villain has to face the truth, and the conflict ends there.",
			ending: "victory",
		},
		"5b": {
			purpose: "The first faction gets what it wanted. Who pays.",
			ending: "other",
		},
		"5c": {
			purpose:
				"That person is saved, and the conflict goes on without the hero.",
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
				"The hero has the villain’s favour, and has given up what was dearer to them than that.",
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
	},
};

/** One long way to the villain, which a success shortens, with early Endings. */
const LONG_ROAD: Frame = {
	items: {
		i1: {
			kind: "story",
			purpose:
				"It belonged to someone whom the villain has silenced. The villain would know it at once.",
		},
		i2: {
			kind: "story",
			purpose:
				"What opens a way through the danger of the Lore, or holds it off for a moment, as often as needed.",
		},
		i3: { kind: "weapon" },
		i4: { kind: "armour" },
		i5: { kind: "potion" },
		i6: { kind: "bag", capacity: 30 },
	},
	events: {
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
				{ to: "3a", loot: ["i3"] },
				{ to: "3b", loot: ["i2"] },
				{
					difficulty: 10,
					success: { to: "4a", loot: ["i5"] },
					failure: { to: "3b" },
				},
			],
		},
		"2b": {
			purpose:
				"A place where strangers are not welcome, and what its people would rather hide.",
			choices: [
				{ to: "3a", loot: ["i2"] },
				{ to: "3b" },
				{
					difficulty: 15,
					success: { to: "4a" },
					failure: { to: "3a", loot: ["i5"] },
				},
			],
		},
		"3a": {
			purpose:
				"A dangerous place, and a clue. An enemy bars the way, and the text ends as it attacks.",
			fight: {
				victory: { to: "5a", loot: ["i4"] },
				defeat: { to: "4a" },
				flight: { to: "5b" },
			},
		},
		"3b": {
			purpose: "Another dangerous place, and the same clue in another form.",
			choices: [
				{ to: "4a" },
				{ to: "5b", loot: ["i4"] },
				{
					difficulty: 10,
					success: { to: "5a", loot: ["i3"] },
					failure: { to: "5b" },
				},
			],
		},
		"4a": {
			purpose:
				"Someone whom the villain has silenced knows more than they say, and begs the hero to hide them until morning. Another clue.",
			choices: [
				{ to: "5a", loot: ["i1"] },
				{ to: "4b" },
				{ difficulty: 10, success: { to: "6a" }, failure: { to: "5a" } },
			],
		},
		"4b": {
			purpose:
				"The hero is hidden nearby, with the one who begged, out of the villain’s reach for tonight. What the two of them do not know.",
			ending: "other",
		},
		"5a": {
			purpose:
				"The way on demands the special rule of the Lore, and its cost, paid from the backstory. What it takes is there.",
			choices: [
				{ to: "6a", loot: ["i6"] },
				{ to: "6a" },
				{ to: "6b" },
				{ needs: "i2", to: "7a" },
			],
		},
		"5b": {
			purpose:
				"On the way to the villain, where the danger of the Lore is at its worst. An enemy that belongs to this danger is there, and the text ends as it attacks.",
			fight: {
				victory: { to: "7a", loot: ["i6"] },
				defeat: { to: "6c" },
				flight: { to: "6a" },
			},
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
			purpose:
				"Face to face with the villain, who has reasons, and tells them.",
			choices: [
				{ to: "8b" },
				{ to: "8d" },
				{ difficulty: 10, success: { to: "8a" }, failure: { to: "8c" } },
				{
					needs: "i1",
					difficulty: 10,
					success: { to: "8a" },
					failure: { to: "8d" },
				},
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
	},
};

/** Three places to search, more or less deeply, before one scene for all. */
const GATHERING: Frame = {
	items: {
		i1: {
			kind: "story",
			purpose:
				"What opens the hidden part of the second place, or lets a stranger in there.",
		},
		i2: {
			kind: "story",
			purpose:
				"What the faction that is about to act believes lost. It could make them listen.",
		},
		i3: {
			kind: "story",
			purpose:
				"Something of the villain’s that they should not have let out of their sight.",
		},
		i4: { kind: "weapon" },
		i5: { kind: "armour" },
		i6: { kind: "potion" },
	},
	events: {
		"1a": {
			purpose:
				"The hero arrives, for a reason taken from the backstory, and learns what threatens and when. Three places may hold an answer.",
			choices: [{ to: "2a" }, { to: "2b" }, { to: "2c" }],
		},
		"2a": {
			purpose:
				"The first place, and the person who keeps it. A clue, and something hidden further in.",
			choices: [
				{ to: "2b", loot: ["i1"] },
				{ to: "4a", loot: ["i2"] },
				{
					difficulty: 10,
					success: { to: "3a", loot: ["i5"] },
					failure: { to: "3c", loot: ["i6"] },
				},
			],
		},
		"2b": {
			purpose:
				"The second place, and the person who keeps it. A clue, and something hidden further in.",
			choices: [
				{ to: "2c", loot: ["i4"] },
				{ to: "4a" },
				{
					difficulty: 10,
					success: { to: "3b", loot: ["i5"] },
					failure: { to: "3c", loot: ["i6"] },
				},
				{ needs: "i1", to: "3b" },
			],
		},
		"2c": {
			purpose:
				"The third place, the most dangerous. A clue, and a way further in, to where the danger comes from. An enemy guards it, and the text ends as it attacks.",
			fight: {
				victory: { to: "5c", loot: ["i5"] },
				defeat: { to: "4a" },
				flight: { to: "4a" },
			},
		},
		"3a": {
			purpose:
				"What the first place hid: another clue, and a way to reach the villain alone.",
			choices: [
				{ to: "5a" },
				{ to: "4a", loot: ["i2"] },
				{
					difficulty: 15,
					success: { to: "5c", loot: ["i4"] },
					failure: { to: "4a" },
				},
			],
		},
		"3b": {
			purpose:
				"What the second place hid: another clue, and a way to the faction that is about to act.",
			choices: [
				{ to: "5b" },
				{ to: "4a", loot: ["i3"] },
				{ difficulty: 15, success: { to: "5a" }, failure: { to: "4a" } },
			],
		},
		"3c": {
			purpose:
				"Outside, between two places. A clue. An enemy whom the hero’s questions have drawn there serves the villain, knowingly or not, and the text ends as it attacks.",
			fight: {
				victory: { to: "5a", loot: ["i3"] },
				defeat: { to: "4a" },
				flight: { to: "4a" },
			},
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
				{
					needs: "i3",
					difficulty: 10,
					success: { to: "6a" },
					failure: { to: "6c" },
				},
			],
		},
		"5b": {
			purpose:
				"With the faction that is about to do something that cannot be undone.",
			choices: [
				{ to: "6d" },
				{ to: "6f" },
				{ difficulty: 10, success: { to: "6c" }, failure: { to: "6d" } },
				{ needs: "i2", to: "6c" },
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
			purpose:
				"The villain has to face the truth, and the conflict ends there.",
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
			purpose:
				"The danger is held back for a time, by a sacrifice of the hero.",
			ending: "other",
		},
		"6g": {
			purpose: "The danger of the Lore takes the hero.",
			ending: "death",
		},
	},
};

/** Three short stories behind the first decision. A success opens a way between. */
const THREE_DOORS: Frame = {
	items: {
		i1: {
			kind: "story",
			purpose:
				"What someone lost on the day the first person saw something. It has lain forgotten since, and the one who wronged that person would know it.",
		},
		i2: {
			kind: "story",
			purpose: "What lets its holder go where only the villain’s people go.",
		},
		i3: {
			kind: "story",
			purpose:
				"What the third person kept to face the danger of the Lore with, and never dared to use.",
		},
		i4: { kind: "weapon" },
		i5: { kind: "armour" },
		i6: { kind: "potion" },
	},
	events: {
		"1a": {
			purpose:
				"The hero arrives, for a reason taken from the backstory, and learns what threatens and when. Three people each want something from them, and there is only time for one.",
			choices: [{ to: "2a" }, { to: "2b", loot: ["i4"] }, { to: "2c" }],
		},
		"2a": {
			purpose:
				"With the first person: someone humble, who saw something and does not know what it means. A clue.",
			choices: [
				{ to: "4a" },
				{ to: "3a", loot: ["i1"] },
				{
					difficulty: 10,
					success: { to: "4b" },
					failure: { to: "3a", loot: ["i6"] },
				},
			],
		},
		"2b": {
			purpose:
				"With the second person: someone who serves the villain and doubts. A clue.",
			choices: [
				{ to: "4b" },
				{ to: "3b", loot: ["i2"] },
				{
					difficulty: 15,
					success: { to: "4c" },
					failure: { to: "3b", loot: ["i6"] },
				},
			],
		},
		"2c": {
			purpose:
				"With the third person: someone who has lost everything and wants to act now. A clue.",
			choices: [
				{ to: "4c" },
				{ to: "3c", loot: ["i3"] },
				{
					difficulty: 10,
					success: { to: "4b" },
					failure: { to: "3c", loot: ["i6"] },
				},
			],
		},
		"3a": {
			purpose:
				"A dangerous place on the way, which takes courage from whoever crosses it. An enemy that belongs there comes, and the text ends as it attacks.",
			fight: {
				victory: { to: "4a", loot: ["i4"] },
				defeat: { to: "4d" },
				flight: { to: "4c" },
			},
		},
		"3b": {
			purpose:
				"The villain’s people have found out that someone talks, and an innocent is about to pay for it. The hero is in the way of one of them, an enemy, and the text ends as it attacks.",
			fight: {
				victory: { to: "4b", loot: ["i5"] },
				defeat: { to: "5h" },
				flight: { to: "4c" },
			},
		},
		"3c": {
			purpose:
				"The way on demands the special rule of the Lore, and its cost, paid from the backstory. What it takes is there.",
			choices: [
				{ to: "4c", loot: ["i5"] },
				{ to: "4c", loot: ["i4"] },
				{ difficulty: 15, success: { to: "4b" }, failure: { to: "5i" } },
			],
		},
		"4a": {
			purpose: "The first person faces the one who wronged them. Another clue.",
			choices: [
				{ to: "5b" },
				{ to: "5d" },
				{ difficulty: 10, success: { to: "5a" }, failure: { to: "5b" } },
				{
					needs: "i1",
					difficulty: 5,
					success: { to: "5a" },
					failure: { to: "5b" },
				},
			],
		},
		"4b": {
			purpose:
				"In the villain’s own room, with a key item of the Lore within reach. Another clue.",
			choices: [
				{ to: "5d" },
				{ to: "5h" },
				{ difficulty: 10, success: { to: "5c" }, failure: { to: "5h" } },
				{ needs: "i2", to: "4c" },
			],
		},
		"4c": {
			purpose:
				"Where the danger of the Lore comes from. Another clue. What the third person wants done could be done here, and so could what the special rule of the Lore allows.",
			choices: [
				{ to: "5f" },
				{ to: "5i" },
				{ difficulty: 10, success: { to: "5e" }, failure: { to: "5g" } },
				{
					needs: "i3",
					difficulty: 10,
					success: { to: "5e" },
					failure: { to: "5f" },
				},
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
	},
};

/** Clearly different shapes, so that playing again does not feel the same. */
export const FRAMES = [
	LONG_ROAD,
	TWO_ROADS,
	GATHERING,
	THREE_DOORS,
] as const satisfies Frame[];
