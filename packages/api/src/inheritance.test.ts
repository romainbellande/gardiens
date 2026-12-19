import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { campaign } from "@gardiens/db/schema/campaign";
import { character } from "@gardiens/db/schema/character";
import { LoreLockedError, LoreSessions, LoreStore } from "@gardiens/lore";
import { recommendedBuild } from "@gardiens/rules";
import { eq } from "drizzle-orm";

import type { Context } from "./context";
import { inheritCampaign } from "./inheritance";
import { RoundCoordinator, type RoundRunner } from "./round-coordinator";
import { appRouter } from "./routers/index";
import { fakeDb } from "./test-db";
import { fakeRoundBase, saveFakeResolved } from "./test-round";

const PATH = "npcs/aldric.md";
const fm = { title: "Aldric", summary: "Forgeron" };
const gm = { name: "GM", email: "gm@x.io" };
const text = (...l: string[]) => `${l.join("\n\n")}\n`;

let root: string;
let lore: LoreStore;
let sessions: LoreSessions;
let db: ReturnType<typeof fakeDb>;
let errors: unknown[];
/** The Campaign's Entry as the Game Master saw it while resolving each Round. */
let seenDuringRound: string[];
/** Run during `playRound`, to change the world while a Round resolves. */
let duringRound: () => Promise<void>;
let rounds: RoundCoordinator;

const bodyOf = async (id: string) => (await lore.readEntry(id, PATH)).body;
const swap = async (id: string, from: string, to: string) =>
	lore.writeEntry(
		id,
		PATH,
		{ frontmatter: fm, body: (await bodyOf(id)).replace(from, to) },
		gm,
	);

/** A Game Master that saves every Round as resolved. */
const runner = (campaignId: () => string): RoundRunner => ({
	async playRound(input) {
		seenDuringRound.push(await bodyOf(campaignId()));
		await duringRound();
		return saveFakeResolved(db, await fakeRoundBase(db, input));
	},
});

/** u1 Authors a World holding one NPC and Hosts a playing Campaign cloned from it. */
async function setup() {
	const data = {
		user: [{ id: "u1", name: "User u1", email: "u1@x.io" }],
	};
	db = fakeDb(data);
	const api = appRouter.createCaller({
		db,
		lore,
		sessions,
		session: { user: { id: "u1", name: "User u1", email: "u1@x.io" } },
	} as unknown as Context);
	const world = await api.world.create({ name: "Eldoria" });
	await lore.writeEntry(
		world.id,
		PATH,
		{ frontmatter: fm, body: text("un", "deux", "trois") },
		gm,
	);
	const created = await api.campaign.create({
		worldId: world.id,
		name: "Les Gardiens",
	});
	await db
		.update(campaign)
		.set({ status: "playing", roundOpenedAt: new Date() })
		.where(eq(campaign.id, created.id));
	await db.insert(character).values({
		id: "ch1",
		campaignId: created.id,
		playerId: "u1",
		name: "Perso",
		pronoun: "elle",
		build: recommendedBuild("fighter", "soldier", "human"),
		validated: true,
	});
	rounds = new RoundCoordinator({
		db,
		runner: runner(() => created.id),
		onError: (e) => errors.push(e),
		inherit: (id) => inheritCampaign({ db, sessions }, id),
	});
	return { world, campaign: created };
}

const conflicts = (campaignId: string) =>
	db.query.inheritanceConflict.findMany({ where: { campaignId } });

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "api-inheritance-"));
	lore = new LoreStore(root);
	sessions = new LoreSessions(lore);
	errors = [];
	seenDuringRound = [];
	duringRound = async () => {};
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("Inheritance between Rounds", () => {
	test("an Author's World commit reaches the Campaign at the next between-Rounds point, not during the Round", async () => {
		const { world, campaign: c } = await setup();
		await swap(world.id, "deux", "DEUX");
		expect(await bodyOf(c.id)).not.toContain("DEUX");

		await rounds.close(c.id, "manual");

		expect(seenDuringRound[0]).not.toContain("DEUX");
		expect(await bodyOf(c.id)).toContain("DEUX");
		expect(errors).toEqual([]);
	});

	test("a conflict keeps the Campaign's text and is stored as an Author item", async () => {
		const { world, campaign: c } = await setup();
		await swap(world.id, "deux", "WORLD");
		await swap(c.id, "deux", "CAMPAIGN");

		await rounds.close(c.id, "manual");

		const body = await bodyOf(c.id);
		expect(body).toContain("CAMPAIGN");
		expect(body).not.toContain("WORLD");
		const flagged = await conflicts(c.id);
		expect(flagged).toHaveLength(1);
		expect(flagged[0]?.status).toBe("open");
		expect(flagged[0]?.world.join("")).toContain("WORLD");
		expect(flagged[0]?.campaignText.join("")).toContain("CAMPAIGN");
	});

	test("a conflict that fails to store is flagged again at the following point", async () => {
		const { world, campaign: c } = await setup();
		await swap(world.id, "deux", "WORLD");
		await swap(c.id, "deux", "CAMPAIGN");
		let storeDown = true;
		const flaky = {
			...db,
			transaction: async (fn: Parameters<typeof db.transaction>[0]) => {
				if (storeDown) throw new Error("database unavailable");
				return db.transaction(fn);
			},
		} as typeof db;
		rounds = new RoundCoordinator({
			db,
			runner: runner(() => c.id),
			onError: (e) => errors.push(e),
			inherit: (id) => inheritCampaign({ db: flaky, sessions }, id),
		});

		await rounds.close(c.id, "manual");

		expect(errors).toHaveLength(1);
		expect(await conflicts(c.id)).toEqual([]);
		expect(await bodyOf(c.id)).toContain("CAMPAIGN");

		storeDown = false;
		await rounds.close(c.id, "manual");

		expect(errors).toHaveLength(1);
		const flagged = await conflicts(c.id);
		expect(flagged).toHaveLength(1);
		expect(flagged[0]?.world.join("")).toContain("WORLD");
		expect(await bodyOf(c.id)).toContain("CAMPAIGN");
	});

	test("a failure is reported, the next Round still opens, and the following point retries", async () => {
		const { world, campaign: c } = await setup();
		await swap(world.id, "deux", "DEUX");
		// Another Author edits the Entry the World changed: Inheritance refuses to overwrite them.
		const editor = { id: "u2", name: "User u2", email: "u2@x.io" };
		await sessions.open(c.id, PATH, editor);
		const before = (await db.query.campaign.findFirst({ where: { id: c.id } }))
			?.roundOpenedAt;
		await Bun.sleep(5);

		await rounds.close(c.id, "manual");

		expect(errors).toHaveLength(1);
		expect(errors[0]).toBeInstanceOf(LoreLockedError);
		expect(await bodyOf(c.id)).not.toContain("DEUX");
		const reopened = await db.query.campaign.findFirst({ where: { id: c.id } });
		expect(reopened?.roundOpenedAt?.getTime()).toBeGreaterThan(
			before?.getTime() ?? Number.POSITIVE_INFINITY,
		);
		expect(
			(await db.query.round.findMany({ where: { campaignId: c.id } })).map(
				(r) => r.status,
			),
		).toEqual(["narrated"]);

		await sessions.close(c.id, PATH, editor);
		await rounds.close(c.id, "manual");

		expect(errors).toHaveLength(1);
		expect(await bodyOf(c.id)).toContain("DEUX");
	});

	test("a Campaign that ended during the Round inherits nothing", async () => {
		const { world, campaign: c } = await setup();
		await swap(world.id, "deux", "DEUX");
		duringRound = async () => {
			await db
				.update(campaign)
				.set({ status: "ended" })
				.where(eq(campaign.id, c.id));
		};

		await rounds.close(c.id, "manual");

		expect(seenDuringRound).toHaveLength(1);
		expect(await bodyOf(c.id)).not.toContain("DEUX");
		expect(errors).toEqual([]);
	});
});
