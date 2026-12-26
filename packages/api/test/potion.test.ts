import { expect, test } from "bun:test";
import { putFight } from "./chapters";
import {
	type Action,
	type Adventure,
	ask,
	lastRound,
	setupFights,
} from "./fights";
import type { Player } from "./play";

const { api, dice, meet } = await setupFights();

const conflict = { code: "CONFLICT" };
const badRequest = { code: "BAD_REQUEST" };

const POTION = "starting-potion-1";
const OTHER_POTION = "starting-potion-2";

const drink = (player: Player, id: string, item: string) =>
	player.adventure.handleItem({ id, action: "drink", item });

/** Of a fight in the last step before the Endings. */
const LAST_EXITS = { victory: "5a", defeat: "5b", flight: "5b" };

/** The ids of the potions the hero carries. */
const potions = ({ hero }: Adventure) =>
	hero.carried.filter(({ kind }) => kind === "potion").map(({ id }) => id);

/** 2d4 + 2. */
const healing = (...values: [number, number]) => ({
	sides: 4,
	values,
	bonus: 2,
	total: values[0] + values[1] + 2,
});

/** A monk who fled with 1 of their 9 hit points, and is now in 4c. */
async function wounded() {
	const { player, id, play } = await meet();
	const fled = await play([1, 20, 10, 1, 10, 1], "flee");
	expect(fled.hero.hitPoints).toBe(1);
	return { player, id, fled };
}

test("a wounded hero drinks a potion between two Events", async () => {
	const { player, id, fled } = await wounded();
	dice.choose(1, 3);

	const healed = await drink(player, id, POTION);

	expect(dice.rolled()).toEqual([4, 4]);
	expect(healed).toEqual({
		...fled,
		hero: {
			...fled.hero,
			hitPoints: 7,
			carried: fled.hero.carried.filter((item) => item.id !== POTION),
			drunk: [
				{
					id: POTION,
					name: "Potion de guérison",
					healing: healing(1, 3),
					regained: 6,
				},
			],
		},
	});
	expect(await player.adventure.get({ id })).toEqual(healed);
});

test("a potion gives back no more than the hero lost", async () => {
	const { player, id } = await wounded();
	dice.choose(1, 3, 4, 4);
	await drink(player, id, POTION);

	const { hero } = await drink(player, id, OTHER_POTION);

	expect(hero).toMatchObject({ hitPoints: 9, maxHitPoints: 9 });
	expect(hero.drunk).toMatchObject([
		{ id: POTION, regained: 6 },
		{ id: OTHER_POTION, healing: { total: 10 }, regained: 2 },
	]);
});

test("asking again for the same potion shows the same dice", async () => {
	const { player, id } = await wounded();
	dice.choose(4, 4, 1, 1);
	const healed = await drink(player, id, POTION);
	// At full hit points, a new potion would be refused.
	expect(healed.hero.hitPoints).toBe(9);

	const answers = await Promise.all(
		Array.from({ length: 5 }, () => drink(player, id, POTION)),
	);

	for (const answer of answers) expect(answer).toEqual(healed);
	expect(dice.rolled()).toHaveLength(2);
	// Nothing brings it back.
	for (const action of ["take", "put-down"] as const) {
		await expect(
			player.adventure.handleItem({ id, action, item: POTION }),
		).rejects.toMatchObject(conflict);
	}
});

test("the same potion asked for many times at once is drunk once", async () => {
	const { player, id } = await wounded();
	dice.choose(1, 1);

	const [first, ...others] = await Promise.all(
		Array.from({ length: 8 }, () => drink(player, id, POTION)),
	);

	expect(first?.hero.hitPoints).toBe(5);
	for (const other of others) expect(other).toEqual(first as Adventure);
	expect(dice.rolled()).toHaveLength(2);
});

test("only a potion that the hero carries and needs can be drunk", async () => {
	const { player, id, met } = await meet();
	dice.choose(1, 1);
	// At full hit points.
	await expect(drink(player, id, POTION)).rejects.toMatchObject(conflict);
	expect(await player.adventure.get({ id })).toEqual(met);

	const { player: other, id: otherId } = await wounded();
	const left = await other.adventure.handleItem({
		id: otherId,
		action: "put-down",
		item: POTION,
	});
	dice.choose(1, 1);
	await expect(drink(other, otherId, POTION)).rejects.toMatchObject(conflict);
	for (const item of ["starting-weapon", crypto.randomUUID()]) {
		await expect(drink(other, otherId, item)).rejects.toMatchObject(badRequest);
	}
	expect(dice.rolled()).toEqual([]);
	expect(await other.adventure.get({ id: otherId })).toEqual(left);
});

test("a hero who survived the Ending can still drink", async () => {
	const { player, id, play } = await meet({ exits: { defeat: "5a" } });
	const lost = await play([1, 20, 20, 4, 4], "attack");
	expect(lost).toMatchObject({ status: "completed", hero: { hitPoints: 1 } });
	dice.choose(1, 1);

	expect((await drink(player, id, POTION)).hero.hitPoints).toBe(5);
});

test("a potion of a Round works before an enemy that acts first", async () => {
	const { player, id, play } = await meet();
	const hurt = await play([1, 20, 10, 2, 2], "attack");
	expect(hurt.hero.hitPoints).toBe(4);

	// Back to 8, and then hit for 7: without the potion, a defeat.
	const shown = await play([1, 1, 10, 4, 8, 1], "attack", POTION);

	expect(dice.rolled()).toEqual([4, 4, 20, 4, 20, 6]);
	expect(lastRound(shown)).toMatchObject({
		action: "attack",
		potion: {
			id: POTION,
			name: "Potion de guérison",
			healing: healing(1, 1),
			regained: 4,
		},
		first: "enemy",
		attacks: [{ by: "enemy" }, { by: "hero", isHit: true }],
		hitPoints: { hero: 1, enemy: 3 },
		result: null,
	});
	expect(shown.hero.hitPoints).toBe(1);
	expect(potions(shown)).toEqual([OTHER_POTION]);
	// With the Round, and not twice.
	expect(shown.hero.drunk).toEqual([]);

	// Still there when rereading.
	const won = await play([2, 8, 1], "attack");
	expect(won.chapter?.pastTurns.at(-1)?.fight?.rounds).toMatchObject([
		{ potion: null },
		{ potion: { healing: healing(1, 1), regained: 4 } },
		{ potion: null },
	]);
	expect(await player.adventure.get({ id })).toEqual(won);
});

test("a potion of a Round gives back no more than the hero lost", async () => {
	const { play } = await meet();
	await play([20, 1, 2, 10, 2], "attack");

	const shown = await play([4, 4, 2, 2], "attack", POTION);

	expect(lastRound(shown).potion).toMatchObject({
		healing: { total: 10 },
		regained: 5,
	});
	expect(shown.hero.hitPoints).toBe(9);
});

test("a potion can be drunk before a flight, and even in the first Round", async () => {
	const { play } = await meet({
		// Two fights in a row, to start one with a wound.
		change: (reply) => putFight(reply, "4a", "giant-rat", LAST_EXITS),
	});
	await play([1, 20, 10, 2, 20, 1, 3], "attack");

	const fled = await play([2, 2, 20, 1, 10, 1], "flee", POTION);

	expect(dice.rolled()).toEqual([4, 4, 20, 20, 20, 4]);
	expect(lastRound(fled)).toMatchObject({
		action: "flee",
		potion: { regained: 5 },
		initiative: { hero: { values: [20] } },
		result: "flight",
		// 4, then 9, then 5.
		hitPoints: { hero: 5 },
	});
});

test("a Round refused for its potion rolls nothing and uses nothing", async () => {
	const { player, id, met, play } = await meet();
	const refuse = async (
		shown: Adventure,
		potion: string,
		error: { code: string },
	) => {
		dice.choose(1, 1, 1, 1, 1, 1, 1);
		for (const action of ["attack", "flee"] as Action[]) {
			await expect(
				player.adventure.playTurn(ask(shown, action, potion)),
			).rejects.toMatchObject(error);
		}
		expect(dice.rolled()).toEqual([]);
		expect(await player.adventure.get({ id })).toEqual(shown);
	};

	// At full hit points, even if the enemy could hit first.
	await refuse(met, POTION, conflict);
	const hurt = await play([20, 1, 2, 10, 2], "attack");
	await refuse(hurt, "starting-weapon", badRequest);
	await refuse(hurt, crypto.randomUUID(), badRequest);
	await refuse(hurt, "", badRequest);

	const healed = await play([1, 1, 2, 10, 1], "attack", POTION);
	expect(healed.hero.hitPoints).toBe(4);
	await refuse(healed, POTION, conflict);
});

test("a nearby potion cannot be drunk in a Round", async () => {
	const { player, id, play } = await meet({
		exits: { victory: "4b", defeat: "4a" },
		change: (reply) => putFight(reply, "4a", "giant-rat", LAST_EXITS),
	});
	const lost = await play([1, 20, 20, 4, 4], "attack");
	expect(lost.hero.hitPoints).toBe(1);
	const left = await player.adventure.handleItem({
		id,
		action: "put-down",
		item: POTION,
	});

	await expect(
		player.adventure.playTurn(ask(left, "attack", POTION)),
	).rejects.toMatchObject(conflict);

	// The refused Round did not take what is nearby either.
	expect(await player.adventure.get({ id })).toEqual(left);
});

test("the same Round with another potion, or without it, is a conflict", async () => {
	const { player, id, play } = await meet();
	const hurt = await play([20, 1, 2, 10, 2], "attack");
	const played = await play([1, 1, 2, 2], "attack", POTION);

	for (const [action, potion] of [
		["attack", OTHER_POTION],
		["attack", undefined],
		["flee", POTION],
	] as const) {
		await expect(
			player.adventure.playTurn(ask(hurt, action, potion)),
		).rejects.toMatchObject(conflict);
	}
	expect(await player.adventure.playTurn(ask(hurt, "attack", POTION))).toEqual(
		played,
	);
	expect(dice.rolled()).toHaveLength(4);

	// And the other way round: the last Round had none.
	const next = await play([2, 2], "attack");
	await expect(
		player.adventure.playTurn(ask(played, "attack", OTHER_POTION)),
	).rejects.toMatchObject(conflict);
	expect(await player.adventure.get({ id })).toEqual(next);
});

test("nobody else can drink a Player's potion", async () => {
	const { player, id, fled } = await wounded();

	await expect(drink(await api.signIn(), id, POTION)).rejects.toMatchObject({
		code: "NOT_FOUND",
	});

	expect(await player.adventure.get({ id })).toEqual(fled);
});
