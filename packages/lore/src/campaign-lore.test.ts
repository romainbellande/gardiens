import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LoreLockedError, LoreValidationError } from "./errors";
import { LoreSessions } from "./sessions";
import { LoreStore } from "./store";

const ada = { name: "Ada", email: "ada@x.io" };
const gm = { name: "Game Master", email: "gm@x.io" };
let root: string;
let world: LoreStore;
let campaign: LoreStore;

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "lore-campaign-"));
	world = new LoreStore(root);
	campaign = new LoreStore(root, { scope: "campaign" });
	await world.createWorld("w1", "Eldoria", ada);
	await campaign.cloneWorld("w1", "c1");
});
afterEach(() => rm(root, { recursive: true, force: true }));

const fm = { title: "Résumé", summary: "Jusqu'ici" };

describe("Campaign-only folders", () => {
	test("campaign/ and characters/ are writable in Campaign Lore only", async () => {
		await campaign.writeEntry(
			"c1",
			"campaign/so-far.md",
			{ frontmatter: fm, body: "x" },
			gm,
		);
		await campaign.writeEntry(
			"c1",
			"characters/mira.md",
			{ frontmatter: fm, body: "x" },
			gm,
		);
		const listed = (await campaign.listEntries("c1")).map((e) => e.path);
		expect(listed).toContain("campaign/so-far.md");
		expect(listed).toContain("characters/mira.md");
		await expect(
			world.writeEntry(
				"w1",
				"campaign/so-far.md",
				{ frontmatter: fm, body: "x" },
				ada,
			),
		).rejects.toBeInstanceOf(LoreValidationError);
	});

	test("a Journal entry may not link outside journal/", async () => {
		await expect(
			campaign.writeEntry(
				"c1",
				"journal/npcs/homme.md",
				{ frontmatter: fm, body: "Voir [Aldric](/npcs/aldric.md)" },
				gm,
			),
		).rejects.toThrow("only link to Journal entries");
		await campaign.writeEntry(
			"c1",
			"journal/npcs/homme.md",
			{ frontmatter: fm, body: "Voir [lieu](/journal/places/x.md)" },
			gm,
		);
	});
});

describe("head, resetTo and squashSince", () => {
	test("resetTo drops later commits and uncommitted files", async () => {
		const start = await campaign.head("c1");
		await campaign.writeEntry(
			"c1",
			"npcs/a.md",
			{ frontmatter: fm, body: "x" },
			gm,
		);
		await campaign.resetTo("c1", start);
		expect(await campaign.head("c1")).toBe(start);
		expect((await campaign.listEntries("c1")).map((e) => e.path)).toEqual([
			"overview.md",
		]);
	});

	test("squashSince folds many commits into one, or returns the start when unchanged", async () => {
		const start = await campaign.head("c1");
		expect(await campaign.squashSince("c1", start, "noop", gm)).toBe(start);
		for (const n of ["a", "b"])
			await campaign.writeEntry(
				"c1",
				`npcs/${n}.md`,
				{ frontmatter: fm, body: n },
				gm,
			);
		const squashed = await campaign.squashSince("c1", start, "Round 1", gm);
		expect(squashed).not.toBe(start);
		const proc = Bun.spawn(["git", "rev-list", "--count", `${start}..HEAD`], {
			cwd: join(root, "c1"),
			stdout: "pipe",
			env: { PATH: process.env.PATH ?? "" },
		});
		expect((await new Response(proc.stdout).text()).trim()).toBe("1");
		expect((await campaign.listEntries("c1")).length).toBe(3);
	});
});

describe("Game Master take-over", () => {
	test("commits and freezes Author sessions, then resumes them", async () => {
		const sessions = new LoreSessions(campaign);
		const events: unknown[] = [];
		sessions.subscribe((e) => events.push(e));
		const author = { id: "u1", ...ada };
		await campaign.writeEntry(
			"c1",
			"npcs/a.md",
			{ frontmatter: fm, body: "v0" },
			ada,
		);
		await sessions.open("c1", "npcs/a.md", author);
		await sessions.save(
			"c1",
			"npcs/a.md",
			author,
			"---\ntitle: Résumé\nsummary: Jusqu'ici\n---\nv1",
		);
		await sessions.takeOver("c1", "Game Master");
		expect((await campaign.readEntry("c1", "npcs/a.md")).body).toBe("v1");
		expect(sessions.locks("c1")).toEqual([]);
		await expect(
			sessions.open("c1", "npcs/a.md", author),
		).rejects.toBeInstanceOf(LoreLockedError);
		expect(sessions.resume("c1")).toEqual([
			{ path: "npcs/a.md", holderId: "u1" },
		]);
		await sessions.open("c1", "npcs/a.md", author);
		expect(
			events.filter((e) => (e as { type: string }).type === "gm"),
		).toHaveLength(2);
	});
});
