import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ScriptedModel, type ScriptedTurn } from "@gardiens/gm/testing";
import {
	LoreLockedError,
	LoreSessions,
	LoreStore,
	type LoreTurn,
} from "@gardiens/lore";

import { runScribeTurn } from "./turn";

const ada = { id: "u1", name: "Ada", email: "ada@x.io" };
const bob = { id: "u2", name: "Bob", email: "bob@x.io" };
const scribe = { name: "Scribe", email: "scribe@gardiens.local" };
const fm = (title: string, extra = {}) => ({ title, summary: "", ...extra });

let root: string;
let store: LoreStore;
let sessions: LoreSessions;

const commitCount = async () => {
	const proc = Bun.spawn(["git", "rev-list", "--count", "HEAD"], {
		cwd: join(root, "w1"),
		stdout: "pipe",
		env: { PATH: process.env.PATH ?? "" },
	});
	return Number((await new Response(proc.stdout).text()).trim());
};

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "scribe-"));
	store = new LoreStore(root);
	sessions = new LoreSessions(store);
	await store.createWorld("w1", "Eldoria", ada);
	await store.writeEntry(
		"w1",
		"npcs/aldric.md",
		{
			frontmatter: fm("Aldric", { protected: true }),
			body: "Aldric cache une dette envers la guilde des voleurs du port.",
		},
		ada,
	);
	await store.writeEntry(
		"w1",
		"places/gue.md",
		{ frontmatter: fm("Le Gué"), body: "Un village de pêcheurs." },
		ada,
	);
});
afterEach(() => rm(root, { recursive: true, force: true }));

const call = (name: string, args: unknown) => ({ name, args });
const run = (
	script: ScriptedTurn[],
	message = "Aide-moi",
	options: Partial<Parameters<typeof runScribeTurn>[0]> = {},
	turn: LoreTurn = sessions.beginTurn("w1", ada, scribe),
) =>
	runScribeTurn(
		{ model: new ScriptedModel(script), turn, ...options },
		{ message, history: [] },
	);

describe("one commit per turn", () => {
	test("several tool writes become exactly one commit and a summary", async () => {
		const before = await commitCount();
		const result = await run([
			{
				calls: [
					call("create_lore", {
						path: "places/forge.md",
						title: "La Forge",
						summary: "Forge du Gué",
						body: "Voir [le Gué](/places/gue.md).",
					}),
					call("edit_lore", {
						path: "places/gue.md",
						find: "pêcheurs",
						replace: "pêcheurs et de bateliers",
					}),
				],
			},
			{ text: "J'ai ajouté la forge." },
		]);
		expect(result.error).toBeUndefined();
		expect(result.reply).toBe("J'ai ajouté la forge.");
		expect(result.commitId).toMatch(/^[0-9a-f]{40}$/);
		expect(await commitCount()).toBe(before + 1);
		expect(result.summary).toHaveLength(2);
		expect(result.summary[0]).toContain("places/forge.md");
		expect((await store.readEntry("w1", "places/gue.md")).body).toContain(
			"bateliers",
		);
		expect(sessions.locks("w1")).toEqual([]);
	});

	test("a turn that changes nothing commits nothing", async () => {
		const before = await commitCount();
		const result = await run([
			{ calls: [call("list_lore", {})] },
			{ text: "Rien à changer." },
		]);
		expect(result.commitId).toBeNull();
		expect(await commitCount()).toBe(before);
	});

	test("a failed model call drops the turn's writes", async () => {
		const before = await commitCount();
		const result = await run([
			{
				calls: [
					call("create_lore", {
						path: "places/forge.md",
						title: "La Forge",
						summary: "",
						body: "x",
					}),
				],
			},
			{ fail: "provider down" },
		]);
		expect(result.error).toBe("provider down");
		expect(result.commitId).toBeNull();
		expect(await commitCount()).toBe(before);
		await expect(store.readEntry("w1", "places/forge.md")).rejects.toThrow();
		expect(sessions.locks("w1")).toEqual([]);
	});
});

describe("undo", () => {
	test("reverts only the turn, keeping later Author commits", async () => {
		const result = await run([
			{
				calls: [
					call("edit_lore", {
						path: "places/gue.md",
						find: "village",
						replace: "bourg",
					}),
				],
			},
			{ text: "ok" },
		]);
		await sessions.writeEntry(
			"w1",
			"npcs/bob.md",
			{ frontmatter: fm("Bob"), body: "later" },
			ada,
		);
		await sessions.undoCommit(
			"w1",
			result.commitId as string,
			"lore: undo Scribe turn",
			ada,
		);
		expect((await store.readEntry("w1", "places/gue.md")).body).toBe(
			"Un village de pêcheurs.",
		);
		expect((await store.readEntry("w1", "npcs/bob.md")).body).toBe("later");
	});
});

describe("lock takeover", () => {
	test("holds the Author's lock during the turn and releases it after", async () => {
		await sessions.open("w1", "places/gue.md", ada);
		const seen: string[][] = [];
		const model = new ScriptedModel((_request, i) => {
			if (i === 0)
				return {
					calls: [
						call("edit_lore", {
							path: "places/gue.md",
							find: "village",
							replace: "bourg",
						}),
					],
				};
			return { text: "fait" };
		});
		const turn = sessions.beginTurn("w1", ada, scribe);
		const originalWrite = turn.write;
		turn.write = async (...args) => {
			const r = await originalWrite(...args);
			seen.push(sessions.locks("w1").map((l) => `${l.path}:${l.holder}`));
			return r;
		};
		await runScribeTurn({ model, turn }, { message: "go", history: [] });
		expect(seen[0]).toEqual(["places/gue.md:Scribe"]);
		expect(sessions.locks("w1")).toEqual([]);
	});

	test("an Entry another Author is editing is refused as a tool error", async () => {
		await sessions.open("w1", "places/gue.md", bob);
		const before = await commitCount();
		const result = await run([
			{
				calls: [
					call("edit_lore", {
						path: "places/gue.md",
						find: "village",
						replace: "bourg",
					}),
				],
			},
			{ text: "Bob édite cette entrée." },
		]);
		expect(result.toolCalls[0]?.rejected).toBe(true);
		expect(result.toolCalls[0]?.output).toContain("Bob is editing");
		expect(result.commitId).toBeNull();
		expect(await commitCount()).toBe(before);
		await expect(
			sessions
				.beginTurn("w1", ada, scribe)
				.write("places/gue.md", { frontmatter: fm("x"), body: "y" }, false),
		).rejects.toBeInstanceOf(LoreLockedError);
	});
});

describe("what the Scribe may not do", () => {
	test("refuses to edit a Protected Entry but can read it", async () => {
		const result = await run([
			{
				calls: [
					call("read_lore", { path: "npcs/aldric.md" }),
					call("edit_lore", {
						path: "npcs/aldric.md",
						find: "dette",
						replace: "fortune",
					}),
					call("create_lore", {
						path: "npcs/aldric.md",
						title: "Autre",
						summary: "",
						body: "x",
					}),
				],
			},
			{ text: "Protégé." },
		]);
		const [read, edit, create] = result.toolCalls;
		expect(read?.rejected).toBe(false);
		expect(edit?.rejected).toBe(true);
		expect(edit?.output).toContain("Protected Lore Entry");
		expect(create?.rejected).toBe(true);
		expect(result.commitId).toBeNull();
		expect((await store.readEntry("w1", "npcs/aldric.md")).body).toContain(
			"dette",
		);
	});

	test("cannot rename or delete Entries", async () => {
		const result = await run([
			{
				calls: [
					call("delete_lore", { path: "places/gue.md" }),
					call("rename_lore", { from: "places/gue.md", to: "places/x.md" }),
				],
			},
			{ text: "Impossible." },
		]);
		expect(result.toolCalls.map((c) => c.rejected)).toEqual([true, true]);
		expect(result.commitId).toBeNull();
		expect((await store.listEntries("w1")).map((e) => e.path)).toContain(
			"places/gue.md",
		);
	});

	test("writes denylist hits with a warning instead of refusing", async () => {
		const result = await run([
			{
				calls: [
					call("create_lore", {
						path: "npcs/oeil.md",
						title: "Le Tyrannoeil",
						summary: "",
						body: "Un beholder garde le pont.",
					}),
				],
			},
			{ text: "ok" },
		]);
		expect(result.toolCalls[0]?.rejected).toBe(false);
		expect(result.commitId).not.toBeNull();
		expect(result.warnings.join(" ")).toContain("beholder");
	});

	test("never writes the Journal directly", async () => {
		const result = await run([
			{
				calls: [
					call("create_lore", {
						path: "journal/places/gue.md",
						title: "Le Gué",
						summary: "",
						body: "x",
					}),
				],
			},
			{ text: "non" },
		]);
		expect(result.toolCalls[0]?.rejected).toBe(true);
		expect(result.commitId).toBeNull();
	});
});

describe("World Overview", () => {
	test("the interview writes the empty Overview, later revisions are only proposed", async () => {
		const first = await run([
			{
				calls: [
					call("write_overview", {
						title: "Eldoria",
						summary: "Un monde de brumes",
						body: "Un monde de brumes, ton sombre.",
					}),
				],
			},
			{ text: "Aperçu écrit." },
		]);
		expect(first.commitId).not.toBeNull();
		expect((await store.readEntry("w1", "overview.md")).body).toContain(
			"brumes",
		);

		const before = await commitCount();
		const second = await run([
			{
				calls: [
					call("write_overview", { title: "x", summary: "", body: "autre" }),
					call("edit_lore", {
						path: "overview.md",
						find: "brumes",
						replace: "mers",
					}),
					call("propose_overview_revision", {
						title: "Eldoria",
						summary: "Un monde de mers",
						body: "Un monde de mers.",
					}),
				],
			},
			{ text: "Proposé." },
		]);
		expect(second.toolCalls.map((c) => c.rejected)).toEqual([
			true,
			true,
			false,
		]);
		expect(second.proposals).toEqual([
			{
				kind: "overview",
				path: "overview.md",
				title: "Eldoria",
				summary: "Un monde de mers",
				body: "Un monde de mers.",
			},
		]);
		expect(second.commitId).toBeNull();
		expect(await commitCount()).toBe(before);
		expect((await store.readEntry("w1", "overview.md")).body).toContain(
			"brumes",
		);
	});
});

describe("seed Journal Entries", () => {
	test("are suggested, never written, and must stay common knowledge", async () => {
		const before = await commitCount();
		const result = await run([
			{
				calls: [
					call("suggest_journal_entry", {
						path: "journal/places/le-gue.md",
						title: "Le Gué",
						summary: "Un village de pêcheurs",
						body: "Un village sur le gué, connu pour ses pêcheurs.",
					}),
					call("suggest_journal_entry", {
						path: "journal/npcs/aldric.md",
						title: "Aldric",
						summary: "Le forgeron",
						body: "On dit qu'Aldric cache une dette envers la guilde des voleurs du port.",
					}),
					call("suggest_journal_entry", {
						path: "npcs/oops.md",
						title: "Pas un Journal",
						summary: "",
						body: "x",
					}),
				],
			},
			{ text: "Voici une suggestion." },
		]);
		expect(result.toolCalls.map((c) => c.rejected)).toEqual([
			false,
			true,
			true,
		]);
		expect(result.toolCalls[1]?.output).toContain(
			"Protected Entry npcs/aldric.md",
		);
		expect(result.proposals.map((p) => p.path)).toEqual([
			"journal/places/le-gue.md",
		]);
		expect(result.commitId).toBeNull();
		expect(await commitCount()).toBe(before);
		await expect(
			store.readEntry("w1", "journal/places/le-gue.md"),
		).rejects.toThrow();
	});

	test("a Journal draft linking to GM-only Lore is rejected", async () => {
		const result = await run([
			{
				calls: [
					call("suggest_journal_entry", {
						path: "journal/places/le-gue.md",
						title: "Le Gué",
						summary: "",
						body: "Voir [le Gué](/places/gue.md).",
					}),
				],
			},
			{ text: "x" },
		]);
		expect(result.toolCalls[0]?.rejected).toBe(true);
		expect(result.proposals).toEqual([]);
	});
});

describe("budget", () => {
	test("stops at 30 tool calls, keeping the work done so far in one commit", async () => {
		const before = await commitCount();
		const turns: ScriptedTurn[] = [
			{
				calls: Array.from({ length: 40 }, (_, i) =>
					call("create_lore", {
						path: `places/lieu-${i}.md`,
						title: `Lieu ${i}`,
						summary: "",
						body: "x",
					}),
				),
			},
		];
		const result = await run(turns);
		expect(result.stoppedBy).toBe("tool-calls");
		expect(result.toolCalls).toHaveLength(30);
		expect(await commitCount()).toBe(before + 1);
		expect(sessions.locks("w1")).toEqual([]);
	});

	test("stops after 3 minutes", async () => {
		let clock = 0;
		const before = await commitCount();
		const model = new ScriptedModel((_request, i) => {
			clock += 100_000;
			return i < 2
				? {
						calls: [
							call("create_lore", {
								path: `places/a${i}.md`,
								title: "A",
								summary: "",
								body: "x",
							}),
						],
					}
				: { text: "never reached" };
		});
		const result = await runScribeTurn(
			{ model, turn: sessions.beginTurn("w1", ada, scribe), now: () => clock },
			{ message: "go", history: [] },
		);
		expect(result.stoppedBy).toBe("time");
		expect(model.calls).toBeLessThanOrEqual(2);
		expect(result.commitId).not.toBeNull();
		expect(await commitCount()).toBe(before + 1);
	});

	test("history is replayed to the model", async () => {
		const model = new ScriptedModel([{ text: "ok" }]);
		await runScribeTurn(
			{ model, turn: sessions.beginTurn("w1", ada, scribe) },
			{ message: "suite", history: [{ user: "avant", reply: "réponse" }] },
		);
		const roles = model.requests[0]?.messages.map((m) => m.role);
		expect(roles?.slice(0, 4)).toEqual(["system", "user", "assistant", "user"]);
	});
});
