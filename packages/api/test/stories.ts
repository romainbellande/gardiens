import { afterAll, beforeEach, spyOn } from "bun:test";

import type { StoryMessage, StoryModel } from "../src/story-model";
import { choiceOf, openReply, type Reply } from "./chapters";
import { createCharacter, newKey, type Player, settled } from "./play";
import { chosenDice, replyWith, setupApi } from "./setup";

export type Action = Parameters<Player["adventure"]["handleItem"]>[0]["action"];
type Item = Pick<NonNullable<Reply["items"]>[number], "id"> & {
	kind?: string;
	capacity?: number;
	name?: string;
};

/** What the model writes: this Chapter, or whatever a test wants it to do. */
type Writing = Reply | StoryModel;

/** `setupApi()` for stories of several Chapters: call it once at the top of a test file. */
export async function setupStories() {
	const dice = chosenDice();
	let model: StoryModel;
	/** What the model was sent, for each Chapter asked for in this test. */
	const requests: StoryMessage[][] = [];
	/** Has the model write this from now on. */
	const write = (writing: Writing) => {
		model = typeof writing === "function" ? writing : replyWith(writing);
	};
	const api = await setupApi({
		storyModel: (...request) => {
			requests.push(request[0]);
			return model(...request);
		},
		dice,
	});

	const errorLog = spyOn(console, "error");
	beforeEach(() => {
		requests.length = 0;
		errorLog.mockReset();
		errorLog.mockImplementation(() => {});
	});
	afterAll(() => {
		errorLog.mockRestore();
	});

	/** A new Adventure of Oudra, a monk with a weapon and two potions. */
	async function start(writing: Writing) {
		write(writing);
		const player = await api.signIn();
		const character = await createCharacter(player);
		const { id } = await player.adventure.create({
			key: newKey(),
			character: character.id,
		});
		return {
			player,
			character,
			id,
			adventure: await settled(player, id),
			act: (action: Action, item: string) =>
				player.adventure.handleItem({ id, action, item }),
			/** Asks for the Chapter after this one, and waits for its end. */
			goOn: async (after: number, writing: Writing) => {
				write(writing);
				await player.adventure.startNextChapter({ id, after });
				return settled(player, id);
			},
			/** The same after a failure. */
			retry: async (writing: Writing) => {
				write(writing);
				await player.adventure.retry({ id });
				return settled(player, id);
			},
		};
	}

	return {
		api,
		dice,
		requests,
		write,
		start,
		/** Everything the server logged as an error in this test. */
		logged: () => errorLog.mock.calls.flat().join("\n"),
	};
}

/**
 * `openReply()` with these Items on the four Choices of `playTo`, in order. They are
 * story Items unless they say otherwise, and take the place of the usual ones when there
 * would be too many.
 */
export function replyWithLoot(...finds: Item[][]): Reply {
	const reply = openReply();
	const items = finds.flat().map((item) => ({
		kind: "story",
		name: `SECRET ${item.id}`,
		description: "Un objet.",
		...item,
	}));
	if (items.length > 9) {
		const { success, failure } = choiceOf(reply, "1a", 3);
		for (const exit of [success, failure, choiceOf(reply, "4b", 1)]) {
			delete exit?.loot;
		}
		reply.items = [];
	}
	reply.items?.push(...items);
	const way = [
		["1a", 2],
		["2b", 1],
		["3a", 1],
		["4a", 1],
	] as const;
	for (const [index, [id, position]] of way.entries()) {
		choiceOf(reply, id, position).loot = finds[index]?.map(({ id }) => id);
	}
	return reply;
}

/** So many story Items, whose ids start with this. */
export const objects = (prefix: string, count: number): Item[] =>
	Array.from({ length: count }, (_, index) => ({ id: `${prefix}-${index}` }));

export const ids = (items: { id: string }[]) => items.map(({ id }) => id);
export const names = (items: { name: string }[]) =>
	items.map(({ name }) => name);
