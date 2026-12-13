import { campaignState, round } from "@gardiens/db/schema/round";
import type {
	ChronicleResult,
	FailedRound,
	GameState,
	RecentRound,
	ResolvedRound,
	RoundHead,
	RoundStore,
} from "@gardiens/gm";
import { and, eq } from "drizzle-orm";

import type { Context } from "./context";

type Db = Context["db"];
type Writer = Pick<Db, "query" | "insert" | "update">;

/**
 * Postgres-backed Round persistence for the Game Master. Resolve and Narrate commit the game
 * state and the Round record in one transaction, only once the Narration is complete.
 */
export function dbRoundStore(db: Db): RoundStore {
	const rounds = (campaignId: string) =>
		db.query.round
			.findMany({ where: { campaignId } })
			.then((rows) => rows.sort((a, b) => a.number - b.number));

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

		/** A failed Round keeps its number: an Author's retry replaces it. */
		async nextRound(campaignId): Promise<RoundHead> {
			const all = await rounds(campaignId);
			const narrated = all.filter((r) => r.status === "narrated");
			const last = all.at(-1);
			const lastDone = narrated.at(-1);
			return {
				number:
					last?.status === "failed" ? last.number : (last?.number ?? 0) + 1,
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
			await upsertRound(db, r.campaignId, r.number, {
				status: "failed",
				actions: r.actions,
				startCommit: r.startCommit,
				loreCommit: r.startCommit,
				usage: r.usage,
				attempts: r.attempts,
				error: r.error,
			});
		},

		async saveChronicle(r: ChronicleResult) {
			await upsertRound(db, r.campaignId, r.number, {
				loreCommit: r.loreCommit,
				chronicleStatus: r.status,
				chronicleUsage: r.usage,
				chronicleToolCalls: r.toolCalls,
				chronicleError: r.error ?? null,
			});
		},
	};
}
