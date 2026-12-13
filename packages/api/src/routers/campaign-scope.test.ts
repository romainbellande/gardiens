import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LoreSessions, LoreStore } from "@gardiens/lore";

import type { Context } from "../context";
import { fakeDb } from "../test-db";
import { appRouter } from "./index";

let root: string;
let data: Record<string, Record<string, unknown>[]>;
let lore: LoreStore;
let campaignLore: LoreStore;
let sessions: LoreSessions;
let campaignSessions: LoreSessions;
const caller = (userId: string) =>
	appRouter.createCaller({
		db: fakeDb(data),
		lore,
		sessions,
		campaignLore,
		campaignSessions,
		session: {
			user: { id: userId, name: `User ${userId}`, email: `${userId}@x.io` },
		},
	} as unknown as Context);

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "api-scope-"));
	data = {};
	lore = new LoreStore(root);
	campaignLore = new LoreStore(root, { scope: "campaign" });
	sessions = new LoreSessions(lore);
	campaignSessions = new LoreSessions(campaignLore);
});
afterEach(() => rm(root, { recursive: true, force: true }));

const fm = { title: "Résumé", summary: "" };

async function setup() {
	const a = caller("u1");
	const world = await a.world.create({ name: "Eldoria" });
	const campaign = await a.campaign.create({
		worldId: world.id,
		name: "Saison 1",
	});
	return { a, world, campaign };
}

describe("Campaign scope in the Author workspace", () => {
	test("the scope switch lists the World's Campaigns", async () => {
		const { a, world, campaign } = await setup();
		expect(await a.campaign.forWorld({ worldId: world.id })).toEqual([
			{ id: campaign.id, name: "Saison 1", status: "lobby" },
		]);
		await expect(
			caller("u2")
				.campaign.forWorld({ worldId: world.id })
				.catch((e) => e.code),
		).resolves.toBe("NOT_FOUND");
	});

	test("an Author edits Campaign Lore under lock and lease, one commit per session", async () => {
		const { a, world, campaign } = await setup();
		const scope = { worldId: world.id, campaignId: campaign.id };
		const path = "campaign/so-far.md";
		await a.world.createEntry({
			...scope,
			path,
			frontmatter: fm,
			body: "Début",
		});
		expect((await a.world.entries(scope)).map((e) => e.path)).toContain(path);
		// The World's Lore is untouched.
		expect(
			(await a.world.entries({ worldId: world.id })).map((e) => e.path),
		).not.toContain(path);

		await a.world.openEdit({ ...scope, path, sessionId: "t1" });
		expect(await a.world.locks(scope)).toHaveLength(1);
		expect(await a.world.locks({ worldId: world.id })).toHaveLength(0);
		const other = await caller("u1")
			.world.openEdit({ ...scope, path, sessionId: "t2" })
			.catch((e) => e.code);
		expect(other).toBe("CONFLICT");

		const before = await campaignLore.head(campaign.id);
		const content = "---\ntitle: Résumé\nsummary: ''\n---\nA\n";
		await a.world.saveDraft({ ...scope, path, content, sessionId: "t1" });
		await a.world.saveDraft({
			...scope,
			path,
			content: content.replace("A", "B"),
			sessionId: "t1",
		});
		expect(await campaignLore.head(campaign.id)).toBe(before);
		await a.world.closeEdit({ ...scope, path, sessionId: "t1" });
		expect(await campaignLore.head(campaign.id)).not.toBe(before);
		expect((await a.world.entry({ ...scope, path })).body).toContain("B");
	});

	test("only Authors of the World open a Campaign's Lore", async () => {
		const { world, campaign } = await setup();
		const scope = { worldId: world.id, campaignId: campaign.id };
		const outsider = caller("u2");
		const code = (p: Promise<unknown>) => p.catch((e) => e.code);
		expect(await code(outsider.world.entries(scope))).toBe("NOT_FOUND");
		expect(
			await code(outsider.world.openEdit({ ...scope, path: "overview.md" })),
		).toBe("NOT_FOUND");
		// A Campaign of another World cannot be reached through one's own World.
		const b = caller("u2");
		const w2 = await b.world.create({ name: "Autre" });
		expect(
			await code(b.world.entries({ worldId: w2.id, campaignId: campaign.id })),
		).toBe("NOT_FOUND");
	});

	test("an ended Campaign opens read-only", async () => {
		const { a, world, campaign } = await setup();
		const scope = { worldId: world.id, campaignId: campaign.id };
		await a.campaign.end({ campaignId: campaign.id });
		const code = (p: Promise<unknown>) => p.catch((e) => e.code);
		expect((await a.world.entries(scope)).length).toBeGreaterThan(0);
		expect((await a.world.entry({ ...scope, path: "overview.md" })).path).toBe(
			"overview.md",
		);
		expect(
			await code(a.world.openEdit({ ...scope, path: "overview.md" })),
		).toBe("PRECONDITION_FAILED");
		expect(
			await code(
				a.world.createEntry({
					...scope,
					path: "npcs/x.md",
					frontmatter: fm,
					body: "",
				}),
			),
		).toBe("PRECONDITION_FAILED");
	});
});
