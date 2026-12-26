import { expect, test } from "bun:test";

import type { SpellKey } from "../src/srd-spells";
import { putFight } from "./chapters";
import { type Adventure, ask, choose, lastRound, setupFights } from "./fights";
import { type Player, settled } from "./play";

const { api, dice, start, meet } = await setupFights();

const conflict = { code: "CONFLICT" };
const badRequest = { code: "BAD_REQUEST" };

const BOLT = "srd-2024_guiding-bolt";
const ORB = "srd-2024_chromatic-orb";
const HANDS = "srd-2024_burning-hands";
const MISSILE = "srd-2024_magic-missile";
const CURE = "srd-2024_cure-wounds";
const HEX = "srd-2024_hex";
const SMITE = "srd-2024_divine-smite";
const MARK = "srd-2024_hunters-mark";

const slotsLeft = ({ hero }: Adventure) => hero.magic?.slotsLeft;
const enemyLeft = (shown: Adventure) => lastRound(shown).hitPoints.enemy;

const cast = (player: Player, id: string, number: number, spell = CURE) =>
	player.adventure.castSpell({ id, number, spell: spell as SpellKey });

test("a hero knows the spells of their class", async () => {
	const cleric = await start({ hero: "cleric", modifiers: { wisdom: 3 } });
	expect(cleric.adventure.hero.magic).toEqual({
		ability: "wisdom",
		modifier: 3,
		attackBonus: 5,
		difficulty: 13,
		slots: 2,
		slotsLeft: 2,
		rest: "chapter",
		spells: [BOLT, CURE],
		nextCast: 1,
		casts: [],
	});

	const fighter = await start({ hero: "fighter" });
	expect(fighter.adventure.hero.magic).toBeNull();
});

test("a spell attacks in place of the weapon", async () => {
	const { met, play } = await meet({
		hero: "cleric",
		enemy: "zombie",
		modifiers: { wisdom: 3 },
	});

	const hit = await play([20, 1, 3, 1, 2, 3, 4, 2], BOLT);

	expect(dice.rolled()).toEqual([20, 20, 20, 6, 6, 6, 6, 20]);
	expect(lastRound(hit)).toMatchObject({
		action: "cast",
		spell: BOLT,
		cast: {},
		attacks: [
			{
				by: "hero",
				roll: { values: [3], bonus: 5, total: 8 },
				armourClass: 8,
				isHit: true,
				// Nothing adds to its dice.
				damage: { sides: 6, values: [1, 2, 3, 4], bonus: 0, total: 10 },
			},
			{ by: "enemy" },
		],
		hitPoints: { enemy: 5 },
	});
	expect([slotsLeft(met), slotsLeft(hit)]).toEqual([2, 1]);

	// A miss uses the spell up all the same.
	const missed = await play([1, 2], BOLT);
	expect(lastRound(missed).attacks[0]).toMatchObject({ damage: null });
	expect(slotsLeft(missed)).toBe(0);
});

test("a critical hit with a spell doubles its dice", async () => {
	const { play } = await meet({ hero: "wizard", enemy: "zombie" });

	const shown = await play([20, 1, 20, 1, 1, 1, 1, 1, 1, 2], ORB);

	expect(lastRound(shown).attacks[0]).toMatchObject({
		isCritical: true,
		damage: { sides: 8, values: [1, 1, 1, 1, 1, 1], bonus: 0, total: 6 },
	});
});

// The giant rat adds 5, and has to reach 8 + 2 + 3.
test.each<[string, number, boolean, number]>([
	["on the difficulty exactly takes half, rounded down", 8, true, 3],
	["one point below takes everything", 7, false, 7],
])("an enemy whose saving throw is %s", async (_, die, isSaved, dealt) => {
	const { play } = await meet({ hero: "sorcerer", modifiers: { charisma: 3 } });

	const rolls = [20, 1, die, 2, 2, 3];
	const shown = await play(isSaved ? [...rolls, 2] : rolls, HANDS);

	const round = lastRound(shown);
	expect(round.cast).toEqual({
		save: {
			roll: { sides: 20, values: [die], bonus: 5, total: die + 5 },
			difficulty: 13,
			isSaved,
		},
		damage: { sides: 6, values: [2, 2, 3], bonus: 0, total: 7 },
		dealt,
	});
	expect(round.hitPoints.enemy).toBe(7 - dealt);
	expect(round.result).toBe(isSaved ? null : "victory");
	expect(round.attacks).toHaveLength(isSaved ? 1 : 0);
	expect(slotsLeft(shown)).toBe(1);
});

test("a magic missile never misses", async () => {
	const { play } = await meet({ hero: "wizard", enemy: "zombie" });

	const shown = await play([20, 1, 1, 2, 4, 2], MISSILE);

	expect(lastRound(shown).cast).toEqual({
		damage: { sides: 4, values: [1, 2, 4], bonus: 3, total: 10 },
		dealt: 10,
	});
	expect(enemyLeft(shown)).toBe(5);
});

test("a mark adds to every hit until the fight ends", async () => {
	const { play } = await meet({
		hero: "warlock",
		enemy: "zombie",
		modifiers: { charisma: 3 },
	});

	// The hero casts it, then attacks in the same Round.
	const marked = await play([20, 1, 10, 1, 2, 2], HEX);
	expect(lastRound(marked)).toMatchObject({
		cast: {},
		mark: HEX,
		attacks: [
			{ by: "hero", damage: { total: 4 }, extraDamage: { total: 2 } },
			{ by: "enemy" },
		],
		hitPoints: { enemy: 9 },
	});
	expect(slotsLeft(marked)).toBe(0);

	const missed = await play([2, 2], "attack");
	expect(lastRound(missed).attacks[0]?.extraDamage).toBeUndefined();

	// A critical hit doubles these dice too. The spell comes back with the end.
	const won = await play([20, 1, 1, 2, 3], "attack");
	expect(lastRound(won)).toMatchObject({
		mark: HEX,
		attacks: [{ extraDamage: { values: [2, 3], total: 5 } }],
		result: "victory",
	});
	expect(slotsLeft(won)).toBe(1);
});

test("a mark does nothing for the enemy, and cannot be cast twice", async () => {
	const { player, play } = await meet({ hero: "ranger", enemy: "zombie" });
	const marked = await play([20, 1, 2, 19, 1], MARK);
	expect(lastRound(marked).attacks[1]?.extraDamage).toBeUndefined();

	dice.choose();
	await expect(
		player.adventure.playTurn(ask(marked, MARK)),
	).rejects.toMatchObject(conflict);

	expect(await player.adventure.get({ id: marked.id })).toEqual(marked);
	expect(slotsLeft(marked)).toBe(1);
});

test("a smite is used up by a hit only", async () => {
	const { play } = await meet({ hero: "paladin", enemy: "zombie" });

	const missed = await play([20, 1, 1, 2], SMITE);
	expect(lastRound(missed)).toMatchObject({ action: "cast", spell: SMITE });
	expect(lastRound(missed).cast).toBeUndefined();
	expect(slotsLeft(missed)).toBe(2);

	const hit = await play([10, 1, 3, 4, 2], SMITE);
	expect(lastRound(hit)).toMatchObject({
		cast: {},
		attacks: [
			{ damage: { total: 3 }, extraDamage: { sides: 8, values: [3, 4] } },
			{},
		],
		hitPoints: { enemy: 5 },
	});
	expect(slotsLeft(hit)).toBe(1);

	const next = await play([10, 1, 2], "attack");
	expect(lastRound(next).attacks[0]?.extraDamage).toBeUndefined();
});

test("a hero heals in a fight, instead of an attack", async () => {
	const { play } = await meet({
		hero: "cleric",
		enemy: "zombie",
		modifiers: { wisdom: 3 },
	});
	// 1d8 + 1 of the 9 hit points.
	const hurt = await play([20, 1, 1, 19, 6], "attack");
	expect(hurt.hero.hitPoints).toBe(2);

	const healed = await play([1, 1, 2], CURE);

	expect(lastRound(healed)).toMatchObject({
		cast: { healed: { healing: { bonus: 3, total: 5 }, regained: 5 } },
		attacks: [{ by: "enemy" }],
		hitPoints: { hero: 7, enemy: 15 },
	});
	expect(healed.hero.hitPoints).toBe(7);
	expect(slotsLeft(healed)).toBe(1);
});

test("a hero that a potion has healed keeps their spell", async () => {
	const { play } = await meet({ hero: "cleric", enemy: "zombie" });
	await play([20, 1, 1, 19, 1], "attack");

	const healed = await play([4, 4, 2], CURE, "starting-potion-1");

	expect(lastRound(healed)).toMatchObject({
		spell: CURE,
		potion: { regained: 2 },
	});
	expect(lastRound(healed).cast).toBeUndefined();
	expect(slotsLeft(healed)).toBe(2);
});

test("a hero who falls first casts nothing", async () => {
	const { play } = await meet({ hero: "wizard", enemy: "wolf" });

	const lost = await play([1, 20, 20, 6, 6], MISSILE);

	expect(lastRound(lost)).toMatchObject({ result: "defeat", spell: MISSILE });
	expect(lastRound(lost).cast).toBeUndefined();
	expect(slotsLeft(lost)).toBe(2);
});

test("asking again for the same spell plays it once", async () => {
	const { player, met } = await meet({ hero: "wizard", enemy: "zombie" });
	dice.choose(20, 1, 1, 1, 1, 2);

	const [first, ...others] = await Promise.all(
		Array.from({ length: 6 }, () =>
			player.adventure.playTurn(ask(met, MISSILE)),
		),
	);

	for (const other of others) expect(other).toEqual(first as Adventure);
	expect(dice.rolled()).toHaveLength(6);
	// Another spell for the same Turn is another move.
	await expect(player.adventure.playTurn(ask(met, ORB))).rejects.toMatchObject(
		conflict,
	);
	await expect(
		player.adventure.playTurn(ask(met, "attack")),
	).rejects.toMatchObject(conflict);
});

test("a spell that cannot be cast rolls nothing", async () => {
	const { player, met, play } = await meet({ hero: "cleric", enemy: "zombie" });
	dice.choose();
	const refused = (round: object, error: object) =>
		expect(
			player.adventure.playTurn({
				...ask(met, "attack"),
				round,
			} as ReturnType<typeof ask>),
		).rejects.toMatchObject(error);

	await refused({ action: "cast", spell: MISSILE }, badRequest);
	await refused({ action: "cast", spell: "srd-2024_wish" }, badRequest);
	await refused({ action: "cast" }, badRequest);
	await refused({ action: "attack", spell: BOLT }, badRequest);
	// Not wounded.
	await refused({ action: "cast", spell: CURE }, conflict);
	expect(await player.adventure.get({ id: met.id })).toEqual(met);

	await play([20, 1, 1, 2], BOLT);
	const spent = await play([1, 2], BOLT);
	expect(slotsLeft(spent)).toBe(0);
	dice.choose();
	await expect(
		player.adventure.playTurn(ask(spent, BOLT)),
	).rejects.toMatchObject(conflict);
	expect(await player.adventure.get({ id: met.id })).toEqual(spent);
});

test("a fighter casts nothing", async () => {
	const { player, id, met } = await meet({ hero: "fighter" });
	await expect(player.adventure.playTurn(ask(met, BOLT))).rejects.toMatchObject(
		badRequest,
	);

	const { player: other, id: idle } = await start({ hero: "fighter" });
	await expect(cast(other, idle, 1)).rejects.toMatchObject(badRequest);
	expect((await player.adventure.get({ id })).chapter?.turn).toBe(3);
});

/** A cleric who fled with 1 of their 9 hit points. */
async function wounded() {
	const { player, id, play } = await meet({
		hero: "cleric",
		enemy: "zombie",
		modifiers: { wisdom: 3 },
	});
	const fled = await play([20, 1, 19, 7], "flee");
	expect(fled.hero.hitPoints).toBe(1);
	return { player, id, fled };
}

test("a wounded hero heals between two Events", async () => {
	const { player, id, fled } = await wounded();
	dice.choose(1, 2, 8, 8);

	const healed = await cast(player, id, 1);

	const first = {
		number: 1,
		spell: CURE,
		healing: { sides: 8, values: [1, 2], bonus: 3, total: 6 },
		regained: 6,
	};
	expect(healed).toEqual({
		...fled,
		hero: {
			...fled.hero,
			hitPoints: 7,
			magic: {
				...(fled.hero.magic as NonNullable<typeof fled.hero.magic>),
				slotsLeft: 1,
				nextCast: 2,
				casts: [first as never],
			},
		},
	});

	// Asking again shows the same dice.
	const answers = await Promise.all(
		Array.from({ length: 5 }, () => cast(player, id, 1)),
	);
	for (const answer of answers) expect(answer).toEqual(healed);
	expect(dice.rolled()).toHaveLength(2);

	// No more than the hero lost.
	const { hero } = await cast(player, id, 2);
	expect(hero.hitPoints).toBe(9);
	expect(hero.magic?.casts.at(-1)).toMatchObject({ number: 2, regained: 2 });
	expect(hero.magic?.slotsLeft).toBe(0);
	await expect(cast(player, id, 3)).rejects.toMatchObject(conflict);
});

test("a heal after a spell of a fight takes the next number", async () => {
	const { player, id, play } = await meet({ hero: "cleric", enemy: "zombie" });
	await play([20, 1, 1, 19, 1], BOLT);
	const fled = await play([19, 1], "flee");
	expect(fled.hero.magic).toMatchObject({ nextCast: 2, casts: [] });
	dice.choose(1, 1);

	const healed = await cast(player, id, fled.hero.magic?.nextCast ?? 0);

	expect(healed.hero.magic).toMatchObject({
		slotsLeft: 0,
		casts: [{ number: 2 }],
	});
});

test("a heal asked for again after a later spell is refused", async () => {
	const { player, id, play } = await meet({
		hero: "cleric",
		enemy: "zombie",
		modifiers: { wisdom: 3 },
		change: (reply) =>
			putFight(reply, "4c", "zombie", {
				victory: "5a",
				defeat: "5b",
				flight: "5b",
			}),
	});
	await play([20, 1, 19, 7], "flee");
	dice.choose(1, 1);
	await cast(player, id, 1);
	const won = await play([20, 1, 19, 6, 6, 6, 6], BOLT);
	expect(won.status).toBe("completed");

	await expect(cast(player, id, 1)).rejects.toMatchObject(conflict);
	expect(await player.adventure.get({ id })).toEqual(won);
});

test("a heal counts the wounds of its own Round", async () => {
	const { play } = await meet({
		hero: "cleric",
		enemy: "zombie",
		modifiers: { wisdom: 3 },
	});
	// The enemy acts first: 9, then 5, then 2.
	const hurt = await play([1, 20, 19, 3, 1], "attack");
	expect(hurt.hero.hitPoints).toBe(5);

	const healed = await play([19, 2, 4, 1], CURE);

	expect(lastRound(healed).cast?.healed).toMatchObject({
		healing: { total: 8 },
		regained: 7,
	});
	expect(healed.hero.hitPoints).toBe(9);
});

test("a hero wounded again after their potion does cast", async () => {
	const { play } = await meet({ hero: "cleric", enemy: "zombie" });
	await play([1, 20, 19, 1, 1], "attack");

	const healed = await play([4, 4, 19, 1, 8, 8], CURE, "starting-potion-1");

	expect(lastRound(healed)).toMatchObject({
		potion: { regained: 2 },
		cast: { healed: { regained: 2 } },
	});
	expect(slotsLeft(healed)).toBe(1);
});

test.each<[string, number[], "flee" | "attack"]>([
	["flight", [2], "flee"],
	["defeat", [2, 20, 8, 8], "attack"],
])("the spell of a warlock comes back after a %s", async (end, rolls, move) => {
	const { play } = await meet({ hero: "warlock", enemy: "zombie" });
	expect(slotsLeft(await play([20, 1, 2, 2], HEX))).toBe(0);

	const over = await play(rolls, move);

	expect(lastRound(over).result).toBe(end as "flight" | "defeat");
	expect(slotsLeft(over)).toBe(1);
});

test("only a spell that heals is cast outside a fight, in its turn", async () => {
	const { player, id, fled } = await wounded();
	dice.choose();

	await expect(cast(player, id, 1, BOLT)).rejects.toMatchObject(badRequest);
	await expect(cast(player, id, 2)).rejects.toMatchObject(conflict);
	const stranger = await api.signIn();
	await expect(cast(stranger, id, 1)).rejects.toMatchObject({
		code: "NOT_FOUND",
	});
	await expect(
		api.visitor.adventure.castSpell({ id, number: 1, spell: CURE }),
	).rejects.toMatchObject({ code: "UNAUTHORIZED" });

	expect(await player.adventure.get({ id })).toEqual(fled);
});

test("nothing is cast apart from the Rounds in a fight", async () => {
	const { player, id, play } = await meet({ hero: "cleric", enemy: "zombie" });
	await play([20, 1, 1, 19, 1], "attack");
	await expect(cast(player, id, 1)).rejects.toMatchObject(conflict);
});

test("a dead hero casts nothing", async () => {
	const { player, id, play } = await meet({
		hero: "cleric",
		enemy: "zombie",
		exits: { defeat: "5b" },
	});
	await play([1, 20, 20, 8, 8], "attack");
	await expect(cast(player, id, 1)).rejects.toMatchObject(conflict);
});

test("the spells used in one fight are missing from the next", async () => {
	const { player, play } = await meet({
		hero: "wizard",
		change: (reply) =>
			putFight(reply, "4a", "zombie", {
				victory: "5a",
				defeat: "5b",
				flight: "5b",
			}),
	});
	const won = await play([20, 1, 4, 4, 4], MISSILE);
	expect(lastRound(won).result).toBe("victory");

	expect(won.chapter?.event.fight).toMatchObject({ rounds: [] });
	expect(slotsLeft(won)).toBe(1);
	expect(slotsLeft(await player.adventure.get({ id: won.id }))).toBe(1);
});

test("the spells come back with the next Chapter", async () => {
	const { player, id, play } = await meet({
		hero: "cleric",
		enemy: "zombie",
	});
	await play([20, 1, 19, 7], "flee");
	dice.choose(1, 1);
	const healed = await cast(player, id, 1);
	expect(slotsLeft(healed)).toBe(1);
	const ended = await choose(player, healed, "choix 1");
	expect(ended.canContinue).toBe(true);

	await player.adventure.startNextChapter({ id, after: 1 });
	const next = await settled(player, id);

	expect(next).toMatchObject({ status: "in_progress", chapter: { number: 2 } });
	expect(next.hero.magic).toMatchObject({
		slotsLeft: 2,
		nextCast: 1,
		casts: [],
	});
});
