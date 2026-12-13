import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ScriptedModel, type ScriptedTurn } from "@gardiens/gm/testing";
import { LoreSessions, LoreStore } from "@gardiens/lore";

import type { Context } from "../context";
import { fakeDb } from "../test-db";
import { appRouter } from "./index";

let root: string;
let data: Record<string, Record<string, unknown>[]>;
let lore: LoreStore;
let sessions: LoreSessions;

const caller = (userId: string, scribe: Context["scribe"]) =>
	appRouter.createCaller({
		db: fakeDb(data),
		lore,
		sessions,
		scribe,
		session: {
			user: { id: userId, name: `User ${userId}`, email: `${userId}@x.io` },
		},
	} as unknown as Context);

const scripted = (script: ScriptedTurn[], extra = {}) => ({
	model: new ScriptedModel(script),
	...extra,
});
const call = (name: string, args: unknown) => ({ name, args });
const create = (path: string, body = "x") =>
	call("create_lore", { path, title: path, summary: "", body });

const commitCount = async (worldId: string) => {
	const proc = Bun.spawn(["git", "rev-list", "--count", "HEAD"], {
		cwd: join(root, worldId),
		stdout: "pipe",
		env: { PATH: process.env.PATH ?? "" },
	});
	return Number((await new Response(proc.stdout).text()).trim());
};

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "api-scribe-"));
	data = {};
	lore = new LoreStore(root);
	sessions = new LoreSessions(lore);
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("scribe router", () => {
	test("a turn is exactly one commit with a summary, and Undo reverts only it", async () => {
		const a = caller(
			"u1",
			scripted([
				{ calls: [create("places/forge.md"), create("npcs/aldric.md")] },
				{ text: "Deux entrées créées." },
			]),
		);
		const w = await a.world.create({ name: "Eldoria" });
		const before = await commitCount(w.id);
		const turn = await a.scribe.send({
			worldId: w.id,
			message: "Crée deux entrées",
		});
		expect(await commitCount(w.id)).toBe(before + 1);
		expect(turn.reply).toBe("Deux entrées créées.");
		expect(turn.summary).toHaveLength(2);
		expect(turn.commitId).toMatch(/^[0-9a-f]{40}$/);

		await a.world.writeEntry({
			worldId: w.id,
			path: "items/epee.md",
			frontmatter: { title: "Épée", summary: "" },
			body: "later",
		});
		await a.scribe.undo({ worldId: w.id, turnId: turn.id });
		const paths = (await a.world.entries({ worldId: w.id })).map((e) => e.path);
		expect(paths).toEqual(["items/epee.md", "overview.md"]);
		const thread = await a.scribe.thread({ worldId: w.id });
		expect(thread.turns[0]?.undone).toBe(true);
		await expect(
			a.scribe.undo({ worldId: w.id, turnId: turn.id }),
		).rejects.toThrow("already undone");
	});

	test("the thread persists and is private to its Author", async () => {
		const model = new ScriptedModel([{ text: "un" }, { text: "deux" }]);
		const a = caller("u1", { model });
		const w = await a.world.create({ name: "Eldoria" });
		await a.scribe.send({ worldId: w.id, message: "premier" });
		await a.scribe.send({ worldId: w.id, message: "second" });
		// a fresh caller (another session) sees the same thread, and the model saw the history
		const again = await caller("u1", undefined).scribe.thread({
			worldId: w.id,
		});
		expect(again.turns.map((t) => t.userMessage)).toEqual([
			"premier",
			"second",
		]);
		expect(again.enabled).toBe(false);
		expect(model.requests[1]?.messages.map((m) => m.role).slice(0, 4)).toEqual([
			"system",
			"user",
			"assistant",
			"user",
		]);
		expect(data.scribeThread).toHaveLength(1);

		// a second Author of the same World has their own, empty thread; a stranger has none
		const b = caller("u2", { model: new ScriptedModel([{ text: "x" }]) });
		await a.world
			.addAuthor({ worldId: w.id, email: "u2@x.io" })
			.catch(() => {});
		data.worldAuthor?.push({ worldId: w.id, userId: "u2" });
		expect((await b.scribe.thread({ worldId: w.id })).turns).toEqual([]);
		await expect(
			caller("u3", undefined).scribe.thread({ worldId: w.id }),
		).rejects.toThrow("World not found");
		const first = data.scribeTurn?.[0]?.id as string;
		await expect(
			b.scribe.undo({ worldId: w.id, turnId: first }),
		).rejects.toThrow("Turn not found");
	});

	test("is refused when no Scribe model is configured", async () => {
		const a = caller("u1", undefined);
		const w = await a.world.create({ name: "Eldoria" });
		await expect(
			a.scribe.send({ worldId: w.id, message: "salut" }),
		).rejects.toThrow("not configured");
	});

	test("a turn stops at the tool-call budget and says so", async () => {
		const a = caller("u1", {
			model: new ScriptedModel([
				{
					calls: Array.from({ length: 12 }, (_, i) =>
						create(`places/l${i}.md`),
					),
				},
			]),
			maxToolCalls: 5,
		});
		const w = await a.world.create({ name: "Eldoria" });
		const before = await commitCount(w.id);
		const turn = await a.scribe.send({ worldId: w.id, message: "beaucoup" });
		expect(turn.stoppedBy).toBe("tool-calls");
		expect(turn.summary).toHaveLength(5);
		expect(await commitCount(w.id)).toBe(before + 1);
	});

	test("denylist hits warn the Author without blocking the write", async () => {
		const a = caller(
			"u1",
			scripted([
				{ calls: [create("npcs/oeil.md", "Un beholder garde le pont.")] },
				{ text: "ok" },
			]),
		);
		const w = await a.world.create({ name: "Eldoria" });
		const turn = await a.scribe.send({ worldId: w.id, message: "monstre" });
		expect(turn.commitId).not.toBeNull();
		expect(turn.warnings.join(" ")).toContain("beholder");
	});

	test("Overview revisions and Journal seeds are written only on the Author's yes", async () => {
		const a = caller(
			"u1",
			scripted([
				{
					calls: [
						call("write_overview", {
							title: "Eldoria",
							summary: "Brumes",
							body: "Un monde de brumes.",
						}),
					],
				},
				{ text: "Aperçu écrit." },
				{
					calls: [
						call("propose_overview_revision", {
							title: "Eldoria",
							summary: "Mers",
							body: "Un monde de mers.",
						}),
						call("suggest_journal_entry", {
							path: "journal/places/le-gue.md",
							title: "Le Gué",
							summary: "Village",
							body: "Un village de pêcheurs.",
						}),
					],
				},
				{ text: "Voici mes propositions." },
			]),
		);
		const w = await a.world.create({ name: "Eldoria" });
		await a.scribe.send({ worldId: w.id, message: "interview" });
		expect(
			(await a.world.entry({ worldId: w.id, path: "overview.md" })).body,
		).toBe("Un monde de brumes.");

		const before = await commitCount(w.id);
		await a.scribe.send({ worldId: w.id, message: "révise" });
		expect(await commitCount(w.id)).toBe(before);
		expect(
			(await a.world.entry({ worldId: w.id, path: "overview.md" })).body,
		).toBe("Un monde de brumes.");
		const { proposals } = await a.scribe.thread({ worldId: w.id });
		expect(proposals.map((p) => p.kind)).toEqual(["overview", "journal"]);

		const overview = proposals[0];
		const journal = proposals[1];
		await a.scribe.applyProposal({
			worldId: w.id,
			proposalId: overview?.id as string,
		});
		expect(
			(await a.world.entry({ worldId: w.id, path: "overview.md" })).body,
		).toBe("Un monde de mers.");
		await a.scribe.dismissProposal({
			worldId: w.id,
			proposalId: journal?.id as string,
		});
		await expect(
			a.world.entry({ worldId: w.id, path: "journal/places/le-gue.md" }),
		).rejects.toThrow();
		expect((await a.scribe.thread({ worldId: w.id })).proposals).toEqual([]);
		await expect(
			a.scribe.applyProposal({
				worldId: w.id,
				proposalId: overview?.id as string,
			}),
		).rejects.toThrow("already applied");
	});

	test("an accepted Journal seed is written as an Entry", async () => {
		const a = caller(
			"u1",
			scripted([
				{
					calls: [
						call("suggest_journal_entry", {
							path: "journal/places/le-gue.md",
							title: "Le Gué",
							summary: "Village",
							body: "Un village de pêcheurs.",
						}),
					],
				},
				{ text: "ok" },
			]),
		);
		const w = await a.world.create({ name: "Eldoria" });
		await a.scribe.send({ worldId: w.id, message: "graine" });
		const [p] = (await a.scribe.thread({ worldId: w.id })).proposals;
		await a.scribe.applyProposal({
			worldId: w.id,
			proposalId: p?.id as string,
		});
		expect(
			(await a.world.entry({ worldId: w.id, path: "journal/places/le-gue.md" }))
				.body,
		).toBe("Un village de pêcheurs.");
	});
});
