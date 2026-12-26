import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";

import { FRAMES } from "../src/chapter-frames";
import { NEXT_CHAPTER_FRAMES } from "../src/next-chapter-frames";
import { CLASS_KEYS, type Class } from "../src/srd";
import { type StoryModel, StoryModelError } from "../src/story-model";
import { openReply, type Reply } from "./chapters";
import { createCharacterOf, createLoreOfEveryRace } from "./every-race";
import { newKey, playTo, settled } from "./play";
import { replyWith, setupApi } from "./setup";

let storyModel: StoryModel;
const api = await setupApi({
	loresFolder: await createLoreOfEveryRace(),
	storyModel: (messages, signal) => storyModel(messages, signal),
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

test.each(CLASS_KEYS)(
	"every frame of a next Chapter gives a %s a valid one once filled in",
	async (key) => {
		const frames: string[] = [];
		const player = await api.signIn();
		const character = await createCharacterOf(player, key);

		for (const failures of NEXT_CHAPTER_FRAMES.keys()) {
			storyModel = replyWith(openReply());
			const { id } = await player.adventure.create({
				key: newKey(),
				character: character.id,
			});
			await playTo(player, await settled(player, id), "other");
			// Each generation of the Adventure takes the next frame.
			storyModel = async () => {
				throw new StoryModelError("Wrong key", { retryAfterMs: null });
			};
			const ask = [
				() => player.adventure.startNextChapter({ id, after: 1 }),
				...Array.from(
					{ length: failures },
					() => () => player.adventure.retry({ id }),
				),
			];
			for (const [index, start] of ask.entries()) {
				if (index === failures) {
					storyModel = fillIn(frames);
					errorLog.mockReset();
				}
				await start();
				await settled(player, id);
			}
			expect(errorLog.mock.calls).toEqual([]);
			expect(await player.adventure.get({ id })).toMatchObject({
				status: "in_progress",
				chapter: { number: 2 },
			});
		}

		expect(new Set(frames).size).toBe(NEXT_CHAPTER_FRAMES.length);
		// The first Event does not start the story again.
		for (const frame of frames) {
			expect(frame).toContain(
				'"purpose": "Where the last Ending left the hero',
			);
		}
		checkFrames(frames, key);
	},
);
