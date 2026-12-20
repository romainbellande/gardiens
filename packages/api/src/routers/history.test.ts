import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { campaign, campaignPlayer } from "@gardiens/db/schema/campaign";
import { character } from "@gardiens/db/schema/character";
import {
	BudgetExhaustedError,
	type ChronicleResult,
	emptyState,
	type PlayRoundInput,
	type RerunChronicleInput,
	type ResolvedRound,
} from "@gardiens/gm";
import { LoreSessions, LoreStore } from "@gardiens/lore";
import { recommendedBuild } from "@gardiens/rules";

import type { Context } from "../context";
import { RoundCoordinator, type RoundRunner } from "../round-coordinator";
import { dbRoundStore } from "../round-store";
import { fakeDb } from "../test-db";
import { appRouter } from "./index";

type Data = Record<string, Record<string, unknown>[]>;
type Behaviour = "ok" | "stuck" | "budget" | "chronicle-fails" | "srd";

let data: Data;
let db: ReturnType<typeof fakeDb>;
let clock: number;
let calls: PlayRoundInput[];
let reruns: RerunChronicleInput[];
let behaviour: Behaviour;
let rerunWorks: boolean;
let rounds: RoundCoordinator;
let root: string;
let campaignLore: LoreStore;

const chronicle = (
	r: { campaignId: string; number: number },
	status: "done" | "failed",
): ChronicleResult => ({
	campaignId: r.campaignId,
	number: r.number,
	status,
	loreCommit: "c0",
	toolCalls:
		status === "failed"
			? [
					{
						phase: "chronicle",
						name: "write_lore",
						input: '{"path":"npcs/aldric.md"}',
						output: "provider down",
						rejected: true,
					},
				]
			: [],
	usage:
		status === "failed"
			? { inputTokens: 7, outputTokens: 3 }
			: { inputTokens: 2, outputTokens: 2 },
	attempts: status === "done" ? 1 : 2,
	error: status === "failed" ? "provider down" : undefined,
});

/** A Game Master that persists Rounds like the real one, failing on demand. */
const runner: RoundRunner = {
	async playRound(input) {
		calls.push(input);
		const store = dbRoundStore(db);
		const head = await store.nextRound(input.campaignId);
		const base = {
			campaignId: input.campaignId,
			number: head.number,
			actions: input.actions,
			startCommit: "c0",
			usage: { inputTokens: 1, outputTokens: 1 },
			attempts: 1,
		};
		if (behaviour === "stuck" || behaviour === "budget") {
			const failed = {
				...base,
				attempts: 3,
				error: behaviour === "budget" ? "Budget atteint." : "no Choices",
				phase: "narrate" as const,
				budgetExhausted: behaviour === "budget",
				lastRejected: {
					phase: "narrate" as const,
					name: "close_narration",
					input: "{}",
					output: "Choices missing for ch2",
					rejected: true,
				},
			};
			await store.saveFailed(failed);
			return { resolved: { ok: false, ...failed } };
		}
		const resolved: ResolvedRound = {
			...base,
			state: { ...emptyState(), milestones: head.number },
			narration:
				behaviour === "srd"
					? "Un tyrannoeil flotte au-dessus de vous."
					: "Le vent se lève.",
			choices: input.party.map((p) => ({
				characterId: p.id,
				choices: ["Je pars.", "Je reste."],
			})),
			rolls: [
				{
					tool: "request_check",
					actor: "ch1",
					label: "perception",
					rolls: [12],
					total: 14,
				},
			],
			toolCalls: [
				{
					phase: "resolve",
					name: "request_check",
					input: '{"characterId":"ch1"}',
					output: '{"total":14}',
					rejected: false,
				},
				{
					phase: "resolve",
					name: "read_lore",
					input: '{"path":"overview.md"}',
					output: "…",
					rejected: false,
				},
				{
					phase: "resolve",
					name: "request_check",
					input: '{"characterId":"ghost"}',
					output: "Unknown target",
					rejected: true,
				},
			],
			flags:
				behaviour === "srd"
					? [{ term: "tyrannoeil", excerpt: "Un tyrannoeil flotte" }]
					: [],
		};
		await store.saveResolved(resolved);
		await store.saveChronicle(
			chronicle(base, behaviour === "chronicle-fails" ? "failed" : "done"),
		);
		return { resolved: { ok: true, ...resolved } };
	},
	async rerunChronicle(input) {
		reruns.push(input);
		const result = chronicle(
			{ campaignId: input.campaignId, number: input.round.number },
			rerunWorks ? "done" : "failed",
		);
		await dbRoundStore(db).saveChronicle(result);
		return result;
	},
};

const ctxFor = (userId: string) =>
	({
		db,
		rounds,
		lore: {},
		sessions: {},
		campaignLore,
		campaignSessions: new LoreSessions(campaignLore),
		session: { user: { id: userId, name: userId, email: `${userId}@x.io` } },
	}) as unknown as Context;
const api = (userId: string) => appRouter.createCaller(ctxFor(userId));

const input = { campaignId: "c1" };

/** Campaign "c1" of World "w1" (Author "author"), played by p1 and p2. */
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "api-history-"));
	campaignLore = new LoreStore(root, { scope: "campaign" });
	data = {
		world: [{ id: "w1", name: "Eldoria" }],
		worldAuthor: [{ worldId: "w1", userId: "author" }],
		user: [{ id: "p1" }, { id: "p2" }, { id: "author" }],
	};
	db = fakeDb(data);
	clock = 1_000_000;
	calls = [];
	reruns = [];
	behaviour = "ok";
	rerunWorks = true;
	rounds = new RoundCoordinator({
		db,
		runner,
		now: () => clock,
		onError: (e) => {
			throw e;
		},
	});
	await db.insert(campaign).values({
		id: "c1",
		worldId: "w1",
		hostId: "p1",
		name: "Les Gardiens",
		status: "playing",
		roundOpenedAt: new Date(clock),
	});
	for (const i of [1, 2]) {
		await db
			.insert(campaignPlayer)
			.values({ id: `cp${i}`, campaignId: "c1", userId: `p${i}` });
		await db.insert(character).values({
			id: `ch${i}`,
			campaignId: "c1",
			playerId: `p${i}`,
			name: `Perso ${i}`,
			pronoun: "elle",
			build: recommendedBuild("fighter", "soldier", "human"),
			validated: true,
		});
	}
});
afterEach(() => rm(root, { recursive: true, force: true }));

/** Both Players confirm: p1 with a Written Action, p2 with nothing (Default Action). */
async function playRound() {
	await api("p1").round.setAction({
		...input,
		action: { kind: "written", text: "Je fouille." },
	});
	await api("p1").round.setReady({ ...input, ready: true });
	await api("p2").round.setReady({ ...input, ready: true });
	await rounds.idle("c1");
}

const waiting = async () =>
	(await api("author").promotion.waiting(input)).items.map((i) => i.type);

describe("the Round record", () => {
	test("shows Actions, Narration, Choices, rolls, state changes, tool log and tokens", async () => {
		await playRound();
		const r = await api("author").history.record({ ...input, number: 1 });
		expect(r.closedBy).toBe("all-ready");
		expect(r.actions).toEqual([
			{
				characterId: "ch1",
				characterName: "Perso 1",
				kind: "written",
				text: "Je fouille.",
			},
			{
				characterId: "ch2",
				characterName: "Perso 2",
				kind: "default",
				text: "Je suis le groupe.",
			},
		]);
		expect(r.narration).toBe("Le vent se lève.");
		expect(r.choices[0]).toMatchObject({
			characterName: "Perso 1",
			choices: ["Je pars.", "Je reste."],
		});
		expect(r.rolls).toHaveLength(1);
		expect(r.stateChanges.map((c) => c.name)).toEqual(["request_check"]);
		expect(r.toolCalls).toHaveLength(3);
		expect(r.usage.round).toEqual({ inputTokens: 1, outputTokens: 1 });
		expect(r.usage.chronicle).toEqual({ inputTokens: 2, outputTokens: 2 });
		expect(r.lore.commit).toBeNull();
	});

	test("a Round the Round Timer closed with Default Actions reads differently", async () => {
		clock += 121_000;
		await api("p1").round.state(input);
		await rounds.idle("c1");
		const [r] = await api("author").history.list(input);
		expect(r).toMatchObject({
			number: 1,
			closedBy: "timer",
			defaultActions: 2,
			actions: 2,
		});
	});

	test("only the World's Authors read it, and nothing edits it", async () => {
		await playRound();
		const err = await api("p1")
			.history.record({ ...input, number: 1 })
			.catch((e) => e);
		expect(err.code).toBe("NOT_FOUND");
		const procedures = Object.keys(appRouter._def.procedures).filter((p) =>
			p.startsWith("history."),
		);
		expect(procedures.sort()).toEqual([
			"history.acknowledge",
			"history.dismissChronicle",
			"history.list",
			"history.record",
			"history.reopen",
			"history.rerunChronicle",
			"history.retry",
			"history.revert",
		]);
	});
});

describe("a stuck Round", () => {
	test("is an Author's item with a diagnosis; a successful retry clears it and keeps the summary", async () => {
		behaviour = "stuck";
		await playRound();
		const { items } = await api("author").promotion.waiting(input);
		expect(items).toEqual([
			{
				id: "round-1-stuck",
				type: "stuck-round",
				round: 1,
				diagnosis: {
					phase: "narrate",
					attempts: 3,
					error: "no Choices",
					lastRejected: {
						name: "close_narration",
						input: "{}",
						output: "Choices missing for ch2",
					},
					budgetExhausted: false,
				},
			},
		]);
		await api("author").history.retry(input);
		await rounds.idle("c1");
		expect(
			(await api("author").history.record({ ...input, number: 1 })).diagnosis
				?.attempts,
		).toBe(6);

		behaviour = "ok";
		await api("author").history.retry(input);
		await rounds.idle("c1");
		expect(await waiting()).toEqual([]);
		const r = await api("author").history.record({ ...input, number: 1 });
		expect(r.status).toBe("narrated");
		expect(r.flags.stuck).toBe(false);
		expect(r.usage.failures).toHaveLength(2);
		expect((await api("p1").round.state(input)).roundNumber).toBe(2);
	});

	test("a Round stopped by a daily token budget is not flagged for an Author", async () => {
		behaviour = "budget";
		await playRound();
		expect((await api("p1").round.state(input)).phase).toBe("stuck");
		expect(await waiting()).toEqual([]);
		const [r] = await api("author").history.list(input);
		expect(r?.flags).toMatchObject({ stuck: false, budgetExhausted: true });
	});

	test("a Game Master refused by the budget before it starts is not flagged either", async () => {
		rounds = new RoundCoordinator({
			db,
			runner: {
				playRound: async () => {
					throw new BudgetExhaustedError("global", new Date(0));
				},
			},
			now: () => clock,
			onError: () => {},
		});
		await playRound();
		expect((await api("p1").round.state(input)).phase).toBe("stuck");
		expect(await waiting()).toEqual([]);
	});

	test("reopening puts the Actions back as drafts, restarts the Timer and keeps the number", async () => {
		behaviour = "stuck";
		await playRound();
		clock += 5_000;
		await api("author").history.reopen(input);
		expect(await waiting()).toEqual([]);
		const p1 = await api("p1").round.state(input);
		expect(p1.phase).toBe("open");
		expect(p1.roundNumber).toBe(1);
		expect(p1.me?.ready).toBe(false);
		expect(p1.me?.draft).toEqual({ kind: "written", text: "Je fouille." });
		expect(p1.timer.deadline).toBe(clock + 120_000);
		expect((await api("p2").round.state(input)).me?.draft).toBeNull();

		behaviour = "ok";
		await api("p1").round.setReady({ ...input, ready: true });
		await api("p2").round.setReady({ ...input, ready: true });
		await rounds.idle("c1");
		const r = await api("author").history.record({ ...input, number: 1 });
		expect(r.status).toBe("narrated");
		expect(r.usage.failures).toHaveLength(1);
	});

	test("retry and reopen are refused when nothing is stuck", async () => {
		const retry = await api("author")
			.history.retry(input)
			.catch((e) => e);
		expect(retry.code).toBe("PRECONDITION_FAILED");
		const reopen = await api("author")
			.history.reopen(input)
			.catch((e) => e);
		expect(reopen.code).toBe("PRECONDITION_FAILED");
	});
});

describe("a failed Chronicle", () => {
	beforeEach(async () => {
		behaviour = "chronicle-fails";
		await playRound();
		behaviour = "ok";
	});

	test("holds the next Resolve until an Author picks an exit", async () => {
		expect(await waiting()).toEqual(["chronicle-failed"]);
		await playRound();
		expect(calls).toHaveLength(1);
		const state = await api("p1").round.state(input);
		expect(state.phase).toBe("open");
		expect(state.awaitingAuthor).toBe(true);
	});

	test("dismissed as-is: no Lore changes for the Round, and play goes on", async () => {
		await playRound();
		await api("author").history.dismissChronicle({
			...input,
			number: 1,
			exit: "as-is",
		});
		await rounds.idle("c1");
		expect(calls).toHaveLength(2);
		expect(await waiting()).toEqual([]);
		const r = await api("author").history.record({ ...input, number: 1 });
		expect(r.chronicle).toMatchObject({ status: "dismissed", exit: "as-is" });
	});

	test("dismissed after a hand fix records that exit", async () => {
		await api("author").history.dismissChronicle({
			...input,
			number: 1,
			exit: "hand-fixed",
		});
		const r = await api("author").history.record({ ...input, number: 1 });
		expect(r.chronicle.exit).toBe("hand-fixed");
		expect((await api("p1").round.state(input)).awaitingAuthor).toBe(false);
	});

	test("a re-run that works clears the flag and lets the next Resolve start", async () => {
		await playRound();
		await api("author").history.rerunChronicle({ ...input, number: 1 });
		await rounds.idle("c1");
		await rounds.idle("c1");
		expect(reruns[0]?.round).toMatchObject({
			number: 1,
			narration: "Le vent se lève.",
		});
		expect(await waiting()).toEqual([]);
		expect(calls).toHaveLength(2);
	});

	test("a re-run keeps the failed Chronicle's error, tokens and tool log on the record", async () => {
		await api("author").history.rerunChronicle({ ...input, number: 1 });
		await rounds.idle("c1");
		const r = await api("author").history.record({ ...input, number: 1 });
		expect(r.chronicle.status).toBe("done");
		expect(r.usage.chronicle).toEqual({ inputTokens: 2, outputTokens: 2 });
		expect(r.usage.chronicleFailures).toEqual([
			{
				at: expect.any(String),
				error: "provider down",
				attempts: 2,
				usage: { inputTokens: 7, outputTokens: 3 },
			},
		]);
		expect(r.toolCalls.filter((c) => c.phase === "chronicle")).toEqual([
			expect.objectContaining({ name: "write_lore", rejected: true }),
		]);
	});

	test("a re-run that fails again keeps the flag and the hold", async () => {
		rerunWorks = false;
		await api("author").history.rerunChronicle({ ...input, number: 1 });
		await rounds.idle("c1");
		expect(await waiting()).toEqual(["chronicle-failed"]);
		expect((await api("p1").round.state(input)).awaitingAuthor).toBe(true);
		const r = await api("author").history.record({ ...input, number: 1 });
		expect(r.usage.chronicle).toBeNull();
		expect(r.usage.chronicleFailures).toHaveLength(2);
	});

	test("only a failed Chronicle has exits", async () => {
		await api("author").history.dismissChronicle({
			...input,
			number: 1,
			exit: "as-is",
		});
		for (const call of [
			api("author").history.rerunChronicle({ ...input, number: 1 }),
			api("author").history.dismissChronicle({
				...input,
				number: 1,
				exit: "as-is",
			}),
		])
			expect((await call.catch((e) => e)).code).toBe("PRECONDITION_FAILED");
	});
});

describe("a Narration flagged by the SRD denylist", () => {
	test("is acknowledged, never amended, and never blocks play", async () => {
		behaviour = "srd";
		await playRound();
		expect(await waiting()).toEqual(["srd-flag"]);
		behaviour = "ok";
		await playRound();
		expect(calls).toHaveLength(2); // play went on regardless

		const before = await api("author").history.record({ ...input, number: 1 });
		await api("author").history.acknowledge({ ...input, number: 1 });
		expect(await waiting()).toEqual([]);
		const after = await api("author").history.record({ ...input, number: 1 });
		expect(after.narration).toBe(before.narration);
		expect(after.flags.srd?.hits).toEqual(before.flags.srd?.hits ?? []);
		expect(after.flags.srd?.acknowledged).toBe(true);
	});

	test("a Narration without a flag has nothing to acknowledge", async () => {
		await playRound();
		const err = await api("author")
			.history.acknowledge({ ...input, number: 1 })
			.catch((e) => e);
		expect(err.code).toBe("PRECONDITION_FAILED");
	});
});

describe("reverting a Round", () => {
	const PATH = "npcs/aldric.md";
	const fm = { title: "Aldric", summary: "Forgeron" };
	const gm = { name: "Game Master", email: "gm@x.io" };
	const body = (over: Record<number, string> = {}) =>
		Array.from({ length: 10 }, (_, i) => over[i] ?? `ligne ${i}`).join(
			"\n\n\n\n",
		);
	const write = (b: string) =>
		campaignLore.writeEntry("c1", PATH, { frontmatter: fm, body: b }, gm);

	/** Round 1's Chronicle changed lines 1 and 8 of an NPC in one commit. */
	async function roundWithLore() {
		await new LoreStore(root).createWorld("w1", "Eldoria", gm);
		await campaignLore.cloneWorld("w1", "c1");
		await write(body());
		await playRound();
		const { commitId } = await write(body({ 1: "UN", 8: "HUIT" }));
		data.round?.[0] &&
			Object.assign(data.round[0], { chronicleCommit: commitId });
		return commitId;
	}

	test("a new Lore-only commit: clean hunks revert, built-on hunks stay and are listed", async () => {
		await roundWithLore();
		await write(body({ 1: "UN", 8: "HUIT, puis la forge" }));
		const stateBefore = structuredClone(data.campaignState);
		const roundBefore = structuredClone(data.round);

		const record = await api("author").history.record({ ...input, number: 1 });
		expect(record.lore.diff).toContain("+UN");

		const result = await api("author").history.revert({ ...input, number: 1 });
		expect(result.commitId).toMatch(/^[0-9a-f]{40}$/);
		expect(result.gameStateChanged).toBe(false);
		expect(result.reverted).toEqual([PATH]);
		expect(result.kept).toHaveLength(1);
		expect(result.kept[0]?.lines.join("")).toContain("HUIT, puis la forge");
		const now = (await campaignLore.readEntry("c1", PATH)).body.trim();
		expect(now).toBe(body({ 8: "HUIT, puis la forge" }));
		expect(data.campaignState).toEqual(stateBefore as never);
		expect(data.round).toEqual(roundBefore as never);
	});

	test("a Round that changed no Lore has nothing to revert", async () => {
		await playRound();
		const err = await api("author")
			.history.revert({ ...input, number: 1 })
			.catch((e) => e);
		expect(err.code).toBe("PRECONDITION_FAILED");
	});

	test("is refused on an ended Campaign", async () => {
		await roundWithLore();
		Object.assign(data.campaign?.[0] ?? {}, { status: "ended" });
		const err = await api("author")
			.history.revert({ ...input, number: 1 })
			.catch((e) => e);
		expect(err.code).toBe("PRECONDITION_FAILED");
	});
});
