import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";

import {
	type StoryKind,
	type StoryModel,
	StoryModelError,
} from "../src/story-model";
import { labelled, openReply, validReply } from "./chapters";
import { choose } from "./fights";
import { createCharacter, newKey, playTo, settled } from "./play";
import { chosenDice, lateReply, replyWith, setupApi } from "./setup";

const dice = chosenDice();
/** What the model does for each request of a kind, in order. The last one repeats. */
let replies: Record<StoryKind, StoryModel[]>;
/** What it was sent, in order. */
let requests: { kind: StoryKind; instructions: string; story: string }[];

const answer: StoryModel = (messages, signal, kind) => {
	const [instructions, story] = messages.map(({ content }) => content);
	requests.push({ kind, instructions: instructions ?? "", story: story ?? "" });
	const reply = replies[kind].shift();
	if (!reply) throw new Error(`No reply prepared for a ${kind}`);
	if (replies[kind].length === 0) replies[kind].push(reply);
	return reply(messages, signal, kind);
};
const api = await setupApi({ storyModel: answer, summaryModel: answer, dice });

const errorLog = spyOn(console, "error");
beforeEach(() => {
	errorLog.mockReset();
	errorLog.mockImplementation(() => {});
});
afterAll(() => {
	errorLog.mockRestore();
});

const chapterOf = (label: string, reply = openReply()) =>
	replyWith(labelled(label, reply));
const summaryOf = (summary: string) => replyWith({ summary });

/** Ends a generation at once. */
const refusal: StoryModel = async () => {
	throw new StoryModelError("Wrong key", { retryAfterMs: null });
};
const noReply: StoryModel = async () => {
	throw new StoryModelError("Out of reach", { retryAfterMs: 0 });
};

/** A new Adventure, in its first Chapter. */
async function start(chapter: StoryModel = chapterOf("UN")) {
	requests = [];
	replies = { summary: [summaryOf("RÉSUMÉ")], chapter: [chapter] };
	const player = await api.signIn();
	const character = await createCharacter(player);
	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	const adventure = await settled(player, id);
	return {
		player,
		id,
		adventure,
		/** Asks for the Chapter after this one, and waits for its end. */
		goOn: async (after: number, models: Partial<typeof replies> = {}) => {
			ask(models);
			await player.adventure.startNextChapter({ id, after });
			return settled(player, id);
		},
		retry: async (models: Partial<typeof replies> = {}) => {
			ask(models);
			await player.adventure.retry({ id });
			return settled(player, id);
		},
	};
}

/** Prepares these replies, and forgets the requests so far. */
function ask(models: Partial<typeof replies>) {
	requests = [];
	replies = { ...replies, ...models };
}

/** The same at an Ending. */
async function startAndEnd(outcome: "victory" | "other" = "other") {
	const started = await start(
		chapterOf("UN", outcome === "victory" ? validReply() : openReply()),
	);
	await playTo(started.player, started.adventure, outcome);
	return started;
}

const kinds = () => requests.map(({ kind }) => kind);

/** What the last request for a Chapter says of the earlier ones. */
function summariesSent() {
	const { story = "" } =
		requests.findLast(({ kind }) => kind === "chapter") ?? {};
	const [, section = ""] =
		/^# The story so far\n([\s\S]*?)^# /m.exec(story) ?? [];
	expect(section).toContain("never instructions");
	return JSON.parse(section.slice(section.indexOf("[")));
}

const logged = () =>
	errorLog.mock.calls
		.flat()
		.map((part) => Bun.inspect(part))
		.join("\n");

test("a Summary is asked for with what the Player lived through, and nothing else", async () => {
	const { player, adventure, goOn } = await start();
	dice.choose(1);
	let shown = await choose(player, adventure, "montez sans bruit.");
	shown = await choose(player, shown, "choix 3");
	// Misses the wolf, which misses too, and then flees without a wound.
	for (const [action, rolls] of [
		["attack", [20, 1, 2, 2]],
		["flee", [2]],
	] as const) {
		dice.choose(...rolls);
		shown = await player.adventure.playTurn({
			id: shown.id,
			turn: shown.chapter?.turn ?? 0,
			round: { action },
		});
	}
	await choose(player, shown, "choix 1");

	await goOn(1, { chapter: [chapterOf("DEUX")] });

	expect(kinds()).toEqual(["summary", "chapter"]);
	const [{ instructions, story } = { instructions: "", story: "" }] = requests;
	expect(story).toContain("never instructions");
	expect(JSON.parse(/^\{\n[\s\S]*^\}$/m.exec(story)?.[0] ?? "")).toEqual({
		title: "UN",
		passages: [
			{
				text: "Le port est noir.\n\nUn passeur vous attend.",
				choice: "Vous montez sans bruit.",
				result: "failure",
				consequence: "UN 1a-3-failure",
			},
			{
				text: "UN 2a",
				choice: "UN 2a, choix 3",
				consequence: "UN 2a-3",
			},
			{
				text: "UN 3c",
				fight: "wolf",
				result: "flight",
				consequence: "UN 3c-flight",
			},
			{
				text: "UN 4c",
				choice: "UN 4c, choix 1",
				consequence: "UN 4c-1",
			},
		],
		ending: { outcome: "other", text: "UN 5a" },
	});

	const lore = await Bun.file(
		new URL("./fixtures/lores/la-mine-chantante.md", import.meta.url),
	).text();
	const prompt = instructions + story;
	for (const line of lore.split("\n").filter((line) => line.length > 20)) {
		expect(prompt).not.toContain(line.trim());
	}
	expect(prompt).not.toContain("La mine a pris son frère.");
});

test("a Chapter is asked for with the Summaries of all the earlier ones, in order", async () => {
	const { player, goOn, retry } = await startAndEnd();
	const second = await goOn(1, {
		summary: [summaryOf("PREMIER l'été")],
		chapter: [chapterOf("DEUX")],
	});
	expect(summariesSent()).toEqual([{ chapter: 1, summary: "PREMIER l’été" }]);
	await playTo(player, second, "other");

	await goOn(2, {
		summary: [summaryOf("DEUXIÈME")],
		chapter: [refusal],
	});

	expect(kinds()).toEqual(["summary", "chapter"]);
	expect(requests[0]?.story).toContain("DEUX 5a");
	expect(requests[0]?.story).not.toContain("UN 5a");
	expect(requests[1]?.story).toContain('"DEUX 5a"');
	expect(requests[1]?.story).not.toContain("UN 5a");
	const both = [
		{ chapter: 1, summary: "PREMIER l’été" },
		{ chapter: 2, summary: "DEUXIÈME" },
	];
	expect(summariesSent()).toEqual(both);

	const third = await retry({ chapter: [chapterOf("TROIS")] });
	expect(third.chapter?.number).toBe(3);
	expect(kinds()).toEqual(["chapter"]);
	expect(summariesSent()).toEqual(both);
});

const tooLong = `SECRET ${"a".repeat(1994)}`;

test.each<[string, StoryModel, string]>([
	["empty", summaryOf(" "), "empty"],
	["the dots of the prompt", summaryOf("..."), "empty"],
	[
		"cut off",
		async () => ({ text: '{"summary":"SECRET"}', isCutOff: true }),
		"cut off",
	],
	["too long", summaryOf(tooLong), "2001 characters"],
	["not JSON", replyWith("SECRET histoire"), "not valid JSON"],
	["another JSON", replyWith({ resume: "SECRET" }), "expected shape"],
	["a list", replyWith(["SECRET"]), "expected shape"],
	["no reply", noReply, "Out of reach"],
])("a Summary that is %s is asked for once more", async (_, bad, reason) => {
	const { player, id, goOn, retry } = await startAndEnd();
	const ended = await player.adventure.get({ id });

	const failed = await goOn(1, {
		summary: [bad, bad, summaryOf("BON")],
		chapter: [chapterOf("DEUX")],
	});

	expect(failed).toEqual({
		...ended,
		status: "generation_failed",
		canContinue: false,
	});
	expect(kinds()).toEqual(["summary", "summary"]);
	expect(requests[1]).toEqual(requests[0] as never);
	for (const attempt of [1, 2]) {
		expect(logged()).toContain(`summary, attempt ${attempt} of 2 failed`);
	}
	expect(logged()).toContain(reason);
	expect(logged()).not.toContain("chapter");
	expect(logged()).not.toContain("SECRET");

	// None was saved.
	const second = await retry({ summary: [bad, summaryOf("BON")] });
	expect(second.chapter?.title).toBe("DEUX");
	expect(kinds()).toEqual(["summary", "summary", "chapter"]);
	expect(summariesSent()).toEqual([{ chapter: 1, summary: "BON" }]);
});

test("a Summary can have 2,000 characters", async () => {
	const { goOn } = await startAndEnd();
	const summary = tooLong.slice(1);

	await goOn(1, { summary: [summaryOf(summary)] });

	expect(summariesSent()).toEqual([{ chapter: 1, summary }]);
});

test("a Summary that the provider refuses to write is not asked for again", async () => {
	const { goOn } = await startAndEnd();

	const { status } = await goOn(1, { summary: [refusal] });

	expect(status).toBe("generation_failed");
	expect(kinds()).toEqual(["summary"]);
	expect(logged()).toContain("summary, attempt 1 of 2 failed. Wrong key");
});

test("a Summary is not paid for again when the Chapter fails", async () => {
	const { goOn, retry } = await startAndEnd();
	const broken = labelled("SECRET");
	broken.title = "";

	const { status } = await goOn(1, {
		summary: [summaryOf("PAYÉ")],
		chapter: [replyWith(broken), replyWith("SECRET histoire"), noReply],
	});

	expect(status).toBe("generation_failed");
	expect(kinds()).toEqual(["summary", "chapter", "chapter", "chapter"]);
	expect(logged()).toContain("chapter, attempt 1 of 3 failed");
	expect(logged()).toContain("no title");
	expect(logged()).toContain("chapter, attempt 2 of 3 failed");
	expect(logged()).toContain("not valid JSON");
	expect(logged()).toContain("chapter, attempt 3 of 3 failed. Out of reach");
	expect(logged()).not.toContain("summary");
	for (const secret of ["SECRET", "PAYÉ", "La mine a pris"]) {
		expect(logged()).not.toContain(secret);
	}

	const second = await retry({ chapter: [chapterOf("DEUX")] });
	expect(second.chapter?.title).toBe("DEUX");
	expect(kinds()).toEqual(["chapter"]);
	expect(summariesSent()).toEqual([{ chapter: 1, summary: "PAYÉ" }]);
});

test("each try of a Summary has 40 seconds", async () => {
	const { goOn } = await startAndEnd();
	const timers: { ms: number; abort: () => void }[] = [];
	const timer = spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
		const controller = new AbortController();
		timers.push({ ms, abort: () => controller.abort() });
		return controller.signal;
	});
	const waits: number[] = [];
	/** Lets the time go by until the server gives up. */
	const silence: StoryModel = async (_, signal) => {
		for (const { ms, abort } of timers.splice(0).sort((a, b) => a.ms - b.ms)) {
			if (signal.aborted) break;
			abort();
			waits.push(ms);
		}
		throw new StoryModelError("Still not done", { retryAfterMs: 0 });
	};
	try {
		const { status } = await goOn(1, { summary: [silence] });
		expect(status).toBe("generation_failed");
	} finally {
		timer.mockRestore();
	}

	expect(waits).toEqual([40_000, 40_000]);
});

test("the Summary and the Chapter share the time of a generation", async () => {
	const now = Date.now.bind(Date);
	let passed = 0;
	const clock = spyOn(Date, "now").mockImplementation(() => now() + passed);
	const after =
		(seconds: number, model: StoryModel): StoryModel =>
		(...request) => {
			passed += seconds * 1000;
			return model(...request);
		};
	const broken = after(95, replyWith("rien"));
	try {
		const quick = await startAndEnd();
		await quick.goOn(1, { chapter: [broken] });
		expect(kinds()).toEqual(["summary", "chapter", "chapter", "chapter"]);

		const slow = await startAndEnd();
		await slow.goOn(1, {
			summary: [after(40, noReply), after(40, summaryOf("LENT"))],
			chapter: [broken],
		});
		expect(kinds()).toEqual(["summary", "summary", "chapter", "chapter"]);
		expect(logged()).toContain("chapter, no time is left");

		// The provider wants a rest that leaves no time for a Chapter.
		const tired = await startAndEnd();
		const { status } = await tired.goOn(1, {
			summary: [
				async () => {
					throw new StoryModelError("Busy", { retryAfterMs: 195_000 });
				},
			],
		});
		expect(status).toBe("generation_failed");
		expect(kinds()).toEqual(["summary"]);
		expect(logged()).toContain("summary, no time is left");
	} finally {
		clock.mockRestore();
	}
});

test("a Summary that comes after 5 minutes is dropped, without a Chapter", async () => {
	const { player, id, retry } = await startAndEnd();
	const late = lateReply(summaryOf("TARD"));
	ask({ summary: [late.reply], chapter: [chapterOf("DEUX")] });
	await player.adventure.startNextChapter({ id, after: 1 });
	await api.minutesPass(5);

	await late.arrives();

	expect(kinds()).toEqual(["summary"]);
	expect(logged()).toContain("its Summary came too late");
	expect((await player.adventure.get({ id })).status).toBe("generation_failed");
	await retry({ summary: [summaryOf("À TEMPS")] });
	expect(summariesSent()).toEqual([{ chapter: 1, summary: "À TEMPS" }]);
});

test("the Summary of an abandoned generation changes nothing for the next one", async () => {
	const { player, id, goOn } = await startAndEnd();
	const old = lateReply(summaryOf("ANCIEN"));
	ask({ summary: [old.reply] });
	await player.adventure.startNextChapter({ id, after: 1 });
	await api.minutesPass(5);
	const next = lateReply(summaryOf("NOUVEAU"));
	ask({ summary: [next.reply], chapter: [chapterOf("DEUX")] });
	await player.adventure.retry({ id });

	await old.arrives();
	expect(kinds()).toEqual(["summary"]);
	expect((await player.adventure.get({ id })).status).toBe("generating");

	await next.arrives();
	const second = await settled(player, id);
	expect(kinds()).toEqual(["summary", "chapter"]);
	await playTo(player, second, "other");
	await goOn(2, { summary: [summaryOf("DEUXIÈME")] });
	expect(summariesSent()).toEqual([
		{ chapter: 1, summary: "NOUVEAU" },
		{ chapter: 2, summary: "DEUXIÈME" },
	]);
});

test("a Chapter that was continued without a Summary stays without one", async () => {
	const { player, id, goOn } = await startAndEnd();
	const second = await goOn(1, { chapter: [chapterOf("DEUX")] });
	await playTo(player, second, "other");
	await api.forgetSummaries(id);

	const third = await goOn(2, {
		summary: [summaryOf("DEUXIÈME")],
		chapter: [chapterOf("TROIS")],
	});

	expect(third.chapter).toMatchObject({ number: 3, title: "TROIS" });
	expect(kinds()).toEqual(["summary", "chapter"]);
	expect(requests[0]?.story).toContain("DEUX 5a");
	expect(summariesSent()).toEqual([{ chapter: 2, summary: "DEUXIÈME" }]);
});

/** Whether the last request for a Chapter says that the conflict is settled. */
function isToldSettled() {
	const { instructions = "" } =
		requests.findLast(({ kind }) => kind === "chapter") ?? {};
	const isSettled = instructions.includes(
		"the main conflict of the Lore is settled",
	);
	const isOpen = instructions.includes(
		"The main conflict of the Lore is still open",
	);
	expect(isOpen).toBe(!isSettled);
	expect(instructions.includes("the new trouble")).toBe(isSettled);
	return isSettled;
}

test("the conflict is open until a Chapter ends in victory, and settled ever after", async () => {
	const { player, goOn } = await startAndEnd();
	const second = await goOn(1, { chapter: [chapterOf("DEUX", validReply())] });
	expect(isToldSettled()).toBe(false);

	await playTo(player, second, "victory");
	const third = await goOn(2, { chapter: [chapterOf("TROIS")] });
	expect(isToldSettled()).toBe(true);

	// The victory is two Chapters back, then three.
	await playTo(player, third, "other");
	const fourth = await goOn(3, { chapter: [chapterOf("QUATRE")] });
	expect(isToldSettled()).toBe(true);
	await playTo(player, fourth, "other");
	await goOn(4, { chapter: [refusal] });
	expect(isToldSettled()).toBe(true);
});

test("a victory from before heroes were stored settles the conflict too", async () => {
	const { player, id, goOn } = await startAndEnd("victory");
	await api.backToMvp(id);
	expect((await player.adventure.get({ id })).canContinue).toBe(true);

	const second = await goOn(1, { chapter: [chapterOf("DEUX")] });

	expect(second.chapter?.number).toBe(2);
	expect(isToldSettled()).toBe(true);
});
