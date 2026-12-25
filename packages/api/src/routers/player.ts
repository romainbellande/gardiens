import { protectedProcedure, router } from "../index";

export const playerRouter = router({
	me: protectedProcedure.query(({ ctx }) => {
		const { id, email, name } = ctx.session.user;
		return { id, email, name };
	}),
});
