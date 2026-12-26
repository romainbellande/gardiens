import { expect, test } from "bun:test";

import { choose } from "./fights";
import { playTo } from "./play";
import { ids, names, objects, replyWithLoot, setupStories } from "./stories";

const { start, logged } = await setupStories();

const conflict = { code: "CONFLICT" };
const badRequest = { code: "BAD_REQUEST" };

const bag = (id: string, capacity: number) => ({ id, kind: "bag", capacity });

test("a bag gives places and takes none", async () => {
	const { player, id, adventure } = await start(
		replyWithLoot([bag("item-sack", 30)]),
	);
	expect(adventure.hero).toMatchObject({ capacity: 20, bag: null });

	const found = await choose(player, adventure, "longez la grève.");

	const [loot] = found.chapter?.pastTurns[0]?.loot ?? [];
	expect(loot).toEqual({
		id: expect.stringMatching(/^[\da-f]{8}-/),
		kind: "bag",
		capacity: 30,
		name: "SECRET item-sack",
		description: "Un objet.",
	});
	expect(found.hero).toEqual({
		...adventure.hero,
		capacity: 30,
		bag: {
			id: loot?.id ?? "",
			name: "SECRET item-sack",
			description: "Un objet.",
			capacity: 30,
		},
	});
	expect(await player.adventure.get({ id })).toEqual(found);
	// It is not left behind like an Item that stayed nearby.
	const next = await choose(player, found, "choix 1");
	expect(next.hero).toEqual(found.hero);
});

test("a bag can only be kept", async () => {
	const { player, id, adventure, act } = await start(
		replyWithLoot([bag("item-sack", 30)]),
	);
	const found = await choose(player, adventure, "longez la grève.");
	const sack = found.hero.bag?.id ?? "";

	for (const action of ["put-down", "equip", "take-off", "drink"] as const) {
		await expect(act(action, sack)).rejects.toMatchObject(badRequest);
	}
	expect(await act("take", sack)).toEqual(found);
	expect(await player.adventure.get({ id })).toEqual(found);
});

/** The hero in the second Chapter, with 20 Items for 20 places. */
async function fillUp(third: Parameters<typeof replyWithLoot>[number]) {
	const three = (prefix: string) => objects(prefix, 3);
	const started = await start(
		replyWithLoot(three("a"), three("b"), three("c"), three("d")),
	);
	const { player, adventure, goOn } = started;
	await playTo(player, adventure, "other");
	const second = await goOn(
		1,
		replyWithLoot(three("e"), objects("f", 2), third, objects("g", 3)),
	);
	const way = await choose(player, second, "longez la grève.");
	const full = await choose(player, way, "choix 1");
	expect(full.hero.carried).toHaveLength(20);
	expect(full.hero).toMatchObject({ capacity: 20, nearby: [] });
	return { ...started, full };
}

test("a bag makes room for the Items of the same loot, before and after it", async () => {
	const { player, full } = await fillUp([
		{ id: "before" },
		bag("item-sack", 30),
		{ id: "after" },
	]);

	const found = await choose(player, full, "choix 1");

	expect(found.hero).toMatchObject({ capacity: 30, nearby: [] });
	expect(names(found.hero.carried)).toEqual([
		...names(full.hero.carried),
		"SECRET before",
		"SECRET after",
	]);
	// The story still tells them in its own order.
	expect(names(found.chapter?.pastTurns.at(-1)?.loot ?? [])).toEqual([
		"SECRET before",
		"SECRET item-sack",
		"SECRET after",
	]);
});

test("without a bag, the same Items do not fit", async () => {
	const { player, full } = await fillUp([{ id: "before" }, { id: "after" }]);

	const found = await choose(player, full, "choix 1");

	expect(found.hero.carried).toEqual(full.hero.carried);
	expect(names(found.hero.nearby)).toEqual(["SECRET before", "SECRET after"]);
});

test("the places of a bag count like the others, potions of the next Chapter included", async () => {
	const { player, full, act, goOn } = await fillUp([bag("item-sack", 30)]);
	const found = await choose(player, full, "choix 1");
	for (const potion of ["starting-potion-1", "starting-potion-2"]) {
		await act("put-down", potion);
	}
	const ended = await choose(
		player,
		await player.adventure.get({ id: found.id }),
		"choix 1",
	);
	// 18 were left, and the last loot has 3.
	expect(ended.hero.carried).toHaveLength(21);

	const third = await goOn(
		2,
		replyWithLoot(objects("h", 3), objects("i", 3), objects("j", 3)),
	);

	expect(third.hero).toMatchObject({ capacity: 30, bag: found.hero.bag });
	expect(third.hero.carried).toHaveLength(23);
	let shown = await choose(player, third, "longez la grève.");
	shown = await choose(player, shown, "choix 1");
	expect(shown.hero.carried).toHaveLength(29);
	shown = await choose(player, shown, "choix 1");
	expect(shown.hero.carried).toHaveLength(30);
	expect(shown.hero.nearby).toHaveLength(2);
	const [left = ""] = ids(shown.hero.nearby);
	await expect(act("take", left)).rejects.toMatchObject(conflict);
});

test("a larger bag replaces the one before it at once", async () => {
	const { player, adventure, act, goOn } = await start(
		replyWithLoot([bag("item-sack", 30)]),
	);
	const ended = await playTo(player, adventure, "other");
	const second = await goOn(1, replyWithLoot([bag("item-trunk", 40)]));
	expect(second.hero.bag).toEqual(ended.hero.bag);

	const { hero } = await choose(player, second, "longez la grève.");

	expect(hero).toEqual({
		...second.hero,
		capacity: 40,
		bag: {
			id: expect.any(String),
			name: "SECRET item-trunk",
			description: "Un objet.",
			capacity: 40,
		},
	});
	for (const action of ["take", "put-down"] as const) {
		await expect(act(action, ended.hero.bag?.id ?? "")).rejects.toMatchObject(
			conflict,
		);
	}
});

test.each([
	[30, 30, "Use one of: 40"],
	[40, 30, "no bag is larger"],
	[40, 40, "no bag is larger"],
])(
	"a hero with a bag of %i places is offered none of %i",
	async (first, second, problem) => {
		const { player, id, adventure, goOn, retry } = await start(
			replyWithLoot([bag("item-sack", first)]),
		);
		const ended = await playTo(player, adventure, "other");

		const refused = await goOn(1, replyWithLoot([bag("item-trunk", second)]));

		expect(refused).toEqual({
			...ended,
			status: "generation_failed",
			canContinue: false,
		});
		expect(logged()).toContain(`Item "item-trunk": `);
		expect(logged()).toContain(problem);
		await retry(replyWithLoot());
		expect(await player.adventure.get({ id })).toMatchObject({
			chapter: { number: 2 },
			hero: { capacity: first },
		});
	},
);
