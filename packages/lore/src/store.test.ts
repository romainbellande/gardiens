import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

import { LoreNotFoundError, LoreValidationError } from "./errors";
import { KINDS } from "./kinds";
import { LoreStore } from "./store";

const author = { name: "Ada Author", email: "ada@example.com" };
let root: string;
let store: LoreStore;

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "lore-"));
	store = new LoreStore(root);
});
afterEach(() => rm(root, { recursive: true, force: true }));

const rejection = async (p: Promise<unknown>) => {
	try {
		await p;
	} catch (e) {
		expect(e).toBeInstanceOf(LoreValidationError);
		return (e as LoreValidationError).errors;
	}
	throw new Error("expected rejection");
};

describe("createWorld", () => {
	test("seeds a git repo with kind folders, journal folders and overview.md", async () => {
		const commit = await store.createWorld("w1", "Eldoria", author);
		expect(commit).toMatch(/^[0-9a-f]{40}$/);
		expect((await stat(join(root, "w1", ".git"))).isDirectory()).toBe(true);
		for (const kind of KINDS) {
			expect((await stat(join(root, "w1", kind))).isDirectory()).toBe(true);
			expect(
				(await stat(join(root, "w1", "journal", kind))).isDirectory(),
			).toBe(true);
		}
		expect(await readdir(join(root, "w1"))).not.toContain("campaign");
		const overview = await store.readEntry("w1", "overview.md");
		expect(overview.frontmatter.title).toBe("Eldoria");
		expect(await store.listEntries("w1")).toEqual([
			{
				path: "overview.md",
				folder: "overview.md",
				title: "Eldoria",
				summary: "",
				protected: true,
			},
		]);
	});

	test("refuses to create the same World twice", async () => {
		await store.createWorld("w1", "Eldoria", author);
		await rejection(store.createWorld("w1", "Again", author));
	});
});

describe("write/read round-trip", () => {
	test("commits with author attribution and returns the commit id", async () => {
		await store.createWorld("w1", "Eldoria", author);
		const fm = {
			title: "Aldric le forgeron",
			summary: "Forgeron du village",
			tags: ["pnj"],
			stat_block: "commoner",
		};
		const { commitId, warnings } = await store.writeEntry(
			"w1",
			"npcs/aldric-le-forgeron.md",
			{ frontmatter: fm, body: "Il forge.\n" },
			author,
		);
		expect(warnings).toEqual([]);
		const proc = Bun.spawn(["git", "log", "-1", "--format=%H|%an <%ae>|%B"], {
			cwd: join(root, "w1"),
			env: { PATH: process.env.PATH ?? "" },
			stdout: "pipe",
		});
		const [hash, who, msg] = (await new Response(proc.stdout).text()).split(
			"|",
		);
		expect(hash).toBe(commitId);
		expect(who).toBe("Ada Author <ada@example.com>");
		expect(msg).toContain("lore: create npcs/aldric-le-forgeron.md");

		const entry = await store.readEntry("w1", "npcs/aldric-le-forgeron.md");
		expect(entry.frontmatter).toEqual(fm);
		expect(entry.body).toBe("Il forge.\n");
		const list = await store.listEntries("w1");
		expect(list.find((e) => e.path === "npcs/aldric-le-forgeron.md")).toEqual({
			path: "npcs/aldric-le-forgeron.md",
			folder: "npcs",
			title: "Aldric le forgeron",
			summary: "Forgeron du village",
			protected: false,
		});
	});

	test("an unchanged rewrite creates no new commit", async () => {
		await store.createWorld("w1", "Eldoria", author);
		const input = { frontmatter: { title: "Mont", summary: "" }, body: "x" };
		const a = await store.writeEntry("w1", "places/mont.md", input, author);
		const b = await store.writeEntry("w1", "places/mont.md", input, author);
		expect(b.commitId).toBe(a.commitId);
	});

	test("concurrent writes all land", async () => {
		await store.createWorld("w1", "Eldoria", author);
		await Promise.all(
			["a", "b", "c"].map((s) =>
				store.writeEntry(
					"w1",
					`items/${s}.md`,
					{ frontmatter: { title: s, summary: "" }, body: "" },
					author,
				),
			),
		);
		expect((await store.listEntries("w1")).length).toBe(4);
	});

	test("reading a missing Entry or World is not found", async () => {
		await store.createWorld("w1", "Eldoria", author);
		await expect(store.readEntry("w1", "npcs/nope.md")).rejects.toBeInstanceOf(
			LoreNotFoundError,
		);
		await expect(store.listEntries("ghost")).rejects.toBeInstanceOf(
			LoreNotFoundError,
		);
	});
});

describe("frontmatter and path rules", () => {
	const write = (path: string, frontmatter: unknown) =>
		store.writeEntry("w1", path, { frontmatter, body: "" }, author);
	beforeEach(() => store.createWorld("w1", "Eldoria", author));

	test("unknown keys, missing keys and bad types get field-level errors", async () => {
		const errs = await rejection(
			write("npcs/x.md", { kind: "npc", tags: "a", protected: "yes" }),
		);
		expect(errs.map((e) => e.field).sort()).toEqual([
			"kind",
			"protected",
			"summary",
			"tags",
			"title",
		]);
	});

	test("a long summary is only a warning and the entry is saved", async () => {
		const r = await write("npcs/x.md", {
			title: "X",
			summary: "a".repeat(300),
		});
		expect(r.warnings).toEqual([
			{ field: "summary", message: expect.any(String) },
		]);
		expect(
			(await store.readEntry("w1", "npcs/x.md")).frontmatter.summary.length,
		).toBe(300);
	});

	test("Protected-ness rules by kind", async () => {
		expect(
			(
				await rejection(
					write("journal/npcs/x.md", {
						title: "X",
						summary: "",
						protected: true,
					}),
				)
			)[0]?.field,
		).toBe("protected");
		expect(
			(
				await rejection(
					write("overview.md", { title: "X", summary: "", protected: false }),
				)
			)[0]?.field,
		).toBe("protected");
		await write("places/x.md", { title: "X", summary: "", protected: true });
		expect(
			(await store.listEntries("w1")).find((e) => e.path === "places/x.md")
				?.protected,
		).toBe(true);
	});

	test("`about` is journal-only and must point outside journal/", async () => {
		expect(
			(
				await rejection(
					write("npcs/x.md", { title: "X", summary: "", about: "places/y.md" }),
				)
			)[0]?.field,
		).toBe("about");
		expect(
			(
				await rejection(
					write("journal/npcs/x.md", {
						title: "X",
						summary: "",
						about: "journal/npcs/y.md",
					}),
				)
			)[0]?.field,
		).toBe("about");
		await write("journal/npcs/x.md", {
			title: "X",
			summary: "",
			about: "npcs/y.md",
		});
	});

	test("path is identity: campaign/ never exists in a World, journal needs a kind", async () => {
		for (const p of [
			"campaign/so-far.md",
			"characters/a.md",
			"journal/x.md",
			"journal/foo/x.md",
			"misc/x.md",
			"../x.md",
			"npcs/X.md",
			"npcs/x.txt",
			"x.md",
			"/npcs/x.md",
		]) {
			expect(
				(await rejection(write(p, { title: "X", summary: "" })))[0]?.field,
			).toBe("path");
		}
		await write("journal/places/le-gue/etape.md", { title: "X", summary: "" });
	});
});

describe("malformed files on disk", () => {
	test("listEntries skips a hand-edited file with broken frontmatter", async () => {
		const store = new LoreStore(root);
		await store.createWorld("w1", "Eldoria", author);
		await store.writeEntry(
			"w1",
			"npcs/ok.md",
			{ frontmatter: { title: "Ok", summary: "" }, body: "" },
			author,
		);
		await Bun.write(join(root, "w1", "npcs", "bad.md"), "no frontmatter\n");
		await Bun.spawn(["git", "add", "-A"], {
			cwd: join(root, "w1"),
			// clean env: a hook-provided GIT_INDEX_FILE would hit the real repo
			env: { PATH: process.env.PATH ?? "", HOME: root },
		}).exited;
		const paths = (await store.listEntries("w1")).map((e) => e.path);
		expect(paths).toContain("npcs/ok.md");
		expect(paths).not.toContain("npcs/bad.md");
		await expect(store.readEntry("w1", "npcs/bad.md")).rejects.toBeInstanceOf(
			LoreValidationError,
		);
	});
});

describe("cloneWorld", () => {
	test("clones the World's Lore, which then evolves independently", async () => {
		await store.createWorld("w1", "Eldoria", author);
		const head = await store.cloneWorld("w1", "c1");
		expect(head).toMatch(/^[0-9a-f]{40}$/);
		expect((await store.listEntries("c1")).map((e) => e.path)).toEqual([
			"overview.md",
		]);

		await store.writeEntry(
			"c1",
			"npcs/aldric.md",
			{ frontmatter: { title: "Aldric", summary: "" }, body: "Texte" },
			author,
		);
		expect((await store.listEntries("c1")).length).toBe(2);
		expect((await store.listEntries("w1")).length).toBe(1);
	});

	test("works with a relative LORE_ROOT", async () => {
		// the root must sit under the cwd: a path that climbs to "/" resolves by luck
		const inCwd = await mkdtemp(join(process.cwd(), ".lore-rel-"));
		try {
			const relStore = new LoreStore(relative(process.cwd(), inCwd));
			await relStore.createWorld("w1", "Eldoria", author);
			await relStore.cloneWorld("w1", "c1");
			expect((await relStore.listEntries("c1")).length).toBe(1);
		} finally {
			await rm(inCwd, { recursive: true, force: true });
		}
	});

	test("refuses a missing World or an existing Campaign repository", async () => {
		await expect(store.cloneWorld("nope", "c1")).rejects.toBeInstanceOf(
			LoreNotFoundError,
		);
		await store.createWorld("w1", "Eldoria", author);
		await store.cloneWorld("w1", "c1");
		await expect(store.cloneWorld("w1", "c1")).rejects.toBeInstanceOf(
			LoreValidationError,
		);
	});
});

describe("revertKeeping", () => {
	const fm = { title: "Aldric", summary: "Forgeron" };
	const PATH = "npcs/aldric.md";
	/** Ten paragraphs, far enough apart that changes to two of them never touch. */
	const body = (over: Record<number, string> = {}) =>
		Array.from({ length: 10 }, (_, i) => over[i] ?? `ligne ${i}`).join(
			"\n\n\n\n",
		);
	const write = (b: string) =>
		store.writeEntry("w1", PATH, { frontmatter: fm, body: b }, author);
	const bodyNow = async () => (await store.readEntry("w1", PATH)).body.trim();

	beforeEach(async () => {
		await store.createWorld("w1", "Eldoria", author);
		await write(body());
	});

	test("reverts every hunk when nothing built on the commit", async () => {
		const { commitId } = await write(body({ 1: "UN", 8: "HUIT" }));
		const result = await store.revertKeeping("w1", commitId, "revert", author);
		expect(result.commitId).toMatch(/^[0-9a-f]{40}$/);
		expect(result.reverted).toEqual([PATH]);
		expect(result.kept).toEqual([]);
		expect(await bodyNow()).toBe(body());
	});

	test("keeps and lists the hunks later work changed, reverts the clean ones", async () => {
		const { commitId } = await write(body({ 1: "UN", 8: "HUIT" }));
		await write(body({ 1: "UN", 8: "HUIT et plus" }));
		const result = await store.revertKeeping("w1", commitId, "revert", author);
		expect(result.reverted).toEqual([PATH]);
		expect(result.kept).toHaveLength(1);
		expect(result.kept[0]).toMatchObject({ path: PATH, whole: false });
		expect(result.kept[0]?.lines.join("\n")).toContain("HUIT et plus");
		expect(await bodyNow()).toBe(body({ 8: "HUIT et plus" }));
	});

	test("an Entry the commit created and later work edited stays whole", async () => {
		const created = await store.createEntry(
			"w1",
			"npcs/bree.md",
			{ frontmatter: { title: "Bree", summary: "" }, body: "Nouvelle." },
			author,
		);
		await store.writeEntry(
			"w1",
			"npcs/bree.md",
			{ frontmatter: { title: "Bree", summary: "" }, body: "Nouvelle, revue." },
			author,
		);
		const result = await store.revertKeeping(
			"w1",
			created.commitId,
			"revert",
			author,
		);
		expect(result.commitId).toBeNull();
		expect(result.kept).toEqual([
			{ path: "npcs/bree.md", whole: true, at: 0, lines: [] },
		]);
		expect((await store.readEntry("w1", "npcs/bree.md")).body).toContain(
			"revue",
		);
	});

	test("an Entry the commit created and nothing touched since is removed", async () => {
		const created = await store.createEntry(
			"w1",
			"npcs/bree.md",
			{ frontmatter: { title: "Bree", summary: "" }, body: "Nouvelle." },
			author,
		);
		const result = await store.revertKeeping(
			"w1",
			created.commitId,
			"revert",
			author,
		);
		expect(result.reverted).toEqual(["npcs/bree.md"]);
		await expect(store.readEntry("w1", "npcs/bree.md")).rejects.toBeInstanceOf(
			LoreNotFoundError,
		);
	});

	test("a second revert finds nothing left to undo", async () => {
		const { commitId } = await write(body({ 1: "UN" }));
		await store.revertKeeping("w1", commitId, "revert", author);
		const again = await store.revertKeeping("w1", commitId, "revert", author);
		expect(again).toEqual({ commitId: null, reverted: [], kept: [] });
	});

	test("the commit's diff lists its changed lines", async () => {
		const { commitId } = await write(body({ 1: "UN" }));
		const diff = await store.commitDiff("w1", commitId);
		expect(diff).toContain("+UN");
		expect(diff).toContain("-ligne 1");
	});
});
