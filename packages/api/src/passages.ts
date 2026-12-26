import type { turn } from "@gardiens/db/schema/adventure";

import {
	type Chapter,
	type Enemy,
	type Exit,
	findEvent,
	findLoot,
	followChoice,
} from "./chapter";
import { type Round, roundSchema } from "./combat";
import { type Roll, rollSchema } from "./skill-test";
import { CREATURES } from "./srd-gear";

export type Turn = typeof turn.$inferSelect;

/** A passage to reread: a Choice with its Skill Test if any, or a whole fight. */
export type Passage = {
	/** From 1 in each Chapter. Not that of a Turn, because a fight takes several. */
	number: number;
	/** Text of the Event. */
	event: string;
	/** Text of the Choice, or null for a fight. */
	choice: string | null;
	/** Null for a plain Choice and for a fight. */
	roll: Roll | null;
	/** Null for a Choice. */
	fight: ReturnType<typeof showFight> | null;
	/** What happened then, on the way to the next Event. */
	consequence: string;
	/** The Items it brought. `hero` tells which of them are carried or nearby now. */
	loot: ReturnType<typeof findLoot>;
};

/**
 * The passages that these Turns make, and the Rounds of the fight that goes on. The
 * Choices the Player did not take stay out of it, and so does what another roll would
 * have brought.
 */
export function readTurns(chapter: Chapter, turns: Turn[]) {
	const passages: Passage[] = [];
	let rounds: Round[] = [];
	for (const played of turns) {
		const { text, choices, fight } = findEvent(chapter, played.event);
		const add = (
			exit: Exit,
			passage: Pick<Passage, "choice" | "roll" | "fight">,
		) =>
			passages.push({
				number: passages.length + 1,
				event: text,
				...passage,
				consequence: exit.consequence,
				loot: findLoot(chapter, exit),
			});

		const round = roundSchema.nullable().parse(played.round);
		if (round && fight) {
			rounds.push(round);
			if (!round.result) continue;
			add(fight[round.result], {
				choice: null,
				roll: null,
				fight: showFight(fight.enemy, rounds),
			});
			rounds = [];
			continue;
		}
		const choice = choices.find(({ id }) => id === played.choice);
		if (!choice) throw new Error("The Chapter lacks a Choice that was played");
		const roll = rollSchema.nullable().parse(played.roll);
		add(followChoice(choice, roll), { choice: choice.text, roll, fight: null });
	}
	return { passages, rounds };
}

/** A fight after these Rounds. */
export function showFight(
	{ name, description, creature }: Enemy,
	rounds: Round[],
) {
	const { hitPoints } = CREATURES[creature];
	const last = rounds.at(-1);
	return {
		enemy: {
			name,
			description,
			hitPoints: last?.hitPoints.enemy ?? hitPoints,
			maxHitPoints: hitPoints,
		},
		rounds,
		/** How it ended, or null as long as it goes on. */
		result: last?.result ?? null,
	};
}
