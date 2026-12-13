import { world, worldAuthor } from "@gardiens/db/schema/world";
import {
	type LoreEvent,
	LoreLockedError,
	LoreLockLostError,
	LoreNotFoundError,
	LoreValidationError,
} from "@gardiens/lore";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import type { Context } from "../context";
import { protectedProcedure, router } from "../index";

type Authed = Context & { session: NonNullable<Context["session"]> };

const authorOf = (ctx: Authed) => ({
	id: ctx.session.user.id,
	name: ctx.session.user.name,
	email: ctx.session.user.email,
});

/** The Author plus the browser tab (`sessionId`) acting for them: locks belong to one tab. */
export const holderOf = (ctx: Authed, input: { sessionId?: string }) => ({
	...authorOf(ctx),
	sessionId: input.sessionId,
});

/** Map Lore store errors onto tRPC codes (field errors travel in `data.fieldErrors`). */
export async function loreCall<T>(fn: () => Promise<T>): Promise<T> {
	try {
		return await fn();
	} catch (cause) {
		if (cause instanceof LoreValidationError) {
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: cause.message,
				cause,
			});
		}
		if (cause instanceof LoreLockedError) {
			throw new TRPCError({ code: "CONFLICT", message: cause.message, cause });
		}
		if (cause instanceof LoreLockLostError) {
			throw new TRPCError({
				code: "PRECONDITION_FAILED",
				message: cause.message,
				cause,
			});
		}
		if (cause instanceof LoreNotFoundError) {
			throw new TRPCError({ code: "NOT_FOUND", message: cause.message, cause });
		}
		throw cause;
	}
}

/**
 * Every Author of a World is equal: any may touch its Lore and its Authorship.
 * Anyone else gets NOT_FOUND. Checked on each call, so Campaign Lore access that
 * relies on it tracks Authorship dynamically.
 */
export async function ownedWorld(ctx: Authed, worldId: string) {
	const author = await ctx.db.query.worldAuthor.findFirst({
		where: { worldId, userId: ctx.session.user.id },
	});
	const found =
		author && (await ctx.db.query.world.findFirst({ where: { id: worldId } }));
	if (!found)
		throw new TRPCError({ code: "NOT_FOUND", message: "World not found" });
	return found;
}

/**
 * The Lore an Author works on: the World's, or one of its Campaigns' when `campaignId`
 * is given. Only Authors of the World get in; an ended Campaign is read-only.
 */
export async function loreScope(
	ctx: Authed,
	input: { worldId: string; campaignId?: string },
) {
	await ownedWorld(ctx, input.worldId);
	if (!input.campaignId)
		return {
			id: input.worldId,
			store: ctx.lore,
			sessions: ctx.sessions,
			readOnly: false,
		};
	const found = await ctx.db.query.campaign.findFirst({
		where: { id: input.campaignId, worldId: input.worldId },
	});
	if (!found)
		throw new TRPCError({ code: "NOT_FOUND", message: "Campaign not found" });
	return {
		id: found.id,
		store: ctx.campaignLore,
		sessions: ctx.campaignSessions,
		readOnly: found.status === "ended",
	};
}

/** Like `loreScope`, for calls that change Lore: refused on an ended Campaign. */
async function writableScope(
	ctx: Authed,
	input: { worldId: string; campaignId?: string },
) {
	const scope = await loreScope(ctx, input);
	if (scope.readOnly)
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "The Campaign has ended",
		});
	return scope;
}

const worldInput = z.object({
	worldId: z.string().min(1),
	/** Work on this Campaign's Lore instead of the World's. */
	campaignId: z.string().min(1).optional(),
	/** Per-tab id sent by the web app; a lock is held by one user in one tab. */
	sessionId: z.string().min(1).max(64).optional(),
});
const pathInput = worldInput.extend({ path: z.string().min(1) });

export const worldRouter = router({
	create: protectedProcedure
		.input(z.object({ name: z.string().trim().min(1).max(120) }))
		.mutation(async ({ ctx, input }) => {
			const id = crypto.randomUUID();
			const [created] = await ctx.db
				.insert(world)
				.values({ id, name: input.name })
				.returning();
			if (!created) throw new Error("World insert returned no row");
			try {
				await ctx.db
					.insert(worldAuthor)
					.values({ worldId: id, userId: ctx.session.user.id });
				const commitId = await loreCall(() =>
					ctx.lore.createWorld(id, input.name, authorOf(ctx)),
				);
				return { ...created, commitId };
			} catch (error) {
				await ctx.db.delete(world).where(eq(world.id, id));
				throw error;
			}
		}),

	list: protectedProcedure.query(async ({ ctx }) => {
		const mine = await ctx.db.query.worldAuthor.findMany({
			where: { userId: ctx.session.user.id },
		});
		if (mine.length === 0) return [];
		return ctx.db.query.world.findMany({
			where: { id: { in: mine.map((a) => a.worldId) } },
		});
	}),

	/** The World's Authors, all equal. */
	authors: protectedProcedure
		.input(worldInput)
		.query(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			const rows = await ctx.db.query.worldAuthor.findMany({
				where: { worldId: input.worldId },
			});
			const users = await ctx.db.query.user.findMany({
				where: { id: { in: rows.map((r) => r.userId) } },
			});
			return rows.map((r) => ({
				userId: r.userId,
				name: users.find((u) => u.id === r.userId)?.name ?? "",
			}));
		}),

	/** Any Author may make another account an Author, by email. */
	addAuthor: protectedProcedure
		.input(worldInput.extend({ email: z.string().trim().email() }))
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			const account = await ctx.db.query.user.findFirst({
				where: { email: input.email.toLowerCase() },
			});
			if (!account)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "No account with that email",
				});
			const existing = await ctx.db.query.worldAuthor.findFirst({
				where: { worldId: input.worldId, userId: account.id },
			});
			if (!existing)
				await ctx.db
					.insert(worldAuthor)
					.values({ worldId: input.worldId, userId: account.id });
			return { userId: account.id, name: account.name };
		}),

	/** Any Author may remove any Author, themselves included, but never the last one. */
	removeAuthor: protectedProcedure
		.input(worldInput.extend({ userId: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			const authors = await ctx.db.query.worldAuthor.findMany({
				where: { worldId: input.worldId },
			});
			if (!authors.some((a) => a.userId === input.userId))
				throw new TRPCError({ code: "NOT_FOUND", message: "Not an Author" });
			if (authors.length <= 1)
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message: "A World keeps at least one Author",
				});
			await ctx.db
				.delete(worldAuthor)
				.where(
					and(
						eq(worldAuthor.worldId, input.worldId),
						eq(worldAuthor.userId, input.userId),
					),
				);
			return { removed: input.userId };
		}),

	entries: protectedProcedure
		.input(worldInput)
		.query(async ({ ctx, input }) => {
			const scope = await loreScope(ctx, input);
			return loreCall(() => scope.store.listEntries(scope.id));
		}),

	entry: protectedProcedure.input(pathInput).query(async ({ ctx, input }) => {
		const scope = await loreScope(ctx, input);
		return loreCall(() => scope.store.readEntry(scope.id, input.path));
	}),

	writeEntry: protectedProcedure
		.input(pathInput.extend({ frontmatter: z.unknown(), body: z.string() }))
		.mutation(async ({ ctx, input }) => {
			const scope = await writableScope(ctx, input);
			return loreCall(() =>
				scope.sessions.writeEntry(
					scope.id,
					input.path,
					{ frontmatter: input.frontmatter, body: input.body },
					holderOf(ctx, input),
				),
			);
		}),

	createEntry: protectedProcedure
		.input(pathInput.extend({ frontmatter: z.unknown(), body: z.string() }))
		.mutation(async ({ ctx, input }) => {
			const scope = await writableScope(ctx, input);
			return loreCall(() =>
				scope.sessions.createEntry(
					scope.id,
					input.path,
					{ frontmatter: input.frontmatter, body: input.body },
					holderOf(ctx, input),
				),
			);
		}),

	/** Active edit locks, for the tree badges. */
	locks: protectedProcedure.input(worldInput).query(async ({ ctx, input }) => {
		const scope = await loreScope(ctx, input);
		return scope.sessions.locks(scope.id);
	}),

	/** Enter edit mode: takes the lock (CONFLICT "X is editing" if held) and returns the Entry. */
	openEdit: protectedProcedure
		.input(pathInput)
		.mutation(async ({ ctx, input }) => {
			const scope = await writableScope(ctx, input);
			return loreCall(() =>
				scope.sessions.open(scope.id, input.path, holderOf(ctx, input)),
			);
		}),

	/** Autosave of the full source (frontmatter included); renews the lease, commits nothing. */
	saveDraft: protectedProcedure
		.input(pathInput.extend({ content: z.string() }))
		.mutation(async ({ ctx, input }) => {
			const scope = await writableScope(ctx, input);
			return loreCall(() =>
				scope.sessions.save(
					scope.id,
					input.path,
					holderOf(ctx, input),
					input.content,
				),
			);
		}),

	heartbeat: protectedProcedure
		.input(pathInput)
		.mutation(async ({ ctx, input }) => {
			const scope = await writableScope(ctx, input);
			return loreCall(() =>
				scope.sessions.heartbeat(scope.id, input.path, holderOf(ctx, input)),
			);
		}),

	/** Leave edit mode: saves the final buffer, commits the session (one commit), releases the lock. */
	closeEdit: protectedProcedure
		.input(pathInput.extend({ content: z.string().optional() }))
		.mutation(async ({ ctx, input }) => {
			const scope = await loreScope(ctx, input);
			return loreCall(() =>
				scope.sessions.close(
					scope.id,
					input.path,
					holderOf(ctx, input),
					scope.readOnly ? undefined : input.content,
				),
			);
		}),

	/** Entries linking to `path`: shown in the links panel and before a delete. */
	inbound: protectedProcedure.input(pathInput).query(async ({ ctx, input }) => {
		const scope = await loreScope(ctx, input);
		return loreCall(() => scope.store.inboundLinks(scope.id, input.path));
	}),

	renameEntry: protectedProcedure
		.input(
			worldInput.extend({ from: z.string().min(1), to: z.string().min(1) }),
		)
		.mutation(async ({ ctx, input }) => {
			const scope = await writableScope(ctx, input);
			return loreCall(() =>
				scope.sessions.renameEntry(
					scope.id,
					input.from,
					input.to,
					holderOf(ctx, input),
				),
			);
		}),

	deleteEntry: protectedProcedure
		.input(pathInput)
		.mutation(async ({ ctx, input }) => {
			const scope = await writableScope(ctx, input);
			return loreCall(() =>
				scope.sessions.deleteEntry(scope.id, input.path, holderOf(ctx, input)),
			);
		}),

	/** Live "entry changed" / lock events for a World. */
	events: protectedProcedure.input(worldInput).subscription(async function* ({
		ctx,
		input,
		signal,
	}) {
		const scope = await loreScope(ctx, input);
		const queue: LoreEvent[] = [];
		let wake: (() => void) | undefined;
		const stop = scope.sessions.subscribe((event) => {
			if (event.worldId !== scope.id) return;
			queue.push(event);
			wake?.();
		});
		try {
			while (!signal?.aborted) {
				const next = queue.shift();
				if (next) yield next;
				else
					await new Promise<void>((resolve) => {
						wake = resolve;
						signal?.addEventListener("abort", () => resolve(), { once: true });
					});
			}
		} finally {
			stop();
		}
	}),
});
