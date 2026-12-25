import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { Context } from "../context";
import { protectedProcedure, router } from "../index";
import {
	ABILITY_KEYS,
	BACKGROUND_KEYS,
	CLASS_KEYS,
	type Species,
} from "../srd";

const picksSchema = z.object({
	/** Slug of the Lore. */
	lore: z.string(),
	/** Name of the race within the Lore. */
	race: z.string(),
	class: z.enum(CLASS_KEYS),
	background: z.enum(BACKGROUND_KEYS),
});

/** The rules behind a race, which must be one of the Lore. */
function findSpecies(
	{ lores }: Context,
	picks: { lore: string; race: string },
): Species {
	const lore = lores.get(picks.lore);
	if (!lore)
		throw new TRPCError({ code: "NOT_FOUND", message: "No such Lore" });
	const race = lore.races.find(({ name }) => name === picks.race);
	if (!race) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "This race is not one of the Lore",
		});
	}
	return race.species;
}

export const characterRouter = router({
	/** The sheet these picks would give. Nothing is saved. */
	previewSheet: protectedProcedure.input(picksSchema).query(({ ctx, input }) =>
		ctx.rules.computeSheet({
			class: input.class,
			species: findSpecies(ctx, input),
			background: input.background,
			// Nothing asks the Player yet which abilities they favour.
			ranking: ABILITY_KEYS,
		}),
	),
});
