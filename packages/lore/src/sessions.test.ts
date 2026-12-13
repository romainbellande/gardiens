import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LoreLockedError, LoreLockLostError } from "./errors";
import { extractLinks, rewriteLinks } from "./links";
import { LEASE_MS, type LoreEvent, LoreSessions } from "./sessions";
import { LoreStore } from "./store";

const ada = { id: "u1", name: "Ada", email: "ada@x.io" };
const bob = { id: "u2", name: "Bob", email: "bob@x.io" };
let root: string;
let store: LoreStore;
let sessions: LoreSessions;
let clock: number;
let events: LoreEvent[];

const source = (title: string, body: string) =>
	`---\ntitle: ${title}\nsummary: ""\n---\n${body}`;
const commitCount = async () => {
	const proc = Bun.spawn(["git", "rev-list", "--count", "HEAD"], {
		cwd: join(root, "w1"),
		stdout: "pipe",
		env: { PATH: process.env.PATH ?? "" }, // ignore GIT_* set when run from a git hook
	});
	return Number((await new Response(proc.stdout).text()).trim());
};

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "lore-sessions-"));
	store = new LoreStore(root, { denylist: ["forbidden"] });
	clock = 1_000_000;
	sessions = new LoreSessions(store, { now: () => clock });
	events = [];
	sessions.subscribe((e) => events.push(e));
	await store.createWorld("w1", "Eldoria", ada);
	await store.writeEntry(
		"w1",
		"npcs/aldric.md",
		{ frontmatter: { title: "Aldric", summary: "" }, body: "v0" },
		ada,
	);
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("edit lock", () => {
	test("a second Author is refused with 'X is editing' and sees the lock", async () => {
		await sessions.open("w1", "npcs/aldric.md", ada);
		const err = await sessions
			.open("w1", "npcs/aldric.md", bob)
			.catch((e) => e);
		expect(err).toBeInstanceOf(LoreLockedError);
		expect(err.message).toBe("Ada is editing");
		expect(sessions.locks("w1").map((l) => l.holder)).toEqual(["Ada"]);
		await expect(
			sessions.save("w1", "npcs/aldric.md", bob, source("X", "hack")),
		).rejects.toBeInstanceOf(LoreLockedError);
	});

	test("typing renews the lease; idle lapse commits the autosave and frees the lock", async () => {
		await sessions.open("w1", "npcs/aldric.md", ada);
		clock += LEASE_MS - 1000;
		await sessions.save("w1", "npcs/aldric.md", ada, source("Aldric", "v1"));
		clock += LEASE_MS - 1000; // 5 min after open, but typing renewed it
		expect(sessions.locks("w1")).toHaveLength(1);
		await sessions.sweep();
		expect(sessions.locks("w1")).toHaveLength(1);

		const before = await commitCount();
		clock += 2000; // now idle past 5 minutes
		await sessions.sweep();
		expect(sessions.locks("w1")).toHaveLength(0);
		expect(await commitCount()).toBe(before + 1);
		expect((await store.readEntry("w1", "npcs/aldric.md")).body).toBe("v1");
		await expect(
			sessions.save("w1", "npcs/aldric.md", ada, source("Aldric", "v2")),
		).rejects.toBeInstanceOf(LoreLockLostError);
		// the lock is free for Bob
		await sessions.open("w1", "npcs/aldric.md", bob);
	});

	test("a lapsed lock is also released lazily when someone opens the Entry", async () => {
		await sessions.open("w1", "npcs/aldric.md", ada);
		await sessions.save("w1", "npcs/aldric.md", ada, source("Aldric", "late"));
		clock += LEASE_MS + 1;
		const before = await commitCount();
		await sessions.open("w1", "npcs/aldric.md", bob);
		expect(await commitCount()).toBe(before + 1);
	});
});

describe("one commit per session", () => {
	test("many autosaves, one commit on close", async () => {
		const before = await commitCount();
		await sessions.open("w1", "npcs/aldric.md", ada);
		for (const text of ["a", "ab", "abc", "abcd"]) {
			await sessions.save("w1", "npcs/aldric.md", ada, source("Aldric", text));
			expect(await commitCount()).toBe(before);
		}
		await sessions.close("w1", "npcs/aldric.md", ada);
		expect(await commitCount()).toBe(before + 1);
		expect((await store.readEntry("w1", "npcs/aldric.md")).body).toBe("abcd");
		expect(sessions.locks("w1")).toEqual([]);
		expect(events.filter((e) => e.type === "committed")).toHaveLength(1);
	});

	test("a session without changes commits nothing", async () => {
		const before = await commitCount();
		await sessions.open("w1", "npcs/aldric.md", ada);
		await sessions.close("w1", "npcs/aldric.md", ada);
		expect(await commitCount()).toBe(before);
	});

	test("autosave rejects invalid frontmatter without ending the session", async () => {
		await sessions.open("w1", "npcs/aldric.md", ada);
		await expect(
			sessions.save("w1", "npcs/aldric.md", ada, "no frontmatter"),
		).rejects.toThrow();
		const saved = await sessions.save(
			"w1",
			"npcs/aldric.md",
			ada,
			source("Aldric", "ok forbidden [x](/npcs/ghost.md)"),
		);
		expect(saved.warnings.map((w) => w.field).sort()).toEqual([
			"denylist",
			"links",
		]);
	});

	test("one-shot writes are refused while another Author holds the lock", async () => {
		await sessions.open("w1", "npcs/aldric.md", ada);
		await expect(
			sessions.writeEntry(
				"w1",
				"npcs/aldric.md",
				{ frontmatter: { title: "B", summary: "" }, body: "" },
				bob,
			),
		).rejects.toBeInstanceOf(LoreLockedError);
	});
});

describe("rename, delete and links", () => {
	beforeEach(async () => {
		await store.writeEntry(
			"w1",
			"places/forge.md",
			{
				frontmatter: { title: "Forge", summary: "" },
				body: "Tenue par [Aldric](/npcs/aldric.md#bio).",
			},
			ada,
		);
		await store.writeEntry(
			"w1",
			"journal/npcs/note.md",
			{
				frontmatter: {
					title: "Note",
					summary: "",
					about: "npcs/aldric.md",
				},
				body: "",
			},
			ada,
		);
	});

	test("rename rewrites inbound links in the same single commit", async () => {
		const before = await commitCount();
		const res = await sessions.renameEntry(
			"w1",
			"npcs/aldric.md",
			"npcs/gens/aldric-le-forgeron.md",
			ada,
		);
		expect(res.rewritten).toEqual(["journal/npcs/note.md", "places/forge.md"]);
		expect(await commitCount()).toBe(before + 1);
		const forge = await readFile(join(root, "w1/places/forge.md"), "utf8");
		expect(forge).toContain("(/npcs/gens/aldric-le-forgeron.md#bio)");
		const note = await readFile(join(root, "w1/journal/npcs/note.md"), "utf8");
		expect(note).toContain("about: npcs/gens/aldric-le-forgeron.md");
		await expect(store.readEntry("w1", "npcs/aldric.md")).rejects.toThrow();
		expect(
			await store.inboundLinks("w1", "npcs/gens/aldric-le-forgeron.md"),
		).toEqual(["journal/npcs/note.md", "places/forge.md"]);
	});

	test("rename is refused for locked Entries, invalid targets and the overview", async () => {
		await sessions.open("w1", "npcs/aldric.md", ada);
		await expect(
			sessions.renameEntry("w1", "npcs/aldric.md", "npcs/a.md", bob),
		).rejects.toBeInstanceOf(LoreLockedError);
		await sessions.close("w1", "npcs/aldric.md", ada);
		await expect(
			sessions.renameEntry("w1", "npcs/aldric.md", "Bad Path.md", ada),
		).rejects.toThrow();
		await expect(
			sessions.renameEntry("w1", "overview.md", "world/x.md", ada),
		).rejects.toThrow();
		await expect(
			sessions.renameEntry("w1", "npcs/aldric.md", "places/forge.md", ada),
		).rejects.toThrow("already exists");
	});

	test("delete lists the Entries that link to it", async () => {
		expect(await store.inboundLinks("w1", "npcs/aldric.md")).toEqual([
			"journal/npcs/note.md",
			"places/forge.md",
		]);
		const res = await sessions.deleteEntry("w1", "npcs/aldric.md", ada);
		expect(res.broken).toEqual(["journal/npcs/note.md", "places/forge.md"]);
		expect((await store.listEntries("w1")).map((e) => e.path)).not.toContain(
			"npcs/aldric.md",
		);
	});
});

describe("events", () => {
	test("every commit pushes an 'entry changed' event", async () => {
		await sessions.writeEntry(
			"w1",
			"npcs/aldric.md",
			{ frontmatter: { title: "Aldric", summary: "" }, body: "elsewhere" },
			bob,
		);
		expect(events).toMatchObject([
			{ type: "committed", worldId: "w1", paths: ["npcs/aldric.md"], by: "u2" },
		]);
	});
});

describe("link helpers", () => {
	test("extract and rewrite only exact root-relative Entry links", () => {
		const text =
			"[a](/npcs/x.md) [b](/npcs/xy.md) [c](https://e.com/npcs/x.md)";
		expect(extractLinks(text).sort()).toEqual(["npcs/x.md", "npcs/xy.md"]);
		expect(rewriteLinks(text, "npcs/x.md", "npcs/z.md")).toEqual({
			content: "[a](/npcs/z.md) [b](/npcs/xy.md) [c](https://e.com/npcs/x.md)",
			count: 1,
		});
	});
});
