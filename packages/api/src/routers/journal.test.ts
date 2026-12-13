import { afterEach, beforeEach, expect, test } from "bun:test";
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
let worldLore: LoreStore;

const caller = (userId: string) =>
	appRouter.createCaller({
		db: fakeDb(data),
		lore: worldLore,
		campaignLore: lore,
		sessions: new LoreSessions(lore),
		session: { user: { id: userId, name: userId, email: `${userId}@x.io` } },
	} as unknown as Context);

const gm = { name: "Game Master", email: "gm@x.io" };

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "api-journal-"));
	data = { user: [{ id: "u1", name: "U1", email: "u1@x.io" }] };
	worldLore = new LoreStore(root);
	lore = new LoreStore(root, { scope: "campaign" });
});
afterEach(() => rm(root, { recursive: true, force: true }));

test("Players read only Journal Entries, as title and body", async () => {
	const host = caller("u1");
	const world = await host.world.create({ name: "Eldoria" });
	const c = await host.campaign.create({
		worldId: world.id,
		name: "Les Gardiens",
	});
	await lore.writeEntry(
		c.id,
		"journal/npcs/aldric.md",
		{
			frontmatter: { title: "Aldric", summary: "Un forgeron" },
			body: "Aldric forge des lames.",
		},
		gm,
	);
	await lore.writeEntry(
		c.id,
		"npcs/boss.md",
		{ frontmatter: { title: "Le Tyran", summary: "secret" }, body: "Il ment." },
		gm,
	);

	const { entries, commit } = await host.journal.list({ campaignId: c.id });
	expect(entries).toEqual([
		{ path: "journal/npcs/aldric.md", title: "Aldric", summary: "Un forgeron" },
	]);
	expect(commit).toBe(await lore.head(c.id));

	const read = await host.journal.read({
		campaignId: c.id,
		path: "journal/npcs/aldric.md",
	});
	expect(read).toEqual({ title: "Aldric", body: "Aldric forge des lames." });

	const secret = await host.journal
		.read({ campaignId: c.id, path: "npcs/boss.md" })
		.catch((e) => e);
	expect(secret.code).toBe("NOT_FOUND");
});

test("only Players of the Campaign read its Journal", async () => {
	const host = caller("u1");
	const world = await host.world.create({ name: "Eldoria" });
	const c = await host.campaign.create({ worldId: world.id, name: "X" });
	const err = await caller("u2")
		.journal.list({ campaignId: c.id })
		.catch((e) => e);
	expect(err.code).toBe("NOT_FOUND");
});
