import { beforeEach, describe, expect, test } from "bun:test";
import { campaign, campaignPlayer } from "@gardiens/db/schema/campaign";
import { character } from "@gardiens/db/schema/character";
import { campaignState } from "@gardiens/db/schema/round";
import {
	emptyState,
	type PlayRoundInput,
	type ResolvedRound,
} from "@gardiens/gm";
import { recommendedBuild } from "@gardiens/rules";
import { eq } from "drizzle-orm";

import type { Context } from "../context";
import { RoundCoordinator, type RoundRunner } from "../round-coordinator";
import { dbRoundStore } from "../round-store";
import { fakeDb } from "../test-db";
import { appRouter } from "./index";

type Data = Record<string, Record<string, unknown>[]>;

let data: Data;
let db: ReturnType<typeof fakeDb>;
let clock: number;
let calls: PlayRoundInput[];
let behaviour: "ok" | "stuck" | "combat";
let rounds: RoundCoordinator;

/** A Game Master that records what it was asked and persists a Round like the real one. */
const runner: RoundRunner = {
	async playRound(input) {
		calls.push(input);
		const store = dbRoundStore(db);
		const head = await store.nextRound(input.campaignId);
		input.events?.narration?.("Le vent ");
		const base = {
			campaignId: input.campaignId,
			number: head.number,
			actions: input.actions,
			startCommit: "c0",
			usage: { inputTokens: 1, outputTokens: 1 },
			attempts: 1,
		};
		if (behaviour === "stuck") {
			const failed = { ...base, error: "stuck" };
			await store.saveFailed(failed);
			return { resolved: { ok: false, ...failed } };
		}
		const resolved: ResolvedRound = {
			...base,
			state: {
				...emptyState(),
				combat: { active: behaviour === "combat", round: 1 },
			},
			narration: "Le vent se lève.",
			choices: input.party.map((p) => ({
				characterId: p.id,
				choices: ["Je pars.", "Je reste."],
			})),
			rolls: [
				{
					tool: "check",
					actor: "x",
					label: "Perception",
					rolls: [12],
					total: 14,
				},
			],
			toolCalls: [],
			flags: [],
		};
		await store.saveResolved(resolved);
		return { resolved: { ok: true, ...resolved } };
	},
};

const api = (userId: string) =>
	appRouter.createCaller({
		db,
		rounds,
		lore: {},
		sessions: {},
		session: { user: { id: userId, name: userId, email: `${userId}@x.io` } },
	} as unknown as Context);

/** Campaign "c1" playing with Players p1..pN, one validated Character each (ids ch1..chN). */
async function table(players: number, timer = true) {
	data = {};
	db = fakeDb(data);
	clock = 1_000_000;
	calls = [];
	behaviour = "ok";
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
		roundTimer: timer,
		roundTimed: timer,
		roundOpenedAt: new Date(clock),
	});
	for (let i = 1; i <= players; i++) {
		await db
			.insert(campaignPlayer)
			.values({ id: `cp${i}`, campaignId: "c1", userId: `p${i}` });
		await db.insert(character).values({
			id: `ch${i}`,
			campaignId: "c1",
			playerId: `p${i}`,
			name: `Perso ${i}`,
			pronoun: i % 2 ? "elle" : "il",
			build: recommendedBuild("fighter", "soldier", "human"),
			validated: true,
		});
	}
	data.user = Array.from({ length: players }, (_, i) => ({
		id: `p${i + 1}`,
		name: `p${i + 1}`,
	}));
}

const input = { campaignId: "c1" };
const written = (text: string) => ({
	...input,
	action: { kind: "written" as const, text },
});

beforeEach(() => table(2));

describe("ready and un-ready", () => {
	test("others see only ready or thinking, never the Action", async () => {
		await api("p1").round.setAction(written("Je crochète la serrure."));
		await api("p1").round.setReady({ ...input, ready: true });
		const seen = await api("p2").round.state(input);
		expect(seen.party.find((p) => p.characterId === "ch1")?.ready).toBe(true);
		expect(seen.party.find((p) => p.characterId === "ch2")?.ready).toBe(false);
		expect(JSON.stringify(seen)).not.toContain("crochète");
		expect(seen.me?.draft).toBeNull();
		expect((await api("p1").round.state(input)).me?.draft?.text).toBe(
			"Je crochète la serrure.",
		);
	});

	test("any change un-readies the Player", async () => {
		const p1 = api("p1");
		await p1.round.setAction(written("Je fouille."));
		await p1.round.setReady({ ...input, ready: true });
		await p1.round.setAction(written("Je fouille mieux."));
		expect((await p1.round.state(input)).me?.ready).toBe(false);
		await p1.round.setReady({ ...input, ready: true });
		await p1.round.clearAction(input);
		const after = await p1.round.state(input);
		expect(after.me?.ready).toBe(false);
		expect(after.me?.draft).toBeNull();
		await p1.round.setReady({ ...input, ready: true });
		await p1.round.setReady({ ...input, ready: false });
		expect((await p1.round.state(input)).me?.ready).toBe(false);
	});

	test("a Written Action is trimmed and capped at 400 characters", async () => {
		const p1 = api("p1");
		expect(
			await p1.round.setAction(written("x".repeat(401))).catch((e) => e),
		).toMatchObject({ name: "TRPCError" });
		expect(
			await p1.round.setAction(written("   ")).catch((e) => e),
		).toMatchObject({ name: "TRPCError" });
	});

	test("only Players of the Campaign may touch the Table", async () => {
		const err = await api("stranger")
			.round.state(input)
			.catch((e) => e);
		expect(err.code).toBe("NOT_FOUND");
	});
});

describe("closing", () => {
	test("closes at once when every Player is Ready, submitting their Actions", async () => {
		await api("p1").round.setAction(written("Je fouille."));
		await api("p1").round.setReady({ ...input, ready: true });
		await api("p2").round.setReady({ ...input, ready: true });
		await rounds.idle("c1");
		expect(calls).toHaveLength(1);
		expect(calls[0]?.actions).toEqual([
			{ characterId: "ch1", kind: "written", text: "Je fouille." },
			{ characterId: "ch2", kind: "default", text: "Je suis le groupe." },
		]);
		const next = await api("p1").round.state(input);
		expect(next.phase).toBe("open");
		expect(next.roundNumber).toBe(2);
		expect(next.party.every((p) => !p.ready)).toBe(true);
		expect(next.log[0]).toMatchObject({
			number: 1,
			narration: "Le vent se lève.",
			myAction: { kind: "written", text: "Je fouille." },
		});
		expect(next.log[0]?.rolls).toHaveLength(1);
		expect(next.me?.choices).toEqual(["Je pars.", "Je reste."]);
	});

	test("a Choice is picked from those on offer", async () => {
		await api("p1").round.setReady({ ...input, ready: true });
		await api("p2").round.setReady({ ...input, ready: true });
		await rounds.idle("c1");
		const p1 = api("p1");
		const bad = await p1.round
			.setAction({ ...input, action: { kind: "choice", index: 5 } })
			.catch((e) => e);
		expect(bad.code).toBe("BAD_REQUEST");
		await p1.round.setAction({
			...input,
			action: { kind: "choice", index: 1 },
		});
		expect((await p1.round.state(input)).me?.draft).toEqual({
			kind: "choice",
			text: "Je reste.",
		});
	});

	test("submits the selected or typed Action when the Timer expires", async () => {
		await api("p1").round.setAction(written("Je fouille."));
		clock += 119_000;
		expect((await api("p2").round.state(input)).phase).toBe("open");
		clock += 2_000;
		expect((await api("p2").round.state(input)).phase).toBe("resolving");
		await rounds.idle("c1");
		expect(calls[0]?.actions.map((a) => a.kind)).toEqual([
			"written",
			"default",
		]);
	});

	test("cuts the Timer to 30 s once one Player is left", async () => {
		await api("p1").round.setReady({ ...input, ready: true });
		clock += 29_000;
		expect((await api("p2").round.state(input)).phase).toBe("open");
		clock += 2_000;
		await api("p2").round.state(input);
		await rounds.idle("c1");
		expect(calls).toHaveLength(1);
	});

	test("the Default Action is Dodge when the Party is in combat", async () => {
		behaviour = "combat";
		await api("p1").round.setReady({ ...input, ready: true });
		await api("p2").round.setReady({ ...input, ready: true });
		await rounds.idle("c1");
		await api("p1").round.setReady({ ...input, ready: true });
		await api("p2").round.setReady({ ...input, ready: true });
		await rounds.idle("c1");
		expect(calls[1]?.actions.every((a) => a.kind === "default")).toBe(true);
		expect(calls[1]?.actions[0]?.text).toContain("Esquive");
		expect((await api("p1").round.state(input)).timer.combat).toBe(true);
	});

	test("does not close while the Campaign is paused", async () => {
		await db
			.update(campaign)
			.set({ status: "paused" })
			.where(eq(campaign.id, "c1"));
		await expect(
			api("p1").round.setReady({ ...input, ready: true }),
		).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
		expect(calls).toHaveLength(0);
	});
});

describe("Round Timer off", () => {
	beforeEach(() => table(3, false));

	test("never closes on time; any Player may close once all others are Ready", async () => {
		const [p1, p2, p3] = [api("p1"), api("p2"), api("p3")];
		await p1.round.setReady({ ...input, ready: true });
		clock += 3_600_000;
		expect((await p3.round.state(input)).phase).toBe("open");
		expect((await p3.round.state(input)).canClose).toBe(false);
		expect(await p1.round.close(input).catch((e) => e)).toMatchObject({
			code: "PRECONDITION_FAILED",
		});
		await p2.round.setReady({ ...input, ready: true });
		expect((await p3.round.state(input)).canClose).toBe(true);
		await p1.round.close(input);
		await rounds.idle("c1");
		expect(calls).toHaveLength(1);
		expect(calls[0]?.actions.find((a) => a.characterId === "ch3")?.kind).toBe(
			"default",
		);
	});

	test("the Timer setting applies from the next Round", async () => {
		await db
			.update(campaign)
			.set({ roundTimer: true })
			.where(eq(campaign.id, "c1"));
		expect((await api("p1").round.state(input)).timer.on).toBe(false);
	});
});

describe("a stuck Game Master", () => {
	test("keeps the Actions, refuses new ones and lets any Player retry without limit", async () => {
		behaviour = "stuck";
		await api("p1").round.setAction(written("Je fouille."));
		await api("p1").round.setReady({ ...input, ready: true });
		await api("p2").round.setReady({ ...input, ready: true });
		await rounds.idle("c1");
		expect((await api("p2").round.state(input)).phase).toBe("stuck");
		expect(
			await api("p1")
				.round.setReady({ ...input, ready: false })
				.catch((e) => e),
		).toMatchObject({ code: "PRECONDITION_FAILED" });

		await api("p2").round.retry(input);
		await rounds.idle("c1");
		await api("p1").round.retry(input);
		await rounds.idle("c1");
		expect(calls).toHaveLength(3);
		expect(calls[2]?.actions).toEqual(calls[0]?.actions);
		expect((await api("p1").round.state(input)).phase).toBe("stuck");

		behaviour = "ok";
		await api("p2").round.retry(input);
		await rounds.idle("c1");
		const done = await api("p1").round.state(input);
		expect(done.phase).toBe("open");
		expect(done.roundNumber).toBe(2);
		expect(
			await api("p1")
				.round.retry(input)
				.catch((e) => e),
		).toMatchObject({
			code: "PRECONDITION_FAILED",
		});
	});

	test("a Game Master that throws sticks the Round too", async () => {
		const original = runner.playRound;
		runner.playRound = async () => {
			throw new Error("no provider key");
		};
		rounds = new RoundCoordinator({
			db,
			runner,
			now: () => clock,
			onError: () => {},
		});
		await api("p1").round.setReady({ ...input, ready: true });
		await api("p2").round.setReady({ ...input, ready: true });
		await rounds.idle("c1");
		runner.playRound = original;
		expect((await api("p1").round.state(input)).phase).toBe("stuck");
		expect(data.round?.[0]?.error).toBe("no provider key");
	});
});

describe("streaming", () => {
	test("exposes the Narration streamed so far while resolving", async () => {
		let release: () => void = () => {};
		const gate = new Promise<void>((r) => {
			release = r;
		});
		const slow: RoundRunner = {
			async playRound(i) {
				i.events?.narration?.("Il était ");
				await gate;
				return runner.playRound(i);
			},
		};
		rounds = new RoundCoordinator({ db, runner: slow, now: () => clock });
		await api("p1").round.setReady({ ...input, ready: true });
		await api("p2").round.setReady({ ...input, ready: true });
		const during = await api("p1").round.state(input);
		expect(during.phase).toBe("resolving");
		expect(during.streaming).toContain("Il était");
		release();
		await rounds.idle("c1");
		expect((await api("p1").round.state(input)).streaming).toBeNull();
	});
});

describe("death on the Party cards", () => {
	/** Game state where ch1 has the given life fields at 0 hit points and ch2 is up. */
	async function downed(ch1: Record<string, unknown>) {
		const live = (id: string, hp: number, extra = {}) => ({
			id,
			hp,
			maxHp: 12,
			conditions: hp ? [] : ["unconscious"],
			...extra,
		});
		await db.insert(campaignState).values({
			campaignId: "c1",
			state: {
				...emptyState(),
				characters: [live("ch1", 0, ch1), live("ch2", 7)],
			},
		});
	}

	test("each card says whether the Character is up, dying, stable or dead", async () => {
		const life = async () =>
			(await api("p2").round.state(input)).party.map((p) => [
				p.characterId,
				p.life,
				p.deathSaves,
			]);
		expect(await life()).toEqual([
			["ch1", "up", null],
			["ch2", "up", null],
		]);
		await downed({ deathSaves: { successes: 1, failures: 2 } });
		expect(await life()).toEqual([
			["ch1", "dying", { successes: 1, failures: 2 }],
			["ch2", "up", null],
		]);
		await db.delete(campaignState).where(eq(campaignState.campaignId, "c1"));
		await downed({ stable: true });
		expect((await life())[0]).toEqual(["ch1", "stable", null]);
		await db.delete(campaignState).where(eq(campaignState.campaignId, "c1"));
		await downed({ dead: true });
		expect((await life())[0]).toEqual(["ch1", "dead", null]);
	});

	test("a dead Character has no seat: no Actions, and the Round closes without them", async () => {
		await downed({ dead: true });
		await expect(
			api("p1").round.setAction(written("Je me relève.")),
		).rejects.toThrow("dead");
		await expect(
			api("p1").round.setReady({ ...input, ready: true }),
		).rejects.toThrow("dead");
		await api("p2").round.setReady({ ...input, ready: true });
		await rounds.idle("c1");
		expect(calls).toHaveLength(1);
		expect(calls[0]?.actions.map((a) => a.characterId)).toEqual(["ch2"]);
	});
});
