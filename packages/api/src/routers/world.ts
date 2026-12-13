import { world } from "@gardiens/db/schema/world";
import { LoreNotFoundError, LoreValidationError } from "@gardiens/lore";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";

import type { Context } from "../context";
import { protectedProcedure, router } from "../index";

type Authed = Context & { session: NonNullable<Context["session"]> };

const authorOf = (ctx: Authed) => ({
	name: ctx.session.user.name,
	email: ctx.session.user.email,
});

/** Map Lore store errors onto tRPC codes (field errors travel in `data.fieldErrors`). */
async function loreCall<T>(fn: () => Promise<T>): Promise<T> {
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
		if (cause instanceof LoreNotFoundError) {
			throw new TRPCError({ code: "NOT_FOUND", message: cause.message, cause });
		}
		throw cause;
	}
}

/** Only the World's Author may touch its Lore; anyone else gets NOT_FOUND. */
async function ownedWorld(ctx: Authed, worldId: string) {
	const found = await ctx.db.query.world.findFirst({
		where: { id: worldId, authorId: ctx.session.user.id },
	});
	if (!found)
		throw new TRPCError({ code: "NOT_FOUND", message: "World not found" });
	return found;
}

const worldInput = z.object({ worldId: z.string().min(1) });
const pathInput = worldInput.extend({ path: z.string().min(1) });

export const worldRouter = router({
	create: protectedProcedure
		.input(z.object({ name: z.string().trim().min(1).max(120) }))
		.mutation(async ({ ctx, input }) => {
			const id = crypto.randomUUID();
			const [created] = await ctx.db
				.insert(world)
				.values({ id, name: input.name, authorId: ctx.session.user.id })
				.returning();
			if (!created) throw new Error("World insert returned no row");
			try {
				const commitId = await loreCall(() =>
					ctx.lore.createWorld(id, input.name, authorOf(ctx)),
				);
				return { ...created, commitId };
			} catch (error) {
				await ctx.db.delete(world).where(eq(world.id, id));
				throw error;
			}
		}),

	list: protectedProcedure.query(({ ctx }) =>
		ctx.db.query.world.findMany({ where: { authorId: ctx.session.user.id } }),
	),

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
				ctx.lore.writeEntry(
					input.worldId,
					input.path,
					{ frontmatter: input.frontmatter, body: input.body },
					authorOf(ctx),
				),
			);
		}),
});
