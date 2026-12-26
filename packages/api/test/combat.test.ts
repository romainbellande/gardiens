import { expect, test } from "bun:test";

import { choiceOf, eventOf, putFight } from "./chapters";
import {
	type Action,
	type Adventure,
	ask,
	choose,
	lastRound,
	setupFights,
} from "./fights";
import type { Modifiers } from "./recorded-dnd-mcp";

const { api, dice, meet, start } = await setupFights();

const conflict = { code: "CONFLICT" };
const badRequest = { code: "BAD_REQUEST" };

/** A roll of one d20. */
const d20 = (value: number, bonus: number) => ({
	sides: 20,
	values: [value],
	bonus,
	total: value + bonus,
});

/** Who attacked, in order. */
const attackers = (shown: Adventure) =>
	lastRound(shown).attacks.map(({ by }) => by);

test("the hero meets the enemy before any Round", async () => {
	const { met } = await meet();

	expect(met.chapter).toMatchObject({ turn: 3 });
	expect(met.chapter?.event).toEqual({
		text: "SECRET 3a",
		ending: null,
		choices: [],
		fight: {
			enemy: {
				name: "giant-rat",
				description: "Un ennemi.",
				hitPoints: 7,
				maxHitPoints: 7,
			},
			rounds: [],
			result: null,
		},
	});
});

test("a fight goes on Round after Round, up to a victory", async () => {
	const { player, id, met, play } = await meet();

	const first = await play([12, 5, 11, 1, 10, 2], "attack");

	const firstRound = {
		action: "attack",
		potion: null,
		initiative: { hero: d20(12, 3), enemy: d20(5, 3) },
		first: "hero",
		attacks: [
			{
				by: "hero",
				roll: d20(11, 5),
				armourClass: 13,
				isHit: true,
				isCritical: false,
				damage: { sides: 6, values: [1], bonus: 3, total: 4 },
			},
			{
				by: "enemy",
				roll: d20(10, 5),
				armourClass: 15,
				isHit: true,
				isCritical: false,
				damage: { sides: 4, values: [2], bonus: 3, total: 5 },
			},
		],
		hitPoints: { hero: 4, enemy: 3 },
		result: null,
	};
	expect(dice.rolled()).toEqual([20, 20, 20, 6, 20, 4]);
	expect<unknown>(first).toEqual({
		...met,
		hero: { ...met.hero, hitPoints: 4 },
		chapter: {
			...met.chapter,
			turn: 4,
			event: {
				...met.chapter?.event,
				fight: {
					enemy: { ...met.chapter?.event.fight?.enemy, hitPoints: 3 },
					rounds: [firstRound],
					result: null,
				},
			},
		},
	});
	// Closing the browser in the middle loses nothing.
	expect(await player.adventure.get({ id })).toEqual(first);

	const won = await play([8, 2], "attack");

	const secondRound = {
		action: "attack",
		potion: null,
		initiative: null,
		first: "hero",
		attacks: [
			{
				by: "hero",
				roll: d20(8, 5),
				armourClass: 13,
				isHit: true,
				isCritical: false,
				damage: { sides: 6, values: [2], bonus: 3, total: 5 },
			},
		],
		// Never below 0.
		hitPoints: { hero: 4, enemy: 0 },
		result: "victory",
	};
	// The wounds stay.
	expect(won.hero).toEqual(first.hero);
	expect(won.status).toBe("in_progress");
	expect(won.chapter).toMatchObject({
		turn: 5,
		event: { text: "SECRET 4a", fight: null },
	});
	expect<unknown>(won.chapter?.pastTurns).toEqual([
		...(met.chapter?.pastTurns ?? []),
		{
			number: 3,
			event: "SECRET 3a",
			choice: null,
			roll: null,
			fight: {
				enemy: {
					name: "giant-rat",
					description: "Un ennemi.",
					hitPoints: 0,
					maxHitPoints: 7,
				},
				rounds: [firstRound, secondRound],
				result: "victory",
			},
			consequence: "SECRET 3a-victory",
			loot: [],
		},
	]);
	expect(await player.adventure.get({ id })).toEqual(won);
});

test("a fight is one passage, whatever its Rounds", async () => {
	const { player, id, play } = await meet();
	// Three Rounds without a hit, then a hit that kills.
	await play([20, 1, 2, 2], "attack");
	await play([2, 2], "attack");
	await play([2, 2], "attack");
	const won = await play([20, 6, 6], "attack");

	const next = await choose(player, won, "choix 1");

	expect(next).toMatchObject({ status: "completed", chapter: { turn: 8 } });
	const { pastTurns = [] } = (await player.adventure.get({ id })).chapter ?? {};
	expect(
		pastTurns.map(({ number, event, fight, consequence }) => [
			number,
			event,
			fight?.rounds.length,
			consequence,
		]),
	).toEqual([
		[1, expect.any(String), undefined, "SECRET 1a-2"],
		[2, "SECRET 2b", undefined, "SECRET 2b-1"],
		[3, "SECRET 3a", 4, "SECRET 3a-victory"],
		[4, "SECRET 4a", undefined, "SECRET 4a-1"],
	]);
});

// The hero has +3, the cultist +1.
test.each<[string, number, number, "hero" | "enemy"]>([
	["the hero, with the higher total", 9, 10, "hero"],
	["the hero, on a tie", 8, 10, "hero"],
	["the enemy, with the higher total", 8, 11, "enemy"],
])("%s, acts first for the whole fight", async (...row) => {
	const [, heroDie, enemyDie, first] = row;
	const { play } = await meet({ enemy: "cultist" });

	const shown = await play([heroDie, enemyDie, 2, 2], "attack");

	expect(lastRound(shown)).toMatchObject({
		initiative: { hero: d20(heroDie, 3), enemy: d20(enemyDie, 1) },
		first,
	});
	const order =
		first === "hero" ? (["hero", "enemy"] as const) : ["enemy", "hero"];
	expect<string[]>(attackers(shown)).toEqual([...order]);

	const next = await play([2, 2], "attack");
	expect(lastRound(next)).toMatchObject({ initiative: null, first });
	expect<string[]>(attackers(next)).toEqual([...order]);
});

test("a low Dexterity counts in the initiative", async () => {
	const { play } = await meet({
		enemy: "zombie",
		modifiers: { dexterity: -3 },
	});

	const { initiative, first } = lastRound(await play([10, 10, 2, 2], "attack"));

	expect(initiative).toEqual({ hero: d20(10, -3), enemy: d20(10, -2) });
	expect(first).toBe("enemy");
});

// Against the giant rat: the hero needs 13 with +5, the enemy 15 with +5.
test.each<[string, number[], object, number]>([
	["on the armour class exactly", [8, 1], { isHit: true, total: 13 }, 3],
	["one point below", [7], { isHit: false, total: 12 }, 7],
])("an attack of the hero %s", async (_, rolls, expected, left) => {
	const { play } = await meet();

	// The enemy misses.
	const shown = await play([20, 1, ...rolls, 2], "attack");

	const [attack] = lastRound(shown).attacks;
	expect({ ...attack, ...attack?.roll }).toMatchObject(expected);
	expect(attack?.isCritical).toBe(false);
	expect(attack?.damage === null).toBe(rolls.length === 1);
	expect(shown.chapter?.event.fight?.enemy.hitPoints).toBe(left);
});

test.each<[string, number[], boolean, number]>([
	["on the armour class exactly", [10, 1], true, 9 - 4],
	["one point below", [9], false, 9],
])("an attack of the enemy %s", async (_, rolls, isHit, left) => {
	const { play } = await meet();

	const shown = await play([20, 1, 2, ...rolls], "attack");

	expect(lastRound(shown).attacks[1]).toMatchObject({ armourClass: 15, isHit });
	expect(shown.hero.hitPoints).toBe(left);
});

test("a natural 1 misses, even when its total is enough", async () => {
	const { play } = await meet({
		enemy: "zombie",
		modifiers: { strength: 5, dexterity: -5, wisdom: -5 },
	});

	const { attacks } = lastRound(await play([1, 20, 1, 1], "attack"));

	expect(attacks).toMatchObject([
		{ by: "enemy", roll: { total: 4 }, armourClass: 0, isHit: false },
		{ by: "hero", roll: { total: 8 }, armourClass: 8, isHit: false },
	]);
	expect(attacks.map(({ damage }) => damage)).toEqual([null, null]);
});

// Nobody has an armour class that a 20 would not reach anyway.
test("a natural 20 is a critical hit, with twice the dice", async () => {
	// The greatsword of a fighter has 2d6, and Strength is +2.
	const { play } = await meet({ hero: "fighter", enemy: "zombie" });

	const shown = await play([20, 1, 20, 1, 1, 2, 3, 20, 4, 1], "attack");

	expect(lastRound(shown).attacks).toEqual([
		{
			by: "hero",
			roll: d20(20, 4),
			armourClass: 8,
			isHit: true,
			isCritical: true,
			// The bonus counts once.
			damage: { sides: 6, values: [1, 1, 2, 3], bonus: 2, total: 9 },
		},
		{
			by: "enemy",
			roll: d20(20, 3),
			armourClass: 16,
			isHit: true,
			isCritical: true,
			damage: { sides: 8, values: [4, 1], bonus: 1, total: 6 },
		},
	]);
	expect(lastRound(shown).hitPoints).toEqual({ hero: 6, enemy: 6 });
});

test("a hit never gives hit points back", async () => {
	const { play } = await meet({
		hero: "fighter",
		enemy: "zombie",
		modifiers: { strength: -4 },
	});

	const shown = await play([20, 1, 19, 1, 1, 2], "attack");

	expect(lastRound(shown).attacks[0]).toMatchObject({
		isHit: true,
		damage: { values: [1, 1], bonus: -4, total: 0 },
	});
	expect(shown.chapter?.event.fight?.enemy.hitPoints).toBe(15);
});

test("a hit with a found weapon can do no damage at all", async () => {
	const { player, id, met } = await meet({
		hero: "rogue",
		modifiers: { strength: -1, dexterity: 3 },
		change: (reply) => {
			choiceOf(reply, "1a", 2).loot = ["item-club"];
			delete choiceOf(reply, "4b", 1).loot;
		},
	});
	const club = met.hero.carried.find(({ name }) => name === "SECRET club");
	const item = club?.id ?? "";
	const armed = await player.adventure.handleItem({
		id,
		action: "equip",
		item,
	});
	expect(armed.hero).toMatchObject({ attackBonus: 1, damageBonus: -1 });

	// A club does 1d4, and has no Finesse.
	dice.choose(20, 1, 19, 1, 1);
	const shown = await player.adventure.playTurn(ask(armed, "attack"));

	expect(lastRound(shown)).toMatchObject({
		attacks: [
			{ isHit: true, damage: { values: [1], bonus: -1, total: 0 } },
			{ by: "enemy" },
		],
		hitPoints: { enemy: 7 },
	});
});

// Every modifier but the one that counts is too low to be the best.
test.each<[string, string, Modifiers, number, number[]]>([
	["Strength", "fighter", { strength: 1, dexterity: 4 }, 1, [6, 6]],
	["Strength", "barbarian", { strength: 1, dexterity: 4 }, 1, [12]],
	["Strength", "paladin", { strength: 1, charisma: 4 }, 1, [8]],
	["Dexterity", "ranger", { strength: 1, dexterity: 3 }, 3, [6]],
	["Dexterity", "rogue", { strength: 1, dexterity: 3 }, 3, [6]],
	["Strength", "rogue", { strength: 3, dexterity: 1 }, 3, [6]],
	["Dexterity", "monk", { strength: 1, dexterity: 3 }, 3, [6]],
	["Strength", "monk", { strength: 3, dexterity: 1 }, 3, [6]],
	["Charisma", "bard", { strength: 0, dexterity: 1, charisma: 3 }, 3, [4]],
	["Wisdom", "cleric", { strength: 0, dexterity: 4, wisdom: 3 }, 3, [6]],
	["Strength", "cleric", { strength: 3, dexterity: 4, wisdom: 1 }, 3, [6]],
	["Wisdom", "druid", { strength: 0, dexterity: 4, wisdom: 3 }, 3, [6]],
	["Charisma", "sorcerer", { strength: 0, dexterity: 4, charisma: 3 }, 3, [6]],
	["Charisma", "warlock", { strength: 0, dexterity: 4, charisma: 3 }, 3, [4]],
	["Intelligence", "wizard", { strength: 0, intelligence: 3 }, 3, [6]],
])("%s gives the attack of a %s (%j)", async (...row) => {
	const [, hero, modifiers, modifier, damageDice] = row;
	const { play } = await meet({ hero, enemy: "zombie", modifiers });

	// A hit with the lowest damage, and an enemy that misses.
	const shown = await play(
		[20, 1, 15, ...damageDice.map(() => 1), 1],
		"attack",
	);

	expect(lastRound(shown).attacks[0]).toMatchObject({
		by: "hero",
		roll: d20(15, modifier + 2),
		damage: { bonus: modifier, total: damageDice.length + modifier },
	});
	expect(dice.rolled()).toEqual([20, 20, 20, ...damageDice, 20]);
});

test("a hero who is knocked out goes on with 1 hit point", async () => {
	const { player, id, met, play } = await meet();
	// 5, then 7 of the 4 left.
	await play([20, 1, 2, 10, 2], "attack");

	const lost = await play([2, 10, 4], "attack");

	expect(lastRound(lost)).toMatchObject({
		result: "defeat",
		hitPoints: { hero: 1, enemy: 7 },
	});
	expect(lost).toMatchObject({
		status: "in_progress",
		hero: { ...met.hero, hitPoints: 1 },
		chapter: { event: { text: "SECRET 4b" } },
	});
	expect(lost.chapter?.pastTurns.at(-1)).toMatchObject({
		fight: { result: "defeat" },
		consequence: "SECRET 3a-defeat",
	});
	expect(await player.adventure.get({ id })).toEqual(lost);
});

test("a hero who dies of a fight is at 0 hit points", async () => {
	const { player, id, met, play } = await meet({ exits: { defeat: "5b" } });

	// An enemy that acts first and wins at once: the hero never attacks.
	const lost = await play([1, 20, 20, 4, 4], "attack");

	expect(attackers(lost)).toEqual(["enemy"]);
	expect(lastRound(lost)).toMatchObject({
		result: "defeat",
		hitPoints: { hero: 0, enemy: 7 },
	});
	expect(lost).toMatchObject({
		status: "completed",
		hero: { ...met.hero, hitPoints: 0 },
		chapter: { event: { text: "SECRET 5b", ending: "death" } },
	});
	expect(await player.adventure.get({ id })).toEqual(lost);
	await expect(
		player.adventure.playTurn(ask(lost, "attack")),
	).rejects.toMatchObject(conflict);
	await expect(
		player.adventure.handleItem({
			id,
			action: "drink",
			item: "starting-potion-1",
		}),
	).rejects.toMatchObject(conflict);
});

test("a fight right after another starts afresh, with the same wounds", async () => {
	const { play } = await meet({
		change: (reply) => {
			putFight(reply, "4a", "cultist", {
				victory: "5a",
				defeat: "5b",
				flight: "5b",
			});
		},
	});
	await play([1, 20, 10, 2, 2], "attack");

	const won = await play([2, 20, 1, 3], "attack");
	expect(won.hero.hitPoints).toBe(4);
	expect(won.chapter?.event.fight).toEqual({
		enemy: {
			name: "cultist",
			description: "Un ennemi.",
			hitPoints: 9,
			maxHitPoints: 9,
		},
		rounds: [],
		result: null,
	});

	const next = await play([20, 1, 2, 2], "attack");
	expect(lastRound(next)).toMatchObject({
		initiative: { hero: d20(20, 3) },
		first: "hero",
		hitPoints: { hero: 4, enemy: 9 },
	});
	expect(next.chapter?.pastTurns).toHaveLength(3);
});

test.each<[string, number[], number[], string[], number]>([
	["acts first takes one attack", [20, 1], [10, 1], ["enemy"], 5],
	[
		"acts second takes two attacks",
		[1, 20],
		[10, 1, 10, 1],
		["enemy", "enemy"],
		1,
	],
])("a hero who flees and %s", async (...row) => {
	const [, initiative, attacks, by, left] = row;
	const { player, id, play } = await meet();

	const fled = await play([...initiative, ...attacks], "flee");

	expect<string[]>(attackers(fled)).toEqual(by);
	expect(lastRound(fled)).toMatchObject({
		action: "flee",
		result: "flight",
		hitPoints: { hero: left, enemy: 7 },
	});
	expect(fled.hero.hitPoints).toBe(left);
	expect(fled.chapter?.event.text).toBe("SECRET 4c");
	expect(fled.chapter?.pastTurns.at(-1)).toMatchObject({
		fight: { result: "flight", enemy: { hitPoints: 7 } },
		consequence: "SECRET 3a-flight",
	});
	expect(await player.adventure.get({ id })).toEqual(fled);
});

test.each<[string, number[], string[]]>([
	["acts first takes one attack", [20, 1], ["enemy"]],
	["acts second takes two attacks", [1, 20], ["enemy", "enemy"]],
])("a hero who flees in a later Round and %s", async (_, initiative, by) => {
	const { play } = await meet();
	await play([...initiative, 2, 2], "attack");

	const fled = await play(
		by.map(() => 2),
		"flee",
	);

	expect<string[]>(attackers(fled)).toEqual(by);
	expect(lastRound(fled)).toMatchObject({
		initiative: null,
		result: "flight",
		hitPoints: { hero: 9 },
	});
	expect(fled.chapter?.event.text).toBe("SECRET 4c");
});

test.each<[string, number[], number[], number]>([
	["the only attack", [20, 1], [20, 4, 4], 1],
	["the first of two attacks", [1, 20], [20, 4, 4], 1],
	["the second of two attacks", [1, 20], [10, 2, 10, 2], 2],
])("%s can stop a flight", async (_, initiative, attacks, count) => {
	const { play } = await meet();

	const lost = await play([...initiative, ...attacks], "flee");

	expect(lastRound(lost)).toMatchObject({
		action: "flee",
		result: "defeat",
		hitPoints: { hero: 1, enemy: 7 },
	});
	expect(attackers(lost)).toHaveLength(count);
	expect(lost.chapter?.event.text).toBe("SECRET 4b");
});

test("an attack can stop a flight in a later Round", async () => {
	const { play } = await meet({ exits: { defeat: "5b" } });
	await play([20, 1, 2, 10, 2], "attack");

	const lost = await play([10, 1], "flee");

	expect(lastRound(lost)).toMatchObject({ result: "defeat" });
	expect(lost).toMatchObject({
		status: "completed",
		hero: { hitPoints: 0 },
		chapter: { event: { ending: "death" } },
	});
});

test("a stale Turn number is refused and changes nothing", async () => {
	const { player, id, met, play } = await meet();
	const second = await play([20, 1, 2, 2], "attack");
	dice.choose(10);

	// Another tab, and numbers that are not the one to play.
	await expect(
		player.adventure.playTurn(ask(met, "flee")),
	).rejects.toMatchObject(conflict);
	for (const turn of [0, 2, 5]) {
		await expect(
			player.adventure.playTurn({ ...ask(second, "attack"), turn }),
		).rejects.toMatchObject(conflict);
	}
	expect(await player.adventure.get({ id })).toEqual(second);

	const third = await play([2, 2], "attack");
	await expect(
		player.adventure.playTurn(ask(met, "attack")),
	).rejects.toMatchObject(conflict);
	expect(await player.adventure.get({ id })).toEqual(third);
});

test("the last Round sent again gives its result, without a roll", async () => {
	const { player, met, play } = await meet();
	const first = await play([20, 1, 8, 1, 2], "attack");

	expect(await player.adventure.playTurn(ask(met, "attack"))).toEqual(first);

	// The one that ends the fight too.
	const won = await play([8, 1], "attack");
	expect(won.chapter?.event.text).toBe("SECRET 4a");
	expect(await player.adventure.playTurn(ask(first, "attack"))).toEqual(won);
	expect(dice.rolled()).toHaveLength(2);
});

test("the same Turn number with another action is a conflict", async () => {
	const { player, id, met, play } = await meet();
	const played = await play([20, 1, 2, 2], "attack");

	await expect(
		player.adventure.playTurn(ask(met, "flee")),
	).rejects.toMatchObject(conflict);
	await expect(
		player.adventure.playTurn({
			id,
			turn: ask(met, "attack").turn,
			choice: crypto.randomUUID(),
		}),
	).rejects.toMatchObject(conflict);

	expect(await player.adventure.get({ id })).toEqual(played);
});

test("the same Round sent many times at once is played once", async () => {
	const { player, met } = await meet();
	dice.choose(20, 1, 8, 1, 2);

	const [first, ...others] = await Promise.all(
		Array.from({ length: 10 }, () =>
			player.adventure.playTurn(ask(met, "attack")),
		),
	);

	expect(first?.chapter?.event.fight?.rounds).toHaveLength(1);
	for (const other of others) expect(other).toEqual(first as Adventure);
	expect(dice.rolled()).toHaveLength(5);
});

test("of two different Rounds sent at once, one is played", async () => {
	const { player, id, met } = await meet();
	dice.choose(20, 1, 2, 2);

	const results = await Promise.allSettled(
		(["attack", "flee"] as Action[]).map((action) =>
			player.adventure.playTurn(ask(met, action)),
		),
	);

	const played = results.filter((it) => it.status === "fulfilled");
	expect(played).toHaveLength(1);
	expect(results.filter((it) => it.status === "rejected")).toMatchObject([
		{ reason: conflict },
	]);
	expect(await player.adventure.get({ id })).toEqual(
		played[0]?.value as Adventure,
	);
});

test("a fight takes no Choice, and nothing else takes a Round", async () => {
	const { player, id, met, play } = await meet();
	const old = met.chapter?.turn ?? 0;
	dice.choose(20, 20, 20);
	for (const choice of [crypto.randomUUID(), "4a", "victory", ""]) {
		await expect(
			player.adventure.playTurn({ id, turn: old, choice }),
		).rejects.toMatchObject(badRequest);
	}
	expect(await player.adventure.get({ id })).toEqual(met);

	const won = await play([20, 1, 20, 6, 6], "attack");
	dice.choose(20, 20, 20);
	for (const action of ["attack", "flee"] as const) {
		await expect(
			player.adventure.playTurn(ask(won, action)),
		).rejects.toMatchObject(badRequest);
	}
	// Both at once are neither.
	const { turn, round } = ask(won, "attack");
	const choice = won.chapter?.event.choices[0]?.id ?? "";
	const both = { id, turn, round, choice };
	await expect(player.adventure.playTurn(both)).rejects.toMatchObject(
		badRequest,
	);
	expect(dice.rolled()).toEqual([]);
	expect(await player.adventure.get({ id })).toEqual(won);

	// At the first Event, before any fight.
	const { player: other, adventure } = await start();
	await expect(
		other.adventure.playTurn(ask(adventure, "attack")),
	).rejects.toMatchObject(badRequest);
});

test("Items wait from the first Round to the end of the fight", async () => {
	const { player, id, met, play } = await meet({ hero: "fighter" });
	const act = (
		action: "put-down" | "take" | "take-off" | "equip" | "drink",
		item: string,
	) => player.adventure.handleItem({ id, action, item });

	// Before: the armour that is taken off no longer protects.
	expect(met.hero.armourClass).toBe(16);
	const { hero: bare } = await act("take-off", "starting-armour");
	await act("put-down", "starting-potion-1");

	const during = await play([20, 1, 2, 10, 1], "attack");
	expect(lastRound(during).attacks[1]).toMatchObject({
		armourClass: bare.armourClass,
		isHit: true,
	});
	// A Round is a Turn: what was nearby is lost.
	expect(during.hero.nearby).toEqual([]);
	for (const [action, item] of [
		["put-down", "starting-potion-2"],
		["take", "starting-potion-2"],
		["equip", "starting-armour"],
		["take-off", "starting-armour"],
		["drink", "starting-potion-2"],
	] as const) {
		await expect(act(action, item)).rejects.toMatchObject(conflict);
	}
	expect(await player.adventure.get({ id })).toEqual(during);

	const after = await play([2], "flee");
	expect(after.chapter?.event.text).toBe("SECRET 4c");
	expect((await act("equip", "starting-armour")).hero.armourClass).toBe(16);
	expect((await act("put-down", "starting-potion-2")).hero.nearby).toHaveLength(
		1,
	);
});

test("each result of a fight brings its own Items", async () => {
	for (const [rolls, action, result, name] of [
		[[20, 1, 20, 6, 6], "attack", "victory", "SECRET crown"],
		[[20, 1, 2, 20, 4, 4], "attack", "defeat", "SECRET letter"],
		[[20, 1, 2], "flee", "flight", undefined],
	] as const) {
		const { player, id, met, play } = await meet({
			change: (reply) => {
				for (const item of ["crown", "letter"]) {
					reply.items?.push({
						id: `item-${item}`,
						kind: "story",
						name: `SECRET ${item}`,
						description: "Un objet.",
					});
				}
				const { fight } = eventOf(reply, "3a");
				Object.assign(fight?.victory ?? {}, { loot: ["item-crown"] });
				Object.assign(fight?.defeat ?? {}, { loot: ["item-letter"] });
			},
		});

		const ended = await play([...rolls], action);

		expect(ended.chapter?.pastTurns.at(-1)).toMatchObject({
			fight: { result },
			loot: name ? [{ name }] : [],
		});
		expect(ended.hero.carried.slice(met.hero.carried.length)).toMatchObject(
			name ? [{ name }] : [],
		);
		expect(JSON.stringify(met)).not.toMatch(/crown|letter/);
		expect(await player.adventure.get({ id })).toEqual(ended);
	}
});

test.each(["its enemy", "its whole Lore"])(
	"a fight goes on and is reread without %s",
	async (what) => {
		const { player, id, play } = await meet();
		const { slug } = (await play([20, 1, 8, 1, 2], "attack")).lore;
		const lore = api.lores.get(slug);
		if (!lore) throw new Error("No Lore");

		if (what === "its whole Lore") api.lores.delete(slug);
		else {
			const enemies = lore.enemies.filter(({ name }) => name !== "giant-rat");
			api.lores.set(slug, { ...lore, enemies });
		}

		expect(
			(await player.adventure.get({ id })).chapter?.event.fight,
		).toMatchObject({
			enemy: { name: "giant-rat", hitPoints: 3, maxHitPoints: 7 },
		});
		const won = await play([8, 1], "attack");
		expect(won.chapter?.pastTurns.at(-1)?.fight).toMatchObject({
			enemy: { name: "giant-rat", description: "Un ennemi." },
			result: "victory",
			rounds: [{ result: null }, { result: "victory" }],
		});
		expect(await player.adventure.get({ id })).toEqual(won);
		api.lores.set(slug, lore);
	},
);

test("nobody else can play a Player's fight", async () => {
	const { player, id, met } = await meet();
	const someoneElse = await api.signIn();

	await expect(
		someoneElse.adventure.playTurn(ask(met, "attack")),
	).rejects.toMatchObject({ code: "NOT_FOUND" });
	await expect(
		api.visitor.adventure.playTurn(ask(met, "attack")),
	).rejects.toMatchObject({ code: "UNAUTHORIZED" });

	expect(await player.adventure.get({ id })).toEqual(met);
});
