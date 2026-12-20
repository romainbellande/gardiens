import type { round } from "@gardiens/db/schema/round";
import type { DenylistHit } from "@gardiens/gm";

import type { Context } from "./context";
import type { RoundFailure } from "./round-store";

type RoundRow = typeof round.$inferSelect;

/**
 * What an Author sees about a stuck Round and Players do not: where it failed, how many
 * attempts so far (every run counted), the error or limit hit and the last rejected tool call.
 */
export type Diagnosis = {
	phase: RoundFailure["phase"];
	attempts: number;
	error: string;
	lastRejected: RoundFailure["lastRejected"];
	budgetExhausted: boolean;
};

/**
 * The diagnosis of a Round's failed runs, or null when it never failed. `attempts` adds up the
 * attempts of every failed run so far, while phase, error, last rejected call and budget come
 * from the latest run: that is the one a retry or reopen acts on.
 */
export function diagnosisOf(r: RoundRow): Diagnosis | null {
	const failures = r.failures as RoundFailure[];
	const last = failures.at(-1);
	if (!last) return null;
	return {
		phase: last.phase,
		attempts: failures.reduce((n, f) => n + f.attempts, 0),
		error: last.error,
		lastRejected: last.lastRejected,
		budgetExhausted: last.budgetExhausted,
	};
}

/**
 * A Round's flags (issue #22). A stuck Round is an Author's item unless a daily token budget
 * stopped it (Players simply wait for the reset). A denylist flag stays on the record once
 * acknowledged; only its Waiting-for-an-Author item goes. Flags never block play, except that a
 * failed Chronicle holds the next Resolve until an Author picks an exit.
 */
export function roundFlags(r: RoundRow) {
	const diagnosis = diagnosisOf(r);
	const failed = r.status === "failed";
	const hits = r.srdFlags as DenylistHit[];
	return {
		stuck: failed && !diagnosis?.budgetExhausted,
		budgetExhausted: failed && (diagnosis?.budgetExhausted ?? false),
		chronicleFailed: r.chronicleStatus === "failed",
		srd:
			hits.length > 0
				? {
						hits,
						acknowledged: Boolean(r.srdAcknowledgedAt),
						acknowledgedAt: r.srdAcknowledgedAt,
					}
				: null,
	};
}

/** Why a Round is flagged, in a line: what the record and the Waiting list show. */
export type RoundItem =
	| {
			id: string;
			type: "stuck-round";
			round: number;
			diagnosis: Diagnosis | null;
	  }
	| { id: string; type: "chronicle-failed"; round: number; error: string }
	| { id: string; type: "srd-flag"; round: number; terms: string[] };

/** The Campaign's Rounds that wait for an Author, oldest first. */
export async function roundItems(
	db: Context["db"],
	campaignId: string,
): Promise<RoundItem[]> {
	const rows = await db.query.round.findMany({
		where: { campaignId },
		orderBy: { number: "asc" },
	});
	const items: RoundItem[] = [];
	for (const r of rows) {
		const flags = roundFlags(r);
		if (flags.stuck)
			items.push({
				id: `round-${r.number}-stuck`,
				type: "stuck-round",
				round: r.number,
				diagnosis: diagnosisOf(r),
			});
		if (flags.chronicleFailed)
			items.push({
				id: `round-${r.number}-chronicle`,
				type: "chronicle-failed",
				round: r.number,
				error: r.chronicleError ?? "",
			});
		if (flags.srd && !flags.srd.acknowledged)
			items.push({
				id: `round-${r.number}-srd`,
				type: "srd-flag",
				round: r.number,
				terms: [...new Set(flags.srd.hits.map((h) => h.term))],
			});
	}
	return items;
}
