import { expect, test } from "bun:test";

import { StoryModelError } from "../src/story-model";
import {
	eventOf,
	labelled,
	openReply,
	type Reply,
	validReply,
} from "./chapters";
import { choose } from "./fights";
import { type Player, playTo } from "./play";
import { expectNoSecret, withTellingIds } from "./secrets";
import { setupStories } from "./stories";

const { api, dice, start } = await setupStories();

const notFound = { code: "NOT_FOUND" };
/** What `setupApi` has the model write. */
const SUMMARY = "Vous avez bravé la mine.";

type Adventure = Awaited<ReturnType<Player["adventure"]["get"]>>;

/** What `rereadChapter` should give of the Chapter that this Adventure shows. */
function asPast({ chapter }: Adventure, summary: string | null = SUMMARY) {
	if (!chapter) throw new Error("There is no Chapter");
	const { number, title, pastTurns, event } = chapter;
	return {
		number,
		title,
		outcome: event.ending,
		summary,
		pastTurns,
		ending: event.text,
	};
}

test("each finished Chapter can be reread as it was", async () => {
	const { player, id, adventure, goOn } = await start(
		labelled("UN", validReply()),
	);
	// A Skill Test with its loot, then a fight that takes two Rounds.
	dice.choose(20);
	let shown = await choose(player, adventure, "montez sans bruit.");
	shown = await choose(player, shown, "choix 3");
	dice.choose(20, 1, 2, 2, 20, 6, 6);
	for (let round = 0; round < 2; round++) {
		shown = await player.adventure.playTurn({
			id,
			turn: shown.chapter?.turn ?? 0,
			round: { action: "attack" },
		});
	}
	const first = await choose(player, shown, "choix 1");
	expect(first.chapter?.pastTurns).toMatchObject([
		{ roll: { die: 20 }, loot: [{ name: "UN key" }] },
		{ choice: "UN 2c, choix 3" },
		{ choice: null, fight: { result: "victory", rounds: [{}, {}] } },
		{ choice: "UN 4a, choix 1" },
	]);
	expect(first.pastChapters).toEqual([]);

	const second = await goOn(1, labelled("DEUX"));
	expect(second.pastChapters).toEqual([
		{ number: 1, title: "UN", outcome: "victory", summary: SUMMARY },
	]);
	expect(await player.adventure.rereadChapter({ id, number: 1 })).toEqual(
		asPast(first),
	);

	const secondEnded = await playTo(player, second, "other");
	const third = await goOn(2, labelled("TROIS"));
	const dead = await playTo(player, third, "death");
	expect(dead).toMatchObject({
		canContinue: false,
		pastChapters: [
			{ number: 1, title: "UN", outcome: "victory", summary: SUMMARY },
			{ number: 2, title: "DEUX", outcome: "other", summary: SUMMARY },
		],
	});
	expect(await player.adventure.get({ id })).toEqual(dead);
	for (const ended of [first, secondEnded]) {
		const past = asPast(ended);
		expect(
			await player.adventure.rereadChapter({ id, number: past.number }),
		).toEqual(past);
	}
});

test("earlier Chapters can be reread while the next one is written, and after it failed", async () => {
	const { player, id, adventure, goOn } = await start(labelled("UN"));
	const first = await playTo(player, adventure, "other");
	const second = await playTo(player, await goOn(1, labelled("DEUX")), "other");
	const reread = () => player.adventure.rereadChapter({ id, number: 1 });

	const failed = await goOn(2, async () => {
		// The Summary of the second is there by now, and the Player still reads it.
		expect(await player.adventure.get({ id })).toMatchObject({
			status: "generating",
			chapter: second.chapter,
			pastChapters: [{ number: 1 }],
		});
		expect(await reread()).toEqual(asPast(first));
		throw new StoryModelError("Wrong key", { retryAfterMs: null });
	});

	expect(failed).toEqual({
		...second,
		status: "generation_failed",
		canContinue: false,
	});
	expect(await reread()).toEqual(asPast(first));
});

test("only an earlier Chapter of the Player can be reread", async () => {
	const { player, id, adventure, goOn } = await start(labelled("UN"));
	const refuses = async (...numbers: number[]) => {
		for (const number of numbers) {
			await expect(
				player.adventure.rereadChapter({ id, number }),
			).rejects.toMatchObject(notFound);
		}
	};
	await refuses(0, 1, 2);
	await playTo(player, adventure, "other");
	await refuses(1, 2);
	await goOn(1, labelled("DEUX"));
	await refuses(-1, 0, 2, 3, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);

	const someoneElse = await api.signIn();
	await expect(
		someoneElse.adventure.rereadChapter({ id, number: 1 }),
	).rejects.toMatchObject(notFound);
	for (const unknown of [crypto.randomUUID(), "1", "\u0000"]) {
		await expect(
			player.adventure.rereadChapter({ id: unknown, number: 1 }),
		).rejects.toMatchObject(notFound);
	}
	await expect(
		api.visitor.adventure.rereadChapter({ id, number: 1 }),
	).rejects.toMatchObject({ code: "UNAUTHORIZED" });
});

test("a Chapter begun before heroes were stored is played, continued and reread", async () => {
	const { player, id, adventure, act, goOn } = await start(labelled("UN"));
	let first = await choose(player, adventure, "longez la grève.");
	await api.backToMvp(id);
	await act("put-down", "starting-potion-1");
	for (let count = 0; count < 3; count++) {
		first = await choose(player, first, "choix 1");
	}
	expect(first).toMatchObject({ canContinue: true, pastChapters: [] });

	const second = await goOn(1, labelled("DEUX"));

	expect(second.hero.carried).toHaveLength(3);

	expect(await player.adventure.rereadChapter({ id, number: 1 })).toEqual(
		asPast(first),
	);

	await api.forgetSummaries(id);
	expect((await player.adventure.get({ id })).pastChapters).toEqual([
		{ number: 1, title: "UN", outcome: "other", summary: null },
	]);
	expect(await player.adventure.rereadChapter({ id, number: 1 })).toEqual(
		asPast(first, null),
	);
});

test("the earlier Chapters stay there without the Lore", async () => {
	const { player, id, adventure, goOn } = await start(labelled("UN"));
	const first = await playTo(player, adventure, "other");
	const second = await goOn(1, labelled("DEUX"));
	const lores = [...api.lores];
	api.lores.clear();
	try {
		expect(await player.adventure.rereadChapter({ id, number: 1 })).toEqual(
			asPast(first),
		);
		const ended = await playTo(player, second, "other");
		expect(ended).toMatchObject({
			chapter: { number: 2, event: { ending: "other" } },
			pastChapters: second.pastChapters,
		});
	} finally {
		for (const [slug, lore] of lores) api.lores.set(slug, lore);
	}
});

test("the list tells where each story stands, and whether it can go on", async () => {
	const { player, id, adventure, goOn, retry } = await start(
		labelled("UN", validReply()),
	);
	const listed = async () => {
		const adventures = await player.adventure.list();
		expect(adventures).toHaveLength(1);
		return adventures.flatMap(
			({ status, chapterNumber, title, canContinue }) => [
				status,
				chapterNumber,
				title,
				canContinue,
			],
		);
	};
	expect(await listed()).toEqual(["in_progress", 1, "UN", false]);

	await playTo(player, adventure, "victory");
	expect(await listed()).toEqual(["completed", 1, "UN", true]);

	await goOn(1, async () => {
		expect(await listed()).toEqual(["generating", 1, "UN", false]);
		throw new StoryModelError("Wrong key", { retryAfterMs: null });
	});
	expect(await listed()).toEqual(["generation_failed", 1, "UN", false]);

	const second = await retry(labelled("DEUX"));
	expect(await listed()).toEqual(["in_progress", 2, "DEUX", false]);
	await playTo(player, second, "other");
	expect(await listed()).toEqual(["completed", 2, "DEUX", true]);

	const third = await goOn(2, labelled("TROIS"));
	await playTo(player, third, "death");
	expect(await listed()).toEqual(["completed", 3, "TROIS", false]);
	expect((await player.adventure.get({ id })).canContinue).toBe(false);
});

/**
 * A Chapter whose Items, Choices and Events all say in which one they are. Some of its
 * Choices need the key it hides, or this Item.
 */
function secretReply(chapter: string, needs?: string): Reply {
	const reply = openReply();
	for (const [id, to] of [
		["2b", "3a"],
		["4b", "5a"],
	] as const) {
		// Nothing leads from the key of the Chapter to 2b.
		if (id === "2b" && !needs) continue;
		eventOf(reply, id).choices?.push({
			needs: needs ?? "item-key",
			text: `SECRET ${id}-hidden`,
			to,
			consequence: `SECRET ${id}-hidden-1`,
		});
	}
	return withTellingIds(
		JSON.parse(
			JSON.stringify(reply).replaceAll("SECRET ", `SECRET ${chapter}-`),
		),
	);
}

test("no answer gives away a path not taken, whatever the Chapter", async () => {
	const { player, id, adventure, act, goOn } = await start(secretReply("I"));
	const reached: string[] = [];
	const check = async (shown: Adventure) => {
		const past = shown.pastChapters.map(({ number }) => number);
		const answers = await Promise.all([
			player.adventure.get({ id }),
			player.adventure.list(),
			...past.map((number) => player.adventure.rereadChapter({ id, number })),
			player.adventure
				.startNextChapter({ id, after: past.length })
				.catch((error) => error),
		]);
		const refusals = await Promise.all(
			[
				player.adventure.rereadChapter({ id, number: past.length + 1 }),
				player.adventure.startNextChapter({ id, after: past.length + 2 }),
				act("take", "item-club"),
			].map((refused) => refused.catch((error) => error)),
		);
		for (const refusal of refusals) expect(refusal).toBeInstanceOf(Error);
		for (const answer of [shown, ...answers, ...refusals]) {
			expectNoSecret(answer, reached);
		}
	};
	/** Plays a Chapter to its Ending by these Choices, and what they lead to. */
	const play = async (
		chapter: string,
		from: Adventure,
		steps: [string, ...string[]][],
	) => {
		let shown = from;
		for (const [text, ...learned] of steps) {
			reached.push(...learned.map((it) => `${chapter}-${it}`));
			shown = await choose(player, shown, text);
			await check(shown);
		}
		expect(shown.canContinue).toBe(true);
		return shown;
	};

	await check(adventure);
	dice.choose(20);
	const first = await play("I", adventure, [
		["montez sans bruit.", "1a-3-success", "2c", "key"],
		["choix 1", "2c-1", "3a"],
		["choix 2", "3a-2", "4b", "4b-hidden"],
		["4b-hidden", "4b-hidden-1", "5a"],
	]);
	const key = first.hero.carried.find(({ kind }) => kind === "story")?.id;

	// The second Chapter has Choices for this key, which the hero leaves behind.
	await check(await goOn(1, secretReply("II", key)));
	await play("II", await act("put-down", key ?? ""), [
		["longez la grève.", "1a-2", "2b"],
		["choix 2", "2b-2", "3b"],
		["choix 2", "3b-2", "4b"],
		["choix 1", "4b-1", "5a", "club"],
	]);

	await check(await goOn(2, secretReply("III")));
});
