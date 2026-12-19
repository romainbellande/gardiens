import {
	inheritanceConflict,
	promotionDismissal,
} from "@gardiens/db/schema/promotion";
import type { Choice } from "@gardiens/lore";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import type { Context } from "../context";
import { protectedProcedure, router } from "../index";
import { roundItems } from "../round-flags";
import { assertNotEnded } from "./campaign";
import { holderOf, loreCall, ownedWorld } from "./world";

type Authed = Context & { session: NonNullable<Context["session"]> };

const input = z.object({
	campaignId: z.string().min(1),
	/** Per-tab id sent by the web app; edit locks belong to one tab. */
	sessionId: z.string().min(1).max(64).optional(),
});
const chunkInput = input.extend({ chunkId: z.string().min(1) });

/** Promotion, Inheritance and Round history belong to the World's Authors, ended Campaigns included. */
export async function authored(ctx: Authed, campaignId: string) {
	const found = await ctx.db.query.campaign.findFirst({
		where: { id: campaignId },
	});
	if (!found)
		throw new TRPCError({ code: "NOT_FOUND", message: "Campaign not found" });
	await ownedWorld(ctx, found.worldId);
	return found;
}

/** Text the Campaign kept against the World: Promotion shows it as a conflict, never clean. */
async function keptTexts(ctx: Authed, campaignId: string) {
	const rows = await ctx.db.query.inheritanceConflict.findMany({
		where: { campaignId, status: { in: ["open", "kept"] } },
	});
	return rows.map((r) => ({
		path: r.path,
		world: r.world,
		campaign: r.campaignText,
	}));
}

/** The Campaign's chunks that an Author has not dismissed. */
async function offeredChunks(ctx: Authed, campaignId: string) {
	const [chunks, dismissed] = await Promise.all([
		keptTexts(ctx, campaignId).then((kept) =>
			loreCall(() => ctx.sessions.sync.promotionChunks(campaignId, kept)),
		),
		ctx.db.query.promotionDismissal.findMany({ where: { campaignId } }),
	]);
	const hidden = new Set(dismissed.map((d) => d.chunkId));
	return chunks.filter((c) => !hidden.has(c.id));
}

/**
 * Bring the World's new commits into a Campaign, flagging every conflict. Meant to run between
 * Rounds; the Round loop calls this, and an Author may trigger it by hand.
 */
export async function inheritWorld(
	ctx: Authed,
	campaignId: string,
	sessionId?: string,
) {
	const result = await loreCall(() =>
		ctx.sessions.inherit(campaignId, holderOf(ctx, { sessionId })),
	);
	for (const c of result.conflicts)
		await ctx.db.insert(inheritanceConflict).values({
			id: crypto.randomUUID(),
			campaignId,
			path: c.path,
			before: c.before,
			world: c.world,
			campaignText: c.campaign,
			at: c.at,
		});
	return result;
}

async function promoteChunk(
	ctx: Authed,
	i: z.infer<typeof chunkInput>,
	choice?: Choice,
) {
	const found = await authored(ctx, i.campaignId);
	const kept = await keptTexts(ctx, i.campaignId);
	return loreCall(() =>
		ctx.sessions.promote(
			i.campaignId,
			found.worldId,
			i.chunkId,
			choice,
			kept,
			holderOf(ctx, i),
		),
	);
}

export const promotionRouter = router({
	/** Promotion review: the Campaign's chunks with a text diff (`before` / `after`) and conflicts. */
	chunks: protectedProcedure.input(input).query(async ({ ctx, input: i }) => {
		await authored(ctx, i.campaignId);
		return offeredChunks(ctx, i.campaignId);
	}),

	/** Apply one clean chunk to the World. A conflict is refused: it needs `resolve`. */
	promote: protectedProcedure
		.input(chunkInput)
		.mutation(({ ctx, input: i }) => promoteChunk(ctx, i)),

	/**
	 * Settle a conflict with an explicit choice: the Campaign's text, the World's, or an Author's
	 * own. The chosen text goes into the World and back into the source Campaign.
	 */
	resolve: protectedProcedure
		.input(
			chunkInput.extend({
				choice: z.discriminatedUnion("type", [
					z.object({ type: z.literal("campaign") }),
					z.object({ type: z.literal("world") }),
					z.object({ type: z.literal("custom"), text: z.string() }),
				]),
			}),
		)
		.mutation(({ ctx, input: { choice, ...i } }) =>
			promoteChunk(ctx, i, choice),
		),

	/** "Not for the World": dismiss exactly this change; if its text changes it is offered again. */
	dismiss: protectedProcedure
		.input(chunkInput)
		.mutation(async ({ ctx, input: i }) => {
			await authored(ctx, i.campaignId);
			const chunks = await offeredChunks(ctx, i.campaignId);
			if (!chunks.some((c) => c.id === i.chunkId))
				throw new TRPCError({ code: "NOT_FOUND", message: "Chunk not found" });
			await ctx.db.insert(promotionDismissal).values({
				id: crypto.randomUUID(),
				campaignId: i.campaignId,
				chunkId: i.chunkId,
			});
			return { dismissed: i.chunkId };
		}),

	/** Inheritance by hand: World changes flow in, conflicts keep the Campaign's text and are flagged. */
	inherit: protectedProcedure
		.input(input)
		.mutation(async ({ ctx, input: i }) => {
			assertNotEnded(await authored(ctx, i.campaignId));
			const { merged, conflicts, commitId } = await inheritWorld(
				ctx,
				i.campaignId,
				i.sessionId,
			);
			return { commitId, merged, conflicts: conflicts.length };
		}),

	/**
	 * "Waiting for an Author": the Campaign's unresolved items and their count, plus a per-Entry
	 * count for the badge on the file tree. Inheritance conflicts first, then flagged Rounds
	 * (stuck, failed Chronicle, unacknowledged denylist hit).
	 */
	waiting: protectedProcedure.input(input).query(async ({ ctx, input: i }) => {
		await authored(ctx, i.campaignId);
		const rows = await ctx.db.query.inheritanceConflict.findMany({
			where: { campaignId: i.campaignId, status: "open" },
		});
		const conflicts = rows.map((r) => ({
			id: r.id,
			type: "inheritance-conflict" as const,
			path: r.path,
			before: r.before,
			world: r.world,
			campaign: r.campaignText,
		}));
		const byPath: Record<string, number> = {};
		for (const item of conflicts)
			byPath[item.path] = (byPath[item.path] ?? 0) + 1;
		const items = [...conflicts, ...(await roundItems(ctx.db, i.campaignId))];
		return { count: items.length, items, byPath };
	}),

	/**
	 * Settle an Inheritance conflict. "keep" leaves the Campaign's text (Promotion then shows it as
	 * a conflict). "take" replaces only that chunk with the World's text and opens the Entry in the
	 * editor under the Author's lock.
	 */
	resolveConflict: protectedProcedure
		.input(
			input.extend({
				conflictId: z.string().min(1),
				action: z.enum(["keep", "take"]),
			}),
		)
		.mutation(async ({ ctx, input: i }) => {
			assertNotEnded(await authored(ctx, i.campaignId));
			const flag = await ctx.db.query.inheritanceConflict.findFirst({
				where: { id: i.conflictId, campaignId: i.campaignId, status: "open" },
			});
			if (!flag)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Conflict not found",
				});
			const done = (status: "kept" | "taken") =>
				ctx.db
					.update(inheritanceConflict)
					.set({ status })
					.where(
						and(
							eq(inheritanceConflict.id, flag.id),
							eq(inheritanceConflict.campaignId, i.campaignId),
						),
					);
			if (i.action === "keep") {
				await done("kept");
				return { path: flag.path, session: null };
			}
			const session = await loreCall(() =>
				ctx.sessions.takeWorldText(
					i.campaignId,
					{
						path: flag.path,
						before: flag.before,
						world: flag.world,
						campaign: flag.campaignText,
						at: flag.at,
					},
					holderOf(ctx, i),
				),
			);
			await done("taken");
			return { path: flag.path, session };
		}),
});
