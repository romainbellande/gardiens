import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ScriptedModel, type ScriptedTurn } from "@gardiens/gm/testing";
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

const engine = (script: ScriptedTurn[]) =>
	createGameMasterEngine({
		model: new ScriptedModel(script),
		store: dbRoundStore(fakeDb(data)),
		lore: new LoreStore(root, { scope: "campaign" }),
		sessions,
		rng: () => 0.5,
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

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "api-round-"));
	lore = new LoreStore(root);
	sessions = new LoreSessions(lore);
	gm = undefined;
});
afterEach(() => rm(root, { recursive: true, force: true }));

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
