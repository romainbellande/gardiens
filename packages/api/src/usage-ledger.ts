import { gmUsage } from "@gardiens/db/schema/round";
import type { UsageLedger } from "@gardiens/gm";
import { gte, sql } from "drizzle-orm";

import type { Context } from "./context";

const tokens = sql`${gmUsage.inputTokens} + ${gmUsage.outputTokens}`;
const total = (where?: ReturnType<typeof sql>) =>
	sql<number>`cast(coalesce(sum(${tokens}) ${where ? sql`filter (where ${where})` : sql``}, 0) as double precision)`;

/** Postgres-backed token ledger: the daily budgets sum it since 00:00 UTC. */
export function dbUsageLedger(db: Context["db"]): UsageLedger {
	return {
		async spent(target, since) {
			const [row] = await db
				.select({
					global: total(),
					campaign: total(sql`${gmUsage.campaignId} = ${target.campaignId}`),
					world: total(sql`${gmUsage.worldId} = ${target.worldId}`),
				})
				.from(gmUsage)
				.where(gte(gmUsage.createdAt, since));
			return {
				global: Number(row?.global ?? 0),
				campaign: Number(row?.campaign ?? 0),
				world: Number(row?.world ?? 0),
			};
		},

		async record({ campaignId, worldId, kind, usage, at }) {
			await db.insert(gmUsage).values({
				id: crypto.randomUUID(),
				campaignId,
				worldId,
				kind,
				inputTokens: usage.inputTokens,
				outputTokens: usage.outputTokens,
				createdAt: at,
			});
		},
	};
}
