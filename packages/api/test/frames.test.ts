import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";

import { FRAMES } from "../src/chapter-frames";
import { NEXT_CHAPTER_FRAMES } from "../src/next-chapter-frames";
import { CLASS_KEYS, type Class } from "../src/srd";
import { type StoryModel, StoryModelError } from "../src/story-model";
import { openReply, type Reply, validReply } from "./chapters";
import { createCharacterOf, createLoreOfEveryRace } from "./every-race";
import { choose } from "./fights";
import { newKey, type Player, playTo, settled } from "./play";
import { replyWith, setupApi } from "./setup";

let storyModel: StoryModel;
const api = await setupApi({
	loresFolder: await createLoreOfEveryRace(),
	storyModel: (...request) => storyModel(...request),
});

const errorLog = spyOn(console, "error");
beforeEach(() => {
	errorLog.mockReset();
	errorLog.mockImplementation(() => {});
});
afterAll(() => {
	errorLog.mockRestore();
});

/** Fills in the frames it is given, and keeps them in this list. */
const fillIn =
	(frames: string[]): StoryModel =>
	async ([instructions, story]) => {
		const prompt = instructions?.content ?? "";
		// The last of the list.
		const [, enemy] =
			/^# Enemies\n(?:\n?- .*)*\n- (.*?): /m.exec(story?.content ?? "") ?? [];
		const frame = /^\{\n[\s\S]*^\}$/m.exec(prompt)?.[0] ?? "";
		frames.push(frame);
		// The last of the keys that the prompt offers.
		const offered = (kind: string) =>
			new RegExp(`- ${kind}: .*?(\\S+) \\([^)]*\\)$`, "m").exec(prompt)?.[1];
		const filled = frame
			.replaceAll(
				/("kind": "(\w+)".*?"key": )"..."/g,
				(_, before, kind) => `${before}"${offered(kind)}"`,
			)
			.replaceAll('"enemy": "..."', `"enemy": "${enemy}"`)
			.replaceAll('"skill": "..."', '"skill": "arcana"')
			.replaceAll('"..."', '"Encore."');
		return { text: filled, isCutOff: false };
	};

/** What no rule of a Chapter checks, for a hero of this class. */
function checkFrames(frames: string[], key: Class) {
	const wearsArmour = !["monk", "sorcerer", "wizard"].includes(
		key.slice("srd-2024_".length),
	);
	for (const frame of frames) {
		expect(frame.includes('"kind": "armour"')).toBe(wearsArmour);
		expect(frame).toContain('"needs"');
		const { events }: Reply = JSON.parse(frame);
		const fights = events.filter(({ fight }) => fight);
		expect([2, 3, 4]).toContain(fights.length);
		// Nobody fights with the 1 hit point that a defeat leaves.
		for (const { fight } of fights) {
			const ahead = new Set([fight?.defeat?.to]);
			for (const id of ahead) {
				const event = events.find((it) => it.id === id);
				expect(event?.fight).toBeUndefined();
				for (const { to, success, failure } of event?.choices ?? []) {
					for (const next of [to, success?.to, failure?.to]) {
						if (next) ahead.add(next);
					}
				}
			}
		}
	}
}

test.each(CLASS_KEYS)(
	"every frame gives a %s a valid Chapter once filled in, each of another shape",
	async (key) => {
		const frames: string[] = [];
		storyModel = fillIn(frames);
		const player = await api.signIn();
		const character = await createCharacterOf(player, key);

		for (const _ of FRAMES) {
			const { id } = await player.adventure.create({
				key: newKey(),
				character: character.id,
			});
			const { status } = await settled(player, id);
			expect(errorLog.mock.calls).toEqual([]);
			expect(status).toBe("in_progress");
		}

		expect(new Set(frames).size).toBe(FRAMES.length);
		checkFrames(frames, key);
	},
);

const refusal: StoryModel = async () => {
	throw new StoryModelError("Wrong key", { retryAfterMs: null });
};

/** An Adventure whose first Chapter ended like this. */
async function startAndEnd(outcome: "victory" | "other", key: Class) {
	storyModel = replyWith(outcome === "victory" ? validReply() : openReply());
	const player = await api.signIn();
	const character = await createCharacterOf(player, key);
	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	await playTo(player, await settled(player, id), outcome);
	return { player, id };
}

/** Has the next Chapter written after so many generations that failed. */
async function goOn(
	player: Player,
	id: string,
	after: number,
	failures: number,
	model: StoryModel,
) {
	storyModel = failures > 0 ? refusal : model;
	await player.adventure.startNextChapter({ id, after });
	await settled(player, id);
	for (let left = failures - 1; left >= 0; left--) {
		if (left === 0) {
			storyModel = model;
			errorLog.mockReset();
		}
		await player.adventure.retry({ id });
		await settled(player, id);
	}
	expect(errorLog.mock.calls).toEqual([]);
	return player.adventure.get({ id });
}

const STORIES = CLASS_KEYS.flatMap((key) => [
	[key, "still open", "other"] as const,
	[key, "settled", "victory"] as const,
]);

test.each(STORIES)(
	"every frame of a next Chapter gives a %s a valid one once filled in, with the conflict %s",
	async (key, _, outcome) => {
		const frames: string[] = [];
		for (const failures of NEXT_CHAPTER_FRAMES.keys()) {
			const { player, id } = await startAndEnd(outcome, key);
			// Each generation of the Adventure takes the next frame.
			expect(await goOn(player, id, 1, failures, fillIn(frames))).toMatchObject(
				{ status: "in_progress", chapter: { number: 2 } },
			);
		}

		expect(new Set(frames).size).toBe(NEXT_CHAPTER_FRAMES.length);
		for (const frame of frames) {
			// The first Event does not start the story again.
			expect(frame).toContain(
				'"purpose": "Where the last Ending left the hero',
			);
			const isSettled = outcome === "victory";
			expect(frame.includes("the new trouble")).toBe(isSettled);
			expect(/villain|danger of the Lore/.test(frame)).toBe(!isSettled);
		}
		checkFrames(frames, key);
	},
);

/** The filled frame, with the id of the Event it leads to in the text of each Choice. */
const fillInWithWays =
	(frames: string[]): StoryModel =>
	async (...request) => {
		const { text, isCutOff } = await fillIn(frames)(...request);
		const reply: Reply = JSON.parse(text);
		for (const { choices } of reply.events) {
			for (const choice of choices ?? []) {
				choice.text = choice.to ? `Vers ${choice.to}` : "Un essai";
			}
		}
		return { text: JSON.stringify(reply), isCutOff };
	};

/** The Choices to make, without a roll or an Item, to an Ending that settles nothing. */
function findWay({ events }: Reply) {
	const ways: string[][] = [["1a"]];
	for (const way of ways) {
		const event = events.find(({ id }) => id === way.at(-1));
		if (event?.ending === "other") return way.slice(1);
		for (const { to, needs } of event?.choices ?? []) {
			if (to && !needs) ways.push([...way, to]);
		}
	}
	throw new Error("The frame has no such way");
}

test.each([
	["at once", [0, 0, 0]],
	["after failures", [0, 1, 2]],
	["after other failures", [2, 3, 1]],
])(
	"two next Chapters in a row never have the same shape, when written %s",
	async (_, failures) => {
		const { player, id } = await startAndEnd("other", "srd-2024_monk");
		const shapes: string[] = [];
		for (const [index, count] of failures.entries()) {
			const frames: string[] = [];
			let shown = await goOn(
				player,
				id,
				index + 1,
				count,
				fillInWithWays(frames),
			);
			const reply: Reply = JSON.parse(frames[0] ?? "");
			shapes.push(reply.events.map((event) => event.id).join());
			for (const next of findWay(reply)) {
				shown = await choose(player, shown, `Vers ${next}`);
			}
			expect(shown.canContinue).toBe(true);
		}

		expect(shapes[1]).not.toBe(shapes[0]);
		expect(shapes[2]).not.toBe(shapes[1]);
	},
);
