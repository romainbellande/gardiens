import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
	CLOSE_CALL,
	createFixture,
	ScriptedModel,
	type ScriptedTurn,
} from "@gardiens/gm/testing";
import { LoreSessions } from "@gardiens/lore";

import { createGameMasterEngine } from "./game-master";
import { dbRoundStore } from "./round-store";
import { fakeDb } from "./test-db";
import { dbWriterLease } from "./writer-lease";

type Data = Record<string, Record<string, unknown>[]>;
let fx: Awaited<ReturnType<typeof createFixture>>;
let data: Data;

beforeEach(async () => {
	fx = await createFixture();
	data = {};
});
afterEach(() => fx.cleanup());

/** One server instance: its own engine, the shared Postgres (fakeDb over `data`) and Lore. */
const instance = (script: ScriptedTurn[]) => {
	const db = fakeDb(data);
	const model = new ScriptedModel(script);
	const engine = createGameMasterEngine({
		model,
		store: dbRoundStore(db),
		lease: dbWriterLease(db),
		lore: fx.campaign,
		sessions: new LoreSessions(fx.campaign),
		rng: () => 0.5,
		config: { leasePollMs: 5 },
	});
	return { model, master: engine.master };
};

const round = (playersRead: Promise<void>) => ({
	campaignId: "c1",
	worldId: "w1",
	campaignName: "La Brume",
	party: fx.party,
	actions: [
		{ characterId: "brann", kind: "choice" as const, text: "J'avance." },
	],
	playersRead,
});

const NARRATED: ScriptedTurn[] = [
	{ text: "ok" },
	{ text: "La brume se lève.", calls: [CLOSE_CALL()] },
];
const CHRONICLE: ScriptedTurn[] = [
	{
		calls: [
			{ name: "write_campaign_summary", args: { body: "Le groupe avance." } },
		],
	},
	{ text: "fini" },
];

describe("two server instances on one Campaign", () => {
	test("the second instance's Round waits for the first one's Chronicle", async () => {
		let read!: () => void;
		const a = instance([...NARRATED, ...CHRONICLE]);
		const b = instance([...NARRATED, ...CHRONICLE]);
		const first = await a.master.playRound(
			round(new Promise((r) => (read = r))),
		);
		const second = b.master.playRound(round(Promise.resolve()));
		await Bun.sleep(40);
		expect(b.model.calls).toBe(0);
		read();
		await first.chronicle;
		const next = await second;
		await next.chronicle;
		expect(next.resolved.ok && next.resolved.number).toBe(2);
		expect(data.round?.map((r) => r.chronicleStatus)).toEqual(["done", "done"]);
		expect(data.gmWriterLease).toEqual([]);
	});

	test("a Chronicle left pending by a crash is closed once its lease lapses", async () => {
		// Instance A crashed mid-Chronicle: Round 1 stays pending, its lease is no longer renewed.
		const a = instance(NARRATED);
		await a.master.playRound(round(new Promise(() => {})));
		const row = data.gmWriterLease?.[0];
		if (!row) throw new Error("instance A holds no lease");
		row.holder = "crashed";
		row.expiresAt = new Date(Date.now() - 1);

		const b = instance([...NARRATED, ...CHRONICLE]);
		const next = await b.master.playRound(round(Promise.resolve()));
		await next.chronicle;
		expect(next.resolved.ok && next.resolved.number).toBe(2);
		expect(
			data.round?.map((r) => [r.number, r.chronicleStatus, r.chronicleError]),
		).toEqual([
			[
				1,
				"failed",
				"The Chronicle's outcome was never recorded: its instance stopped, or its save failed",
			],
			[2, "done", null],
		]);
	});
});
