import { LoreLockedError, LoreValidationError } from "@gardiens/lore";
import { initTRPC, TRPCError } from "@trpc/server";

import type { Context } from "./context";

export const t = initTRPC.context<Context>().create({
	errorFormatter({ shape, error }) {
		return {
			...shape,
			data: {
				...shape.data,
				fieldErrors:
					error.cause instanceof LoreValidationError
						? error.cause.errors
						: undefined,
				/** Who holds the edit lock, so the client words the refusal itself. */
				lock:
					error.cause instanceof LoreLockedError
						? { holder: error.cause.holder, ownTab: error.cause.ownTab }
						: undefined,
			},
		};
	},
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
