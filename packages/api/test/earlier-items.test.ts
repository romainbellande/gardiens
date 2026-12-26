import { expect, test } from "bun:test";

import type { StoryModel } from "../src/story-model";
import { eventOf, type Reply } from "./chapters";
import { choose } from "./fights";
import { type Player, playTo } from "./play";
import { replyWith } from "./setup";
import { ids, objects, replyWithLoot, setupStories } from "./stories";

const { start, logged } = await setupStories();

type Adventure = Awaited<ReturnType<Player["adventure"]["get"]>>;

/** A Chapter whose Event 2b has one more Choice, for who has this Item. */
function lockedBy(needs: string): Reply {
	const reply = replyWithLoot();
	eventOf(reply, "2b").choices?.push({
		needs,
		text: "Vous montrez la clef du passeur.",
		to: "3b",
		consequence: "On vous laisse passer.",
	});
	return reply;
}

/** The hero at the end of a first Chapter that has this key. */
async function startWithKey() {
	const started = await start(
		replyWithLoot([{ id: "item-old", name: "Clef du passeur" }]),
	);
	const ended = await playTo(started.player, started.adventure, "other");
	const key = ended.hero.carried.find(({ kind }) => kind === "story");
	return { ...started, ended, key: key?.id ?? "" };
}

const lockOf = ({ chapter }: Adventure) =>
	chapter?.event.choices.find(({ text }) => text.includes("la clef"));

test("an Item of one Chapter opens a Choice in the next", async () => {
	const { player, id, key, goOn } = await startWithKey();
	const second = await goOn(1, lockedBy(key));
	expect(second.status).toBe("in_progress");

	const met = await choose(player, second, "longez la grève.");

	expect(met.chapter?.event.choices).toHaveLength(4);
	expect(lockOf(met)).toEqual({
		id: expect.any(String),
		text: "Vous montrez la clef du passeur.",
		skill: null,
		item: "Clef du passeur",
	});
	const through = await choose(player, met, "la clef du passeur.");
	expect(through.chapter).toMatchObject({
		number: 2,
		pastTurns: [{}, { consequence: "On vous laisse passer." }],
		event: { text: "SECRET 3b" },
	});
	// It is not used up.
	expect(through.hero).toEqual(met.hero);
	expect(ids(through.hero.carried)).toContain(key);
	expect(await player.adventure.get({ id })).toEqual(through);
});

test("an Item of the first Chapter still counts in the third", async () => {
	const { player, key, goOn } = await startWithKey();
	const second = await goOn(1, replyWithLoot());
	await playTo(player, second, "other");

	const third = await goOn(2, lockedBy(key));

	const met = await choose(player, third, "longez la grève.");
	expect(lockOf(met)?.item).toBe("Clef du passeur");
});

test("a hero who put the Item down sees no sign of the Choice", async () => {
	const { player, id, key, act, goOn } = await startWithKey();
	const second = await goOn(1, lockedBy(key));
	const met = await choose(player, second, "longez la grève.");
	const lock = lockOf(met)?.id ?? "";

	const without = await act("put-down", key);

	expect(without.chapter?.event.choices).toHaveLength(3);
	expect(JSON.stringify(without.chapter)).not.toMatch(/clef|Clef/);
	const refuse = (choice: string) =>
		player.adventure
			.playTurn({ id, turn: without.chapter?.turn ?? 0, choice })
			.then(
				() => null,
				({ code, message }) => ({ code, message }),
			);
	expect(await refuse(lock)).toMatchObject({ code: "BAD_REQUEST" });
	expect(await refuse(lock)).toEqual(await refuse(crypto.randomUUID()));
	expect(await act("take", key)).toEqual(met);
});

test.each<[string, (key: string) => string]>([
	["a story Item that was left behind", (key) => key],
	["the weapon in hand", () => "starting-weapon"],
	["a potion", () => "starting-potion-1"],
	["an Item that never was", () => crypto.randomUUID()],
])("no Choice of a next Chapter can need %s", async (_, pick) => {
	const { key, ended, act, goOn } = await startWithKey();
	await act("put-down", key);
	const needs = pick(key);

	const refused = await goOn(1, lockedBy(needs));

	expect(refused).toMatchObject({
		status: "generation_failed",
		chapter: ended.chapter,
	});
	expect(logged()).toContain(
		`it "needs" "${needs}", which is not a story Item`,
	);
});

/** Writes this Chapter, and keeps what the frame says of the Choice for an old Item. */
function noting(needs: string[], reply: Reply): StoryModel {
	return async (...request) => {
		const prompt = request[0][0]?.content ?? "";
		for (const [, id] of prompt.matchAll(/"needs": "([^"]*)"/g)) {
			// The others are those of the Chapter to write.
			if (id && !/^i\d$/.test(id)) needs.push(id);
		}
		return replyWith(reply)(...request);
	};
}

test("the model can pick any story Item that the hero carries, and no other", async () => {
	const { player, adventure, act, goOn } = await start(
		replyWithLoot(objects("item-old", 3), [
			{ id: "item-sack", kind: "bag", capacity: 30 },
		]),
	);
	const { hero } = await playTo(player, adventure, "other");
	const [left = "", ...kept] = ids(
		hero.carried.filter(({ kind }) => kind === "story"),
	);
	await act("put-down", left);
	const needs: string[] = [];

	await goOn(1, noting(needs, replyWithLoot()));

	expect(needs).toEqual([kept.join(" | ")]);
});

test("a hero without a story Item is asked for no such Choice", async () => {
	const { player, adventure, goOn } = await start(
		replyWithLoot([{ id: "item-sack", kind: "bag", capacity: 30 }]),
	);
	const { hero } = await playTo(player, adventure, "other");
	expect(hero.bag?.capacity).toBe(30);
	const needs: string[] = [];

	await goOn(1, noting(needs, replyWithLoot()));

	expect(needs).toEqual([]);
});
