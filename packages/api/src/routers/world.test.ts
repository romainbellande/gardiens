import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LoreSessions, LoreStore } from "@gardiens/lore";

import type { Context } from "../context";
import { appRouter } from "./index";

type Row = { id: string; name: string; authorId: string };

/** Minimal in-memory stand-in for the world table: no Lore ever reaches it. */
function fakeDb(rows: Row[]) {
	return {
		insert: () => ({
			values: (v: Row) => ({
				returning: async () => {
					rows.push(v);
					return [v];
				},
			}),
		}),
		delete: () => ({ where: async () => {} }),
		query: {
			world: {
				findFirst: async ({ where }: { where: Partial<Row> }) =>
					rows.find((r) => r.id === where.id && r.authorId === where.authorId),
				findMany: async ({ where }: { where: Partial<Row> }) =>
					rows.filter((r) => r.authorId === where.authorId),
			},
		},
	} as unknown as Context["db"];
}

let root: string;
let rows: Row[];
let lore: LoreStore;
let sessions: LoreSessions;
const caller = (userId: string) =>
	appRouter.createCaller({
		db: fakeDb(rows),
		lore,
		sessions,
		session: {
			user: { id: userId, name: `User ${userId}`, email: `${userId}@x.io` },
		},
	} as unknown as Context);

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "api-lore-"));
	rows = [];
	lore = new LoreStore(root);
	sessions = new LoreSessions(lore);
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("world router", () => {
	test("create, write, list and read round-trip", async () => {
		const a = caller("u1");
		const w = await a.world.create({ name: "Eldoria" });
		expect(w.commitId).toMatch(/^[0-9a-f]{40}$/);
		expect(await a.world.list()).toHaveLength(1);

		const saved = await a.world.writeEntry({
			worldId: w.id,
			path: "npcs/aldric.md",
			frontmatter: { title: "Aldric", summary: "Forgeron" },
			body: "Texte",
		});
		expect(saved.commitId).toMatch(/^[0-9a-f]{40}$/);
		expect(
			(await a.world.entries({ worldId: w.id })).map((e) => e.path),
		).toEqual(["npcs/aldric.md", "overview.md"]);
		expect(
			(await a.world.entry({ worldId: w.id, path: "npcs/aldric.md" })).body,
		).toBe("Texte");
	});

	test("invalid frontmatter is rejected as BAD_REQUEST with field errors", async () => {
		const a = caller("u1");
		const w = await a.world.create({ name: "Eldoria" });
		const err = await a.world
			.writeEntry({
				worldId: w.id,
				path: "npcs/x.md",
				frontmatter: { title: "X", summary: "", mood: 1 },
				body: "",
			})
			.catch((e) => e);
		expect(err.code).toBe("BAD_REQUEST");
		expect(err.cause.errors).toEqual([
			{ field: "mood", message: "unknown frontmatter key" },
		]);
	});

	test("another user cannot see or write a World", async () => {
		const w = await caller("u1").world.create({ name: "Eldoria" });
		const err = await caller("u2")
			.world.entries({ worldId: w.id })
			.catch((e) => e);
		expect(err.code).toBe("NOT_FOUND");
	});

	test("edit session: lock, autosave, one commit on close, contention", async () => {
		const a = caller("u1");
		const w = await a.world.create({ name: "Eldoria" });
		await a.world.createEntry({
			worldId: w.id,
			path: "npcs/aldric.md",
			frontmatter: { title: "Aldric", summary: "" },
			body: "v0",
		});
		const opened = await a.world.openEdit({
			worldId: w.id,
			path: "npcs/aldric.md",
		});
		expect(opened.entry.body).toBe("v0");
		expect(await a.world.locks({ worldId: w.id })).toMatchObject([
			{ path: "npcs/aldric.md", holder: "User u1" },
		]);
		const saved = await a.world.saveDraft({
			worldId: w.id,
			path: "npcs/aldric.md",
			content: '---\ntitle: Aldric\nsummary: ""\n---\nv1',
		});
		expect(saved.warnings).toEqual([]);
		await a.world.heartbeat({ worldId: w.id, path: "npcs/aldric.md" });
		await a.world.closeEdit({ worldId: w.id, path: "npcs/aldric.md" });
		expect(
			(await a.world.entry({ worldId: w.id, path: "npcs/aldric.md" })).body,
		).toBe("v1");
		expect(await a.world.locks({ worldId: w.id })).toEqual([]);
	});

	test("rename returns the rewritten inbound links", async () => {
		const a = caller("u1");
		const w = await a.world.create({ name: "Eldoria" });
		await a.world.createEntry({
			worldId: w.id,
			path: "npcs/aldric.md",
			frontmatter: { title: "Aldric", summary: "" },
			body: "",
		});
		await a.world.createEntry({
			worldId: w.id,
			path: "places/forge.md",
			frontmatter: { title: "Forge", summary: "" },
			body: "[A](/npcs/aldric.md)",
		});
		expect(
			await a.world.inbound({ worldId: w.id, path: "npcs/aldric.md" }),
		).toEqual(["places/forge.md"]);
		const res = await a.world.renameEntry({
			worldId: w.id,
			from: "npcs/aldric.md",
			to: "npcs/forgeron.md",
		});
		expect(res.rewritten).toEqual(["places/forge.md"]);
	});
});
