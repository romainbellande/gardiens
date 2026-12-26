import { TRPCError } from "@trpc/server";

import {
	type Chapter,
	type Exit,
	findEvent,
	findLoot,
	followChoice,
	listOpenChoices,
} from "./chapter";
import type { Character } from "./character";
import { playRound, type Round, type RoundRequest } from "./combat";
import type { Dice } from "./dice";
import { addLoot, type Hero, leaveNearbyItems } from "./hero";
import { type Roll, rollSkillTest } from "./skill-test";

type Event = Chapter["events"][number];

/** Where a Turn is played. */
type Scene = {
	chapter: Chapter;
	/** Number of the Chapter. */
	number: number;
	event: Event;
	hero: Hero;
	character: Character;
	/** Of the fight that goes on, if any. */
	lastRound: Round | null;
};

/** What a Player does: a Choice, by its id, or a Round. */
type Move = { choice: string } | { round: RoundRequest };

type Result = {
	/** As the Turn is stored. */
	played: { choice: string | null; roll: Roll | null; round: Round | null };
	/** Null when the hero stays on the Event, because the fight goes on. */
	exit: Exit | null;
	hero: Hero;
};

/**
 * Plays a Turn, and gives what to store of it, the Event it leads to, and the hero
 * with the loot. Throws before any roll when the move cannot be made.
 */
export function playTurn(dice: Dice, scene: Scene, move: Move) {
	const { chapter, number, event } = scene;
	const { played, exit, hero } =
		"choice" in move
			? confirmChoice(dice, scene, move.choice)
			: fight(dice, scene, move.round);
	return {
		played,
		nextEvent: exit ? findEvent(chapter, exit.to) : event,
		hero: addLoot(
			leaveNearbyItems(hero),
			exit ? findLoot(chapter, exit) : [],
			number,
		),
	};
}

function confirmChoice(
	dice: Dice,
	{ event, hero, character }: Scene,
	id: string,
): Result {
	const choice = listOpenChoices(event, hero).find(
		({ choice }) => choice.id === id,
	)?.choice;
	// The same whether it does not exist or needs an Item the hero lacks.
	if (!choice) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "This Choice is not on the current Event",
		});
	}
	const roll =
		"skill" in choice ? rollSkillTest(dice, character.sheet, choice) : null;
	return {
		played: { choice: choice.id, roll, round: null },
		exit: followChoice(choice, roll),
		hero,
	};
}

function fight(
	dice: Dice,
	{ chapter, event, hero, character, lastRound }: Scene,
	request: RoundRequest,
): Result {
	if (!event.fight) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "There is no fight on the current Event",
		});
	}
	const { enemy, defeat } = event.fight;
	const { hero: after, round } = playRound(
		dice,
		{
			hero,
			character,
			creature: enemy.creature,
			lastRound,
			isDefeatDeadly: findEvent(chapter, defeat.to).ending === "death",
		},
		request,
	);
	return {
		played: { choice: null, roll: null, round },
		exit: round.result && event.fight[round.result],
		hero: after,
	};
}
