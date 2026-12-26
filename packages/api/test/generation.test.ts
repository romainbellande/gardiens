import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";

import {
	type StoryMessage,
	type StoryModel,
	StoryModelError,
} from "../src/story-model";
import { choiceOf, eventOf, putFight, validReply } from "./chapters";
import { createCharacter, newKey, settled } from "./play";
import { lateReply, replyWith, setupApi } from "./setup";

/** What the story model does for each request, in order. The last one repeats. */
let replies: StoryModel[];
/** What it was sent, for each request. */
let requests: StoryMessage[][];
const api = await setupApi({
	storyModel: (...request) => {
		requests.push(request[0]);
		const reply = replies[requests.length - 1] ?? replies.at(-1);
		if (!reply) throw new Error("No reply prepared");
		return reply(...request);
	},
});

const errorLog = spyOn(console, "error");
beforeEach(() => {
	requests = [];
	errorLog.mockImplementation(() => {});
});
afterAll(() => {
	errorLog.mockRestore();
});

/** A Chapter called this. */
const chapterCalled = (title: string) => replyWith({ ...validReply(), title });

/** An invalid Chapter with two problems: no title, and an unknown difficulty. */
function brokenReply(text: string) {
	const reply = validReply();
	reply.title = "";
	const [start] = reply.events;
	const tested = start?.choices?.[2];
	if (!start || !tested) throw new Error("No Skill Test");
	start.text = text;
	tested.difficulty = 12;
	return JSON.stringify(reply);
}

const noReply: StoryModel = async () => {
	throw new StoryModelError("Out of reach", { retryAfterMs: 0 });
};

/** A new Adventure of a new Player, whose Chapter is being written. */
async function start(...models: StoryModel[]) {
	replies = models;
	const player = await api.signIn();
	const character = await createCharacter(player);
	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	return { player, character, id };
}

/** An Adventure whose three attempts gave nothing. */
async function startAndFail() {
	const started = await start(noReply);
	await settled(started.player, started.id);
	requests = [];
	return started;
}

test("an invalid Chapter goes back to the model, which repairs it", async () => {
	const broken = brokenReply("Le port est noir.");
	const { player, id } = await start(
		replyWith(broken),
		chapterCalled("Le port réparé"),
	);

	expect(await settled(player, id)).toMatchObject({
		status: "in_progress",
		chapter: { title: "Le port réparé" },
	});
	expect(requests).toHaveLength(2);
	const [first = [], second = []] = requests;
	expect(second.slice(0, -1)).toEqual([
		...first,
		{ role: "assistant", content: broken },
	]);
	const problems = second.at(-1);
	expect(problems?.role).toBe("user");
	expect(problems?.content).toContain("no title");
	expect(problems?.content).toContain('its "difficulty" is unknown');
});

test("the logs say what is wrong with a Chapter, and none of what the model wrote", async () => {
	const story = "SECRET Un noyé au visage effacé";
	const reply = validReply();
	eventOf(reply, "5a").ending = story;
	Object.assign(choiceOf(reply, "1a", 3), { skill: story, difficulty: story });
	putFight(reply, "3c", story, { victory: "4a", defeat: "4b", flight: "4c" });
	const [first, second, third] = reply.items ?? [];
	Object.assign(first ?? {}, { kind: story });
	Object.assign(second ?? {}, { kind: "bag", capacity: story });
	Object.assign(third ?? {}, { kind: "weapon", key: story });
	errorLog.mockReset();
	errorLog.mockImplementation(() => {});

	const { player, id } = await start(replyWith(reply));

	expect((await settled(player, id)).status).toBe("generation_failed");
	const logged = errorLog.mock.calls.flat().join("\n");
	for (const field of [
		"ending",
		"skill",
		"difficulty",
		"enemy",
		"kind",
		"capacity",
		"key",
	]) {
		expect(logged).toContain(`"${field}"`);
	}
	expect(logged).not.toContain("SECRET");
	expect(logged).not.toContain("noyé");
});

test("a generation fails after three invalid Chapters", async () => {
	const { player, id } = await start(
		replyWith(brokenReply("Un.")),
		replyWith(brokenReply("Deux.")),
		replyWith(brokenReply("Trois.")),
		chapterCalled("Jamais demandé"),
	);

	expect(await settled(player, id)).toMatchObject({
		status: "generation_failed",
		chapter: null,
	});
	expect(requests).toHaveLength(3);
	// The last attempt repairs the last Chapter, not the first.
	expect(requests[2]?.at(-2)?.content).toBe(brokenReply("Deux."));
});

test("an attempt without a reply counts, and the next one asks the same", async () => {
	const broken = brokenReply("Le port est noir.");
	const { player, id } = await start(
		replyWith(broken),
		noReply,
		chapterCalled("Enfin"),
	);

	expect((await settled(player, id)).chapter?.title).toBe("Enfin");
	expect(requests).toHaveLength(3);
	expect(requests[2]).toEqual(requests[1] ?? []);
});

test("an empty reply goes back as a message that is not empty", async () => {
	const { player, id } = await start(replyWith(""), chapterCalled("Enfin"));

	expect((await settled(player, id)).chapter?.title).toBe("Enfin");
	expect(requests[1]?.every(({ content }) => content.trim())).toBe(true);
});

test("the Player can retry a failed generation, with three new attempts", async () => {
	const { player, character, id } = await startAndFail();
	replies = [noReply, noReply, chapterCalled("Le second souffle")];

	await player.adventure.retry({ id });

	expect(await settled(player, id)).toMatchObject({
		id,
		status: "in_progress",
		character: { id: character.id },
		chapter: { title: "Le second souffle" },
	});
	expect(requests).toHaveLength(3);
	expect(await player.adventure.list()).toHaveLength(1);
});

test("the shape of the Chapter changes with each generation, not with a repair", async () => {
	const { player, character, id } = await start(
		replyWith(brokenReply("Un.")),
		noReply,
	);
	await settled(player, id);
	replies = [chapterCalled("Le second souffle")];
	await player.adventure.retry({ id });
	await settled(player, id);
	const next = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	await settled(player, next.id);

	const [first, second, third, ...later] = requests.map(
		([instructions]) => instructions?.content,
	);
	expect([second, third]).toEqual([first, first]);
	expect(later).toHaveLength(2);
	expect(new Set([first, ...later]).size).toBe(3);
});

test("a retry can fail, and be followed by another", async () => {
	const { player, id } = await startAndFail();

	await player.adventure.retry({ id });
	expect((await settled(player, id)).status).toBe("generation_failed");
	expect(requests).toHaveLength(3);

	replies = [chapterCalled("La troisième fois")];
	requests = [];
	await player.adventure.retry({ id });
	expect((await settled(player, id)).status).toBe("in_progress");
});

test("simultaneous retries start one generation", async () => {
	const { player, id } = await startAndFail();
	const { reply, arrives } = lateReply(chapterCalled("Un seul"));
	replies = [reply];

	await Promise.all(
		Array.from({ length: 8 }, () => player.adventure.retry({ id })),
	);
	expect((await player.adventure.get({ id })).status).toBe("generating");
	await player.adventure.retry({ id });
	await arrives();

	expect((await settled(player, id)).chapter?.title).toBe("Un seul");
	expect(requests).toHaveLength(1);
});

test("a retry leaves a Chapter that is there alone", async () => {
	const { player, id } = await start(chapterCalled("Le premier"));
	const ready = await settled(player, id);
	replies = [chapterCalled("Le second")];

	await player.adventure.retry({ id });
	await Bun.sleep(100);

	expect(await player.adventure.get({ id })).toEqual(ready);
	expect(requests).toHaveLength(1);
});

test("a generation has 5 minutes, then counts as failed", async () => {
	// It never ends, as when the server stopped in the middle.
	const { player, id } = await start(() => new Promise(() => {}));
	const status = async () => {
		const [listed] = await player.adventure.list();
		const { status } = await player.adventure.get({ id });
		expect(listed?.status).toBe(status);
		return status;
	};

	await api.minutesPass(4.9);
	expect(await status()).toBe("generating");
	await player.adventure.retry({ id });
	expect(requests).toHaveLength(1);

	await api.minutesPass(0.1);
	expect(await status()).toBe("generation_failed");

	replies = [chapterCalled("Après la panne")];
	requests = [];
	await player.adventure.retry({ id });
	expect((await settled(player, id)).chapter?.title).toBe("Après la panne");
});

test("a Chapter that comes after 5 minutes is dropped", async () => {
	const { reply, arrives } = lateReply(chapterCalled("Trop tard"));
	const { player, id } = await start(reply);
	await api.minutesPass(5);

	await arrives();

	expect(await player.adventure.get({ id })).toMatchObject({
		status: "generation_failed",
		chapter: null,
	});
});

test.each<[string, StoryModel]>([
	["Chapter", chapterCalled("L’ancien")],
	[
		"failure",
		async () => {
			throw new StoryModelError("Wrong key", { retryAfterMs: null });
		},
	],
])(
	"the late %s of an abandoned generation does not touch the next one",
	async (_, result) => {
		const old = lateReply(result);
		const { player, id } = await start(old.reply);
		await api.minutesPass(5);
		const next = lateReply(chapterCalled("Le nouveau"));
		replies = [next.reply];
		requests = [];
		await player.adventure.retry({ id });

		await old.arrives();
		expect((await player.adventure.get({ id })).status).toBe("generating");

		await next.arrives();
		expect((await player.adventure.get({ id })).chapter?.title).toBe(
			"Le nouveau",
		);
	},
);

test("the Chapter of a new generation is not replaced by an older one", async () => {
	const old = lateReply(chapterCalled("L’ancien"));
	const { player, id } = await start(old.reply);
	await api.minutesPass(5);
	replies = [chapterCalled("Le nouveau")];
	requests = [];
	await player.adventure.retry({ id });
	const ready = await settled(player, id);

	await old.arrives();

	expect(ready.chapter?.title).toBe("Le nouveau");
	expect(await player.adventure.get({ id })).toEqual(ready);
});

describe("a Player with three Chapters being written", () => {
	/** Starts one Adventure per key, all at the same time. */
	async function startAll(count: number) {
		replies = [() => new Promise(() => {})];
		const player = await api.signIn();
		const { id: character } = await createCharacter(player);
		const orders = Array.from({ length: count }, () => ({
			key: newKey(),
			character,
		}));
		const results = await Promise.allSettled(
			orders.map((order) => player.adventure.create(order)),
		);
		return { player, character, orders, results };
	}
	const refused = { code: "TOO_MANY_REQUESTS" };

	test("cannot start more, even all at once", async () => {
		const { player, orders, results } = await startAll(20);

		const refusals = results.filter(({ status }) => status === "rejected");
		expect(refusals).toHaveLength(17);
		for (const refusal of refusals) {
			expect(refusal).toMatchObject({ reason: refused });
		}
		expect(await player.adventure.list()).toHaveLength(3);
		await Bun.sleep(100);
		expect(requests).toHaveLength(3);

		// Asking again for one that started still gives its id.
		for (const [index, result] of results.entries()) {
			const order = orders[index];
			if (result.status === "rejected" || !order) continue;
			expect(await player.adventure.create(order)).toEqual(result.value);
		}
	});

	test("cannot retry a failed one until another ends", async () => {
		const {
			player,
			character: { id: character },
			id,
		} = await startAndFail();
		const { reply, arrives } = lateReply(chapterCalled("Enfin"));
		replies = [reply];
		for (let count = 0; count < 3; count++) {
			await player.adventure.create({ key: newKey(), character });
		}

		await expect(player.adventure.retry({ id })).rejects.toMatchObject(refused);
		expect((await player.adventure.get({ id })).status).toBe(
			"generation_failed",
		);

		await arrives();
		await player.adventure.retry({ id });
		expect((await settled(player, id)).chapter?.title).toBe("Enfin");
	});

	test("does not keep another Player from starting", async () => {
		await startAll(3);

		const { results } = await startAll(1);

		expect(results).toMatchObject([{ status: "fulfilled" }]);
	});

	test("can start again once these are too old to end", async () => {
		const { player, character } = await startAll(3);
		await api.minutesPass(5);

		await player.adventure.create({ key: newKey(), character });

		expect(await player.adventure.list()).toHaveLength(4);
	});
});
