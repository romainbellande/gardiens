import { initTRPC, TRPCError } from "@trpc/server";

import type { Context } from "./context";

export const t = initTRPC.context<Context>().create({
	// The message of an error nobody planned can hold a whole SQL query, the next
	// Event included, and in development its stack repeats it.
	errorFormatter: ({ shape, error }) =>
		error.code === "INTERNAL_SERVER_ERROR"
			? {
					...shape,
					message: "Internal server error",
					data: { ...shape.data, stack: undefined },
				}
			: shape,
});

export const router = t.router;

export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
	if (!ctx.session) {
		throw new TRPCError({
			code: "UNAUTHORIZED",
			message: "Authentication required",
			cause: "No session",
		});
	}
	return next({
		ctx: {
			...ctx,
			session: ctx.session,
		},
	});
});
