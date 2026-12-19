import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LoreValidationError } from "./errors";
import { LoreStore } from "./store";
import { LoreSync } from "./sync";

const author = { name: "Ada Author", email: "ada@example.com" };
const gm = { name: "Game Master", email: "gm@example.com" };
const PATH = "npcs/aldric.md";
const lines = (...l: string[]) => `${l.join("\n\n")}\n`;
const fm = { title: "Aldric", summary: "Forgeron" };

let root: string;
let store: LoreStore;
let sync: LoreSync;

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "lore-sync-"));
	store = new LoreStore(root);
	sync = new LoreSync(store);
	await store.createWorld("w", "Eldoria", author);
	await store.writeEntry(
		"w",
		PATH,
		{ frontmatter: fm, body: lines("un", "deux", "trois", "quatre", "cinq") },
		author,
	);
	await store.cloneWorld("w", "c");
});
afterEach(() => rm(root, { recursive: true, force: true }));

const body = async (id: string, path = PATH) =>
	(await store.readEntry(id, path)).body;
const edit = (id: string, path: string, text: string) =>
	store.writeEntry(id, path, { frontmatter: fm, body: text }, gm);
const swap = async (id: string, from: string, to: string) =>
	edit(id, PATH, (await body(id)).replace(from, to));

describe("Inheritance", () => {
	test("a World commit reaches the Campaign untouched elsewhere", async () => {
		await swap("w", "deux", "DEUX");
		await swap("c", "quatre", "QUATRE");
		const result = await sync.inherit("c", author);
		expect(result.conflicts).toEqual([]);
		expect(result.merged).toEqual([PATH]);
		expect(result.commitId).toMatch(/^[0-9a-f]{40}$/);
		const text = await body("c");
		expect(text).toContain("DEUX");
		expect(text).toContain("QUATRE");
	});

	test("a new World Entry is added and a second Inheritance is a no-op", async () => {
		await store.writeEntry(
			"w",
			"places/forge.md",
			{ frontmatter: { title: "Forge", summary: "" }, body: "Chaude\n" },
			author,
		);
		expect((await sync.inherit("c", author)).merged).toEqual([
			"places/forge.md",
		]);
		expect(await body("c", "places/forge.md")).toBe("Chaude\n");
		const again = await sync.inherit("c", author);
		expect(again).toEqual({ commitId: null, merged: [], conflicts: [] });
	});

	test("a World deletion follows unless the Campaign changed the Entry", async () => {
		await store.deleteEntry("w", PATH, author);
		await swap("c", "un", "UN");
		await sync.inherit("c", author);
		expect(await body("c")).toContain("UN"); // kept: the Campaign changed it
	});

	test("a conflicting chunk keeps the Campaign's text and is reported", async () => {
		await swap("w", "trois", "WORLD");
		await swap("c", "trois", "CAMPAIGN");
		const { conflicts } = await sync.inherit("c", author);
		expect(conflicts).toHaveLength(1);
		expect(conflicts[0]?.path).toBe(PATH);
		expect(conflicts[0]?.world.join("\n")).toContain("WORLD");
		expect(conflicts[0]?.campaign.join("\n")).toContain("CAMPAIGN");
		expect(conflicts[0]?.before.join("\n")).toContain("trois");
		const text = await body("c");
		expect(text).toContain("CAMPAIGN");
		expect(text).not.toContain("WORLD");
	});

	test("conflicts that fail to record are reported again by the next Inheritance", async () => {
		await swap("w", "trois", "WORLD");
		await swap("c", "trois", "CAMPAIGN");
		const failing = async () => {
			throw new Error("store down");
		};
		await expect(sync.inherit("c", author, failing)).rejects.toThrow(
			"store down",
		);
		const recorded: unknown[] = [];
		const { conflicts } = await sync.inherit("c", author, async (c) => {
			recorded.push(...c);
		});
		expect(conflicts).toHaveLength(1);
		expect(recorded).toEqual(conflicts);
		expect(await body("c")).toContain("CAMPAIGN");
	});

	test("neighbouring lines conflict, lines further apart do not", async () => {
		await edit("w", PATH, "a\nb\nc\nd\ne\nf\n");
		await sync.inherit("c", author); // clean: same base afterwards
		await edit("c", PATH, "A\nb\nc\nd\ne\nf\n");
		await edit("w", PATH, "a\nb\nC\nd\ne\nf\n");
		const far = await sync.inherit("c", author);
		expect(far.conflicts).toEqual([]); // a line between them
		await edit("c", PATH, "A\nb\nC\nD\ne\nf\n");
		await edit("w", PATH, "a\nb\nC\nd\nE\nf\n");
		const near = await sync.inherit("c", author);
		expect(near.conflicts).toHaveLength(1); // side by side
	});
});

describe("Promotion", () => {
	test("lists changed-line runs and new Entries, never journal/ or campaign/", async () => {
		await swap("c", "deux", "DEUX");
		await store.writeEntry(
			"c",
			"places/mine.md",
			{ frontmatter: { title: "Mine", summary: "" }, body: "Sombre\n" },
			gm,
		);
		await store.writeEntry(
			"c",
			"journal/npcs/note.md",
			{ frontmatter: { title: "Note", summary: "" }, body: "Rumeur\n" },
			gm,
		);
		const chunks = await sync.promotionChunks("c");
		expect(chunks.map((c) => [c.kind, c.path]).sort()).toEqual([
			["change", PATH],
			["new", "places/mine.md"],
		]);
		const change = chunks.find((c) => c.kind === "change");
		expect(change?.before.join("")).toContain("deux");
		expect(change?.after.join("")).toContain("DEUX");
		expect(chunks.every((c) => c.conflict === null)).toBe(true);
	});

	test("a clean chunk is committed to the World and then no longer offered", async () => {
		await swap("c", "deux", "DEUX");
		await swap("c", "cinq", "CINQ");
		const chunks = await sync.promotionChunks("c");
		expect(chunks).toHaveLength(2);
		const first = chunks.find((c) => c.after.join("").includes("DEUX"));
		const result = await sync.promote(
			"c",
			"w",
			first?.id as string,
			undefined,
			[],
			author,
		);
		expect(result.worldCommit).toMatch(/^[0-9a-f]{40}$/);
		expect(result.campaignCommit).toBeNull();
		const world = await body("w");
		expect(world).toContain("DEUX");
		expect(world).not.toContain("CINQ"); // only that chunk
		const left = await sync.promotionChunks("c");
		expect(left.map((c) => c.after.join(""))).toEqual([
			expect.stringContaining("CINQ"),
		]);
	});

	test("a new Entry is promoted whole", async () => {
		await store.writeEntry(
			"c",
			"places/mine.md",
			{ frontmatter: { title: "Mine", summary: "" }, body: "Sombre\n" },
			gm,
		);
		const [chunk] = await sync.promotionChunks("c");
		await sync.promote("c", "w", chunk?.id as string, undefined, [], author);
		expect(await body("w", "places/mine.md")).toBe("Sombre\n");
	});

	test("a conflict is never applied without an explicit choice", async () => {
		await swap("w", "trois", "WORLD");
		await swap("c", "trois", "CAMPAIGN");
		const [chunk] = await sync.promotionChunks("c");
		expect(chunk?.conflict?.reason).toBe("world-changed");
		expect(chunk?.conflict?.world.join("")).toContain("WORLD");
		await expect(
			sync.promote("c", "w", chunk?.id as string, undefined, [], author),
		).rejects.toBeInstanceOf(LoreValidationError);
		expect(await body("w")).toContain("WORLD");
	});

	test("resolving writes the chosen text into the World and back into the Campaign", async () => {
		await swap("w", "trois", "WORLD");
		await swap("c", "trois", "CAMPAIGN");
		const [chunk] = await sync.promotionChunks("c");
		const result = await sync.promote(
			"c",
			"w",
			chunk?.id as string,
			{ type: "custom", text: "MIX" },
			[],
			author,
		);
		expect(result.worldCommit).not.toBeNull();
		expect(result.campaignCommit).not.toBeNull();
		for (const id of ["w", "c"]) {
			const text = await body(id);
			expect(text).toContain("MIX");
			expect(text).not.toContain("CAMPAIGN");
			expect(text).not.toContain("WORLD");
		}
		expect(await sync.promotionChunks("c")).toEqual([]);
		// the next Inheritance finds nothing to flag
		expect((await sync.inherit("c", author)).conflicts).toEqual([]);
	});

	test("choosing the Campaign's text overwrites the World's; choosing the World's rewrites the Campaign", async () => {
		await swap("w", "trois", "WORLD");
		await swap("c", "trois", "CAMPAIGN");
		const [a] = await sync.promotionChunks("c");
		await sync.promote(
			"c",
			"w",
			a?.id as string,
			{ type: "campaign" },
			[],
			author,
		);
		expect(await body("w")).toContain("CAMPAIGN");

		await swap("w", "deux", "WORLD2");
		await swap("c", "deux", "CAMPAIGN2");
		const [b] = await sync.promotionChunks("c");
		await sync.promote(
			"c",
			"w",
			b?.id as string,
			{ type: "world" },
			[],
			author,
		);
		expect(await body("c")).toContain("WORLD2");
		expect(await body("w")).toContain("WORLD2");
	});

	test("text the Campaign kept shows as a conflict, never clean", async () => {
		await swap("w", "trois", "WORLD");
		await swap("c", "trois", "CAMPAIGN");
		const { conflicts } = await sync.inherit("c", author); // keeps CAMPAIGN
		const kept = conflicts.map((c) => ({
			path: c.path,
			world: c.world,
			campaign: c.campaign,
		}));
		expect((await sync.promotionChunks("c"))[0]?.conflict).toBeNull();
		const [chunk] = await sync.promotionChunks("c", kept);
		expect(chunk?.conflict?.reason).toBe("kept-text");
		expect(chunk?.conflict?.world.join("")).toContain("WORLD");
		await expect(
			sync.promote("c", "w", chunk?.id as string, undefined, kept, author),
		).rejects.toBeInstanceOf(LoreValidationError);
	});

	test("a chunk's id follows its exact text", async () => {
		await swap("c", "deux", "DEUX");
		const [before] = await sync.promotionChunks("c");
		await swap("c", "DEUX", "DEUX!");
		const [after] = await sync.promotionChunks("c");
		expect(after?.id).not.toBe(before?.id);
	});

	test("inherited text is not the Campaign's own change", async () => {
		await swap("w", "un", "UN");
		await sync.inherit("c", author);
		expect(await sync.promotionChunks("c")).toEqual([]); // inherited text is not the Campaign's change
	});
});

describe("take the World's text", () => {
	test("replaces only the conflicting chunk", async () => {
		await swap("w", "trois", "WORLD");
		await swap("c", "trois", "CAMPAIGN");
		await swap("c", "cinq", "CINQ");
		const { conflicts } = await sync.inherit("c", author);
		await sync.takeWorldText("c", conflicts[0] as never, author);
		const text = await body("c");
		expect(text).toContain("WORLD");
		expect(text).toContain("CINQ");
		expect(text).not.toContain("CAMPAIGN");
		expect(await readFile(join(root, "c", PATH), "utf8")).toContain("WORLD");
	});

	test("fails when the text is no longer in the Entry", async () => {
		await swap("w", "trois", "WORLD");
		await swap("c", "trois", "CAMPAIGN");
		const { conflicts } = await sync.inherit("c", author);
		await swap("c", "CAMPAIGN", "AUTRE");
		await expect(
			sync.takeWorldText("c", conflicts[0] as never, author),
		).rejects.toBeInstanceOf(LoreValidationError);
	});
});
