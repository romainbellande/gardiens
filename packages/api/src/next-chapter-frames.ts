import { EARLIER, type NextFrame } from "./frame";

/**
 * What the last Ending set going, seen from both sides: one gained from it, the other
 * paid for it.
 */
const TWO_SIDES_OF_AN_ENDING: NextFrame = {
	items: {
		i1: {
			kind: "story",
			purpose: {
				open: "A trace of what the last Ending tells, which shows who is to blame for it. The villain would rather nobody saw it.",
				settled:
					"A trace of what the victory has cost someone. The one behind the new trouble would rather nobody saw it.",
			},
		},
		i2: {
			kind: "story",
			purpose: {
				open: "It belongs to those who live closest to the danger of the Lore. Whoever holds it can go near this danger, and those who guard the way let them pass.",
				settled:
					"It belongs to those whom the new trouble strikes first. Whoever holds it can go near its source, and those who guard the way let them pass.",
			},
		},
		i3: { kind: "weapon" },
		i4: { kind: "armour" },
		i5: { kind: "potion" },
		i6: { kind: "bag", capacity: 40 },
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
				"With someone who paid for the last Ending: what they have lost, what they hold against the hero or hope from them, and what they are about to do. A clue. What the hero’s backstory left open comes back here, in their words.",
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
			purpose: {
				open: "What the villain has done since the last Ending, for the hero to see with their own eyes. A clue, which the people there take for something else.",
				settled:
					"What the one behind the new trouble has done since the last Ending, for the hero to see with their own eyes. A clue, which the people there take for something else.",
			},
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
			purpose: {
				open: "The way to where the danger of the Lore comes from, closed since the last Ending. An enemy guards it, and the text ends as it attacks.",
				settled:
					"The way to where the new trouble comes from, closed since the last Ending. An enemy guards it, and the text ends as it attacks.",
			},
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
				{ needs: EARLIER, to: "4c" },
			],
		},
		"4b": {
			purpose: {
				open: "The villain’s people hold the hero, and want to know what they have seen since the last Ending. One of them has not forgotten what the hero did then, and wavers.",
				settled:
					"Those who gain from the new trouble hold the hero, and want to know what they have seen since the last Ending. One of them has not forgotten what the hero did then, and wavers.",
			},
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
			purpose: {
				open: "Where the danger of the Lore comes from, stronger than before. A clue is in sight. What each faction wants done could be done here, now.",
				settled:
					"Where the new trouble comes from: a place that the victory has left empty, broken or without a master. A clue is in sight. What each faction wants done could be done here, now.",
			},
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
			purpose: {
				open: "Face to face with the villain, who knows what the hero did in the last Ending and something of their backstory, and has a use for them. A clue is in sight.",
				settled:
					"Face to face with the one behind the new trouble, who knows what the hero did in the last Ending and something of their backstory, and has a use for them. A clue is in sight.",
			},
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
			purpose: {
				open: "The villain has to face the truth, and the conflict ends there.",
				settled:
					"The one behind the new trouble has to face the truth, and this trouble ends there. What was won before still holds.",
			},
			ending: "victory",
		},
		"6b": {
			purpose: {
				open: "The truth stops the danger where it was born.",
				settled:
					"The truth stops the new trouble where it was born. What was won before still holds.",
			},
			ending: "victory",
		},
		"6c": {
			purpose: {
				open: "The danger is held back for a time. What the hero has given up for it, and what still waits.",
				settled:
					"The new trouble is held back for a time. What the hero has given up for it, and what still waits.",
			},
			ending: "other",
		},
		"6d": {
			purpose:
				"One faction has what it wanted. Who pays, what the hero has become to the other, and what this changes for the hero’s own past.",
			ending: "other",
		},
		"6e": {
			purpose: {
				open: "The hero and the villain strike a bargain. What each gives up, and what the villain can do now.",
				settled:
					"The hero and the one behind the new trouble strike a bargain. What each gives up, and who was not asked.",
			},
			ending: "other",
		},
		"6f": {
			purpose: {
				open: "The danger of the Lore takes the hero.",
				settled: "The new trouble takes the hero.",
			},
			ending: "death",
		},
		"6g": {
			purpose: {
				open: "That person is safe, and nobody does what cannot be undone. The hero is alone between the two factions, and the threat is still there.",
				settled:
					"That person is safe, and nobody does what cannot be undone. The hero is alone between the two factions, and the new trouble is still there.",
			},
			ending: "other",
		},
		"6h": {
			purpose: {
				open: "The hero defied the villain, and dies of it.",
				settled:
					"The hero defied the one behind the new trouble, and dies of it.",
			},
			ending: "death",
		},
	},
};

/**
 * Someone whom the last Ending touched has gone, and the hero follows their trail. It
 * starts with a fight or a search, and ends where this person was going.
 */
const SOMEONE_IS_MISSING: NextFrame = {
	items: {
		i1: {
			kind: "story",
			purpose: {
				open: "What the missing person hid before they left. It says what they knew of the villain, to whoever can read it.",
				settled:
					"What the missing person hid before they left. It says what they knew of the one behind the new trouble, to whoever can read it.",
			},
		},
		i2: {
			kind: "story",
			purpose: {
				open: "What the missing person would have needed to go where the danger of the Lore comes from, and lost on the way.",
				settled:
					"What the missing person would have needed to go where the new trouble comes from, and lost on the way.",
			},
		},
		i3: { kind: "weapon" },
		i4: { kind: "armour" },
		i5: { kind: "potion" },
		i6: { kind: "bag", capacity: 30 },
	},
	events: {
		"1a": {
			purpose:
				"Where the last Ending left the hero, after some rest. What it has changed for the people there. Someone whom this Ending touched, but who never went missing in an earlier Chapter, has been gone since the night before. Those who care want them back before it is too late, and others would rather nobody looked.",
			choices: [
				{ to: "2a" },
				{ to: "2b", loot: ["i3"] },
				{ difficulty: 10, success: { to: "3a" }, failure: { to: "2a" } },
			],
		},
		"2a": {
			purpose:
				"Where the missing person lived: what they have left there, and someone close to them who is afraid to speak. A clue.",
			choices: [
				{ to: "3a", loot: ["i1"] },
				{ to: "3b", loot: ["i3"] },
				{
					difficulty: 10,
					success: { to: "4b", loot: ["i5"] },
					failure: { to: "3b" },
				},
			],
		},
		"2b": {
			purpose:
				"The start of the trail, away from any help, and a sign that the missing person was not alone. An enemy follows the same trail, and the text ends as it attacks.",
			fight: {
				victory: { to: "3a", loot: ["i4"] },
				defeat: { to: "3c" },
				flight: { to: "3b" },
			},
		},
		"3a": {
			purpose:
				"What the missing person was doing in secret since the last Ending, and for whom. A clue. It touches what the hero’s backstory left open.",
			choices: [
				{ to: "4a" },
				{ to: "4b", loot: ["i2"] },
				{
					difficulty: 15,
					success: { to: "5a", loot: ["i6"] },
					failure: { to: "4a" },
				},
			],
		},
		"3b": {
			purpose:
				"The last place where people have seen the missing person. Each tells another story, and one of them lies. A clue.",
			choices: [
				{ to: "4a", loot: ["i2"] },
				{ to: "4b" },
				{
					difficulty: 10,
					success: { to: "5b" },
					failure: { to: "4a", loot: ["i4"] },
				},
				{ needs: EARLIER, to: "5b" },
			],
		},
		"3c": {
			purpose:
				"A hiding place, with those who help the missing person. They trust nobody, and keep the hero there until they know whose side the hero is on.",
			choices: [
				{ to: "4b" },
				{ to: "6d" },
				{
					difficulty: 10,
					success: { to: "5b", loot: ["i5"] },
					failure: { to: "4b" },
				},
			],
		},
		"4a": {
			purpose: {
				open: "The trail goes through the danger of the Lore, where it is worse than before the last Ending. An enemy that belongs there bars the way, and the text ends as it attacks.",
				settled:
					"The trail goes through a place that the new trouble has made dangerous. An enemy that it has drawn there bars the way, and the text ends as it attacks.",
			},
			fight: {
				victory: { to: "5b", loot: ["i6"] },
				defeat: { to: "5a" },
				flight: { to: "4b" },
			},
		},
		"4b": {
			purpose:
				"The missing person, who does not want to be brought back. What they are afraid of, and what they mean to do about it, which could cost others a great deal. A clue.",
			choices: [
				{ to: "5a" },
				{ to: "6c" },
				{ difficulty: 10, success: { to: "5b" }, failure: { to: "5a" } },
				{ needs: "i1", to: "5b" },
			],
		},
		"5a": {
			purpose: {
				open: "Face to face with the villain, from whom the missing person has run. The villain speaks well, knows something of the hero’s backstory, and offers to forget the matter. A clue is in sight.",
				settled:
					"Face to face with the one behind the new trouble, from whom the missing person has run. This one speaks well, knows something of the hero’s backstory, and offers to forget the matter. A clue is in sight.",
			},
			choices: [
				{ to: "6d" },
				{ to: "6e" },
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
			purpose: {
				open: "Where the missing person was going: the place that the danger of the Lore comes from. They are about to do what they came for. A clue is in sight, which they have not seen.",
				settled:
					"Where the missing person was going: the place that the new trouble comes from. They are about to do what they came for. A clue is in sight, which they have not seen.",
			},
			choices: [
				{ to: "6c" },
				{ to: "6f" },
				{ difficulty: 10, success: { to: "6b" }, failure: { to: "6g" } },
				{
					needs: "i2",
					difficulty: 10,
					success: { to: "6b" },
					failure: { to: "6f" },
				},
			],
		},
		"6a": {
			purpose: {
				open: "What the missing person knew comes out before everyone. The villain has to face the truth, and the conflict ends there.",
				settled:
					"What the missing person knew comes out before everyone. The one behind the new trouble has to face the truth, and this trouble ends there. What was won before still holds.",
			},
			ending: "victory",
		},
		"6b": {
			purpose: {
				open: "The truth stops the danger where it was born, and the missing person can go home.",
				settled:
					"The truth stops the new trouble where it was born, and the missing person can go home. What was won before still holds.",
			},
			ending: "victory",
		},
		"6c": {
			purpose:
				"The missing person goes away for good, free. What they leave the others to face, what the hero must keep silent, and what this changes for the hero’s own past.",
			ending: "other",
		},
		"6d": {
			purpose:
				"The hero gives up the search. What becomes of the missing person, and how those who waited for them look at the hero.",
			ending: "other",
		},
		"6e": {
			purpose: {
				open: "The missing person comes home, at the villain’s price. What the hero has granted for it.",
				settled:
					"The missing person comes home, at the price of the one behind the new trouble. What the hero has granted for it.",
			},
			ending: "other",
		},
		"6f": {
			purpose: {
				open: "The missing person does what they came for. It holds the danger back for a time, and somebody pays for it.",
				settled:
					"The missing person does what they came for. It holds the new trouble back for a time, and somebody pays for it.",
			},
			ending: "other",
		},
		"6g": {
			purpose: {
				open: "The danger of the Lore takes the hero, before the eyes of the missing person.",
				settled:
					"The new trouble takes the hero, before the eyes of the missing person.",
			},
			ending: "death",
		},
		"6h": {
			purpose: {
				open: "The hero knows too much, and the villain has them killed.",
				settled:
					"The hero knows too much, and the one behind the new trouble has them killed.",
			},
			ending: "death",
		},
	},
};

/**
 * For every Chapter but the first of an Adventure. Their first Event is no arrival.
 *
 * No purpose may count on more than the last Ending can be: any one that the hero
 * survived. "The new trouble" and "the one behind it" are what the prompt says of a
 * story whose main conflict is settled, where the villain and the danger of the Lore are
 * beaten.
 */
export const NEXT_CHAPTER_FRAMES = [
	TWO_SIDES_OF_AN_ENDING,
	SOMEONE_IS_MISSING,
] as const satisfies NextFrame[];
