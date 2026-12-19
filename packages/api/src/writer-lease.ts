import { gmWriterLease } from "@gardiens/db/schema/round";
import type { WriterLease } from "@gardiens/gm";
import { and, eq, lt } from "drizzle-orm";

import type { Context } from "./context";

/**
 * Postgres-backed Writer lease, shared by every server instance on the database. Each call is one
 * atomic statement, so two instances never both take a free lease. Expiry uses each instance's
 * clock: the TTL dwarfs the skew between NTP-synced hosts.
 */
export function dbWriterLease(
	db: Context["db"],
	now: () => number = Date.now,
): WriterLease {
	const until = (ttlMs: number) => new Date(now() + ttlMs);
	return {
		async acquire(campaignId, holder, ttlMs) {
			const inserted = await db
				.insert(gmWriterLease)
				.values({ campaignId, holder, expiresAt: until(ttlMs) })
				.onConflictDoNothing({ target: gmWriterLease.campaignId })
				.returning();
			if (inserted.length > 0) return true;
			// Taken only once lapsed: the condition is re-checked under the row lock.
			const taken = await db
				.update(gmWriterLease)
				.set({ holder, expiresAt: until(ttlMs) })
				.where(
					and(
						eq(gmWriterLease.campaignId, campaignId),
						lt(gmWriterLease.expiresAt, new Date(now())),
					),
				)
				.returning();
			return taken.length > 0;
		},

		async renew(campaignId, holder, ttlMs) {
			const renewed = await db
				.update(gmWriterLease)
				.set({ expiresAt: until(ttlMs) })
				.where(
					and(
						eq(gmWriterLease.campaignId, campaignId),
						eq(gmWriterLease.holder, holder),
					),
				)
				.returning();
			return renewed.length > 0;
		},

		async release(campaignId, holder) {
			await db
				.delete(gmWriterLease)
				.where(
					and(
						eq(gmWriterLease.campaignId, campaignId),
						eq(gmWriterLease.holder, holder),
					),
				);
		},
	};
}
