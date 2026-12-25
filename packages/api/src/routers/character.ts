import { character } from "@gardiens/db/schema/character";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
	backstorySchema,
	type Character,
	characterSchema,
	nameSchema,
	type Sheet,
} from "../character";
import type { Context } from "../context";
import { protectedProcedure, router } from "../index";
import { BACKGROUND_KEYS, CLASS_KEYS, SKILL_KEYS } from "../srd";
import {
	answersSchema,
	rankAbilities,
	storyQuestions,
} from "../story-questions";

const skillChoiceSchema = z.object({
	class: z.enum(CLASS_KEYS),
	background: z.enum(BACKGROUND_KEYS),
});

const picksSchema = skillChoiceSchema.extend({
	/** Slug of the Lore. */
	lore: z.string(),
	/** Name of the race within the Lore. */
	race: z.string(),
	answers: answersSchema,
	classSkills: z.array(z.enum(SKILL_KEYS)),
});

const newCharacterSchema = picksSchema.extend({
	/** 128 random bits, new for each Character the Player wants. */
	key: z.hex().length(32),
	name: nameSchema,
	backstory: backstorySchema,
});

function findLore({ lores }: Pick<Context, "lores">, slug: string) {
	const lore = lores.get(slug);
	if (!lore)
		throw new TRPCError({ code: "NOT_FOUND", message: "No such Lore" });
	return lore;
}

async function computeSheet(
	ctx: Pick<Context, "lores" | "rules">,
	picks: z.infer<typeof picksSchema>,
): Promise<Sheet> {
	const race = findLore(ctx, picks.lore).races.find(
		({ name }) => name === picks.race,
	);
	if (!race) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "This race is not one of the Lore",
		});
	}
	return ctx.rules.computeSheet({
		class: picks.class,
		species: race.species,
		background: picks.background,
		ranking: rankAbilities(picks.answers),
		classSkills: picks.classSkills,
	});
}

export const characterRouter = router({
	/** The scenes that decide the abilities, for `answers`. */
	storyQuestions: protectedProcedure.query(() => storyQuestions),

	/** What `classSkills` must be picked from. */
	skillChoice: protectedProcedure
		.input(skillChoiceSchema)
		.query(({ ctx, input }) => ctx.rules.skillChoice(input)),

	/** The sheet these picks would give. Nothing is saved. */
	previewSheet: protectedProcedure
		.input(picksSchema)
		.query(({ ctx, input }) => computeSheet(ctx, input)),

	/**
	 * Safe to ask again when the answer got lost: a key that was already used gives
	 * the Character it created.
	 */
	create: protectedProcedure
		.input(newCharacterSchema)
		.mutation(async ({ ctx, input }): Promise<Character> => {
			const playerId = ctx.session.user.id;
			const { answers, classSkills, key: creationKey, ...choices } = input;
			const findCreated = () =>
				ctx.db.query.character.findFirst({ where: { playerId, creationKey } });

			const existing = await findCreated();
			if (existing) return characterSchema.parse(existing);

			const sheet = await computeSheet(ctx, input);
			const [created] = await ctx.db
				.insert(character)
				.values({ ...choices, playerId, creationKey, sheet })
				.onConflictDoNothing()
				.returning();
			// The same request may have been faster on another connection.
			return characterSchema.parse(created ?? (await findCreated()));
		}),

	/** The Player's own Characters for one Lore, the newest first. */
	list: protectedProcedure
		.input(z.object({ lore: z.string() }))
		.query(async ({ ctx, input }) => {
			const { slug } = findLore(ctx, input.lore);
			const characters = await ctx.db.query.character.findMany({
				where: { playerId: ctx.session.user.id, lore: slug },
				orderBy: { createdAt: "desc" },
			});
			return characters.map((found) =>
				characterSchema.omit({ backstory: true, sheet: true }).parse(found),
			);
		}),

	get: protectedProcedure
		.input(z.object({ id: z.string() }))
		.query(({ ctx, input }) =>
			findCharacter(ctx.db, ctx.session.user.id, input.id),
		),
});

/** One of the Player's own Characters. Anyone else's is not found. */
export async function findCharacter(
	db: Context["db"],
	playerId: string,
	id: string,
): Promise<Character> {
	// Some texts that are not an id make Postgres fail instead of finding nothing.
	const found =
		z.uuid().safeParse(id).success &&
		(await db.query.character.findFirst({ where: { id, playerId } }));
	if (!found) {
		throw new TRPCError({ code: "NOT_FOUND", message: "No such Character" });
	}
	return characterSchema.parse(found);
}
