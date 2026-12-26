import { expect } from "bun:test";

import type { Class } from "../src/srd";
import type { SpellKey } from "../src/srd-spells";
import { putFight, type Reply, validReply } from "./chapters";
import { createCharacterOf, createLoreOfEveryRace } from "./every-race";
import { newKey, type Player, settled } from "./play";
import { type Modifiers, withModifiers } from "./recorded-dnd-mcp";
import { chosenDice, replyWith, setupApi } from "./setup";

export type Adventure = Awaited<ReturnType<typeof settled>>;
export type Action = "attack" | "flee" | SpellKey;

type Options = {
	/** Name of a creature. A giant rat by default: 13 to hit, 7 hit points. */
	enemy?: string;
	/** Where the fight leads, or some of it. By default nobody dies. */
	exits?: Partial<Record<"victory" | "defeat" | "flight", string>>;
	/** Changes the rest of the Chapter. */
	change?: (reply: Reply) => unknown;
	/**
	 * Name of a class. A monk by default: 9 hit points, an armour class of 15, +3 to
	 * the initiative, +5 to attack, and 1d6 + 3 of damage.
	 */
	hero?: string;
	/** In place of those of the class. */
	modifiers?: Modifiers;
};

/** `validReply()` with a fight in 3a, which its first Choices lead to. */
export function replyWithFight({
	enemy = "giant-rat",
	exits,
	change,
}: Options = {}) {
	const reply = validReply();
	const ways = { victory: "4a", defeat: "4b", flight: "4c", ...exits };
	putFight(reply, "3a", enemy, ways);
	change?.(reply);
	return reply;
}

/** `setupApi()` for the fights: call it once at the top of a test file. */
export async function setupFights() {
	const dice = chosenDice();
	let reply: Reply;
	let modifiers: Modifiers = {};
	const api = await setupApi({
		loresFolder: await createLoreOfEveryRace(),
		storyModel: (...request) => replyWith(reply)(...request),
		dndMcp: withModifiers(() => modifiers),
		dice,
	});

	/** A new Adventure at its first Event, or without a Chapter if it is refused. */
	async function start(options: Options = {}) {
		reply = replyWithFight(options);
		modifiers = options.modifiers ?? {};
		const player = await api.signIn();
		const character = await createCharacterOf(
			player,
			`srd-2024_${options.hero ?? "monk"}` as Class,
		);
		const { id } = await player.adventure.create({
			key: newKey(),
			character: character.id,
		});
		return { player, id, adventure: await settled(player, id) };
	}

	/** An Adventure whose hero has just met the enemy. */
	async function meet(options: Options = {}) {
		const { player, id, adventure } = await start(options);
		let met = adventure;
		for (const text of ["longez la grève.", "choix 1"]) {
			met = await choose(player, met, text);
		}
		/** Plays the next Round with exactly these rolls. */
		const play = async (rolls: number[], action: Action, potion?: string) => {
			const before = await player.adventure.get({ id });
			dice.choose(...rolls);
			const after = await player.adventure.playTurn(
				ask(before, action, potion),
			);
			expect(dice.rolled()).toHaveLength(rolls.length);
			return after;
		};
		return { player, id, met, play };
	}

	return { api, dice, start, meet };
}

/** Confirms the Choice whose text ends like this. */
export function choose(player: Player, shown: Adventure, text: string) {
	return player.adventure.playTurn(pick(shown, text));
}

/** The request for that Choice. */
export function pick({ id, chapter }: Adventure, text: string) {
	const choice = chapter?.event.choices.find((it) => it.text.endsWith(text));
	if (!chapter || !choice) throw new Error(`No Choice "${text}"`);
	return { id, turn: chapter.turn, choice: choice.id };
}

/** The request for a Round. A spell stands for the action to cast it. */
export function ask(
	{ id, chapter }: Adventure,
	action: Action,
	potion?: string,
) {
	const move =
		action === "attack" || action === "flee"
			? { action }
			: { action: "cast" as const, spell: action };
	return { id, turn: chapter?.turn ?? 0, round: { ...move, potion } };
}

/** The last Round played, of a fight that goes on or that has just ended. */
export function lastRound({ chapter }: Adventure) {
	const fight = chapter?.event.fight?.rounds.length
		? chapter.event.fight
		: chapter?.pastTurns.at(-1)?.fight;
	const round = fight?.rounds.at(-1);
	if (!round) throw new Error("No Round was played");
	return round;
}
