import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";

import { choiceOf, eventOf, putFight, type Reply } from "./chapters";
import { type Adventure, ask, choose, setupFights } from "./fights";

const { api, dice, start, meet } = await setupFights();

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

/** The fight in 3a, to change. */
function fightOf(reply: Reply) {
	const { fight } = eventOf(reply, "3a");
	if (!fight) throw new Error("No fight in 3a");
	return fight;
}

/** One more Event, which the first Choice of 3b leads to. */
function addEvent(reply: Reply, id: string) {
	const { choices } = structuredClone(eventOf(reply, "4a"));
	reply.events.push({ id, text: "Encore.", choices });
	choiceOf(reply, "3b", 1).to = id;
}

test.each<[string, (reply: Reply) => void, string]>([
	[
		"an enemy that the Lore does not have",
		(r) => (fightOf(r).enemy = "dragon"),
		'Event "3a": "dragon" is not an enemy of the Lore. Use one of: giant-rat, mastiff,',
	],
	[
		"a fight without an enemy",
		(r) => delete fightOf(r).enemy,
		'Event "3a": "" is not an enemy of the Lore',
	],
	[
		"an enemy left to choose",
		(r) => (fightOf(r).enemy = "..."),
		'Event "3a": "" is not an enemy of the Lore',
	],
	...(["victory", "defeat", "flight"] as const).flatMap(
		(result): [string, (reply: Reply) => void, string][] => [
			[
				`a fight without a ${result}`,
				(r) => delete fightOf(r)[result],
				`Event "3a": "${result}.to" is missing`,
			],
			[
				`a ${result} that leads nowhere`,
				(r) => (fightOf(r)[result] = { to: "7a", consequence: "Soit." }),
				`Event "3a": "${result}.to" is "7a"`,
			],
			[
				`a ${result} without its consequence`,
				(r) => delete fightOf(r)[result]?.consequence,
				`Event "3a": "${result}.consequence" is missing`,
			],
			[
				`a ${result} that brings an unknown Item`,
				(r) => Object.assign(fightOf(r)[result] ?? {}, { loot: ["item-x"] }),
				`Event "3a", ${result}: its "loot" has "item-x"`,
			],
		],
	),
	[
		"a victory that leads where a defeat does",
		(r) => Object.assign(fightOf(r).defeat ?? {}, { to: "4a" }),
		'Event "3a": victory leads to the same Event',
	],
	[
		"a victory that leads where a flight does",
		(r) => Object.assign(fightOf(r).flight ?? {}, { to: "4a" }),
		'Event "3a": victory leads to the same Event',
	],
	[
		"a fight with Choices",
		(r) => (eventOf(r, "3a").choices = eventOf(r, "3b").choices),
		'Event "3a" is a fight, so it cannot have Choices',
	],
	[
		"an Ending that is a fight",
		(r) => (eventOf(r, "3a").ending = "death"),
		'Event "3a" is an Ending, so it cannot be a fight',
	],
	[
		"no fight",
		(r) => {
			for (const id of ["3a", "3c"]) {
				delete eventOf(r, id).fight;
				eventOf(r, id).choices = structuredClone(eventOf(r, "3b").choices);
			}
		},
		"The Chapter has 0 fights. It needs at least 1",
	],
	[
		"three fights on a path",
		(r) => {
			putFight(r, "2b", "wolf", { victory: "3a", defeat: "3b", flight: "3c" });
			putFight(r, "4a", "wolf", { victory: "5a", defeat: "5b", flight: "5b" });
		},
		'has 3 fights. It can have at most 2: "1a" → "2b" → "3c" → "4a"',
	],
	[
		"a loop that only a defeat closes",
		(r) => Object.assign(fightOf(r).defeat ?? {}, { to: "2a" }),
		'"2a" → "3a" → "2a"',
	],
	[
		"a path that a flight makes too short",
		(r) => {
			const exits = { victory: "3a", defeat: "3b", flight: "5b" };
			putFight(r, "2b", "wolf", exits);
		},
		'only 3 Events. It needs at least 4: "1a" → "2b" → "5b"',
	],
	[
		"an Item found on the way to a fight and again after it",
		(r) => {
			choiceOf(r, "2b", 1).loot = ["item-club"];
			choiceOf(r, "4b", 1).loot = [];
			Object.assign(fightOf(r).victory ?? {}, { loot: ["item-club"] });
		},
		'finds the Item "item-club" twice: Event "2b", Choice 1, then Event "3a", victory',
	],
])("a Chapter with %s is refused", async (_, change, problem) => {
	const { adventure } = await start({ change });

	expect(adventure).toMatchObject({
		status: "generation_failed",
		chapter: null,
	});
	expect(logged()).toContain(problem);
});

test("a fight is a way like another through the Chapter", async () => {
	const { adventure } = await start({
		// Each leads to an Event that nothing else reaches.
		exits: { victory: "won", defeat: "lost", flight: "fled" },
		change: (reply) => {
			for (const id of ["won", "lost", "fled"]) addEvent(reply, id);
			choiceOf(reply, "3b", 1).to = "4a";
			delete choiceOf(reply, "1a", 3).success?.loot;
			// What only a defeat brings can open a Choice after it.
			Object.assign(fightOf(reply).defeat ?? {}, { loot: ["item-key"] });
			eventOf(reply, "lost").choices?.push({
				needs: "item-key",
				text: "Vous essayez la clef.",
				to: "5a",
				consequence: "Elle tourne.",
			});
			// Two on a path, and an Item that each result can bring.
			putFight(reply, "4a", "wolf", {
				victory: "5a",
				defeat: "5b",
				flight: "5b",
			});
			putFight(reply, "won", "wolf", {
				victory: "5a",
				defeat: "5b",
				flight: "5b",
			});
			delete choiceOf(reply, "4b", 1).loot;
			const { fight } = eventOf(reply, "won");
			Object.assign(fight?.victory ?? {}, { loot: ["item-club"] });
			Object.assign(fight?.flight ?? {}, { loot: ["item-club"] });
		},
	});

	expect(logged()).toBe("");
	expect(adventure.status).toBe("in_progress");
});

test("a longer fight path is refused like any other", async () => {
	const { adventure } = await start({
		exits: { flight: "long-1" },
		change: (reply) => {
			for (let step = 1; step <= 4; step++) {
				addEvent(reply, `long-${step}`);
				const next = step === 4 ? "4a" : `long-${step + 1}`;
				choiceOf(reply, `long-${step}`, 1).to = next;
			}
			choiceOf(reply, "3b", 1).to = "4a";
		},
	});

	expect(adventure.status).toBe("generation_failed");
	expect(logged()).toContain('has 9 Events. It can have at most 8: "1a"');
});

test("the punctuation of the name of an enemy does not matter", async () => {
	const lore = [...api.lores.values()][0];
	const [first, ...others] = lore?.enemies ?? [];
	if (!lore || !first) throw new Error("No enemy");
	const enemies = [{ ...first, name: "Rat d'eau : l'ancien" }, ...others];
	api.lores.set(lore.slug, { ...lore, enemies });

	for (const enemy of ["Rat d'eau : l'ancien", "Rat d’eau\u00a0: l’ancien"]) {
		const { met } = await meet({ enemy });

		expect(met.chapter?.event.fight?.enemy.name).toBe("Rat d'eau : l'ancien");
	}
	api.lores.set(lore.slug, lore);
});

test("no answer, refusals included, gives away what a fight leads to", async () => {
	const { player, id, met, play } = await meet({
		enemy: "guard",
		change: (reply) => {
			reply.items?.push({
				id: "item-crown",
				kind: "story",
				name: "SECRET crown",
				description: "Un objet.",
			});
			Object.assign(fightOf(reply).victory ?? {}, { loot: ["item-crown"] });
			putFight(reply, "4a", "goblin-warrior", {
				victory: "5a",
				defeat: "5b",
				flight: "5b",
			});
			putFight(reply, "4c", "zombie", {
				victory: "5a",
				defeat: "5b",
				flight: "5b",
			});
		},
	});
	const reached = ["1a-2", "2b", "2b-1", "3a"];
	/** Everything a Player got, with what they may know at that point. */
	const check = (answer: unknown) => {
		const text =
			answer instanceof Error ? Bun.inspect(answer) : JSON.stringify(answer);
		for (const secret of text.match(/SECRET [\w-]+/g) ?? []) {
			expect([...reached, "2b, choix 1"]).toContain(secret.slice(7));
		}
		expect(text).not.toMatch(/item-|goblin|zombie|srd-2024_guard|creature/);
		expect(text).not.toMatch(/"(to|victory|defeat|flight|nextEvent)":/);
	};
	const checkAll = async (shown: Adventure) => {
		check(shown);
		check(await player.adventure.get({ id }));
		check(await player.adventure.list());
		dice.choose();
		const turn = shown.chapter?.turn ?? 0;
		const refusals = [
			player.adventure.playTurn({ id, turn, choice: "4a" }),
			player.adventure.playTurn({ ...ask(shown, "flee"), turn: turn - 2 }),
			player.adventure.playTurn(ask(shown, "attack", "item-crown")),
			player.adventure.handleItem({ id, action: "take", item: "item-crown" }),
		].map((refused) => refused.catch((error) => error));
		for (const refusal of await Promise.all(refusals)) {
			expect(refusal).toBeInstanceOf(Error);
			check(refusal);
		}
	};

	await checkAll(met);
	expect(JSON.stringify(met.chapter)).not.toContain("armourClass");

	// An enemy that wins the initiative: the hero's own armour class, at first.
	const fighting = await play([1, 20, 2, 3], "attack");
	await checkAll(fighting);
	expect(fighting.chapter?.event.fight?.rounds[0]?.attacks).toMatchObject([
		{ by: "enemy", armourClass: 15 },
		{ by: "hero", armourClass: 16 },
	]);

	const fled = await play([2, 2], "flee").then(() =>
		player.adventure.get({ id }),
	);
	reached.push("3a-flight", "4c");
	const text = JSON.stringify(fled);
	expect(text).toContain("SECRET 3a-flight");
	expect(text).toContain("zombie");
	expect(text).not.toMatch(/3a-victory|3a-defeat|SECRET 4[ab]|crown|goblin/);
});

test("a hero who runs at once never learns the armour class of the enemy", async () => {
	const { play } = await meet({ enemy: "guard" });

	const fled = await play([20, 1, 2], "flee");

	expect(fled.chapter?.pastTurns.at(-1)?.fight?.rounds[0]?.attacks).toEqual([
		expect.objectContaining({ by: "enemy", armourClass: 15 }),
	]);
	expect(JSON.stringify(fled.chapter)).not.toContain('"armourClass":16');
});

test("Choices go on as before around a fight", async () => {
	const { player, id, play } = await meet();
	const won = await play([20, 1, 20, 6, 6], "attack");

	const ended = await choose(player, won, "choix 1");

	expect(ended).toMatchObject({
		status: "completed",
		chapter: { event: { ending: "victory", fight: null } },
	});
	expect(await player.adventure.get({ id })).toEqual(ended);
});
