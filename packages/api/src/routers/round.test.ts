import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
	CLOSE_CALL,
	ScriptedModel,
	type ScriptedTurn,
	SUMMARY_CALL,
} from "@gardiens/gm/testing";
import { LoreSessions, LoreStore } from "@gardiens/lore";
import { recommendedBuild } from "@gardiens/rules";

import type { Context } from "../context";
import { createGameMasterEngine, type GameMasterEngine } from "../game-master";
import { dbRoundStore } from "../round-store";
import { fakeDb } from "../test-db";
import { appRouter } from "./index";

type Data = Record<string, Record<string, unknown>[]>;

let root: string;
let data: Data;
let lore: LoreStore;
let sessions: LoreSessions;
let gm: GameMasterEngine | undefined;

const caller = (userId: string) =>
	appRouter.createCaller({
		db: fakeDb(data),
		lore,
		sessions,
		// Read lazily: callers are made before a test installs its engine.
		get gm() {
			return gm;
		},
		session: {
			user: { id: userId, name: `User ${userId}`, email: `${userId}@x.io` },
		},
	} as unknown as Context);

const profile = {
	name: "Ysmé",
	pronoun: "elle" as const,
	appearance: "Grande",
	personality: "Têtue",
	origins: "Un port du nord",
	motive: "Retrouver son frère",
	secret: null,
	gmMayAddTies: true,
};

const engine = (script: ScriptedTurn[], readTimeoutMs?: number) =>
	createGameMasterEngine({
		model: new ScriptedModel(script),
		store: dbRoundStore(fakeDb(data)),
		lore: new LoreStore(root, { scope: "campaign" }),
		sessions,
		rng: () => 0.5,
		readTimeoutMs,
	});

/** u1 hosts a playing Campaign with one validated Character; u2 joins with another. */
async function setup() {
	data = {
		user: ["u1", "u2"].map((id) => ({ id, name: id, email: `${id}@x.io` })),
	};
	const host = caller("u1");
	const world = await host.world.create({ name: "Eldoria" });
	const campaign = await host.campaign.create({
		worldId: world.id,
		name: "Les Gardiens",
	});
	const invite = await host.campaign.createInvite({ campaignId: campaign.id });
	await caller("u2").campaign.join({ token: invite.token });
	const mine = [];
	for (const id of ["u1", "u2"]) {
		const api = caller(id);
		const c = await api.character.create({
			campaignId: campaign.id,
			profile: { ...profile, name: `Perso ${id}` },
			build: recommendedBuild("fighter", "soldier", "human"),
		});
		await api.character.validate({ id: c.id });
		mine.push(c);
	}
	await host.campaign.start({ campaignId: campaign.id });
	return { host, campaign, characters: mine };
}

const roundScript = (ids: string[]): ScriptedTurn[] => [
	{ text: "ok" },
	{ text: "La porte grince et s'ouvre.", calls: [CLOSE_CALL(ids)] },
	{ calls: [SUMMARY_CALL] },
	{ text: "fini" },
];

const collect = async <T>(stream: AsyncIterable<T>) => {
	const out: T[] = [];
	for await (const e of stream) out.push(e);
	return out;
};

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "api-round-"));
	lore = new LoreStore(root);
	sessions = new LoreSessions(lore);
	gm = undefined;
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("round.play", () => {
	test("streams the Narration, persists the Round, and Chronicle waits for every Player to read", async () => {
		const { host, campaign, characters } = await setup();
		const ids = characters.map((c) => c.id);
		gm = engine(roundScript(ids));
		const events = await collect(
			await host.round.play({
				campaignId: campaign.id,
				actions: ids.map((characterId) => ({
					characterId,
					kind: "written" as const,
					text: "Je pousse la porte.",
				})),
			}),
		);
		const deltas = events.filter((e) => e.type === "narration");
		expect(deltas.length).toBeGreaterThan(0);
		const last = events.at(-1);
		expect(last?.type).toBe("resolved");
		expect(data.round?.[0]?.status).toBe("narrated");
		expect(data.round?.[0]?.chronicleStatus).toBe("pending");

		// One Player has read: Chronicle is still held back.
		expect(await host.round.markRead({ campaignId: campaign.id })).toEqual({
			waiting: true,
		});
		await Bun.sleep(20);
		expect(data.round?.[0]?.chronicleStatus).toBe("pending");

		await caller("u2").round.markRead({ campaignId: campaign.id });
		for (
			let i = 0;
			i < 100 && data.round?.[0]?.chronicleStatus === "pending";
			i++
		)
			await Bun.sleep(20);
		expect(data.round?.[0]?.chronicleStatus).toBe("done");
	});

	test("surfaces narrationReset when a failed attempt is retried", async () => {
		const { host, campaign, characters } = await setup();
		const ids = characters.map((c) => c.id);
		gm = engine([{ fail: "model hiccup" }, ...roundScript(ids)]);
		const events = await collect(
			await host.round.play({
				campaignId: campaign.id,
				actions: [
					{ characterId: ids[0] as string, kind: "choice", text: "Je pars." },
				],
			}),
		);
		expect(events.some((e) => e.type === "narrationReset")).toBe(true);
		expect(events.at(-1)?.type).toBe("resolved");
	});

	test("refuses a second play while a Round is running or unread", async () => {
		const { host, campaign, characters } = await setup();
		const ids = characters.map((c) => c.id);
		gm = engine(roundScript(ids));
		const input = {
			campaignId: campaign.id,
			actions: [
				{ characterId: ids[0] as string, kind: "choice" as const, text: "Go." },
			],
		};
		const [first, second] = await Promise.all([
			host.round.play(input),
			host.round.play(input),
		]);
		const results = await Promise.all([
			collect(first).catch((e) => e),
			collect(second).catch((e) => e),
		]);
		const refused = results.filter((r) => !Array.isArray(r));
		expect(refused).toHaveLength(1);
		expect(refused[0].code).toBe("PRECONDITION_FAILED");
		expect(data.round).toHaveLength(1);
	});

	test("a rejected play releases the Campaign for the next one", async () => {
		const { host, campaign } = await setup();
		gm = engine([]);
		const err = await collect(
			await host.round.play({
				campaignId: campaign.id,
				actions: [{ characterId: "ghost", kind: "choice", text: "Go." }],
			}),
		).catch((e) => e);
		expect(err.code).toBe("BAD_REQUEST");
		expect(gm.reads.isPending(campaign.id)).toBe(false);
	});

	test("a failed Round is reported and leaves nothing to read", async () => {
		const { host, campaign, characters } = await setup();
		const ids = characters.map((c) => c.id);
		gm = engine(Array.from({ length: 12 }, () => ({ fail: "model down" })));
		const events = await collect(
			await host.round.play({
				campaignId: campaign.id,
				actions: [
					{ characterId: ids[0] as string, kind: "choice", text: "Je pars." },
				],
			}),
		);
		expect(events.at(-1)).toMatchObject({ type: "failed" });
		expect(data.round?.[0]?.status).toBe("failed");
		expect(gm.reads.isPending(campaign.id)).toBe(false);
	});

	test("only the Host plays, and only Characters of the Party act", async () => {
		const { host, campaign, characters } = await setup();
		gm = engine([]);
		const action = (characterId: string) => ({
			characterId,
			kind: "choice" as const,
			text: "Je pars.",
		});
		const other = await collect(
			await caller("u2").round.play({
				campaignId: campaign.id,
				actions: [action(characters[0]?.id as string)],
			}),
		).catch((e) => e);
		expect(other.code).toBe("FORBIDDEN");
		const ghost = await collect(
			await host.round.play({
				campaignId: campaign.id,
				actions: [action("ghost")],
			}),
		).catch((e) => e);
		expect(ghost.code).toBe("BAD_REQUEST");
	});

	test("refuses when the server has no Game Master configured", async () => {
		const { host, campaign, characters } = await setup();
		const err = await collect(
			await host.round.play({
				campaignId: campaign.id,
				actions: [
					{
						characterId: characters[0]?.id as string,
						kind: "choice",
						text: "Je pars.",
					},
				],
			}),
		).catch((e) => e);
		expect(err.code).toBe("PRECONDITION_FAILED");
	});
});

describe("round.createCharacter", () => {
	test("runs character creation through the Game Master into Campaign Lore", async () => {
		const { campaign, characters } = await setup();
		gm = engine([
			{
				calls: [
					{
						name: "write_backstory",
						args: {
							title: "Perso",
							summary: "Un soldat",
							body: "Ancien soldat.",
						},
					},
					{
						name: "write_journal_entry",
						args: {
							title: "Perso",
							summary: "Un soldat",
							body: "On dit qu'il a servi.",
						},
					},
				],
			},
			{ text: "fini" },
		]);
		const result = await caller("u1").round.createCharacter({
			characterId: characters[0]?.id as string,
		});
		expect(result.backstoryPath).toStartWith("characters/");
		const paths = (
			await new LoreStore(root, { scope: "campaign" }).listEntries(campaign.id)
		).map((e) => e.path);
		expect(paths).toContain(result.backstoryPath);
		expect(paths).toContain(result.journalPath);
	});

	test("is refused for someone else's Character", async () => {
		const { characters } = await setup();
		gm = engine([]);
		const err = await caller("u2")
			.round.createCharacter({ characterId: characters[0]?.id as string })
			.catch((e) => e);
		expect(err.code).toBe("NOT_FOUND");
	});
});
