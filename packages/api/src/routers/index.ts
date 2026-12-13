import { protectedProcedure, publicProcedure, router } from "../index";
import { worldRouter } from "./world";

export const appRouter = router({
	healthCheck: publicProcedure.query(() => {
		return "OK";
	}),
	world: worldRouter,
	privateData: protectedProcedure.query(({ ctx }) => {
		return {
			message: "This is private",
			user: ctx.session.user,
		};
	}),
});
export type AppRouter = typeof appRouter;
