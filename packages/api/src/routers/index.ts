import { protectedProcedure, publicProcedure, router } from "../index";
import { characterRouter } from "./character";
import { worldRouter } from "./world";

export const appRouter = router({
	healthCheck: publicProcedure.query(() => {
		return "OK";
	}),
	character: characterRouter,
	world: worldRouter,
	privateData: protectedProcedure.query(({ ctx }) => {
		return {
			message: "This is private",
			user: ctx.session.user,
		};
	}),
});
export type AppRouter = typeof appRouter;
