import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";

import type { Class } from "../src/srd";
import type { StoryModel } from "../src/story-model";
import { validReply } from "./chapters";
import { createCharacterOf, createLoreOfEveryRace } from "./every-race";
import { newKey, type Player, playTo, settled } from "./play";
import { replyWith, setupApi } from "./setup";

let storyModel: StoryModel;
const api = await setupApi({
	loresFolder: await createLoreOfEveryRace(),
	storyModel: (messages, signal) => storyModel(messages, signal),
});

const errorLog = spyOn(console, "error");
beforeEach(() => {
	storyModel = replyWith(validReply());
	errorLog.mockImplementation(() => {});
});
afterAll(() => {
	errorLog.mockRestore();
});

const SWORD = "starting-weapon";
const ARMOUR = "starting-armour";
const POTION = "starting-potion-1";
const OTHER_POTION = "starting-potion-2";

const conflict = { code: "CONFLICT" };
const badRequest = { code: "BAD_REQUEST" };

type Request = Parameters<Player["adventure"]["handleItem"]>[0];
type Action = Request["action"];
const ACTIONS: Action[] = ["put-down", "take", "equip", "take-off", "drink"];

/** A new Adventure at its first Event, by default of a Fighter in chain mail. */
async function start(key: Class = "srd-2024_fighter") {
	const player = await api.signIn();
	const character = await createCharacterOf(player, key);
	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	const adventure = await settled(player, id);
	const act = (action: Action, item: string) =>
		player.adventure.handleItem({ id, action, item });
	return { player, character, adventure, act, id };
}

type Adventure = Awaited<ReturnType<typeof settled>>;

/** Which Items are where, and which are equipped. */
function layout({ hero }: Adventure) {
	const ids = (items: { id: string }[]) => items.map(({ id }) => id);
	return {
		carried: ids(hero.carried),
		equipped: ids(hero.carried.filter(({ isEquipped }) => isEquipped)),
		nearby: ids(hero.nearby),
	};
}

const START = {
	carried: [SWORD, ARMOUR, POTION, OTHER_POTION],
	equipped: [SWORD, ARMOUR],
	nearby: [],
};

/** Plays the first Choice of the current Event. */
function playOn(player: Player, { id, chapter }: Adventure) {
	return player.adventure.playTurn({
		id,
		turn: chapter?.turn ?? 0,
		choice:
			chapter?.event.choices.find(({ skill }) => skill === null)?.id ?? "",
	});
}

test("an Item can be put down and taken back", async () => {
	const { player, adventure, act, id } = await start();
	expect(layout(adventure)).toEqual(START);

	const without = await act("put-down", POTION);

	expect(layout(without)).toEqual({
		carried: [SWORD, ARMOUR, OTHER_POTION],
		equipped: [SWORD, ARMOUR],
		nearby: [POTION],
	});
	// Nothing else changes, and it is not a Turn.
	expect({ ...without, hero: null }).toEqual({ ...adventure, hero: null });
	expect(without.hero).toEqual({
		...adventure.hero,
		carried: expect.any(Array),
		nearby: adventure.hero.carried.filter((item) => item.id === POTION),
	});
	expect(await player.adventure.get({ id })).toEqual(without);

	expect(await act("take", POTION)).toEqual(adventure);
	expect(await player.adventure.get({ id })).toEqual(adventure);
});

test("an armour can be taken off, put down, and put on again", async () => {
	const { player, character, adventure, act, id } = await start();
	const { hero } = adventure;
	expect(hero.armourClass).toBe(16);

	const bare = await act("take-off", ARMOUR);

	expect(layout(bare)).toEqual({ ...START, equipped: [SWORD] });
	// 10 and the Dexterity of the Fighter, +3. The attack stays.
	expect(bare.hero).toEqual({
		...hero,
		armourClass: 13,
		carried: expect.any(Array),
	});

	const without = await act("put-down", ARMOUR);
	expect(layout(without)).toEqual({
		carried: [SWORD, POTION, OTHER_POTION],
		equipped: [SWORD],
		nearby: [ARMOUR],
	});
	await expect(act("equip", ARMOUR)).rejects.toMatchObject(conflict);
	expect(await player.adventure.get({ id })).toEqual(without);

	expect(await act("take", ARMOUR)).toEqual(bare);
	expect(await act("equip", ARMOUR)).toEqual(adventure);
	expect((await player.adventure.get({ id })).character).toEqual(character);
});

// With the recorded builds, whose Constitution would show if it counted.
test.each<[Class, number]>([
	["srd-2024_bard", 2],
	["srd-2024_cleric", 1],
	["srd-2024_druid", 2],
	["srd-2024_fighter", 3],
	["srd-2024_warlock", 1],
	["srd-2024_paladin", 2],
	["srd-2024_ranger", 2],
	["srd-2024_rogue", 3],
])("a %s without armour has 10 and their Dexterity", async (key, dexterity) => {
	const { act } = await start(key);

	const { hero } = await act("take-off", ARMOUR);

	expect(hero.armourClass).toBe(10 + dexterity);
});

test.each([SWORD, ARMOUR])(
	"%s cannot be put down while equipped",
	async (item) => {
		const { player, adventure, act, id } = await start();

		await expect(act("put-down", item)).rejects.toMatchObject(conflict);

		expect(await player.adventure.get({ id })).toEqual(adventure);
	},
);

test.each<[Action, string]>([
	["equip", POTION],
	["take-off", POTION],
	["take-off", SWORD],
	["drink", ARMOUR],
])("the action %s makes no sense for %s", async (action, item) => {
	const { player, adventure, act, id } = await start();

	await expect(act(action, item)).rejects.toMatchObject(badRequest);

	expect(await player.adventure.get({ id })).toEqual(adventure);
});

test("an action that is already done changes nothing", async () => {
	const { adventure, act } = await start();

	// Already so at the start.
	for (const [action, item] of [
		["take", POTION],
		["equip", SWORD],
		["equip", ARMOUR],
	] as const) {
		expect(await act(action, item)).toEqual(adventure);
	}
	for (const [action, item] of [
		["put-down", POTION],
		["take-off", ARMOUR],
		["put-down", ARMOUR],
		["take", ARMOUR],
		["equip", ARMOUR],
	] as const) {
		const done = await act(action, item);
		expect(await act(action, item)).toEqual(done);
	}
});

test("what is left nearby is lost with the next Turn", async () => {
	const { player, act } = await start();
	await act("take-off", ARMOUR);
	await act("put-down", ARMOUR);
	const left = await act("put-down", POTION);

	const moved = await playOn(player, left);

	expect(layout(moved)).toEqual({
		carried: [SWORD, OTHER_POTION],
		equipped: [SWORD],
		nearby: [],
	});
	// The armour stays off, and the hero has lost nothing else.
	expect(moved.hero).toEqual({ ...left.hero, nearby: [] });

	// Not the same answer as for an Item that never was.
	for (const action of ACTIONS) {
		await expect(act(action, ARMOUR)).rejects.toMatchObject(conflict);
		for (const item of [crypto.randomUUID(), "", "\u0000"]) {
			await expect(act(action, item)).rejects.toMatchObject(badRequest);
		}
	}
	expect(layout(await playOn(player, moved))).toEqual(layout(moved));
});

test("asking again for the last Turn takes nothing that is nearby", async () => {
	const { player, adventure, act } = await start();
	await playOn(player, adventure);
	const left = await act("put-down", POTION);

	expect(await playOn(player, adventure)).toEqual(left);
});

test("Items can still be handled at an Ending the hero survived", async () => {
	const { player, adventure, act, id } = await start();
	await playTo(player, adventure, "victory");

	await act("take-off", ARMOUR);
	await act("put-down", ARMOUR);
	const left = await act("put-down", POTION);

	expect(left.status).toBe("completed");
	expect(layout(left)).toEqual({
		carried: [SWORD, OTHER_POTION],
		equipped: [SWORD],
		nearby: [ARMOUR, POTION],
	});
	expect(await player.adventure.get({ id })).toEqual(left);

	await act("take", POTION);
	await act("take", ARMOUR);
	expect(layout(await act("equip", ARMOUR))).toEqual(START);
});

test("a dead hero handles nothing", async () => {
	const { player, adventure, act, id } = await start();
	const dead = await playTo(player, adventure, "death");

	for (const action of ACTIONS) {
		await expect(act(action, ARMOUR)).rejects.toMatchObject(conflict);
	}

	expect(await player.adventure.get({ id })).toEqual(dead);
});

test("Items wait for the Chapter", async () => {
	storyModel = () => new Promise(() => {});
	const player = await api.signIn();
	const character = await createCharacterOf(player, "srd-2024_fighter");
	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	const refusesAll = async () => {
		const before = await player.adventure.get({ id });
		for (const action of ACTIONS) {
			await expect(
				player.adventure.handleItem({ id, action, item: ARMOUR }),
			).rejects.toMatchObject(conflict);
		}
		expect(await player.adventure.get({ id })).toEqual(before);
		return before.status;
	};

	expect(await refusesAll()).toBe("generating");
	// The server stopped in the middle.
	await api.minutesPass(5);
	expect(await refusesAll()).toBe("generation_failed");
	storyModel = replyWith("rien");
	await player.adventure.retry({ id });
	await settled(player, id);
	expect(await refusesAll()).toBe("generation_failed");
});

test("simultaneous actions and Turns wait for each other", async () => {
	const { player, adventure, act, id } = await start();

	await Promise.all([
		act("put-down", POTION),
		act("put-down", OTHER_POTION),
		act("take-off", ARMOUR),
	]);
	expect(layout(await player.adventure.get({ id }))).toEqual({
		carried: [SWORD, ARMOUR],
		equipped: [SWORD],
		nearby: [POTION, OTHER_POTION],
	});

	await Promise.all([
		act("take", POTION).catch(() => {}),
		playOn(player, adventure),
		act("put-down", ARMOUR),
		act("take", OTHER_POTION).catch(() => {}),
	]);
	// Whichever came first, each action was done on what the one before left. An
	// Item is only lost if the Turn found it nearby.
	const after = await player.adventure.get({ id });
	expect(after.chapter?.turn).toBe(2);
	expect(after.hero.carried.map(({ id }) => id)).not.toContain(ARMOUR);
	for (const potion of after.hero.nearby) expect(potion.id).toBe(ARMOUR);
});

test("an Adventure changes neither the Character nor their other Adventures", async () => {
	const { player, character, adventure, act } = await start();
	const other = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	const untouched = await settled(player, other.id);

	await act("take-off", ARMOUR);
	await playOn(player, await act("put-down", ARMOUR));

	expect(await player.adventure.get({ id: other.id })).toEqual(untouched);
	expect(untouched.hero).toEqual(adventure.hero);
	expect(await player.character.get({ id: character.id })).toEqual(character);
	const later = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	expect((await settled(player, later.id)).hero).toEqual(adventure.hero);
});

test("nobody else can handle the Items of a Player", async () => {
	const { player, adventure, id } = await start();
	const someoneElse = await api.signIn();
	const request = { id, action: "put-down", item: POTION } as const;
	const notFound = { code: "NOT_FOUND" };

	await expect(someoneElse.adventure.handleItem(request)).rejects.toMatchObject(
		notFound,
	);
	for (const unknown of [crypto.randomUUID(), "1", "\u0000"]) {
		await expect(
			player.adventure.handleItem({ ...request, id: unknown }),
		).rejects.toMatchObject(notFound);
	}
	await expect(api.visitor.adventure.handleItem(request)).rejects.toMatchObject(
		{ code: "UNAUTHORIZED" },
	);
	expect(await player.adventure.get({ id })).toEqual(adventure);
});

test.each<[Action, string, object]>([
	["put-down", POTION, { nearby: [POTION] }],
	["take", POTION, START],
	["equip", ARMOUR, START],
	["take-off", ARMOUR, { equipped: [SWORD] }],
])(
	"an Adventure from before heroes were stored accepts the action %s",
	async (action, item, expected) => {
		const { player, adventure, act, id } = await start();
		// Neither at its first Event, nor with a state that a Turn has just saved.
		await playOn(player, adventure);
		await api.backToMvp(id);

		const done = await act(action, item);

		expect(layout(done)).toMatchObject(expected);
		expect(await player.adventure.get({ id })).toEqual(done);
		expect((await playOn(player, done)).chapter?.turn).toBe(3);
	},
);
