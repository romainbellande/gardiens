import { describe, expect, test } from "bun:test";

import { fakeDb } from "./test-db";
import { dbWriterLease } from "./writer-lease";

describe("dbWriterLease", () => {
	test("one holder at a time; a released lease is free again", async () => {
		const data: Record<string, Record<string, unknown>[]> = {};
		const lease = dbWriterLease(fakeDb(data), () => 1_000);
		expect(await lease.acquire("c1", "a", 60_000)).toBe(true);
		expect(await lease.acquire("c1", "b", 60_000)).toBe(false);
		expect(await lease.acquire("c2", "b", 60_000)).toBe(true);
		await lease.release("c1", "b"); // not b's: nothing happens
		expect(await lease.acquire("c1", "b", 60_000)).toBe(false);
		await lease.release("c1", "a");
		expect(await lease.acquire("c1", "b", 60_000)).toBe(true);
		expect(data.gmWriterLease).toHaveLength(2);
	});

	test("a lease that is not renewed lapses and can be taken; renewing keeps it", async () => {
		let clock = 0;
		const lease = dbWriterLease(fakeDb({}), () => clock);
		expect(await lease.acquire("c1", "a", 100)).toBe(true);
		clock = 90;
		expect(await lease.renew("c1", "a", 100)).toBe(true);
		clock = 150;
		expect(await lease.acquire("c1", "b", 100)).toBe(false);
		clock = 200;
		expect(await lease.acquire("c1", "b", 100)).toBe(true);
		expect(await lease.renew("c1", "a", 100)).toBe(false);
	});
});
