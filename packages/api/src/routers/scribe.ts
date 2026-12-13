import {
	scribeProposal,
	scribeThread,
	scribeTurn,
} from "@gardiens/db/schema/scribe";
import { OVERVIEW_PATH } from "@gardiens/lore";
import { runScribeTurn } from "@gardiens/scribe";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Context } from "../context";
import { protectedProcedure, router } from "../index";
import { holderOf, loreCall, ownedWorld } from "./world";

type Authed = Context & { session: NonNullable<Context["session"]> };

/** Who the Scribe's commits are attributed to (on behalf of the Author who asked). */
export const SCRIBE_AUTHOR = {
	name: "Scribe",
	email: "scribe@gardiens.local",
};

/** How many past turns the model sees on each new turn. */
const HISTORY_TURNS = 20;
const VIEW_TURNS = 100;

/** Threads with a turn in flight: one turn at a time per (Author, World). */
const running = new Set<string>();

const fail = (code: TRPCError["code"], message: string) =>
	new TRPCError({ code, message });

const threadInput = z.object({
	worldId: z.string().min(1),
	sessionId: z.string().min(1).max(64).optional(),
});

/** The caller's private thread for a World, if they ever opened it. */
const findThread = (ctx: Authed, worldId: string) =>
	ctx.db.query.scribeThread.findFirst({
		where: { worldId, userId: ctx.session.user.id },
	});

async function threadFor(ctx: Authed, worldId: string) {
	const existing = await findThread(ctx, worldId);
	if (existing) return existing;
	try {
		const [created] = await ctx.db
			.insert(scribeThread)
			.values({
				id: crypto.randomUUID(),
				worldId,
				userId: ctx.session.user.id,
			})
			.returning();
		if (created) return created;
	} catch (error) {
		const raced = await findThread(ctx, worldId); // another tab created it first
		if (raced) return raced;
		throw error;
	}
	throw new Error("Scribe thread insert returned no row");
}

type TurnRow = typeof scribeTurn.$inferSelect;
const turnView = (t: TurnRow) => ({
	id: t.id,
	userMessage: t.userMessage,
	reply: t.reply,
	summary: t.summary ? t.summary.split("\n") : [],
	failed: t.status === "failed",
	commitId: t.commitId,
	undone: Boolean(t.undoneAt),
	stoppedBy: t.stoppedBy,
	warnings: t.warnings as string[],
	createdAt: t.createdAt,
});

/** A turn of the caller's own thread in this World, or NOT_FOUND (threads are private). */
async function ownTurn(ctx: Authed, worldId: string, turnId: string) {
	const turn = await ctx.db.query.scribeTurn.findFirst({
		where: { id: turnId },
	});
	const thread = turn && (await findThread(ctx, worldId));
	if (!turn || !thread || turn.threadId !== thread.id)
		throw fail("NOT_FOUND", "Turn not found");
	return { turn, thread };
}

async function ownProposal(ctx: Authed, worldId: string, proposalId: string) {
	const proposal = await ctx.db.query.scribeProposal.findFirst({
		where: { id: proposalId },
	});
	const thread = proposal && (await findThread(ctx, worldId));
	if (!proposal || !thread || proposal.threadId !== thread.id)
		throw fail("NOT_FOUND", "Proposal not found");
	if (proposal.status !== "pending")
		throw fail("CONFLICT", `Proposal already ${proposal.status}`);
	return proposal;
}

/** The Scribe: a private chat per (Author, World) that writes Lore in one commit per turn. */
export const scribeRouter = router({
	/** Whether a model is configured, the chat so far, and the Entries waiting for a yes. */
	thread: protectedProcedure
		.input(threadInput)
		.query(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			const thread = await findThread(ctx, input.worldId);
			const enabled = ctx.scribe !== undefined;
			if (!thread) return { enabled, turns: [], proposals: [] };
			const turns = (
				await ctx.db.query.scribeTurn.findMany({
					where: { threadId: thread.id },
					orderBy: { createdAt: "desc" },
					limit: VIEW_TURNS,
				})
			).reverse();
			const proposals = await ctx.db.query.scribeProposal.findMany({
				where: { threadId: thread.id, status: "pending" },
				orderBy: { createdAt: "asc" },
			});
			return {
				enabled,
				turns: turns.map(turnView),
				proposals: proposals.map((p) => ({
					id: p.id,
					kind: p.kind,
					path: p.path,
					title: p.title,
					summary: p.summary,
					body: p.body,
				})),
			};
		}),

	/** One Author message: the Scribe works under the Author's lock and commits once. */
	send: protectedProcedure
		.input(threadInput.extend({ message: z.string().trim().min(1).max(4_000) }))
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			const config = ctx.scribe;
			if (!config)
				throw fail("PRECONDITION_FAILED", "The Scribe is not configured");
			const thread = await threadFor(ctx, input.worldId);
			if (running.has(thread.id))
				throw fail("CONFLICT", "The Scribe is already working on a turn");
			running.add(thread.id);
			try {
				const past = (
					await ctx.db.query.scribeTurn.findMany({
						where: { threadId: thread.id },
						orderBy: { createdAt: "desc" },
						limit: HISTORY_TURNS,
					})
				)
					.reverse()
					.filter((t) => t.status === "done");
				const author = holderOf(ctx, input);
				const result = await runScribeTurn(
					{
						model: config.model,
						turn: ctx.sessions.beginTurn(input.worldId, author, SCRIBE_AUTHOR),
						maxToolCalls: config.maxToolCalls,
						timeoutMs: config.timeoutMs,
					},
					{
						message: input.message,
						history: past.map((t) => ({
							user: t.userMessage,
							reply: t.reply,
						})),
					},
				);
				let row: typeof scribeTurn.$inferSelect | undefined;
				try {
					[row] = await ctx.db
						.insert(scribeTurn)
						.values({
							id: crypto.randomUUID(),
							threadId: thread.id,
							userMessage: input.message,
							reply: result.reply,
							summary: result.summary.join("\n"),
							status: result.error ? "failed" : "done",
							error: result.error ?? null,
							commitId: result.commitId,
							stoppedBy: result.stoppedBy ?? null,
							warnings: result.warnings,
							toolCalls: result.toolCalls,
							usage: result.usage,
						})
						.returning();
					if (!row) throw new Error("Scribe turn insert returned no row");
				} catch (error) {
					// No turn row means no Undo button: revert the commit instead of orphaning it.
					if (result.commitId)
						await ctx.sessions
							.undoCommit(
								input.worldId,
								result.commitId,
								`lore: revert Scribe turn ${result.commitId.slice(0, 7)} (not recorded)`,
								author,
							)
							.catch(() => {});
					throw error;
				}
				for (const p of result.proposals)
					await ctx.db.insert(scribeProposal).values({
						id: crypto.randomUUID(),
						threadId: thread.id,
						turnId: row.id,
						kind: p.kind,
						path: p.path,
						title: p.title,
						summary: p.summary,
						body: p.body,
					});
				return turnView(row);
			} finally {
				running.delete(thread.id);
			}
		}),

	/** "Undo this turn": a new commit reverting only that turn's commit. */
	undo: protectedProcedure
		.input(threadInput.extend({ turnId: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			const { turn } = await ownTurn(ctx, input.worldId, input.turnId);
			if (!turn.commitId)
				throw fail("BAD_REQUEST", "This turn changed nothing");
			if (turn.undoneAt) throw fail("CONFLICT", "This turn is already undone");
			const { commitId } = await loreCall(() =>
				ctx.sessions.undoCommit(
					input.worldId,
					turn.commitId as string,
					`lore: undo Scribe turn ${turn.commitId?.slice(0, 7)}`,
					holderOf(ctx, input),
				),
			);
			await ctx.db
				.update(scribeTurn)
				.set({ undoneAt: new Date(), undoCommitId: commitId })
				.where(eq(scribeTurn.id, turn.id));
			return { commitId };
		}),

	/** The Author's yes: write a suggested Journal Entry or Overview revision, as the Author. */
	applyProposal: protectedProcedure
		.input(threadInput.extend({ proposalId: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			const p = await ownProposal(ctx, input.worldId, input.proposalId);
			const holder = holderOf(ctx, input);
			const result = await loreCall(async () => {
				if (p.kind === "overview") {
					const current = await ctx.lore.readEntry(
						input.worldId,
						OVERVIEW_PATH,
					);
					return ctx.sessions.writeEntry(
						input.worldId,
						OVERVIEW_PATH,
						{
							frontmatter: {
								...current.frontmatter,
								title: p.title,
								summary: p.summary,
							},
							body: p.body,
						},
						holder,
					);
				}
				return ctx.sessions.createEntry(
					input.worldId,
					p.path,
					{
						frontmatter: { title: p.title, summary: p.summary },
						body: p.body,
					},
					holder,
				);
			});
			await ctx.db
				.update(scribeProposal)
				.set({ status: "applied", commitId: result.commitId })
				.where(eq(scribeProposal.id, p.id));
			return { commitId: result.commitId, warnings: result.warnings };
		}),

	dismissProposal: protectedProcedure
		.input(threadInput.extend({ proposalId: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			const p = await ownProposal(ctx, input.worldId, input.proposalId);
			await ctx.db
				.update(scribeProposal)
				.set({ status: "dismissed" })
				.where(eq(scribeProposal.id, p.id));
			return { dismissed: p.id };
		}),
});
