import { campaignState, round } from "@gardiens/db/schema/round";
import type {
	ChronicleResult,
	FailedRound,
	FailurePhase,
	GameState,
	RecentRound,
	ResolvedRound,
	RoundHead,
	RoundStore,
	ToolCallRecord,
	Usage,
} from "@gardiens/gm";
import { and, eq } from "drizzle-orm";

import type { Context } from "./context";

type Db = Context["db"];
type Writer = Pick<Db, "query" | "insert" | "update">;

/**
 * One failed run of a Round, kept on its record even once a retry succeeds: what an Author's
 * diagnosis shows (phase, attempts, error, last rejected tool call) and the tokens it burned.
 */
export type RoundFailure = {
	at: string;
	phase: FailurePhase;
	error: string;
	attempts: number;
	usage: Usage;
	budgetExhausted: boolean;
	lastRejected: Pick<ToolCallRecord, "name" | "input" | "output"> | null;
};

/**
 * One failed run of a Round's Chronicle, kept on its record even once a re-run or an exit
 * closes it: the error, the attempts, the tokens it burned and its tool log.
 */
export type ChronicleFailure = {
	at: string;
	error: string;
	attempts: number;
	usage: Usage;
	toolCalls: ToolCallRecord[];
};

/**
 * The number of the Round open for Actions, given the Campaign's latest Round: a failed or
 * reopened Round keeps its number (the next run replaces it), a narrated one is followed by the next.
 */
export function currentRoundNumber(
	last: Pick<typeof round.$inferSelect, "number" | "status"> | undefined,
): number {
	return last && last.status !== "narrated"
		? last.number
		: (last?.number ?? 0) + 1;
}

/** The Campaign's latest narrated Round: the one whose Chronicle the next Resolve waits on. */
export async function latestNarrated(
	db: Pick<Db, "query">,
	campaignId: string,
) {
	const [latest] = await db.query.round.findMany({
		where: { campaignId, status: "narrated" },
		orderBy: { number: "desc" },
		limit: 1,
	});
	return latest;
}

/** At least the GM's `recentRounds` window; the GM slices what it needs. */
const RECENT_ROUNDS = 5;

/**
 * Postgres-backed Round persistence for the Game Master. Resolve and Narrate commit the game
 * state and the Round record in one transaction, only once the Narration is complete.
 */
export function dbRoundStore(db: Db): RoundStore {
	const upsertRound = async (
		tx: Writer,
		campaignId: string,
		number: number,
		values: Partial<typeof round.$inferInsert>,
	) => {
		const existing = await tx.query.round.findFirst({
			where: { campaignId, number },
		});
		if (existing)
			await tx
				.update(round)
				.set(values)
				.where(and(eq(round.campaignId, campaignId), eq(round.number, number)));
		else
			await tx.insert(round).values({
				id: crypto.randomUUID(),
				campaignId,
				number,
				status: "failed",
				actions: [],
				startCommit: "",
				usage: {},
				failures: [],
				chronicleFailures: [],
				...values,
			});
	};

	return {
		async loadState(campaignId) {
			const row = await db.query.campaignState.findFirst({
				where: { campaignId },
			});
			return row?.state as GameState | undefined;
		},

		/** A failed or reopened Round keeps its number: the next run replaces it. */
		async nextRound(campaignId): Promise<RoundHead> {
			// Only the newest Rounds matter: the latest (to know if it failed) and the recent narrated ones.
			const [last] = await db.query.round.findMany({
				where: { campaignId },
				orderBy: { number: "desc" },
				limit: 1,
			});
			const narrated = (
				await db.query.round.findMany({
					where: { campaignId, status: "narrated" },
					orderBy: { number: "desc" },
					limit: RECENT_ROUNDS,
				})
			).reverse();
			const lastDone = narrated.at(-1);
			return {
				number: currentRoundNumber(last),
				previousLoreCommit: lastDone?.loreCommit ?? undefined,
				recent: narrated.map(
					(r): RecentRound => ({
						number: r.number,
						actions: r.actions as RecentRound["actions"],
						narration: r.narration,
					}),
				),
			};
		},

		async saveResolved(r: ResolvedRound) {
			await db.transaction(async (tx) => {
				const state = { campaignId: r.campaignId, state: r.state };
				const had = await tx.query.campaignState.findFirst({
					where: { campaignId: r.campaignId },
				});
				if (had)
					await tx
						.update(campaignState)
						.set({ state: r.state, updatedAt: new Date() })
						.where(eq(campaignState.campaignId, r.campaignId));
				else await tx.insert(campaignState).values(state);
				await upsertRound(tx, r.campaignId, r.number, {
					status: "narrated",
					actions: r.actions,
					narration: r.narration,
					choices: r.choices,
					rolls: r.rolls,
					toolCalls: r.toolCalls,
					srdFlags: r.flags,
					startCommit: r.startCommit,
					loreCommit: r.startCommit,
					usage: r.usage,
					attempts: r.attempts,
					error: null,
					chronicleStatus: "pending",
				});
			});
		},

		async saveFailed(r: FailedRound) {
			const existing = await db.query.round.findFirst({
				where: { campaignId: r.campaignId, number: r.number },
			});
			const failure: RoundFailure = {
				at: new Date().toISOString(),
				phase: r.phase ?? "start",
				error: r.error,
				attempts: r.attempts,
				usage: r.usage,
				budgetExhausted: r.budgetExhausted ?? false,
				lastRejected: r.lastRejected
					? {
							name: r.lastRejected.name,
							input: r.lastRejected.input,
							output: r.lastRejected.output,
						}
					: null,
			};
			await upsertRound(db, r.campaignId, r.number, {
				failures: [
					...((existing?.failures as RoundFailure[] | undefined) ?? []),
					failure,
				],
				status: "failed",
				actions: r.actions,
				startCommit: r.startCommit,
				loreCommit: r.startCommit,
				usage: r.usage,
				attempts: r.attempts,
				error: r.error,
			});
		},

		/** A failed run is also appended to `chronicleFailures`, so a re-run never erases it. */
		async saveChronicle(r: ChronicleResult) {
			const existing = await db.query.round.findFirst({
				where: { campaignId: r.campaignId, number: r.number },
			});
			const earlier =
				(existing?.chronicleFailures as ChronicleFailure[] | undefined) ?? [];
			const failure: ChronicleFailure = {
				at: new Date().toISOString(),
				error: r.error ?? "",
				attempts: r.attempts,
				usage: r.usage,
				toolCalls: r.toolCalls,
			};
			await upsertRound(db, r.campaignId, r.number, {
				chronicleFailures:
					r.status === "failed" ? [...earlier, failure] : earlier,
				loreCommit: r.loreCommit,
				chronicleStatus: r.status,
				chronicleUsage: r.usage,
				chronicleToolCalls: r.toolCalls,
				chronicleError: r.error ?? null,
				chronicleCommit: r.roundCommit ?? null,
			});
		},
	};
}
