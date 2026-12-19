import { round } from "@gardiens/db/schema/round";
import {
	type DenylistHit,
	gameTools,
	type NarrationChoices,
	type RollRecord,
	type RoundAction,
	type ToolCallRecord,
	type Usage,
} from "@gardiens/gm";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import type { Context } from "../context";
import { fail } from "../errors";
import { protectedProcedure, router } from "../index";
import { diagnosisOf, roundFlags } from "../round-flags";
import type { RoundFailure } from "../round-store";
import { assertNotEnded } from "./campaign";
import { authored } from "./promotion";
import { holderOf, loreCall } from "./world";

type Authed = Context & { session: NonNullable<Context["session"]> };
type RoundRow = typeof round.$inferSelect;

const input = z.object({
	campaignId: z.string().min(1),
	/** Per-tab id sent by the web app; edit locks belong to one tab. */
	sessionId: z.string().min(1).max(64).optional(),
});
const roundInput = input.extend({ number: z.number().int().min(1) });

/** Tools that change game state: their accepted calls are the Round's state changes. */
const STATE_TOOLS = new Set(gameTools.map((t) => t.name));

async function roundOf(ctx: Authed, campaignId: string, number: number) {
	const row = await ctx.db.query.round.findFirst({
		where: { campaignId, number },
	});
	if (!row) throw fail("NOT_FOUND", "Round not found");
	return row;
}

/** An Author acting on a Campaign that is still going. */
async function acting(ctx: Authed, campaignId: string) {
	const found = await authored(ctx, campaignId);
	assertNotEnded(found);
	return found;
}

const setRound = (
	ctx: Authed,
	r: RoundRow,
	values: Partial<typeof round.$inferInsert>,
) =>
	ctx.db
		.update(round)
		.set(values)
		.where(and(eq(round.campaignId, r.campaignId), eq(round.number, r.number)));

const actionsOf = (r: RoundRow) => r.actions as RoundAction[];

/**
 * Round history and its remedies for a Campaign's Authors (issue #22). The record is
 * read-only: nothing here changes a Round's Actions, Narration, Choices, rolls or tool log.
 */
export const historyRouter = router({
	/** Every Round, newest first, with its flags and how it closed. */
	list: protectedProcedure.input(input).query(async ({ ctx, input: i }) => {
		await authored(ctx, i.campaignId);
		const rows = await ctx.db.query.round.findMany({
			where: { campaignId: i.campaignId },
			orderBy: { number: "desc" },
		});
		return rows.map((r) => {
			const flags = roundFlags(r);
			return {
				number: r.number,
				status: r.status,
				closedBy: r.closedBy,
				defaultActions: actionsOf(r).filter((a) => a.kind === "default").length,
				actions: actionsOf(r).length,
				chronicleStatus: r.chronicleStatus,
				flags: {
					stuck: flags.stuck,
					budgetExhausted: flags.budgetExhausted,
					chronicleFailed: flags.chronicleFailed,
					srd: flags.srd ? { acknowledged: flags.srd.acknowledged } : null,
				},
				createdAt: r.createdAt,
			};
		});
	}),

	/** The full audit record of one Round. Failed runs are summarised, never dropped. */
	record: protectedProcedure
		.input(roundInput)
		.query(async ({ ctx, input: i }) => {
			await authored(ctx, i.campaignId);
			const r = await roundOf(ctx, i.campaignId, i.number);
			const characters = await ctx.db.query.character.findMany({
				where: { campaignId: i.campaignId },
			});
			const nameOf = (id: string) =>
				characters.find((c) => c.id === id)?.name ?? id;
			const toolCalls = r.toolCalls as ToolCallRecord[];
			const chronicleCalls = (r.chronicleToolCalls ?? []) as ToolCallRecord[];
			const commit = r.chronicleCommit;
			const diff = commit
				? await loreCall(() =>
						ctx.campaignLore.commitDiff(i.campaignId, commit),
					).catch(() => null)
				: null;
			const flags = roundFlags(r);
			return {
				number: r.number,
				status: r.status,
				closedBy: r.closedBy,
				actions: actionsOf(r).map((a) => ({
					...a,
					characterName: nameOf(a.characterId),
				})),
				narration: r.narration,
				choices: (r.choices as NarrationChoices).map((c) => ({
					...c,
					characterName: nameOf(c.characterId),
				})),
				rolls: r.rolls as RollRecord[],
				stateChanges: toolCalls.filter(
					(c) => !c.rejected && STATE_TOOLS.has(c.name),
				),
				toolCalls: [...toolCalls, ...chronicleCalls],
				lore: {
					startCommit: r.startCommit || null,
					commit,
					diff,
				},
				usage: {
					round: r.status === "narrated" ? (r.usage as Usage) : null,
					attempts: r.attempts,
					chronicle: (r.chronicleUsage ?? null) as Usage | null,
					failures: r.failures as RoundFailure[],
				},
				diagnosis: diagnosisOf(r),
				chronicle: {
					status: r.chronicleStatus,
					error: r.chronicleError,
					exit: r.chronicleExit,
					running: ctx.rounds.isRechronicling(i.campaignId),
				},
				flags: {
					stuck: flags.stuck,
					budgetExhausted: flags.budgetExhausted,
					chronicleFailed: flags.chronicleFailed,
					srd: flags.srd
						? {
								hits: flags.srd.hits as DenylistHit[],
								acknowledged: flags.srd.acknowledged,
								acknowledgedAt: r.srdAcknowledgedAt,
							}
						: null,
				},
				createdAt: r.createdAt,
			};
		}),

	/**
	 * Revert a Round's Lore changes with a new Lore-only commit: clean hunks revert, hunks later
	 * work built on stay and are listed. Game state in Postgres is never touched.
	 */
	revert: protectedProcedure
		.input(roundInput)
		.mutation(async ({ ctx, input: i }) => {
			const found = await acting(ctx, i.campaignId);
			const r = await roundOf(ctx, i.campaignId, i.number);
			const commit = r.chronicleCommit;
			if (!commit)
				throw fail("PRECONDITION_FAILED", "This Round changed no Lore");
			if (
				ctx.rounds.isResolving(i.campaignId) ||
				ctx.rounds.isRechronicling(i.campaignId) ||
				(await chroniclePending(ctx, i.campaignId))
			)
				throw fail(
					"CONFLICT",
					"The Game Master is writing this Campaign's Lore; try again after the Round",
				);
			const result = await loreCall(() =>
				ctx.campaignSessions.revertKeeping(
					i.campaignId,
					commit,
					`lore: revert Round ${r.number} — ${found.name}\n\nReverts ${commit}. Game state is unchanged.\n\nAuthored-by: ${ctx.session.user.name} <${ctx.session.user.email}>`,
					holderOf(ctx, i),
				),
			);
			return { ...result, gameStateChanged: false as const };
		}),

	/** The Author's « Réessayer »: the same retry Players have, from the Waiting list. */
	retry: protectedProcedure.input(input).mutation(async ({ ctx, input: i }) => {
		await acting(ctx, i.campaignId);
		const table = await ctx.rounds.table(i.campaignId);
		if (table?.campaign.status !== "playing" || !table.stuck)
			throw fail("PRECONDITION_FAILED", "The Round is not stuck");
		void ctx.rounds.close(i.campaignId, "retry");
		return { ok: true };
	}),

	/**
	 * Reopen a stuck Round for submissions: the submitted Actions become drafts again, nobody is
	 * Ready and the Round Timer restarts. For when the same input keeps looping the Game Master.
	 */
	reopen: protectedProcedure
		.input(input)
		.mutation(async ({ ctx, input: i }) => {
			await acting(ctx, i.campaignId);
			if (!(await ctx.rounds.reopenStuck(i.campaignId)))
				throw fail("PRECONDITION_FAILED", "The Round is not stuck");
			return { ok: true };
		}),

	/** « Relancer la Chronicle »: re-run the failed Chronicle of the latest Round, in the background. */
	rerunChronicle: protectedProcedure
		.input(roundInput)
		.mutation(async ({ ctx, input: i }) => {
			await acting(ctx, i.campaignId);
			const r = await roundOf(ctx, i.campaignId, i.number);
			const [latest] = await ctx.db.query.round.findMany({
				where: { campaignId: i.campaignId, status: "narrated" },
				orderBy: { number: "desc" },
				limit: 1,
			});
			if (r.chronicleStatus !== "failed" || latest?.number !== r.number)
				throw fail(
					"PRECONDITION_FAILED",
					"Only the latest Round's failed Chronicle can be re-run",
				);
			if (!(await ctx.rounds.rechronicle(i.campaignId)))
				throw fail(
					"PRECONDITION_FAILED",
					"The Chronicle is already running, or no Game Master is configured",
				);
			return { ok: true };
		}),

	/**
	 * Close a failed Chronicle without a re-run: after fixing the Lore by hand, or accepting no
	 * Lore changes for the Round. The next Resolve may then start.
	 */
	dismissChronicle: protectedProcedure
		.input(roundInput.extend({ exit: z.enum(["hand-fixed", "as-is"]) }))
		.mutation(async ({ ctx, input: i }) => {
			await acting(ctx, i.campaignId);
			const r = await roundOf(ctx, i.campaignId, i.number);
			if (r.chronicleStatus !== "failed")
				throw fail("PRECONDITION_FAILED", "The Chronicle has not failed");
			if (ctx.rounds.isRechronicling(i.campaignId))
				throw fail("CONFLICT", "The Chronicle is being re-run");
			await setRound(ctx, r, {
				chronicleStatus: "dismissed",
				chronicleExit: i.exit,
			});
			await ctx.rounds.evaluate(i.campaignId);
			return { ok: true };
		}),

	/**
	 * Acknowledge a Narration's denylist flag: its Waiting item goes, the flag and the Narration
	 * stay on the record as they were streamed.
	 */
	acknowledge: protectedProcedure
		.input(roundInput)
		.mutation(async ({ ctx, input: i }) => {
			await authored(ctx, i.campaignId);
			const r = await roundOf(ctx, i.campaignId, i.number);
			if ((r.srdFlags as DenylistHit[]).length === 0)
				throw fail("PRECONDITION_FAILED", "This Narration is not flagged");
			if (r.srdAcknowledgedAt) return { ok: true };
			await setRound(ctx, r, {
				srdAcknowledgedAt: new Date(),
				srdAcknowledgedBy: ctx.session.user.id,
			});
			return { ok: true };
		}),
});

/** The latest Round's Chronicle has not finished yet. */
async function chroniclePending(ctx: Authed, campaignId: string) {
	const [latest] = await ctx.db.query.round.findMany({
		where: { campaignId, status: "narrated" },
		orderBy: { number: "desc" },
		limit: 1,
	});
	return latest?.chronicleStatus === "pending";
}
