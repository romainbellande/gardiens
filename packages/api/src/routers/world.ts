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

const worldInput = z.object({
	worldId: z.string().min(1),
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
			await ownedWorld(ctx, input.worldId);
			return loreCall(() => ctx.lore.listEntries(input.worldId));
		}),

	entry: protectedProcedure.input(pathInput).query(async ({ ctx, input }) => {
		await ownedWorld(ctx, input.worldId);
		return loreCall(() => ctx.lore.readEntry(input.worldId, input.path));
	}),

	writeEntry: protectedProcedure
		.input(pathInput.extend({ frontmatter: z.unknown(), body: z.string() }))
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			return loreCall(() =>
				ctx.sessions.writeEntry(
					input.worldId,
					input.path,
					{ frontmatter: input.frontmatter, body: input.body },
					holderOf(ctx, input),
				),
			);
		}),

	createEntry: protectedProcedure
		.input(pathInput.extend({ frontmatter: z.unknown(), body: z.string() }))
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			return loreCall(() =>
				ctx.sessions.createEntry(
					input.worldId,
					input.path,
					{ frontmatter: input.frontmatter, body: input.body },
					holderOf(ctx, input),
				),
			);
		}),

	/** Active edit locks, for the tree badges. */
	locks: protectedProcedure.input(worldInput).query(async ({ ctx, input }) => {
		await ownedWorld(ctx, input.worldId);
		return ctx.sessions.locks(input.worldId);
	}),

	/** Enter edit mode: takes the lock (CONFLICT "X is editing" if held) and returns the Entry. */
	openEdit: protectedProcedure
		.input(pathInput)
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			return loreCall(() =>
				ctx.sessions.open(input.worldId, input.path, holderOf(ctx, input)),
			);
		}),

	/** Autosave of the full source (frontmatter included); renews the lease, commits nothing. */
	saveDraft: protectedProcedure
		.input(pathInput.extend({ content: z.string() }))
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			return loreCall(() =>
				ctx.sessions.save(
					input.worldId,
					input.path,
					holderOf(ctx, input),
					input.content,
				),
			);
		}),

	heartbeat: protectedProcedure
		.input(pathInput)
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			return loreCall(() =>
				ctx.sessions.heartbeat(input.worldId, input.path, holderOf(ctx, input)),
			);
		}),

	/** Leave edit mode: saves the final buffer, commits the session (one commit), releases the lock. */
	closeEdit: protectedProcedure
		.input(pathInput.extend({ content: z.string().optional() }))
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			return loreCall(() =>
				ctx.sessions.close(
					input.worldId,
					input.path,
					holderOf(ctx, input),
					input.content,
				),
			);
		}),

	/** Entries linking to `path`: shown in the links panel and before a delete. */
	inbound: protectedProcedure.input(pathInput).query(async ({ ctx, input }) => {
		await ownedWorld(ctx, input.worldId);
		return loreCall(() => ctx.lore.inboundLinks(input.worldId, input.path));
	}),

	renameEntry: protectedProcedure
		.input(
			worldInput.extend({ from: z.string().min(1), to: z.string().min(1) }),
		)
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			return loreCall(() =>
				ctx.sessions.renameEntry(
					input.worldId,
					input.from,
					input.to,
					holderOf(ctx, input),
				),
			);
		}),

	deleteEntry: protectedProcedure
		.input(pathInput)
		.mutation(async ({ ctx, input }) => {
			await ownedWorld(ctx, input.worldId);
			return loreCall(() =>
				ctx.sessions.deleteEntry(
					input.worldId,
					input.path,
					holderOf(ctx, input),
				),
			);
		}),

	/** Live "entry changed" / lock events for a World. */
	events: protectedProcedure.input(worldInput).subscription(async function* ({
		ctx,
		input,
		signal,
	}) {
		await ownedWorld(ctx, input.worldId);
		const queue: LoreEvent[] = [];
		let wake: (() => void) | undefined;
		const stop = ctx.sessions.subscribe((event) => {
			if (event.worldId !== input.worldId) return;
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
