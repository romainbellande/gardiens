import {
	campaign,
	campaignInvite,
	campaignPlayer,
} from "@gardiens/db/schema/campaign";
import { character } from "@gardiens/db/schema/character";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import type { Context } from "../context";
import { fail } from "../errors";
import { protectedProcedure, router } from "../index";
import { ownedWorld } from "./world";

type Authed = Context & { session: NonNullable<Context["session"]> };
type Campaign = typeof campaign.$inferSelect;
type Player = typeof campaignPlayer.$inferSelect;

/** A Campaign holds the Host plus up to 4 more: 1 to 5 Players, solo allowed. */
export const MAX_PLAYERS = 5;

/** Current Players, longest-standing first. */
async function activePlayers(ctx: Authed, campaignId: string) {
	const rows = await ctx.db.query.campaignPlayer.findMany({
		where: { campaignId, leftAt: { isNull: true } },
	});
	return rows.sort(
		(a, b) =>
			a.joinedAt.getTime() - b.joinedAt.getTime() || a.id.localeCompare(b.id),
	);
}

/** A Campaign as seen by one of its current Players; anyone else gets NOT_FOUND. */
export async function memberOf(ctx: Authed, campaignId: string) {
	const found = await ctx.db.query.campaign.findFirst({
		where: { id: campaignId },
	});
	const players = found ? await activePlayers(ctx, campaignId) : [];
	const me = players.find((p) => p.userId === ctx.session.user.id);
	if (!found || !me) throw fail("NOT_FOUND", "Campaign not found");
	return { campaign: found, players, me };
}

async function hostOf(ctx: Authed, campaignId: string) {
	const membership = await memberOf(ctx, campaignId);
	if (membership.campaign.hostId !== ctx.session.user.id)
		throw fail("FORBIDDEN", "Only the Host can do this");
	return membership;
}

/** Ending is irreversible: an ended Campaign accepts no further change. */
export function assertNotEnded(c: Campaign) {
	if (c.status === "ended")
		throw fail("PRECONDITION_FAILED", "The Campaign has ended");
}

const setCampaign = async (
	ctx: Authed,
	id: string,
	values: Partial<Campaign>,
) => {
	const [updated] = await ctx.db
		.update(campaign)
		.set(values)
		.where(eq(campaign.id, id))
		.returning();
	if (!updated) throw new Error("Campaign update returned no row");
	return updated;
};

/**
 * A Player leaves or is removed: their Characters are shelved (reclaimable by
 * them), the Host role auto-passes to the longest-standing remaining Player,
 * and an emptied playing Campaign auto-pauses.
 */
async function depart(ctx: Authed, c: Campaign, player: Player) {
	await ctx.db
		.update(campaignPlayer)
		.set({ leftAt: new Date() })
		.where(eq(campaignPlayer.id, player.id));
	await ctx.db
		.update(character)
		.set({ shelved: true })
		.where(
			and(
				eq(character.campaignId, c.id),
				eq(character.playerId, player.userId),
			),
		);
	const remaining = (await activePlayers(ctx, c.id)).filter(
		(p) => p.id !== player.id,
	);
	const values: Partial<Campaign> = {};
	const next = remaining[0];
	if (next && c.hostId === player.userId) values.hostId = next.userId;
	if (!next && c.status === "playing") values.status = "paused";
	return Object.keys(values).length ? setCampaign(ctx, c.id, values) : c;
}

/** A Round opens for Actions now: its Timer restarts and the Timer setting applies from here. */
const openRound = (c: Campaign): Partial<Campaign> => ({
	roundOpenedAt: new Date(),
	roundTimed: c.roundTimer,
	roundCutAt: null,
});

const idInput = z.object({ campaignId: z.string().min(1) });

export const campaignRouter = router({
	/** Any Author of the World may start a Campaign; Campaign Lore is a clone of the World's Lore. */
	create: protectedProcedure
		.input(
			z.object({
				worldId: z.string().min(1),
				name: z.string().trim().min(1).max(120),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			const id = crypto.randomUUID();
			const userId = ctx.session.user.id;
			const [created] = await ctx.db
				.insert(campaign)
				.values({
					id,
					worldId: input.worldId,
					hostId: userId,
					name: input.name,
				})
				.returning();
			if (!created) throw new Error("Campaign insert returned no row");
			try {
				await ctx.db
					.insert(campaignPlayer)
					.values({ id: crypto.randomUUID(), campaignId: id, userId });
				await ctx.lore.cloneWorld(input.worldId, id);
			} catch (error) {
				await ctx.db.delete(campaign).where(eq(campaign.id, id));
				throw error;
			}
			return created;
		}),

	/** The Campaigns the caller currently plays in. */
	list: protectedProcedure.query(async ({ ctx }) => {
		const mine = await ctx.db.query.campaignPlayer.findMany({
			where: { userId: ctx.session.user.id, leftAt: { isNull: true } },
		});
		if (mine.length === 0) return [];
		return ctx.db.query.campaign.findMany({
			where: { id: { in: mine.map((p) => p.campaignId) } },
		});
	}),

	get: protectedProcedure.input(idInput).query(async ({ ctx, input }) => {
		const { campaign: c, players } = await memberOf(ctx, input.campaignId);
		const users = await ctx.db.query.user.findMany({
			where: { id: { in: players.map((p) => p.userId) } },
		});
		const isHost = c.hostId === ctx.session.user.id;
		const invites = isHost
			? await ctx.db.query.campaignInvite.findMany({
					where: { campaignId: c.id, revokedAt: { isNull: true } },
				})
			: [];
		return {
			...c,
			isHost,
			players: players.map((p) => ({
				userId: p.userId,
				name: users.find((u) => u.id === p.userId)?.name ?? "",
				joinedAt: p.joinedAt,
				isHost: p.userId === c.hostId,
			})),
			invites: invites.map((i) => ({ id: i.id, token: i.token })),
		};
	}),

	/** The Host issues a revocable invite link. */
	createInvite: protectedProcedure
		.input(idInput)
		.mutation(async ({ ctx, input }) => {
			const { campaign: c } = await hostOf(ctx, input.campaignId);
			assertNotEnded(c);
			const row = { id: crypto.randomUUID(), token: crypto.randomUUID() };
			await ctx.db.insert(campaignInvite).values({ ...row, campaignId: c.id });
			return row;
		}),

	revokeInvite: protectedProcedure
		.input(idInput.extend({ inviteId: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			await hostOf(ctx, input.campaignId);
			const [revoked] = await ctx.db
				.update(campaignInvite)
				.set({ revokedAt: new Date() })
				.where(
					and(
						eq(campaignInvite.id, input.inviteId),
						eq(campaignInvite.campaignId, input.campaignId),
					),
				)
				.returning();
			if (!revoked) throw fail("NOT_FOUND", "Invite not found");
			return { revoked: revoked.id };
		}),

	/**
	 * Join through an invite link. A Player who left rejoins with their
	 * Character reclaimed (unshelved); a 6th Player is refused.
	 */
	join: protectedProcedure
		.input(z.object({ token: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			const invite = await ctx.db.query.campaignInvite.findFirst({
				where: { token: input.token, revokedAt: { isNull: true } },
			});
			const found =
				invite &&
				(await ctx.db.query.campaign.findFirst({
					where: { id: invite.campaignId },
				}));
			if (!found) throw fail("NOT_FOUND", "This invite is no longer valid");
			assertNotEnded(found);
			const userId = ctx.session.user.id;
			const players = await activePlayers(ctx, found.id);
			if (players.some((p) => p.userId === userId)) return found;
			if (players.length >= MAX_PLAYERS)
				throw fail(
					"FORBIDDEN",
					`The Campaign is full (${MAX_PLAYERS} Players)`,
				);
			const before = await ctx.db.query.campaignPlayer.findFirst({
				where: { campaignId: found.id, userId },
			});
			if (before) {
				await ctx.db
					.update(campaignPlayer)
					.set({ leftAt: null, joinedAt: new Date() })
					.where(eq(campaignPlayer.id, before.id));
			} else {
				await ctx.db.insert(campaignPlayer).values({
					id: crypto.randomUUID(),
					campaignId: found.id,
					userId,
				});
			}
			await ctx.db
				.update(character)
				.set({ shelved: false })
				.where(
					and(
						eq(character.campaignId, found.id),
						eq(character.playerId, userId),
					),
				);
			// A Campaign whose Host left and who nobody replaced gets this Player as Host.
			const hostStillIn = players.some((p) => p.userId === found.hostId);
			return hostStillIn
				? found
				: setCampaign(ctx, found.id, { hostId: userId });
		}),

	/** Leaving shelves the Character; the Host leaving passes the role on. */
	leave: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		const { campaign: c, me } = await memberOf(ctx, input.campaignId);
		return depart(ctx, c, me);
	}),

	remove: protectedProcedure
		.input(idInput.extend({ userId: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			const { campaign: c, players } = await hostOf(ctx, input.campaignId);
			assertNotEnded(c);
			if (input.userId === ctx.session.user.id)
				throw fail(
					"BAD_REQUEST",
					"The Host leaves instead of removing themselves",
				);
			const target = players.find((p) => p.userId === input.userId);
			if (!target) throw fail("NOT_FOUND", "Not a Player of this Campaign");
			return depart(ctx, c, target);
		}),

	transferHost: protectedProcedure
		.input(idInput.extend({ userId: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			const { campaign: c, players } = await hostOf(ctx, input.campaignId);
			assertNotEnded(c);
			if (input.userId === c.hostId)
				throw fail("BAD_REQUEST", "They are already the Host");
			if (!players.some((p) => p.userId === input.userId))
				throw fail("BAD_REQUEST", "The new Host must be a Player");
			return setCampaign(ctx, c.id, { hostId: input.userId });
		}),

	/** Needs the Host's own validated Character; locks validated Characters (#15). */
	start: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		const { campaign: c } = await hostOf(ctx, input.campaignId);
		if (c.status !== "lobby")
			throw fail("PRECONDITION_FAILED", "The Campaign already started");
		const mine = await ctx.db.query.character.findMany({
			where: { campaignId: c.id, playerId: c.hostId, validated: true },
		});
		if (!mine.some((ch) => !ch.shelved))
			throw fail(
				"PRECONDITION_FAILED",
				"The Host needs a validated Character to start",
			);
		await ctx.db
			.update(character)
			.set({ locked: true })
			.where(
				and(eq(character.campaignId, c.id), eq(character.validated, true)),
			);
		return setCampaign(ctx, c.id, {
			status: "playing",
			startedAt: new Date(),
			...openRound(c),
		});
	}),

	/**
	 * Marks the Campaign paused; the Round loop freezes at its next safe point
	 * (between Rounds, or once an in-flight resolution lands) when it sees it.
	 */
	pause: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		const { campaign: c } = await hostOf(ctx, input.campaignId);
		if (c.status !== "playing")
			throw fail("PRECONDITION_FAILED", "Only a playing Campaign can pause");
		return setCampaign(ctx, c.id, { status: "paused" });
	}),

	resume: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		const { campaign: c } = await hostOf(ctx, input.campaignId);
		if (c.status !== "paused")
			throw fail("PRECONDITION_FAILED", "Only a paused Campaign can resume");
		// The Round Timer restarts: time spent paused is not the Players' to lose.
		return setCampaign(ctx, c.id, { status: "playing", ...openRound(c) });
	}),

	/** Irreversible. Lore, Promotion and the read-only Journal survive; no play resumes. */
	end: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		const { campaign: c } = await hostOf(ctx, input.campaignId);
		assertNotEnded(c);
		return setCampaign(ctx, c.id, { status: "ended", endedAt: new Date() });
	}),

	/** The settings catalog is closed: Round Timer and wait-for-replacement only. */
	updateSettings: protectedProcedure
		.input(
			idInput.extend({
				roundTimer: z.boolean().optional(),
				waitForReplacement: z.boolean().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const { campaign: c } = await hostOf(ctx, input.campaignId);
			assertNotEnded(c);
			const values: Partial<Campaign> = {};
			if (input.roundTimer !== undefined) values.roundTimer = input.roundTimer;
			if (input.waitForReplacement !== undefined)
				values.waitForReplacement = input.waitForReplacement;
			return Object.keys(values).length ? setCampaign(ctx, c.id, values) : c;
		}),

	/** The Campaigns started from a World, for its Authors (the workspace scope switch). */
	forWorld: protectedProcedure
		.input(z.object({ worldId: z.string().min(1) }))
		.query(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			const rows = await ctx.db.query.campaign.findMany({
				where: { worldId: input.worldId },
			});
			return rows.map((c) => ({ id: c.id, name: c.name, status: c.status }));
		}),

	/** Campaign Lore for the World's current Authors, ended Campaigns included (for Promotion). */
	lore: protectedProcedure.input(idInput).query(async ({ ctx, input }) => {
		const found = await ctx.db.query.campaign.findFirst({
			where: { id: input.campaignId },
		});
		if (!found) throw fail("NOT_FOUND", "Campaign not found");
		await ownedWorld(ctx, found.worldId);
		return ctx.lore.listEntries(found.id);
	}),
});
