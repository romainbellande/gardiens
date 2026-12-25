import { protectedProcedure, router } from "../index";

export const loreRouter = router({
	/** Only what a Player may know: the body holds the secrets of the story. */
	list: protectedProcedure.query(({ ctx }) =>
		Array.from(ctx.lores.values(), ({ slug, title, pitch, races }) => ({
			slug,
			title,
			pitch,
			races,
		})),
	),
});
