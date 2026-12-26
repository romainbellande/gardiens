import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";

import { FRAMES } from "../src/chapter-frames";
import { CLASS_KEYS, type Class } from "../src/srd";
import type { StoryModel } from "../src/story-model";
import { choiceOf, type Reply, validReply } from "./chapters";
import { createCharacterOf, createLoreOfEveryRace } from "./every-race";
import { newKey, type Player, settled } from "./play";
import { chosenDice, replyWith, setupApi } from "./setup";

const dice = chosenDice();
let storyModel: StoryModel;
const api = await setupApi({
	loresFolder: await createLoreOfEveryRace(),
	storyModel: (messages, signal) => storyModel(messages, signal),
	dice,
});

const errorLog = spyOn(console, "error");
beforeEach(() => {
	errorLog.mockReset();
	errorLog.mockImplementation(() => {});
});
afterAll(() => {
	errorLog.mockRestore();
});

/** Everything the server logged as an error. */
const logged = () => errorLog.mock.calls.flat().join("\n");

/** A new Adventure with this Chapter, by default of a Fighter. */
async function start(reply: Reply, key: Class = "srd-2024_fighter") {
	storyModel = replyWith(reply);
	const player = await api.signIn();
	const character = await createCharacterOf(player, key);
	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	return { player, id, adventure: await settled(player, id) };
}

type Adventure = Awaited<ReturnType<typeof settled>>;

/** Confirms the Choice whose text ends like this. */
function confirm(player: Player, shown: Adventure, text: string) {
	return player.adventure.playTurn(request(shown, text));
}

function request({ id, chapter }: Adventure, text: string) {
	const choice = chapter?.event.choices.find((it) => it.text.endsWith(text));
	if (!chapter || !choice) throw new Error(`No Choice "${text}"`);
	return { id, turn: chapter.turn, choice: choice.id };
}

const names = (items: { name: string }[] = []) => items.map(({ name }) => name);

/** One more Item in the Chapter, which this Choice brings. */
function hide(
	reply: Reply,
	[id, position]: [string, number],
	item: NonNullable<Reply["items"]>[number],
) {
	reply.items?.push({
		name: `SECRET ${item.id}`,
		description: "Un objet.",
		...item,
	});
	const choice = choiceOf(reply, id, position);
	choice.loot = [...(choice.loot ?? []), item.id];
}

const RAPIER = {
	id: "item-rapier",
	kind: "weapon",
	key: "srd-2024_rapier",
	name: "La rapière du capitaine",
	description: "Une lame fine, gravée d’une ancre.",
};
const HALF_PLATE = {
	id: "item-plate",
	kind: "armour",
	key: "srd-2024_half-plate-armor",
	name: "La demi-plate rouillée",
	description: "L’eau y a laissé sa marque.",
};

test("a plain Choice brings Items, which the hero then carries", async () => {
	const reply = validReply();
	hide(reply, ["1a", 2], RAPIER);
	hide(reply, ["1a", 2], HALF_PLATE);
	const { player, id, adventure } = await start(reply);

	const found = await confirm(player, adventure, "longez la grève.");

	const loot = [RAPIER, HALF_PLATE].map((item) => ({
		...item,
		id: expect.any(String),
	}));
	expect<unknown>(found.chapter?.pastTurns[0]?.loot).toEqual(loot);
	expect<unknown>(found.hero).toEqual({
		...adventure.hero,
		carried: [
			...adventure.hero.carried,
			...loot.map((item) => ({ ...item, isEquipped: false })),
		],
	});
	// The same Items, so that the page can tell what became of them.
	expect(found.hero.carried.slice(-2).map(({ id }) => id)).toEqual(
		found.chapter?.pastTurns[0]?.loot.map(({ id }) => id) ?? [],
	);
	expect(await player.adventure.get({ id })).toEqual(found);
});

test.each<[string, number, string]>([
	["a success", 20, "SECRET key"],
	["a failure", 1, "SECRET potion"],
])("%s brings its own Items and no other", async (_, die, name) => {
	const { player, adventure } = await start(validReply());
	dice.choose(die);

	const found = await confirm(player, adventure, "montez sans bruit.");

	expect(names(found.chapter?.pastTurns[0]?.loot)).toEqual([name]);
	expect(names(found.hero.carried)).toEqual([
		...names(adventure.hero.carried),
		name,
	]);
});

test("a weapon and an armour that were found can replace the first ones", async () => {
	const reply = validReply();
	hide(reply, ["1a", 2], RAPIER);
	hide(reply, ["1a", 2], HALF_PLATE);
	const { player, id, adventure } = await start(reply);
	const found = await confirm(player, adventure, "longez la grève.");
	const [rapier = "", plate = ""] = found.hero.carried
		.slice(-2)
		.map(({ id }) => id);
	const act = (action: "equip" | "put-down", item: string) =>
		player.adventure.handleItem({ id, action, item });
	// Nothing is equipped by itself. Strength is +2, Dexterity +3, proficiency +2.
	expect(found.hero).toMatchObject({
		armourClass: 16,
		attackBonus: 4,
		damage: { count: 2, sides: 6 },
		damageBonus: 2,
	});

	await act("equip", rapier);
	const armed = await act("equip", plate);

	expect(armed.hero).toMatchObject({
		armourClass: 15 + 2,
		attackBonus: 5,
		damage: { count: 1, sides: 8 },
		damageBonus: 3,
	});
	const equipped = armed.hero.carried.filter(({ isEquipped }) => isEquipped);
	expect(equipped.map(({ id }) => id)).toEqual([rapier, plate]);

	await act("put-down", "starting-weapon");
	const light = await act("put-down", "starting-armour");
	expect(light.hero.nearby.map(({ id }) => id)).toEqual([
		"starting-weapon",
		"starting-armour",
	]);
	await expect(act("put-down", rapier)).rejects.toMatchObject({
		code: "CONFLICT",
	});
});

test("what was found stays in the story, whatever became of it", async () => {
	const { player, id, adventure } = await start(validReply());
	dice.choose(20);
	const found = await confirm(player, adventure, "montez sans bruit.");
	const [key] = found.chapter?.pastTurns[0]?.loot ?? [];
	if (!key) throw new Error("No loot");
	await player.adventure.handleItem({ id, action: "put-down", item: key.id });

	let shown = await confirm(player, found, "choix 1");
	for (const text of ["choix 2", "choix 1"]) {
		shown = await confirm(player, shown, text);
	}

	const reopened = await player.adventure.get({ id });
	expect(reopened.status).toBe("completed");
	expect(reopened.chapter?.pastTurns.map(({ loot }) => names(loot))).toEqual([
		["SECRET key"],
		[],
		[],
		["SECRET club"],
	]);
	expect(names(reopened.hero.carried)).toEqual([
		...names(adventure.hero.carried),
		"SECRET club",
	]);
	expect(reopened.hero.nearby).toEqual([]);
});

test("a Turn takes what was nearby, and gives its loot", async () => {
	const { player, id } = await start(validReply());
	const left = await player.adventure.handleItem({
		id,
		action: "put-down",
		item: "starting-potion-1",
	});
	dice.choose(1);

	const { hero } = await confirm(player, left, "montez sans bruit.");

	expect(hero.nearby).toEqual([]);
	expect(names(hero.carried)).toEqual([
		...names(left.hero.carried),
		"SECRET potion",
	]);
});

test("asking for the last Turn again gives its loot once", async () => {
	const { player, adventure } = await start(validReply());
	const turn = request(adventure, "montez sans bruit.");
	dice.choose(20);

	const [first, ...others] = await Promise.all(
		Array.from({ length: 8 }, () => player.adventure.playTurn(turn)),
	);

	expect(names(first?.hero.carried)).toEqual([
		...names(adventure.hero.carried),
		"SECRET key",
	]);
	for (const other of [...others, await player.adventure.playTurn(turn)]) {
		expect(other).toEqual(first as Adventure);
	}
});

test("no Item keeps the id that the model gave it", async () => {
	const ids = new Set<string>();
	for (let count = 0; count < 2; count++) {
		const { player, id, adventure } = await start(validReply());
		dice.choose(20);
		const found = await confirm(player, adventure, "montez sans bruit.");
		const [key] = found.chapter?.pastTurns[0]?.loot ?? [];
		expect(key?.id).toMatch(/^[\da-f]{8}-/);
		ids.add(key?.id ?? "");

		// The one of the model means nothing, before and after the Item is found.
		for (const item of ["item-key", "item-potion"]) {
			await expect(
				player.adventure.handleItem({ id, action: "put-down", item }),
			).rejects.toMatchObject({ code: "BAD_REQUEST" });
		}
	}
	expect(ids.size).toBe(2);
});

type Rule = [string, (reply: Reply) => void, string, Class?];

/** One of the Items of the reply, to change. */
function itemOf(reply: Reply, id: string) {
	const found = reply.items?.find((item) => item.id === id);
	if (!found) throw new Error(`No Item ${id}`);
	return found;
}

test.each<Rule>([
	[
		"2 Items",
		(r) => {
			r.items?.pop();
			delete choiceOf(r, "4b", 1).loot;
		},
		"2 Items",
	],
	["no list of Items", (r) => delete r.items, "0 Items"],
	[
		"13 Items",
		(r) => {
			for (let index = 0; index < 10; index++) {
				const position = 1 + (index % 3);
				const event = ["2a", "2b", "2c", "3a"][Math.floor(index / 3)] ?? "";
				hide(r, [event, position], { id: `item-${index}`, kind: "story" });
			}
		},
		"13 Items",
	],
	[
		"4 Items on one exit",
		(r) => {
			for (const id of ["item-1", "item-2", "item-3", "item-4"]) {
				hide(r, ["2a", 1], { id, kind: "story" });
			}
		},
		'Event "2a", Choice 1: its "loot" has 4 Items',
	],
	[
		"an Item that is never found",
		(r) => delete choiceOf(r, "4b", 1).loot,
		'"item-club" is never found',
	],
	[
		"a loot that is no Item",
		(r) => (choiceOf(r, "2a", 1).loot = ["item-sword"]),
		'Event "2a", Choice 1: its "loot" has "item-sword"',
	],
	[
		"an Item found twice on a path",
		(r) => (choiceOf(r, "2c", 1).loot = ["item-club"]),
		'finds the Item "item-club" twice: Event "2c", Choice 1, then Event "4b", Choice 1',
	],
	[
		"an Item found twice on a path, once by failing",
		(r) => (choiceOf(r, "2a", 1).loot = ["item-potion"]),
		'finds the Item "item-potion" twice: Event "1a", Choice 3, failure, then Event "2a", Choice 1',
	],
	[
		"an Item found twice at once",
		(r) => (choiceOf(r, "4b", 1).loot = ["item-club", "item-club"]),
		'finds the Item "item-club" twice',
	],
	[
		"two Items with one id",
		(r) => (itemOf(r, "item-club").id = "item-key"),
		'Several Items have the id "item-key"',
	],
	[
		"an Item without an id",
		(r) => (itemOf(r, "item-club").id = ""),
		"position 3 has no id",
	],
	[
		"the id of an Item the hero carries",
		(r) => {
			itemOf(r, "item-club").id = "starting-potion-1";
			choiceOf(r, "4b", 1).loot = ["starting-potion-1"];
		},
		'"starting-potion-1" has the id of one that the hero carries',
	],
	[
		"an Item without a name",
		(r) => (itemOf(r, "item-key").name = "..."),
		"no name",
	],
	[
		"an Item without a description",
		(r) => delete itemOf(r, "item-key").description,
		"no description",
	],
	[
		"an Item of an unknown kind",
		(r) => (itemOf(r, "item-key").kind = "relique"),
		'"relique" is not a kind',
	],
	[
		"a weapon that is not in the table",
		(r) => (itemOf(r, "item-club").key = "srd-2024_dart"),
		'"srd-2024_dart" is not a weapon key',
	],
	[
		"a weapon without a key",
		(r) => delete itemOf(r, "item-club").key,
		"is not a weapon key",
	],
	[
		"a weapon that the class cannot use",
		(r) => (itemOf(r, "item-club").key = "srd-2024_longsword"),
		'"srd-2024_longsword" is not a weapon key that this hero can use',
		"srd-2024_monk",
	],
	[
		"an armour that is not in the table",
		(r) => hide(r, ["2a", 1], { ...HALF_PLATE, key: "srd-2024_shield" }),
		'"srd-2024_shield" is not an armour key',
	],
	[
		"an armour that the class cannot use",
		(r) => hide(r, ["2a", 1], HALF_PLATE),
		"is not an armour key that this hero can use",
		"srd-2024_bard",
	],
	[
		"an armour for a class that wears none",
		(r) => hide(r, ["2a", 1], { ...HALF_PLATE, key: "srd-2024_leather-armor" }),
		"cannot use any armour",
		"srd-2024_wizard",
	],
])("a Chapter with %s is refused", async (...rule) => {
	const [, change, problem, key] = rule;
	const reply = validReply();
	change(reply);

	const { adventure } = await start(reply, key);

	expect(adventure).toMatchObject({
		status: "generation_failed",
		chapter: null,
	});
	expect(logged()).toContain(problem);
});

test("the Items of a Chapter can reach every limit", async () => {
	const reply = validReply();
	// 12 Items, 3 of them on one exit.
	for (let index = 0; index < 9; index++) {
		const event = ["2a", "2b", "2c"][Math.floor(index / 3)] ?? "";
		hide(reply, [event, 1], { id: `item-${index}`, kind: "story" });
	}
	// One Item on several ways that exclude each other.
	for (const id of ["4a", "4c"]) {
		choiceOf(reply, id, 1).loot = ["item-club"];
	}
	choiceOf(reply, "4b", 2).loot = ["item-club"];

	const { adventure } = await start(reply);

	expect(logged()).toBe("");
	expect(adventure.status).toBe("in_progress");
});

test.each(CLASS_KEYS)(
	"every frame gives a %s a valid Chapter once filled in, each of another shape",
	async (key) => {
		const wearsArmour = !["monk", "sorcerer", "wizard"].includes(
			key.slice("srd-2024_".length),
		);
		const frames: string[] = [];
		storyModel = async ([instructions]) => {
			const prompt = instructions?.content ?? "";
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
				.replaceAll('"skill": "..."', '"skill": "arcana"')
				.replaceAll('"..."', '"Encore."');
			return { text: filled, isCutOff: false };
		};
		const player = await api.signIn();
		const character = await createCharacterOf(player, key);

		for (const _ of FRAMES) {
			const { id } = await player.adventure.create({
				key: newKey(),
				character: character.id,
			});
			const { status } = await settled(player, id);
			expect(logged()).toBe("");
			expect(status).toBe("in_progress");
		}

		expect(new Set(frames).size).toBe(FRAMES.length);
		for (const frame of frames) {
			expect(frame.includes('"kind": "armour"')).toBe(wearsArmour);
		}
	},
);

test("a Chapter stored before there were Items is still played and reread", async () => {
	const { player, id, adventure } = await start(validReply());
	const second = await confirm(player, adventure, "longez la grève.");

	await api.backToMvp(id);

	expect(await player.adventure.get({ id })).toEqual(second);
	let shown = second;
	// The last one brings a club in the Chapter of today.
	for (const text of ["choix 1", "choix 2", "choix 1"]) {
		shown = await confirm(player, shown, text);
	}
	expect(shown).toMatchObject({
		status: "completed",
		hero: adventure.hero,
		chapter: {
			pastTurns: Array.from({ length: 4 }, () => ({ loot: [] })),
			event: { ending: "victory" },
		},
	});
	expect(await player.adventure.get({ id })).toEqual(shown);
});
