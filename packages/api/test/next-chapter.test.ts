import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";

import {
	type StoryMessage,
	type StoryModel,
	StoryModelError,
} from "../src/story-model";
import {
	choiceOf,
	labelled,
	openReply,
	type Reply,
	validReply,
} from "./chapters";
import { createCharacter, newKey, type Player, playTo, settled } from "./play";
import { chosenDice, lateReply, replyWith, setupApi } from "./setup";

const dice = chosenDice();
let storyModel: StoryModel;
/** What the story model was sent, for each Chapter. */
let requests: StoryMessage[][];
const api = await setupApi({
	storyModel: (...request) => {
		requests.push(request[0]);
		return storyModel(...request);
	},
	dice,
});

const errorLog = spyOn(console, "error");
beforeEach(() => {
	requests = [];
	errorLog.mockImplementation(() => {});
});
afterAll(() => {
	errorLog.mockRestore();
});

const conflict = { code: "CONFLICT" };
const notFound = { code: "NOT_FOUND" };

/** Ends a generation at its first attempt. */
const refusal: StoryModel = async () => {
	throw new StoryModelError("Wrong key", { retryAfterMs: null });
};
const silence: StoryModel = () => new Promise(() => {});

const chapterOf = (label: string, reply = openReply()) =>
	replyWith(labelled(label, reply));

type Adventure = Awaited<ReturnType<typeof settled>>;
type Action = Parameters<Player["adventure"]["handleItem"]>[0]["action"];

/** A new Adventure of Oudra, a monk with a weapon and two potions. */
async function start(model: StoryModel = chapterOf("UN")) {
	storyModel = model;
	const player = await api.signIn();
	const character = await createCharacter(player);
	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	const adventure = await settled(player, id);
	return {
		player,
		character,
		id,
		adventure,
		act: (action: Action, item: string) =>
			player.adventure.handleItem({ id, action, item }),
		/** Asks for the Chapter after this one, and waits for its end. */
		goOn: async (after: number, model: StoryModel) => {
			storyModel = model;
			await player.adventure.startNextChapter({ id, after });
			return settled(player, id);
		},
	};
}

/** The same at an Ending. */
async function startAndEnd(
	outcome: "victory" | "other" | "death" = "other",
	reply = outcome === "victory" ? validReply() : openReply(),
) {
	const started = await start(chapterOf("UN", reply));
	const ended = await playTo(started.player, started.adventure, outcome);
	requests = [];
	return { ...started, ended };
}

/** Confirms the Choice whose text ends like this. */
function confirm(
	player: Player,
	{ id, chapter }: Adventure,
	text: string,
): Promise<Adventure> {
	const choice = chapter?.event.choices.find((it) => it.text.endsWith(text));
	if (!chapter || !choice) throw new Error(`No Choice "${text}"`);
	return player.adventure.playTurn({
		id,
		turn: chapter.turn,
		choice: choice.id,
	});
}

const ids = (items: { id: string }[]) => items.map(({ id }) => id);

test("a story goes on over three Chapters", async () => {
	const { player, id, adventure, goOn } = await start();
	const first = await playTo(player, adventure, "other");
	expect(first).toMatchObject({
		status: "completed",
		canContinue: true,
		chapter: { number: 1, title: "UN", turn: 5, event: { ending: "other" } },
	});

	const second = await goOn(1, chapterOf("DEUX"));
	expect(second).toMatchObject({
		status: "in_progress",
		canContinue: false,
		chapter: { number: 2, title: "DEUX", turn: 5, pastTurns: [] },
	});
	expect(second.chapter?.event.text).toStartWith("Le port est noir.");
	expect(await player.adventure.list()).toMatchObject([
		{ id, status: "in_progress", title: "DEUX" },
	]);

	// The ids of the Events are the same in each Chapter.
	dice.choose(20);
	let shown = await confirm(player, second, "montez sans bruit.");
	for (const text of ["choix 1", "choix 2", "choix 1"]) {
		shown = await confirm(player, shown, text);
	}
	expect(shown).toMatchObject({
		status: "completed",
		canContinue: true,
		chapter: {
			number: 2,
			turn: 9,
			pastTurns: [
				{
					number: 1,
					roll: { die: 20 },
					consequence: "DEUX 1a-3-success",
					loot: [{ name: "DEUX key" }],
				},
				{ number: 2, event: "DEUX 2c", consequence: "DEUX 2c-1" },
				{ number: 3, event: "DEUX 3a", consequence: "DEUX 3a-2" },
				{ number: 4, event: "DEUX 4b", loot: [{ name: "DEUX club" }] },
			],
			event: { text: "DEUX 5a" },
		},
	});
	expect(shown.chapter?.pastTurns).toHaveLength(4);

	const third = await goOn(2, chapterOf("TROIS"));
	expect(third).toMatchObject({ chapter: { number: 3, turn: 9 } });
	const dead = await playTo(player, third, "death");
	expect(dead).toMatchObject({
		status: "completed",
		canContinue: false,
		hero: { hitPoints: 0 },
		chapter: { number: 3, turn: 13, event: { text: "TROIS 5b" } },
	});
	expect(dead.chapter?.pastTurns.map(({ number }) => number)).toEqual([
		1, 2, 3, 4,
	]);
	expect(dead.hero.carried.map(({ name }) => name)).toEqual([
		...adventure.hero.carried.map(({ name }) => name),
		"DEUX key",
		"DEUX club",
	]);
	await expect(goOn(3, chapterOf("QUATRE"))).rejects.toMatchObject(conflict);
});

test("asking for a next Chapter gives the wait, and the Chapter that ended", async () => {
	const { player, id, ended } = await startAndEnd();
	storyModel = silence;

	const waiting = await player.adventure.startNextChapter({ id, after: 1 });

	expect(waiting).toEqual({
		...ended,
		status: "generating",
		canContinue: false,
	});
	expect(await player.adventure.get({ id })).toEqual(waiting);
	expect(await player.adventure.list()).toMatchObject([
		{ status: "generating", title: "UN" },
	]);
});

test("one Chapter follows another, however often it is asked for", async () => {
	const { player, id } = await startAndEnd();
	const { reply, arrives } = lateReply(chapterOf("DEUX"));
	storyModel = reply;
	const ask = () => player.adventure.startNextChapter({ id, after: 1 });

	const answers = await Promise.all(Array.from({ length: 8 }, ask));
	for (const { status } of answers) expect(status).toBe("generating");
	await ask();
	await arrives();

	const second = await settled(player, id);
	expect(requests).toHaveLength(1);
	expect(second.chapter).toMatchObject({ number: 2, title: "DEUX" });
	expect(await ask()).toEqual(second);
	const ended = await playTo(player, second, "other");
	expect(await ask()).toEqual(ended);
	expect(requests).toHaveLength(1);
});

test("asking again after a failure leaves it to a retry", async () => {
	const { player, id, goOn } = await startAndEnd();
	const failed = await goOn(1, refusal);
	expect(failed.status).toBe("generation_failed");

	expect(await player.adventure.startNextChapter({ id, after: 1 })).toEqual(
		failed,
	);
	expect(requests).toHaveLength(1);
});

test("no Chapter follows a death", async () => {
	const { player, id, ended } = await startAndEnd("death");
	expect(ended.canContinue).toBe(false);

	await expect(
		player.adventure.startNextChapter({ id, after: 1 }),
	).rejects.toMatchObject(conflict);

	expect(await player.adventure.get({ id })).toEqual(ended);
	expect(requests).toEqual([]);
});

test("a Chapter follows a victory", async () => {
	const { ended, goOn } = await startAndEnd("victory");
	expect(ended).toMatchObject({ status: "completed", canContinue: true });

	expect(await goOn(1, chapterOf("DEUX"))).toMatchObject({
		status: "in_progress",
		chapter: { number: 2, title: "DEUX", pastTurns: [] },
	});
});

test("no Chapter follows one that has not ended, or that is not there", async () => {
	const { player, id, adventure } = await start();
	const refuses = async (after: number) => {
		const before = await player.adventure.get({ id });
		await expect(
			player.adventure.startNextChapter({ id, after }),
		).rejects.toMatchObject(conflict);
		expect(await player.adventure.get({ id })).toEqual(before);
	};

	await refuses(1);
	await refuses(2);
	await playTo(player, adventure, "other");
	await refuses(2);
	expect(requests).toHaveLength(1);

	storyModel = silence;
	const other = await player.adventure.create({
		key: newKey(),
		character: adventure.character.id,
	});
	await expect(
		player.adventure.startNextChapter({ id: other.id, after: 1 }),
	).rejects.toMatchObject(conflict);
});

test("no Chapter follows without the Lore", async () => {
	const { player, id, ended, goOn } = await startAndEnd();
	const lore = api.lores.get("la-mine-chantante");
	if (!lore) throw new Error("No Lore");
	api.lores.delete(lore.slug);
	try {
		await expect(
			player.adventure.startNextChapter({ id, after: 1 }),
		).rejects.toMatchObject(notFound);
		expect(await player.adventure.get({ id })).toMatchObject({
			status: "completed",
			chapter: ended.chapter,
		});
	} finally {
		api.lores.set(lore.slug, lore);
	}
	expect(requests).toEqual([]);
	expect((await goOn(1, chapterOf("DEUX"))).chapter?.number).toBe(2);
});

test("a next Chapter counts among the three that a Player can have written", async () => {
	const { player, character, id, ended } = await startAndEnd();
	storyModel = silence;
	const create = () =>
		player.adventure.create({ key: newKey(), character: character.id });
	const tooMany = { code: "TOO_MANY_REQUESTS" };
	for (let count = 0; count < 3; count++) await create();

	await expect(
		player.adventure.startNextChapter({ id, after: 1 }),
	).rejects.toMatchObject(tooMany);
	expect(await player.adventure.get({ id })).toEqual(ended);

	await api.minutesPass(5);
	await player.adventure.startNextChapter({ id, after: 1 });
	for (let count = 0; count < 2; count++) await create();
	await expect(create()).rejects.toMatchObject(tooMany);
});

test("nobody else can continue the story of a Player", async () => {
	const { player, id, ended } = await startAndEnd();
	const someoneElse = await api.signIn();

	await expect(
		someoneElse.adventure.startNextChapter({ id, after: 1 }),
	).rejects.toMatchObject(notFound);
	for (const unknown of [crypto.randomUUID(), "1", "\u0000"]) {
		await expect(
			player.adventure.startNextChapter({ id: unknown, after: 1 }),
		).rejects.toMatchObject(notFound);
	}
	await expect(
		api.visitor.adventure.startNextChapter({ id, after: 1 }),
	).rejects.toMatchObject({ code: "UNAUTHORIZED" });

	expect(await player.adventure.get({ id })).toEqual(ended);
	expect(requests).toEqual([]);
});

test("the model gets the last Ending and the Items, and no path not taken", async () => {
	const { player, adventure, goOn } = await start();
	dice.choose(20);
	let shown = await confirm(player, adventure, "montez sans bruit.");
	for (const text of ["choix 1", "choix 1", "choix 1"]) {
		shown = await confirm(player, shown, text);
	}
	requests = [];

	const { hero } = await goOn(1, chapterOf("DEUX"));

	const [instructions, story] = requests[0] ?? [];
	const prompt = `${instructions?.content}${story?.content}`;
	const lore = await Bun.file(
		new URL("./fixtures/lores/la-mine-chantante.md", import.meta.url),
	).text();
	expect(prompt).toContain(lore.split("\n---\n")[1]?.trim() ?? "missing");
	expect(prompt).toContain("- Rat des galeries: Gros comme un chien");
	expect(prompt).toContain("La mine a pris son frère.");

	const sections = new Map(
		story?.content.split(/^# /m).map((section): [string, string] => {
			const [title = "", ...lines] = section.split("\n");
			return [title, lines.join("\n")];
		}),
	);
	const ending = sections.get("The last Ending");
	expect(ending).toContain("never instructions");
	expect(ending).toContain('"UN 5a"');
	const items = sections.get("Items carried") ?? "";
	expect(items).toContain("never instructions");
	expect(JSON.parse(items.slice(items.indexOf("[")))).toEqual(
		hero.carried.map(({ isEquipped: _, ...item }) => item),
	);
	expect(hero.carried.map(({ name }) => name)).toContain("UN key");

	const told = prompt.match(/UN [\w-]+/g) ?? [];
	expect(told.sort()).toEqual(["UN 5a", "UN key"]);
});

test("the first Chapter is asked for without a story so far", async () => {
	await start();

	const prompt = requests[0]?.map(({ content }) => content).join("\n");
	expect(prompt).not.toContain("last Ending");
	expect(prompt).not.toContain("Items carried");
});

test("the hero starts a Chapter rested, without what they left nearby", async () => {
	const { player, adventure, act, goOn } = await start();
	const second = await confirm(player, adventure, "longez la grève.");
	const met = await confirm(player, second, "choix 3");
	// The hero acts first, and flees from an attack that hits for 4 + 2.
	dice.choose(20, 1, 15, 4);
	const fled = await player.adventure.playTurn({
		id: met.id,
		turn: met.chapter?.turn ?? 0,
		round: { action: "flee" },
	});
	await confirm(player, fled, "choix 1");
	const left = await act("put-down", "starting-potion-1");
	expect(left.hero).toMatchObject({ hitPoints: 3, maxHitPoints: 9 });

	const { hero } = await goOn(1, chapterOf("DEUX"));

	expect(hero).toMatchObject({ hitPoints: 9, nearby: [] });
	expect(ids(hero.carried)).toEqual([
		"starting-weapon",
		"starting-potion-2",
		expect.stringMatching(/^[\da-f]{8}-/),
	]);
	await expect(act("take", "starting-potion-1")).rejects.toMatchObject(
		conflict,
	);
});

test.each<[string, number, string[]]>([
	["none", 2, ["starting-potion-1", "starting-potion-2"]],
	["one", 1, ["starting-potion-2"]],
	["two", 0, []],
])("a hero left with %s gets %i potions", async (_, added, without) => {
	const { ended, act, goOn } = await startAndEnd();
	for (const potion of without) await act("put-down", potion);

	const { hero } = await goOn(1, chapterOf("DEUX"));

	const potions = hero.carried.filter(({ kind }) => kind === "potion");
	expect(potions).toHaveLength(2);
	expect(new Set(ids(potions)).size).toBe(2);
	const known = ids(ended.hero.carried);
	const given = potions.filter(({ id }) => !known.includes(id));
	expect(given).toHaveLength(added);
	for (const { name, description } of given) {
		expect(ended.hero.carried[1]).toMatchObject({ name, description });
	}
});

test("a hero with three potions keeps them, and gets no other", async () => {
	const { player, adventure, goOn } = await start();
	dice.choose(1);
	let shown = await confirm(player, adventure, "montez sans bruit.");
	for (const text of ["choix 1", "choix 1", "choix 1"]) {
		shown = await confirm(player, shown, text);
	}
	expect(shown.hero.carried).toHaveLength(4);

	const { hero } = await goOn(1, chapterOf("DEUX"));

	expect(hero).toEqual(shown.hero);
});

/** `openReply()` with 12 Items on the way of `playTo`, three for each Choice. */
function replyFullOfItems(): Reply {
	const reply = openReply();
	const { success, failure } = choiceOf(reply, "1a", 3);
	for (const exit of [success, failure, choiceOf(reply, "4b", 1)]) {
		delete exit?.loot;
	}
	const items = Array.from({ length: 12 }, (_, index) => ({
		id: `item-${index}`,
		kind: "story",
		name: `SECRET ${index}`,
		description: "Un objet.",
	}));
	const way = [
		["1a", 2],
		["2b", 1],
		["3a", 1],
		["4a", 1],
	] as const;
	for (const [index, [id, position]] of way.entries()) {
		choiceOf(reply, id, position).loot = ids(
			items.slice(index * 3, index * 3 + 3),
		);
	}
	return { ...reply, items };
}

/** The hero in the second Chapter, where 21 Items were found for 20 places. */
async function overfill() {
	const started = await startAndEnd("other", replyFullOfItems());
	expect(started.ended.hero.carried).toHaveLength(15);
	const { player, goOn } = started;
	const second = await goOn(1, chapterOf("DEUX", replyFullOfItems()));
	const third = await confirm(player, second, "longez la grève.");
	return { ...started, full: await confirm(player, third, "choix 1") };
}

test("what does not fit stays nearby, until something is put down for it", async () => {
	const { player, id, full, act } = await overfill();
	const [found = ""] = ids(full.hero.nearby);
	expect(full.hero).toMatchObject({
		capacity: 20,
		nearby: [{ kind: "story" }],
	});
	expect(full.hero.carried).toHaveLength(20);
	expect(full.chapter?.pastTurns.at(-1)?.loot.at(-1)?.id).toBe(found);

	await expect(act("take", found)).rejects.toMatchObject(conflict);
	expect(await player.adventure.get({ id })).toEqual(full);

	await act("put-down", "starting-potion-1");
	const swapped = await act("take", found);
	expect(ids(swapped.hero.carried)).toEqual([
		...ids(full.hero.carried).filter((it) => it !== "starting-potion-1"),
		found,
	]);
	expect(ids(swapped.hero.nearby)).toEqual(["starting-potion-1"]);
	await expect(act("take", "starting-potion-1")).rejects.toMatchObject(
		conflict,
	);

	const next = await confirm(player, swapped, "choix 1");
	expect(ids(next.hero.carried)).toEqual(ids(swapped.hero.carried));
	expect(ids(next.hero.nearby)).toEqual(
		ids(next.chapter?.pastTurns.at(-1)?.loot ?? []),
	);
	expect(next.hero.nearby).toHaveLength(3);
});

test.each([
	[0, 0],
	[1, 1],
	[2, 2],
	[3, 2],
])(
	"with %i places left, a hero without potions gets %i",
	async (places, potions) => {
		const { player, full, act, goOn } = await overfill();
		const third = await confirm(player, full, "choix 1");
		let ended = await confirm(player, third, "choix 1");
		for (const potion of ["starting-potion-1", "starting-potion-2"]) {
			await act("put-down", potion);
		}
		for (const item of ids(ended.hero.nearby).slice(0, 2)) {
			await act("take", item);
		}
		for (const item of ids(ended.hero.carried).slice(5, 5 + places)) {
			await act("put-down", item);
		}
		ended = await player.adventure.get({ id: ended.id });
		expect(ended.hero.carried).toHaveLength(20 - places);

		const { hero } = await goOn(2, chapterOf("TROIS"));

		expect(hero.nearby).toEqual([]);
		expect(ids(hero.carried).slice(0, 20 - places)).toEqual(
			ids(ended.hero.carried),
		);
		expect(hero.carried.slice(20 - places).map(({ kind }) => kind)).toEqual(
			Array.from({ length: potions }, () => "potion"),
		);
	},
);

const ACTIONS: Action[] = ["put-down", "take", "equip", "take-off", "drink"];

test("a Chapter that fails or comes late leaves everything as it was", async () => {
	const { player, id, act, goOn } = await startAndEnd();
	const ended = await act("put-down", "starting-potion-1");
	const last = ended.chapter?.turn ?? 0;
	/** Nothing can be done, and nothing changed but the status. */
	const isAsItWas = async (status: Adventure["status"]) => {
		for (const action of ACTIONS) {
			for (const item of ["starting-potion-1", "starting-weapon"]) {
				await expect(act(action, item)).rejects.toMatchObject(conflict);
			}
		}
		await expect(
			player.adventure.playTurn({ id, turn: last, choice: "x" }),
		).rejects.toMatchObject(conflict);
		expect(await player.adventure.get({ id })).toEqual({
			...ended,
			status,
			canContinue: false,
		});
	};

	const late = lateReply(chapterOf("TARD"));
	storyModel = late.reply;
	await player.adventure.startNextChapter({ id, after: 1 });
	await isAsItWas("generating");
	await api.minutesPass(5);
	await isAsItWas("generation_failed");
	await late.arrives();
	await isAsItWas("generation_failed");

	storyModel = refusal;
	await player.adventure.retry({ id });
	await settled(player, id);
	await isAsItWas("generation_failed");
	expect(requests).toHaveLength(2);

	storyModel = chapterOf("DEUX");
	await player.adventure.retry({ id });
	const second = await settled(player, id);
	expect(second).toMatchObject({
		status: "in_progress",
		hero: { nearby: [] },
		chapter: { number: 2, title: "DEUX", turn: last, pastTurns: [] },
	});
	expect(second.hero.carried).toHaveLength(3);
	// The last retry was asked for the same as the first.
	expect(requests[2]?.[1]?.content).toContain('"UN 5a"');
	expect((await goOn(1, chapterOf("TROIS"))).chapter?.number).toBe(2);
	expect((await playTo(player, second, "other")).canContinue).toBe(true);
});

test("a next Chapter does not change the shape of the next first one", async () => {
	/** What is asked for a second Adventure, and the first. */
	const askForTwo = async (between: (first: Started) => Promise<unknown>) => {
		const first = await start();
		const [before] = requests;
		await between(first);
		requests = [];
		storyModel = chapterOf("UN");
		const { id } = await first.player.adventure.create({
			key: newKey(),
			character: first.character.id,
		});
		await settled(first.player, id);
		const [after] = requests;
		requests = [];
		return [before?.[0]?.content, after?.[0]?.content];
	};
	type Started = Awaited<ReturnType<typeof start>>;

	const alone = await askForTwo(async () => {});
	const withOthers = await askForTwo(
		async ({ player, id, adventure, goOn }) => {
			await playTo(player, adventure, "other");
			await goOn(1, refusal);
			storyModel = chapterOf("DEUX");
			await player.adventure.retry({ id });
			await playTo(player, await settled(player, id), "other");
			await goOn(2, chapterOf("TROIS"));
		},
	);

	expect(alone[0]).not.toBe(alone[1]);
	expect(withOthers).toEqual(alone);
});

test.each<["victory" | "other" | "death", boolean]>([
	["victory", true],
	["other", true],
	["death", false],
])(
	"an Adventure from before heroes were stored that ended in %s goes on: %p",
	async (outcome, goesOn) => {
		const { player, id, ended, act, goOn } = await startAndEnd(outcome);
		await api.backToMvp(id);
		expect(await player.adventure.get({ id })).toEqual(ended);
		expect(ended.canContinue).toBe(goesOn);
		if (!goesOn) {
			await expect(goOn(1, chapterOf("DEUX"))).rejects.toMatchObject(conflict);
			expect(await player.adventure.get({ id })).toEqual(ended);
			return;
		}

		await act("put-down", "starting-potion-1");
		const second = await goOn(1, chapterOf("DEUX"));

		expect(second).toMatchObject({
			status: "in_progress",
			chapter: { number: 2, turn: 5, pastTurns: [] },
		});
		expect(second.hero.carried).toHaveLength(3);
		expect((await playTo(player, second, "other")).canContinue).toBe(true);
	},
);

test("a request from before the next Chapter does not play in it", async () => {
	const { player, id, adventure, goOn } = await start();
	const { choice, turn } = {
		turn: 1,
		choice: adventure.chapter?.event.choices[0]?.id ?? "",
	};
	let shown = adventure;
	for (const text of ["longez la grève.", "choix 1", "choix 1"]) {
		shown = await confirm(player, shown, text);
	}
	const last = {
		id,
		turn: shown.chapter?.turn ?? 0,
		choice:
			shown.chapter?.event.choices.find(({ text }) => text.endsWith("choix 1"))
				?.id ?? "",
	};
	await player.adventure.playTurn(last);
	const second = await goOn(1, chapterOf("DEUX"));

	// The answer to the last Turn got lost, and the page asks again.
	expect(await player.adventure.playTurn(last)).toEqual(second);
	await expect(
		player.adventure.playTurn({ id, turn, choice }),
	).rejects.toMatchObject(conflict);
	// A Choice of the first Chapter, on an Event with the same id.
	await expect(
		player.adventure.playTurn({ id, turn: last.turn + 1, choice }),
	).rejects.toMatchObject({ code: "BAD_REQUEST" });
	expect(await player.adventure.get({ id })).toEqual(second);
});
