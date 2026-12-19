import { describe, expect, test } from "bun:test";
import { emptyState, type FailedRound, type ResolvedRound } from "@gardiens/gm";

import { dbRoundStore } from "./round-store";
import { fakeDb } from "./test-db";

const resolved = (number: number): ResolvedRound => ({
	campaignId: "c1",
	number,
	state: { ...emptyState(), milestones: number },
	actions: [{ characterId: "a", kind: "choice", text: "Je pars." }],
	narration: `Narration ${number}`,
	choices: [],
	rolls: [],
	toolCalls: [],
	flags: [],
	startCommit: `start-${number}`,
	usage: { inputTokens: 10, outputTokens: 5 },
	attempts: 1,
});

const failed: FailedRound = {
	campaignId: "c1",
	number: 2,
	actions: [],
	startCommit: "start-2",
	error: "boom",
	attempts: 3,
	usage: { inputTokens: 30, outputTokens: 15 },
};

describe("dbRoundStore", () => {
	test("saves state and the Round record together, and reloads them", async () => {
		const data = {};
		const store = dbRoundStore(fakeDb(data));
		expect(await store.loadState("c1")).toBeUndefined();
		expect((await store.nextRound("c1")).number).toBe(1);
		await store.saveResolved(resolved(1));
		expect((await store.loadState("c1"))?.milestones).toBe(1);
		await store.saveResolved(resolved(2));
		expect((await store.loadState("c1"))?.milestones).toBe(2);
		expect(Object.keys(data)).toEqual(["campaignState", "round"]);
	});

	test("Chronicle stores the Lore commit and token usage on the Round", async () => {
		const data = {} as Record<string, Record<string, unknown>[]>;
		const store = dbRoundStore(fakeDb(data));
		await store.saveResolved(resolved(1));
		expect(data.round?.[0]?.usage).toEqual({
			inputTokens: 10,
			outputTokens: 5,
		});
		await store.saveChronicle({
			campaignId: "c1",
			number: 1,
			status: "done",
			loreCommit: "abc123",
			toolCalls: [],
			usage: { inputTokens: 4, outputTokens: 2 },
			attempts: 1,
		});
		expect(data.round).toHaveLength(1);
		expect(data.round?.[0]?.loreCommit).toBe("abc123");
		expect(data.round?.[0]?.chronicleStatus).toBe("done");
		const next = await store.nextRound("c1");
		expect(next.number).toBe(2);
		expect(next.previousLoreCommit).toBe("abc123");
		expect(next.recent.map((r) => r.narration)).toEqual(["Narration 1"]);
	});

	test("a failed Round leaves the state alone and keeps its number for a retry", async () => {
		const data = {} as Record<string, Record<string, unknown>[]>;
		const store = dbRoundStore(fakeDb(data));
		await store.saveResolved(resolved(1));
		await store.saveFailed(failed);
		expect((await store.loadState("c1"))?.milestones).toBe(1);
		expect((await store.nextRound("c1")).number).toBe(2);
		expect(data.round?.[1]?.status).toBe("failed");
		await store.saveResolved(resolved(2));
		expect(data.round).toHaveLength(2);
		expect(data.round?.[1]?.status).toBe("narrated");
	});

	test("lists narrated Rounds whose Chronicle has no outcome yet, never failed Rounds", async () => {
		const store = dbRoundStore(fakeDb({}));
		await store.saveResolved(resolved(1));
		await store.saveResolved(resolved(2));
		await store.saveFailed({ ...failed, number: 3 });
		expect(await store.pendingChronicles("c1")).toEqual([
			{ number: 1, startCommit: "start-1" },
			{ number: 2, startCommit: "start-2" },
		]);
		await store.saveChronicle({
			campaignId: "c1",
			number: 1,
			status: "failed",
			loreCommit: "start-1",
			toolCalls: [],
			usage: { inputTokens: 0, outputTokens: 0 },
			attempts: 0,
		});
		expect(await store.pendingChronicles("c1")).toEqual([
			{ number: 2, startCommit: "start-2" },
		]);
		expect(await store.pendingChronicles("c2")).toEqual([]);
	});
});
