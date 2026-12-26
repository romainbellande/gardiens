import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";

import { dice as realDice } from "../src/dice";
import type { Ability, Skill } from "../src/srd";
import type { StoryModel } from "../src/story-model";
import { eventOf, type Reply, validReply } from "./chapters";
import { createCharacter, newKey, type Player, settled } from "./play";
import { recordedDndMcp } from "./recorded-dnd-mcp";
import { chosenDice, replyWith, setupApi } from "./setup";

const dice = chosenDice();
let storyModel: StoryModel;
let isRulesServiceUp: boolean;
const api = await setupApi({
	storyModel: (messages, signal) => storyModel(messages, signal),
	dndMcp: async (...call) => {
		if (!isRulesServiceUp) throw new Error("dnd-mcp is down");
		return recordedDndMcp(...call);
	},
	dice,
});

const errorLog = spyOn(console, "error");
beforeEach(() => {
	dice.choose(10);
	isRulesServiceUp = true;
	storyModel = replyWith(validReply());
	errorLog.mockImplementation(() => {});
});
afterAll(() => {
	errorLog.mockRestore();
});

/** A new Adventure, at the start of this Chapter. */
async function start(reply: Reply = validReply()) {
	storyModel = replyWith(reply);
	const player = await api.signIn();
	const character = await createCharacter(player);
	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	return { player, character, adventure: await settled(player, id) };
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

/** The first Event offers one more Choice: a test of this skill. */
function withTest(skill: Skill, difficulty: number) {
	const reply = validReply();
	reply.events[0]?.choices?.push({
		text: "Vous tentez votre chance.",
		skill,
		difficulty,
		success: { to: "2b", consequence: "La chance." },
		failure: { to: "2a", consequence: "La malchance." },
	});
	return reply;
}

const conflict = { code: "CONFLICT" };
const badRequest = { code: "BAD_REQUEST" };

test("a plain Choice leads to its Event, without a roll", async () => {
	const { player, adventure } = await start();

	const next = await confirm(player, adventure, "longez la grève.");

	expect(next).toEqual({
		...adventure,
		chapter: {
			number: 1,
			title: "La lanterne froide",
			turn: 2,
			pastTurns: [
				{
					number: 1,
					event: "Le port est noir.\n\nUn passeur vous attend.",
					choice: "Vous longez la grève.",
					roll: null,
					fight: null,
					consequence: "SECRET 1a-2",
					loot: [],
				},
			],
			event: {
				text: "SECRET 2b",
				ending: null,
				choices: expect.any(Array),
				fight: null,
			},
		},
	});
	expect(next.chapter?.event.choices).toHaveLength(3);
	expect(next.chapter?.event.choices).toEqual(
		expect.arrayContaining(
			[1, 2, 3].map((position) => ({
				id: expect.any(String),
				text: `SECRET 2b, choix ${position}`,
				skill: null,
				item: null,
			})),
		),
	);
	expect(await player.adventure.get({ id: adventure.id })).toEqual(next);
	expect(dice.rolled()).toEqual([]);
});

// Oudra has +3 in Dexterity and is proficient in Stealth (+2), against 15.
test.each<[string, number, number, boolean, string]>([
	["succeeds above the difficulty", 11, 16, true, "SECRET 2c"],
	["succeeds on an exact tie", 10, 15, true, "SECRET 2c"],
	["fails one point below", 9, 14, false, "SECRET 2a"],
])("a Skill Test %s, and tells what follows", async (...expected) => {
	const [, rolled, total, isSuccess, text] = expected;
	const { player, adventure } = await start();
	dice.choose(rolled);

	const next = await confirm(player, adventure, "montez sans bruit.");

	expect(next.chapter?.pastTurns).toHaveLength(1);
	expect(next.chapter?.pastTurns[0]).toMatchObject({
		number: 1,
		choice: "Vous montez sans bruit.",
		roll: {
			skill: "stealth",
			die: rolled,
			abilityModifier: 3,
			proficiencyBonus: 2,
			total,
			difficulty: 15,
			isSuccess,
		},
		consequence: `SECRET 1a-3-${isSuccess ? "success" : "failure"}`,
	});
	expect(next.chapter?.event.text).toBe(text);
	expect(dice.rolled()).toEqual([20]);
	// Still there after a reload.
	expect(await player.adventure.get({ id: adventure.id })).toEqual(next);
});

test.each<[string, Skill, number, number, object]>([
	[
		"an unproficient Character gets no bonus",
		"sleight-of-hand",
		10,
		12,
		{ abilityModifier: 3, proficiencyBonus: 0, total: 15, isSuccess: true },
	],
	[
		"a negative modifier counts, and a natural 20 can fail",
		"deception",
		20,
		20,
		{ abilityModifier: -1, proficiencyBonus: 0, total: 19, isSuccess: false },
	],
	[
		"a natural 1 can succeed",
		"stealth",
		5,
		1,
		{ abilityModifier: 3, proficiencyBonus: 2, total: 6, isSuccess: true },
	],
])("%s", async (_, skill, difficulty, rolled, expected) => {
	const { player, adventure } = await start(withTest(skill, difficulty));
	dice.choose(rolled);

	const { chapter } = await confirm(player, adventure, "votre chance.");

	expect(chapter?.pastTurns[0]?.roll).toMatchObject(expected);
});

test.each<[Skill, Ability]>([
	["acrobatics", "dexterity"],
	["animal-handling", "wisdom"],
	["arcana", "intelligence"],
	["athletics", "strength"],
	["deception", "charisma"],
	["history", "intelligence"],
	["insight", "wisdom"],
	["intimidation", "charisma"],
	["investigation", "intelligence"],
	["medicine", "wisdom"],
	["nature", "intelligence"],
	["perception", "wisdom"],
	["performance", "charisma"],
	["persuasion", "charisma"],
	["religion", "intelligence"],
	["sleight-of-hand", "dexterity"],
	["stealth", "dexterity"],
	["survival", "wisdom"],
])("a test of %s uses %s", async (skill, ability) => {
	const { player, character, adventure } = await start(withTest(skill, 10));

	const { chapter } = await confirm(player, adventure, "votre chance.");

	expect(chapter?.pastTurns[0]?.roll?.abilityModifier).toBe(
		character.sheet.abilities[ability].modifier,
	);
});

test("a full play leads to an Ending, which closes the Adventure", async () => {
	const { player, adventure } = await start();
	const { id } = adventure;

	let shown = await confirm(player, adventure, "montez sans bruit.");
	const path = [shown.chapter?.event.text];
	for (const text of ["choix 1", "choix 3", "choix 2"]) {
		expect(shown.status).toBe("in_progress");
		shown = await confirm(player, shown, text);
		path.push(shown.chapter?.event.text);
	}

	expect(path).toEqual(["SECRET 2c", "SECRET 3a", "SECRET 4c", "SECRET 5b"]);
	expect(shown).toMatchObject({
		status: "completed",
		chapter: {
			turn: 5,
			event: { ending: "death", choices: [] },
		},
	});
	expect(await player.adventure.get({ id })).toEqual(shown);
	expect(await player.adventure.list()).toMatchObject([
		{ id, status: "completed" },
	]);

	const { choice } = request(adventure, "suivez le passeur.");
	for (const turn of [1, 4, 5, 6]) {
		await expect(
			player.adventure.playTurn({ id, turn, choice }),
		).rejects.toMatchObject(conflict);
	}
	expect(await player.adventure.get({ id })).toEqual(shown);
});

test("the story can be reread from its start, up to the Ending", async () => {
	const { player, character, adventure } = await start();
	expect(adventure.chapter?.pastTurns).toEqual([]);
	dice.choose(12);

	const history: unknown[] = [];
	let shown = adventure;
	for (const [event, choice, roll, consequence, loot] of [
		[
			"Le port est noir.\n\nUn passeur vous attend.",
			"Vous montez sans bruit.",
			{
				skill: "stealth",
				die: 12,
				abilityModifier: 3,
				proficiencyBonus: 2,
				total: 17,
				difficulty: 15,
				isSuccess: true,
			},
			"SECRET 1a-3-success",
			[
				{
					id: expect.any(String),
					kind: "story",
					name: "SECRET key",
					description: "Une clef verte de sel.",
				},
			],
		],
		["SECRET 2c", "SECRET 2c, choix 1", null, "SECRET 2c-1", []],
		["SECRET 3a", "SECRET 3a, choix 3", null, "SECRET 3a-3", []],
		["SECRET 4c", "SECRET 4c, choix 2", null, "SECRET 4c-2", []],
	] as const) {
		shown = await confirm(player, shown, choice);
		const number = history.length + 1;
		history.push({
			number,
			event,
			choice,
			roll,
			fight: null,
			consequence,
			loot,
		});
		// Nothing else: no other Choice of these Events, no id, no link.
		expect(shown.chapter?.pastTurns).toEqual(history as []);
	}

	const reopened = await player.adventure.get({ id: adventure.id });
	expect(reopened).toMatchObject({
		status: "completed",
		chapter: {
			pastTurns: history,
			event: { text: "SECRET 5b", ending: "death" },
		},
	});
	expect(reopened.character).toEqual(character);
});

test("neither the story, the sheet nor the hero needs the rules service", async () => {
	const { player, character, adventure } = await start();
	isRulesServiceUp = false;
	await expect(createCharacter(player)).rejects.toMatchObject({
		code: "SERVICE_UNAVAILABLE",
	});

	const { id } = adventure;
	await confirm(player, adventure, "longez la grève.");
	await player.adventure.handleItem({
		id,
		action: "put-down",
		item: "starting-potion-1",
	});
	const {
		chapter,
		character: shown,
		hero,
	} = await player.adventure.get({ id });

	expect(chapter?.pastTurns).toHaveLength(1);
	expect(shown).toEqual(character);
	expect(hero.nearby).toMatchObject([{ id: "starting-potion-1" }]);
});

test("another path leads to another Ending", async () => {
	const { player, adventure } = await start();

	let shown = await confirm(player, adventure, "longez la grève.");
	for (const text of ["choix 1", "choix 1", "choix 1"]) {
		shown = await confirm(player, shown, text);
	}

	expect(shown.chapter?.event).toMatchObject({
		text: "SECRET 5a",
		ending: "victory",
	});
});

test("a stale Turn number is refused and changes nothing", async () => {
	const { player, adventure } = await start();
	const { id } = adventure;
	const first = request(adventure, "suivez le passeur.");
	const second = await player.adventure.playTurn(first);

	// Another tab, still on the first Event.
	await expect(
		confirm(player, adventure, "montez sans bruit."),
	).rejects.toMatchObject(conflict);
	// A Choice of the current Event, with the number of another Turn.
	for (const turn of [0, 1, 3]) {
		await expect(
			player.adventure.playTurn({ ...request(second, "choix 1"), turn }),
		).rejects.toMatchObject(conflict);
	}
	expect(await player.adventure.get({ id })).toEqual(second);

	// The story went on since: the old answer would be out of date.
	const third = await confirm(player, second, "choix 1");
	await expect(player.adventure.playTurn(first)).rejects.toMatchObject(
		conflict,
	);
	expect(await player.adventure.get({ id })).toEqual(third);
	expect(dice.rolled()).toEqual([]);
});

test("asking again for the last Turn shows its result, without a new roll", async () => {
	const { player, adventure } = await start();
	const turn = request(adventure, "montez sans bruit.");
	dice.choose(15, 1);
	const played = await player.adventure.playTurn(turn);

	expect(await player.adventure.playTurn(turn)).toEqual(played);
	expect(dice.rolled()).toEqual([20]);
});

test("the last Turn can be asked for again after the Ending", async () => {
	const { player, adventure } = await start();
	let shown = await confirm(player, adventure, "longez la grève.");
	shown = await confirm(player, shown, "choix 1");
	shown = await confirm(player, shown, "choix 1");
	const last = request(shown, "choix 1");
	const ending = await player.adventure.playTurn(last);

	expect(ending.status).toBe("completed");
	expect(await player.adventure.playTurn(last)).toEqual(ending);
});

test("the same Choice confirmed many times at once is one Turn and one roll", async () => {
	const { player, adventure } = await start();
	const turn = request(adventure, "montez sans bruit.");

	const [first, ...others] = await Promise.all(
		Array.from({ length: 15 }, () => player.adventure.playTurn(turn)),
	);

	expect(first?.chapter).toMatchObject({ turn: 2, pastTurns: [{ number: 1 }] });
	for (const other of others) expect(other).toEqual(first as Adventure);
	expect(dice.rolled()).toEqual([20]);
});

test("of two different Choices confirmed at once, one is played", async () => {
	const { player, adventure } = await start();

	const results = await Promise.allSettled([
		confirm(player, adventure, "montez sans bruit."),
		confirm(player, adventure, "longez la grève."),
	]);

	const played = results.filter((it) => it.status === "fulfilled");
	const refused = results.filter((it) => it.status === "rejected");
	expect(played).toHaveLength(1);
	expect(refused).toMatchObject([{ reason: conflict }]);
	expect(await player.adventure.get({ id: adventure.id })).toEqual(
		played[0]?.value as Adventure,
	);
});

test("a Choice that is not on the current Event is refused", async () => {
	const { player, adventure } = await start();
	const { id } = adventure;
	const old = request(adventure, "suivez le passeur.").choice;
	const shown = await player.adventure.playTurn({ id, turn: 1, choice: old });

	for (const choice of [old, crypto.randomUUID(), "3a", "", "\u0000"]) {
		await expect(
			player.adventure.playTurn({ id, turn: 2, choice }),
		).rejects.toMatchObject(badRequest);
	}
	expect(await player.adventure.get({ id })).toEqual(shown);
});

test("no Turn can be played without a Chapter", async () => {
	storyModel = () => new Promise(() => {});
	const player = await api.signIn();
	const character = await createCharacter(player);
	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	const turn = { id, turn: 1, choice: crypto.randomUUID() };

	await expect(player.adventure.playTurn(turn)).rejects.toMatchObject(conflict);
	await api.minutesPass(5);
	await expect(player.adventure.playTurn(turn)).rejects.toMatchObject(conflict);
});

test("nobody else can play a Player's Adventure", async () => {
	const { player, adventure } = await start();
	const turn = request(adventure, "suivez le passeur.");
	const someoneElse = await api.signIn();

	await expect(someoneElse.adventure.playTurn(turn)).rejects.toMatchObject({
		code: "NOT_FOUND",
	});
	for (const id of [crypto.randomUUID(), "1", "\u0000"]) {
		await expect(
			player.adventure.playTurn({ ...turn, id }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	}
	await expect(api.visitor.adventure.playTurn(turn)).rejects.toMatchObject({
		code: "UNAUTHORIZED",
	});
	expect(await player.adventure.get({ id: adventure.id })).toEqual(adventure);
});

test("no answer, refusals included, gives away what comes next", async () => {
	const reply = validReply();
	// Every Event but the Endings has a risky Choice. Ids no text contains.
	for (const event of reply.events) {
		const last = event.choices?.at(-1);
		if (!last || last.skill) continue;
		const [success = "", failure = ""] =
			event.choices?.map(({ to }) => to ?? "") ?? [];
		event.choices?.push({
			text: `SECRET ${event.id}, choix 4`,
			skill: "arcana",
			difficulty: 20,
			success: { to: success, consequence: `SECRET ${event.id}-4-success` },
			failure: { to: failure, consequence: `SECRET ${event.id}-4-failure` },
		});
	}
	// For a hero who still has the key, which this one leaves behind.
	for (const [id, to] of [
		["3b", "4a"],
		["4b", "5a"],
	] as const) {
		eventOf(reply, id).choices?.push({
			needs: "item-key",
			text: `SECRET ${id}-hidden`,
			to,
			consequence: `SECRET ${id}-hidden`,
		});
	}
	const { player, adventure } = await start(
		JSON.parse(JSON.stringify(reply).replaceAll(/"(\d[abc])"/g, '"event-$1"')),
	);
	const { id } = adventure;

	/** Everything a Player got, with what they may know at that point. */
	const check = (answer: unknown, reached: string[]) => {
		const text = answer instanceof Error ? Bun.inspect(answer) : json(answer);
		const secrets = text.match(/SECRET [\w-]+/g) ?? [];
		for (const secret of secrets) expect(reached).toContain(secret.slice(7));
		expect(text).not.toMatch(/event-|item-/);
		expect(text).not.toMatch(/"(to|success|failure|nextEvent|needs)"/);
	};
	const refusals = async (shown: Adventure) => {
		const turn = shown.chapter?.turn ?? 0;
		return Promise.all(
			[
				...[turn, turn - 1, turn + 1].map((turn) =>
					player.adventure.playTurn({ id, turn, choice: crypto.randomUUID() }),
				),
				...["item-club", crypto.randomUUID()].map((item) =>
					player.adventure.handleItem({ id, action: "take", item }),
				),
			].map((refused) => refused.catch((error) => error)),
		);
	};

	let shown = adventure;
	const reached: string[] = [];
	check(shown, reached);
	expect(json(shown)).not.toContain("difficulty");
	dice.choose(20, 1);
	for (const [text, consequence, next, ...loot] of [
		["montez sans bruit.", "1a-3-success", "2c", "key"],
		["choix 2", "2c-2", "3b"],
		["choix 4", "3b-4-failure", "4b"],
		["choix 1", "4b-1", "5a", "club"],
	] as const) {
		shown = await confirm(player, shown, text);
		// What did happen, once, and never what would have on another roll.
		reached.push(consequence, next, ...loot);
		expect(json(shown)).toContain(`SECRET ${consequence}"`);
		check(shown, reached);
		check(await player.adventure.get({ id }), reached);
		check(await player.adventure.list(), reached);
		for (const refusal of await refusals(shown)) {
			expect(refusal).toBeInstanceOf(Error);
			check(refusal, reached);
		}
		const key = shown.hero.carried.find(({ name }) => name === "SECRET key");
		if (key) {
			const left = { id, action: "put-down", item: key.id } as const;
			check(await player.adventure.handleItem(left), reached);
		}
		// Only that of the tests already rolled.
		expect(json(shown).match(/"difficulty"/g) ?? []).toHaveLength(
			dice.rolled().length,
		);
	}
	expect(shown.status).toBe("completed");
});

const json = (value: unknown) => JSON.stringify(value);

test.each([4, 6, 8, 10, 12, 20])(
	"the real d%i gives every number from 1 to its sides and no other",
	(sides) => {
		const seen = new Set(
			Array.from({ length: 2000 }, () => realDice.roll(sides)),
		);

		expect([...seen].sort((a, b) => a - b)).toEqual(
			Array.from({ length: sides }, (_, index) => index + 1),
		);
	},
);
