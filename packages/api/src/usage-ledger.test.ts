import { expect, test } from "bun:test";
import { fakeDb } from "./test-db";
import { dbUsageLedger } from "./usage-ledger";

test("records each attempt's tokens with its Campaign, World and UTC time", async () => {
	const data: Record<string, Record<string, unknown>[]> = {};
	const at = new Date("2026-12-13T23:59:00Z");
	await dbUsageLedger(fakeDb(data)).record({
		campaignId: "c1",
		worldId: "w1",
		kind: "resolve",
		usage: { inputTokens: 10, outputTokens: 5 },
		at,
	});
	expect(data.gmUsage).toMatchObject([
		{
			campaignId: "c1",
			worldId: "w1",
			kind: "resolve",
			inputTokens: 10,
			outputTokens: 5,
			createdAt: at,
		},
	]);
});
