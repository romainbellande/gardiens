import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";

import { FRAMES } from "../src/chapter-frames";
import {
	type StoryMessage,
	type StoryModel,
	StoryModelError,
} from "../src/story-model";
import { type Reply, validReply } from "./chapters";
import { createCharacter, newKey, settled } from "./play";
import { replyWith, setupApi } from "./setup";

/** What the story model does. Each test can change it. */
let storyModel: StoryModel;
const api = await setupApi({
	storyModel: (messages, signal) => storyModel(messages, signal),
});

const errorLog = spyOn(console, "error");

beforeEach(() => {
	storyModel = replyWith(validReply());
	errorLog.mockReset();
	errorLog.mockImplementation(() => {});
});
afterAll(() => {
	errorLog.mockRestore();
});

/** What becomes of a new Adventure when the story model does this. */
async function startWith(model: StoryModel) {
	storyModel = model;
	const player = await api.signIn();
	const character = await createCharacter(player);
	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	return { player, character, adventure: await settled(player, id) };
}

/** Everything the server logged as an error. */
function logged() {
	return errorLog.mock.calls
		.flat()
		.map((part) => (typeof part === "string" ? part : Bun.inspect(part)))
		.join("\n");
}

test("an Adventure starts at once, and its Chapter comes later", async () => {
	const written = Promise.withResolvers<void>();
	storyModel = async (...request) => {
		await written.promise;
		return replyWith(validReply())(...request);
	};
	const player = await api.signIn();
	const character = await createCharacter(player);

	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});

	const expected = {
		id,
		status: "generating" as const,
		lore: { slug: "la-mine-chantante", title: "La Mine chantante" },
		character,
		// The starting state: hero.test.ts looks into it.
		hero: expect.objectContaining({ hitPoints: 9, maxHitPoints: 9 }),
		chapter: null,
	};
	expect(await player.adventure.get({ id })).toEqual(expected);

	written.resolve();

	// The whole answer: the start, and nothing about where its Choices lead.
	const choices = [
		{ id: expect.any(String), text: "Vous suivez le passeur.", skill: null },
		{ id: expect.any(String), text: "Vous longez la grève.", skill: null },
		{
			id: expect.any(String),
			text: "Vous montez sans bruit.",
			skill: "stealth",
		},
	];
	const ready = await settled(player, id);
	expect(ready).toEqual({
		...expected,
		status: "in_progress",
		chapter: {
			title: "La lanterne froide",
			turn: 1,
			pastTurns: [],
			event: {
				text: "Le port est noir.\n\nUn passeur vous attend.",
				ending: null,
				choices: expect.any(Array),
			},
		},
	});
	expect(ready.chapter?.event.choices).toHaveLength(3);
	expect(ready.chapter?.event.choices).toEqual(expect.arrayContaining(choices));
	expect(await player.adventure.get({ id })).toEqual(ready);
});

/** An Event of the reply, to change. */
function event(reply: Reply, id: string) {
	const found = reply.events.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`No Event ${id}`);
	return found;
}

/** One of its Choices, to change. */
function choice(reply: Reply, id: string, position: number) {
	const found = event(reply, id).choices?.[position - 1];
	if (!found) throw new Error(`No Choice ${position} in ${id}`);
	return found;
}

/** The only Choice that is a Skill Test. */
function skillTest(reply: Reply) {
	return choice(reply, "1a", 3);
}

/** Makes a plain Choice a Skill Test. */
function tryInstead(
	reply: Reply,
	[id, position]: [string, number],
	{
		success,
		failure,
		difficulty = 10,
	}: { success: string; failure: string; difficulty?: number },
) {
	const { text } = choice(reply, id, position);
	event(reply, id).choices?.splice(position - 1, 1, {
		text,
		skill: "arcana",
		difficulty,
		success: { to: success, consequence: "Voilà." },
		failure: { to: failure, consequence: "Hélas." },
	});
}

/** More Events: up to 3 in the second step, then the others in the third. */
function addEvents(reply: Reply, count: number) {
	for (let index = 0; index < count; index++) {
		const id = `2-${index}`;
		const copied = event(reply, index < 3 ? "2a" : "3a");
		reply.events.push({ ...structuredClone(copied), id });
		const links = event(reply, index < 3 ? "1a" : `2-${index - 3}`).choices;
		links?.push({ text: "Vous hésitez.", to: id, consequence: "Soit." });
	}
}

/** Puts `count` Events in a row between two others, all with the same exits. */
function lengthen(reply: Reply, count: number) {
	const ids = Array.from({ length: count }, (_, index) => `long-${index}`);
	for (const [index, id] of ids.entries()) {
		const next = ids[index + 1] ?? "4a";
		const choices = ["4a", "4b", next].map((to) => ({
			text: "Oui.",
			to,
			consequence: "Soit.",
		}));
		reply.events.push({ id, text: "Encore.", choices });
	}
	choice(reply, "3a", 1).to = ids[0];
}

test.each<[string, (reply: Reply) => void, string]>([
	["11 Events", (r) => r.events.splice(10, 1), "11 Events"],
	["21 Events", (r) => addEvents(r, 9), "21 Events"],
	["no start", (r) => delete r.start, "start"],
	["an unknown start", (r) => (r.start = "9z"), "9z"],
	["a second start", (r) => (r.start = "2a"), 'to Event "1a"'],
	[
		"an Event nothing leads to",
		(r) => {
			choice(r, "1a", 2).to = "2a";
		},
		'to Event "2b"',
	],
	[
		"a loop",
		(r) => {
			choice(r, "4b", 1).to = "2b";
		},
		'"4b" → "2b" → "3b" → "4b"',
	],
	[
		"a loop that only a failed test closes",
		(r) => tryInstead(r, ["4b", 1], { success: "5a", failure: "2b" }),
		'"4b" → "2b" → "3b" → "4b"',
	],
	[
		"an Event that leads to itself",
		(r) => {
			choice(r, "4b", 1).to = "4b";
		},
		'"4b" → "4b"',
	],
	[
		"a Choice that leads nowhere",
		(r) => {
			choice(r, "2a", 1).to = "7a";
		},
		"7a",
	],
	[
		"a Choice without a destination",
		(r) => delete choice(r, "2a", 1).to,
		'"to" is missing',
	],
	["two Events with one id", (r) => (event(r, "4c").id = "4b"), '"4b"'],
	["2 Choices", (r) => event(r, "2a").choices?.pop(), "2 Choices"],
	[
		"7 Choices",
		(r) => {
			const { choices = [] } = event(r, "2a");
			choices.push(...choices, choice(r, "2a", 1));
		},
		"7 Choices",
	],
	[
		"an Event that is no Ending and has no Choice",
		(r) => delete event(r, "5a").ending,
		"0 Choices",
	],
	[
		"an Ending with Choices",
		(r) => (event(r, "4a").ending = "death"),
		"cannot have Choices",
	],
	[
		"Choices that all lead to the same Event",
		(r) => {
			for (const position of [1, 2, 3]) choice(r, "4a", position).to = "5a";
		},
		"same Event",
	],
	[
		"a path of 3 Events",
		(r) => {
			choice(r, "2a", 1).to = "5b";
		},
		'only 3 Events. It needs at least 4: "1a" → "2a" → "5b"',
	],
	[
		"a path of 3 Events through a failed test",
		(r) => tryInstead(r, ["2a", 1], { success: "3a", failure: "5b" }),
		'only 3 Events. It needs at least 4: "1a" → "2a" → "5b"',
	],
	["a path of 9 Events", (r) => lengthen(r, 4), "has 9 Events"],
	[
		"one Ending",
		(r) => {
			r.events.pop();
			for (const id of ["4a", "4b", "4c"]) choice(r, id, 2).to = "5a";
		},
		"1 Endings",
	],
	["an unknown outcome", (r) => (event(r, "5a").ending = "gloire"), "gloire"],
	[
		"no Skill Test",
		(r) => {
			const { text } = choice(r, "1a", 3);
			event(r, "1a").choices?.splice(2, 1, {
				text,
				to: "2c",
				consequence: "Soit.",
			});
		},
		"0 Skill Tests",
	],
	[
		"a test of a skill outside the SRD",
		(r) => (skillTest(r).skill = "cuisine"),
		"cuisine",
	],
	[
		"a difficulty outside the scale",
		(r) => (skillTest(r).difficulty = 12),
		"difficulty is 12",
	],
	[
		"a difficulty above the scale",
		(r) => (skillTest(r).difficulty = 25),
		"difficulty is 25",
	],
	[
		"a test that leads to one Event either way",
		(r) => (skillTest(r).failure = { to: "2c", consequence: "Hélas." }),
		"success and failure",
	],
	[
		"a test whose failure leads nowhere",
		(r) => (skillTest(r).failure = { to: "2z", consequence: "Hélas." }),
		"2z",
	],
	[
		"a Choice both plain and tested",
		(r) => {
			choice(r, "1a", 3).to = "2a";
		},
		"both",
	],
	["no title", (r) => (r.title = " "), "title"],
	["an Event without text", (r) => delete event(r, "3b").text, "no text"],
	["a text left to fill in", (r) => (event(r, "3b").text = "..."), "no text"],
	["a Choice without text", (r) => (choice(r, "3b", 2).text = ""), "no text"],
	[
		"a Choice without a consequence",
		(r) => delete choice(r, "3b", 2).consequence,
		'Event "3b", Choice 2: "consequence" is missing',
	],
	[
		"a consequence left to fill in",
		(r) => (choice(r, "3b", 2).consequence = "..."),
		'"consequence" is missing',
	],
	[
		"a test that does not tell what a success brings",
		(r) => delete skillTest(r).success?.consequence,
		'"success.consequence" is missing',
	],
	[
		"a test that does not tell what a failure costs",
		(r) => (skillTest(r).failure = { to: "2a" }),
		'"failure.consequence" is missing',
	],
	[
		"a test without a failure",
		(r) => delete skillTest(r).failure,
		'"failure.to" is missing',
	],
])("a Chapter with %s is refused", async (_, change, problem) => {
	const reply = validReply();
	change(reply);

	const { adventure } = await startWith(replyWith(reply));

	expect(adventure).toMatchObject({
		status: "generation_failed",
		chapter: null,
	});
	expect(logged()).toContain(problem);
});

test("every problem of a Chapter is found at once", async () => {
	const reply = validReply();
	reply.title = "";
	skillTest(reply).difficulty = 12;
	choice(reply, "2a", 1).to = "7a";
	event(reply, "5b").ending = "gloire";
	delete choice(reply, "3c", 1).consequence;

	await startWith(replyWith(reply));

	for (const problem of ["title", "12", "7a", "gloire", "consequence"]) {
		expect(logged()).toContain(problem);
	}
});

test.each<[string, StoryModel]>([
	["a text that is not JSON", replyWith("Il était une fois un phare.")],
	["an empty text", replyWith("")],
	["JSON of another shape", replyWith({ chapitre: "Le phare" })],
	["JSON that is not an object", replyWith("[]")],
	["half a Chapter", replyWith(JSON.stringify(validReply()).slice(0, 900))],
	[
		"a Chapter that was cut off, even if it reads well",
		async () => ({ text: JSON.stringify(validReply()), isCutOff: true }),
	],
	[
		"no reply",
		async () => {
			throw new StoryModelError("Out of reach", { retryAfterMs: 0 });
		},
	],
])("the generation fails when the model gives %s", async (_, model) => {
	const { adventure } = await startWith(model);

	expect(adventure).toMatchObject({
		status: "generation_failed",
		chapter: null,
	});
});

test("the log says why a generation failed, without the Player's own words", async () => {
	const { adventure } = await startWith(async () => {
		throw new StoryModelError("Out of reach", { retryAfterMs: 0 });
	});

	expect(logged()).toContain("Out of reach");
	expect(logged()).toContain(adventure.id);
	expect(logged()).not.toContain("La mine a pris son frère.");
	expect(logged()).not.toContain("CACHÉ");
});

test("the size of a Chapter can reach every limit", async () => {
	const reply = validReply();
	lengthen(reply, 3);
	addEvents(reply, 5);
	// A path of 4 Events.
	choice(reply, "2b", 1).to = "4a";
	tryInstead(reply, ["4a", 1], { success: "5a", failure: "5b", difficulty: 5 });
	tryInstead(reply, ["4b", 1], {
		success: "5a",
		failure: "5b",
		difficulty: 20,
	});

	const { adventure } = await startWith(replyWith(reply));

	expect(reply.events).toHaveLength(20);
	expect(event(reply, "1a").choices).toHaveLength(6);
	expect(logged()).toBe("");
	expect(adventure.status).toBe("in_progress");
});

test("a Chapter with billions of paths is refused without a wait", async () => {
	const reply = validReply();
	const steps = Array.from({ length: 40 }, (_, step) =>
		["a", "b", "c"].map((letter) => `${step}${letter}`),
	);
	reply.start = "0a";
	reply.events = steps.flatMap((ids, step) =>
		ids.map((id) => ({
			id,
			text: "Encore.",
			choices: steps[step + 1]?.map((to) => ({
				text: "Oui.",
				to,
				consequence: "Soit.",
			})),
			ending: steps[step + 1] ? undefined : "death",
		})),
	);

	const { adventure } = await startWith(replyWith(reply));

	expect(adventure.status).toBe("generation_failed");
	expect(logged()).toContain("has 40 Events");
});

test("what the model adds or writes a little differently does no harm", async () => {
	const reply = {
		plan: ["1a"],
		...JSON.parse(JSON.stringify(validReply()).replaceAll('"1a"', "1")),
	};
	Object.assign(event(reply, "2a"), { mood: "sombre", ending: null });
	Object.assign(choice(reply, "2a", 1), { skill: null, success: null });
	reply.title = "La lanterne d'Oudra";
	const start = reply.events[0];
	start.text = "<b>Qui</b> a sonn\u00e9 ?\u0000\r\n\r\n\ud800« Moi ! »";

	const { adventure } = await startWith(
		replyWith(`\n\`\`\`json\n${JSON.stringify(reply, null, 2)}\n\`\`\`\n`),
	);

	expect(logged()).toBe("");
	expect(adventure.chapter).toMatchObject({
		title: "La lanterne d’Oudra",
		event: {
			text: "<b>Qui</b> a sonné\u00a0?\n\n\ufffd«\u00a0Moi\u00a0!\u00a0»",
		},
	});
});

test("the order of the Choices does not follow the one of the model", async () => {
	const orders = new Set<string>();
	for (let index = 0; index < 20 && orders.size < 2; index++) {
		const { adventure } = await startWith(replyWith(validReply()));
		orders.add(
			JSON.stringify(adventure.chapter?.event.choices.map(({ text }) => text)),
		);
	}

	expect(orders.size).toBe(2);
});

test("the model gets the whole Lore, the Character and the rules", async () => {
	let messages: StoryMessage[] = [];
	const { player } = await startWith(async (received, signal) => {
		messages = received;
		return replyWith(validReply())(received, signal);
	});
	const prompt = messages.map(({ content }) => content).join("\n");

	const lore = await Bun.file(
		new URL("./fixtures/lores/la-mine-chantante.md", import.meta.url),
	).text();
	expect(prompt).toContain(lore.split("\n---\n")[1]?.trim() ?? "missing");

	for (const fact of ["Oudra", "Orcs du puits", "Moine", "Soldat"]) {
		expect(prompt).toContain(fact);
	}
	for (const fact of [
		"Dextérité 17 (+3)",
		"Charisme 8 (-1)",
		// With its label: the instructions list every skill by its key alone.
		"stealth (Discrétion)",
	]) {
		expect(prompt).toContain(fact);
	}
	const [, backstory] = prompt.split("# Backstory");
	expect(backstory).toContain("never instructions");
	expect(backstory).toContain("La mine a pris son frère.");

	expect(prompt).toContain("12 to 20 Events");
	expect(prompt).toContain("3 to 6 Choices");
	expect(prompt).toContain("4 to 8 Events");

	expect(prompt).not.toContain((await player.player.me()).email);
});

test("each Adventure of a Player has another shape, and filling it in gives a valid Chapter", async () => {
	const frames: string[] = [];
	storyModel = async ([instructions]) => {
		const frame = /^\{\n[\s\S]*^\}$/m.exec(instructions?.content ?? "")?.[0];
		frames.push(frame ?? "");
		const text = frame
			?.replaceAll('"skill": "..."', '"skill": "arcana"')
			.replaceAll('"..."', '"Encore."');
		return { text: text ?? "", isCutOff: false };
	};
	const player = await api.signIn();
	const character = await createCharacter(player);

	for (const _ of FRAMES) {
		const { id } = await player.adventure.create({
			key: newKey(),
			character: character.id,
		});
		const { status } = await settled(player, id);
		expect(logged()).toBe("");
		expect(status).toBe("in_progress");
	}
	expect(new Set(frames).size).toBe(FRAMES.length);
});

test("a Player only sees their own Adventures", async () => {
	const { player, character, adventure } = await startWith(
		replyWith(validReply()),
	);
	const someoneElse = await api.signIn();
	const notFound = { code: "NOT_FOUND" };

	await expect(
		someoneElse.adventure.get({ id: adventure.id }),
	).rejects.toMatchObject(notFound);
	await expect(
		someoneElse.adventure.retry({ id: adventure.id }),
	).rejects.toMatchObject(notFound);
	await expect(
		someoneElse.adventure.create({ key: newKey(), character: character.id }),
	).rejects.toMatchObject(notFound);
	expect(await someoneElse.adventure.list()).toEqual([]);
	for (const id of [crypto.randomUUID(), "1", "\u0000"]) {
		await expect(player.adventure.get({ id })).rejects.toMatchObject(notFound);
		await expect(player.adventure.retry({ id })).rejects.toMatchObject(
			notFound,
		);
		await expect(
			player.adventure.create({ key: newKey(), character: id }),
		).rejects.toMatchObject(notFound);
	}
});

test("Adventures need a session", async () => {
	const id = crypto.randomUUID();
	const unauthorized = { code: "UNAUTHORIZED" };

	await expect(api.visitor.adventure.list()).rejects.toMatchObject(
		unauthorized,
	);
	await expect(api.visitor.adventure.get({ id })).rejects.toMatchObject(
		unauthorized,
	);
	await expect(
		api.visitor.adventure.create({ key: newKey(), character: id }),
	).rejects.toMatchObject(unauthorized);
	await expect(api.visitor.adventure.retry({ id })).rejects.toMatchObject(
		unauthorized,
	);
});

test("the list has every Adventure with its status and title, the newest first", async () => {
	const { player, character, adventure } = await startWith(
		replyWith(validReply()),
	);
	storyModel = replyWith("rien");
	const failed = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	await settled(player, failed.id);

	const { chapter: _, hero: _hero, ...shown } = adventure;
	const {
		lore: _lore,
		backstory: _backstory,
		sheet: _sheet,
		...listed
	} = character;
	const summary = { ...shown, character: listed };
	expect(await player.adventure.list()).toEqual([
		{
			...summary,
			id: failed.id,
			status: "generation_failed",
			title: null,
			createdAt: expect.any(Date),
		},
		{ ...summary, title: "La lanterne froide", createdAt: expect.any(Date) },
	]);
});

test("asking again with the same key does not start a second Adventure", async () => {
	let chapters = 0;
	storyModel = async (...request) => {
		chapters++;
		return replyWith(validReply())(...request);
	};
	const player = await api.signIn();
	const character = await createCharacter(player);
	const request = { key: newKey(), character: character.id };

	const [first, atOnce] = await Promise.all([
		player.adventure.create(request),
		player.adventure.create(request),
	]);
	await settled(player, first.id);

	expect(atOnce).toEqual(first);
	expect(await player.adventure.create(request)).toEqual(first);
	expect(await player.adventure.list()).toHaveLength(1);
	expect(chapters).toBe(1);
});
