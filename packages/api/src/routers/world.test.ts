import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LoreStore } from "@gardiens/lore";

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
const caller = (userId: string) =>
	appRouter.createCaller({
		db: fakeDb(rows),
		lore: new LoreStore(root),
		session: {
			user: { id: userId, name: `User ${userId}`, email: `${userId}@x.io` },
		},
	} as unknown as Context);

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "api-lore-"));
	rows = [];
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
});
