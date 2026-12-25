import { TRPCError } from "@trpc/server";

import { protectedProcedure, router } from "../index";
import type { Lores } from "../lores";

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

export function findLore(lores: Lores, slug: string) {
	const lore = lores.get(slug);
	if (!lore)
		throw new TRPCError({ code: "NOT_FOUND", message: "No such Lore" });
	return lore;
}
