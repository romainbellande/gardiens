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

describe("closing with the final buffer", () => {
	test("typing the debounced autosave never sent is saved and committed", async () => {
		await sessions.open("w1", "npcs/aldric.md", ada);
		await sessions.save("w1", "npcs/aldric.md", ada, source("Aldric", "sent"));
		const before = await commitCount();
		await sessions.close(
			"w1",
			"npcs/aldric.md",
			ada,
			source("Aldric", "sent + last 700ms"),
		);
		expect(await commitCount()).toBe(before + 1);
		expect((await store.readEntry("w1", "npcs/aldric.md")).body).toBe(
			"sent + last 700ms",
		);
	});

	test("an invalid final buffer still ends the session with the last valid autosave", async () => {
		await sessions.open("w1", "npcs/aldric.md", ada);
		await sessions.save("w1", "npcs/aldric.md", ada, source("Aldric", "valid"));
		await sessions.close("w1", "npcs/aldric.md", ada, "broken, no frontmatter");
		expect((await store.readEntry("w1", "npcs/aldric.md")).body).toBe("valid");
		expect(sessions.locks("w1")).toEqual([]);
	});

	test("the commit re-checks links and returns non-blocking warnings", async () => {
		await sessions.open("w1", "npcs/aldric.md", ada);
		await sessions.save(
			"w1",
			"npcs/aldric.md",
			ada,
			source("Aldric", "[x](/npcs/ghost.md) forbidden"),
		);
		const { warnings } = await sessions.close("w1", "npcs/aldric.md", ada);
		expect(warnings.map((w) => w.field).sort()).toEqual(["denylist", "links"]);
		expect((await store.readEntry("w1", "npcs/aldric.md")).body).toContain(
			"ghost",
		); // committed anyway
	});
});

describe("two tabs of one user", () => {
	const tab1 = { ...ada, sessionId: "t1" };
	const tab2 = { ...ada, sessionId: "t2" };

	test("the second tab is refused with 'editing in another tab' and cannot save", async () => {
		await sessions.open("w1", "npcs/aldric.md", tab1);
		const err = await sessions
			.open("w1", "npcs/aldric.md", tab2)
			.catch((e) => e);
		expect(err).toBeInstanceOf(LoreLockedError);
		expect(err.message).toBe("Ada (another tab) is editing");
		await expect(
			sessions.save("w1", "npcs/aldric.md", tab2, source("X", "clobber")),
		).rejects.toBeInstanceOf(LoreLockedError);
		await expect(
			sessions.writeEntry(
				"w1",
				"npcs/aldric.md",
				{ frontmatter: { title: "X", summary: "" }, body: "" },
				tab2,
			),
		).rejects.toBeInstanceOf(LoreLockedError);
		// the owning tab can keep going, and Bob still sees plain "Ada"
		await sessions.save("w1", "npcs/aldric.md", tab1, source("Aldric", "ok"));
		const bobErr = await sessions
			.open("w1", "npcs/aldric.md", bob)
			.catch((e) => e);
		expect(bobErr.message).toBe("Ada is editing");
	});
});

describe("rename vs locks on inbound Entries", () => {
	beforeEach(async () => {
		await store.writeEntry(
			"w1",
			"places/forge.md",
			{
				frontmatter: { title: "Forge", summary: "" },
				body: "[Aldric](/npcs/aldric.md)",
			},
			ada,
		);
	});

	test("refused while another Author edits an Entry that links to it, draft untouched", async () => {
		const draft = source("Forge", "[Aldric](/npcs/aldric.md) bob's draft");
		await sessions.open("w1", "places/forge.md", bob);
		await sessions.save("w1", "places/forge.md", bob, draft);
		const before = await commitCount();
		const err = await sessions
			.renameEntry("w1", "npcs/aldric.md", "npcs/a.md", ada)
			.catch((e) => e);
		expect(err).toBeInstanceOf(LoreLockedError);
		expect(err.message).toBe("Bob is editing");
		expect(await commitCount()).toBe(before);
		expect((await store.readEntry("w1", "places/forge.md")).body).toContain(
			"bob's draft",
		);
		await sessions.close("w1", "places/forge.md", bob);
		const res = await sessions.renameEntry(
			"w1",
			"npcs/aldric.md",
			"npcs/a.md",
			ada,
		);
		expect(res.rewritten).toEqual(["places/forge.md"]);
	});
});

describe("boot recovery", () => {
	test("commits autosaved work left by a stopped server", async () => {
		await sessions.open("w1", "npcs/aldric.md", ada);
		await sessions.save("w1", "npcs/aldric.md", ada, source("Aldric", "lost?"));
		const before = await commitCount();
		// the server stops here: no lease survives, the working file stays dirty
		const restarted = new LoreStore(root);
		const recovered = await restarted.recoverDirty({
			name: "Gardiens",
			email: "recovery@gardiens.local",
		});
		expect(recovered).toEqual([{ worldId: "w1", path: "npcs/aldric.md" }]);
		expect(await commitCount()).toBe(before + 1);
		expect((await restarted.readEntry("w1", "npcs/aldric.md")).body).toBe(
			"lost?",
		);
		expect(
			await restarted.recoverDirty({ name: "G", email: "g@x.io" }),
		).toEqual([]);
	});
});

describe("agent turn", () => {
	const scribe = { name: "Scribe", email: "scribe@gardiens.local" };
	const fm = (title: string) => ({ title, summary: "" });

	test("several writes land as exactly one commit attributed to the agent", async () => {
		const before = await commitCount();
		const turn = sessions.beginTurn("w1", ada, scribe);
		await turn.write(
			"npcs/aldric.md",
			{ frontmatter: fm("Aldric"), body: "v1" },
			false,
		);
		await turn.write(
			"places/forge.md",
			{ frontmatter: fm("Forge"), body: "new" },
			true,
		);
		expect(await commitCount()).toBe(before);
		const { commitId } = await turn.commit("scribe: turn");
		expect(commitId).toMatch(/^[0-9a-f]{40}$/);
		expect(await commitCount()).toBe(before + 1);
		expect(await store.pathsOfCommit("w1", commitId as string)).toEqual([
			"npcs/aldric.md",
			"places/forge.md",
		]);
		const log = Bun.spawnSync(["git", "log", "-1", "--format=%an|%B"], {
			cwd: join(root, "w1"),
			env: { PATH: process.env.PATH ?? "" },
		});
		expect(log.stdout.toString()).toContain("Scribe|scribe: turn");
		expect(log.stdout.toString()).toContain("Requested-by: Ada <ada@x.io>");
	});

	test("takes over the Author's lock (committing their session first) and releases it after", async () => {
		await sessions.open("w1", "npcs/aldric.md", ada);
		await sessions.save(
			"w1",
			"npcs/aldric.md",
			ada,
			source("Aldric", "ada typed"),
		);
		const before = await commitCount();
		const turn = sessions.beginTurn("w1", ada, scribe);
		await turn.write(
			"npcs/aldric.md",
			{ frontmatter: fm("Aldric"), body: "ada typed + scribe" },
			false,
		);
		expect(await commitCount()).toBe(before + 1); // the Author's own session, committed apart
		expect(sessions.locks("w1").map((l) => l.holder)).toEqual(["Scribe"]);
		await expect(
			sessions.heartbeat("w1", "npcs/aldric.md", ada),
		).rejects.toBeInstanceOf(LoreLockedError);
		await turn.commit("scribe: turn");
		expect(sessions.locks("w1")).toEqual([]);
		expect(await commitCount()).toBe(before + 2);
		expect((await store.readEntry("w1", "npcs/aldric.md")).body).toBe(
			"ada typed + scribe",
		);
	});

	test("an Entry another Author is editing is refused", async () => {
		await sessions.open("w1", "npcs/aldric.md", bob);
		const turn = sessions.beginTurn("w1", ada, scribe);
		const err = await turn
			.write("npcs/aldric.md", { frontmatter: fm("Aldric"), body: "x" }, false)
			.catch((e) => e);
		expect(err).toBeInstanceOf(LoreLockedError);
		expect(err.message).toBe("Bob is editing");
	});

	test("a rejected write leaves no lock behind", async () => {
		const turn = sessions.beginTurn("w1", ada, scribe);
		await expect(
			turn.write(
				"npcs/new.md",
				{ frontmatter: { summary: "" }, body: "x" },
				true,
			),
		).rejects.toThrow();
		expect(sessions.locks("w1")).toEqual([]);
	});

	test("abort restores edited Entries, drops new ones and commits nothing", async () => {
		const before = await commitCount();
		const turn = sessions.beginTurn("w1", ada, scribe);
		await turn.write(
			"npcs/aldric.md",
			{ frontmatter: fm("Aldric"), body: "changed" },
			false,
		);
		await turn.write(
			"places/forge.md",
			{ frontmatter: fm("Forge"), body: "new" },
			true,
		);
		await turn.abort();
		expect(await commitCount()).toBe(before);
		expect((await store.readEntry("w1", "npcs/aldric.md")).body).toBe("v0");
		await expect(store.readEntry("w1", "places/forge.md")).rejects.toThrow();
		expect(sessions.locks("w1")).toEqual([]);
	});

	test("undo reverts only the turn's changes and keeps later commits", async () => {
		const turn = sessions.beginTurn("w1", ada, scribe);
		await turn.write(
			"npcs/aldric.md",
			{ frontmatter: fm("Aldric"), body: "scribe" },
			false,
		);
		const { commitId } = await turn.commit("scribe: turn");
		await sessions.writeEntry(
			"w1",
			"places/forge.md",
			{ frontmatter: fm("Forge"), body: "later" },
			ada,
		);
		await sessions.undoCommit("w1", commitId as string, "lore: undo", ada);
		expect((await store.readEntry("w1", "npcs/aldric.md")).body).toBe("v0");
		expect((await store.readEntry("w1", "places/forge.md")).body).toBe("later");
		await expect(
			sessions.undoCommit("w1", commitId as string, "lore: undo", ada),
		).rejects.toThrow();
	});

	test("undo is refused when later work overlaps the turn", async () => {
		const turn = sessions.beginTurn("w1", ada, scribe);
		await turn.write(
			"npcs/aldric.md",
			{ frontmatter: fm("Aldric"), body: "scribe" },
			false,
		);
		const { commitId } = await turn.commit("scribe: turn");
		await sessions.writeEntry(
			"w1",
			"npcs/aldric.md",
			{ frontmatter: fm("Aldric"), body: "ada later" },
			ada,
		);
		const before = await commitCount();
		await expect(
			sessions.undoCommit("w1", commitId as string, "lore: undo", ada),
		).rejects.toThrow("cannot be undone");
		expect(await commitCount()).toBe(before);
		expect((await store.readEntry("w1", "npcs/aldric.md")).body).toBe(
			"ada later",
		);
	});
});
