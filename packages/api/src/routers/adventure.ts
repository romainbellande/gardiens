import { adventure } from "@gardiens/db/schema/adventure";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { chapterSchema } from "../chapter";
import { characterSchema } from "../character";
import type { Context } from "../context";
import { creationKeySchema } from "../creation-key";
import { retryGeneration, startGeneration, statusNow } from "../generation";
import { protectedProcedure, router } from "../index";
import { findCharacter } from "./character";
import { findLore } from "./lore";

const newAdventureSchema = z.object({
	key: creationKeySchema,
	/** Id of one of the Player's Characters. The Lore is the Character's. */
	character: z.string(),
});

const heroSchema = characterSchema.pick({
	id: true,
	name: true,
	race: true,
	class: true,
	background: true,
});

export const adventureRouter = router({
	/**
	 * Gives the id at once, while the first Chapter is written in the background:
	 * `get` tells when it is ready. Safe to ask again with the same key.
	 */
	create: protectedProcedure
		.input(newAdventureSchema)
		.mutation(async ({ ctx, input }): Promise<{ id: string }> => {
			const playerId = ctx.session.user.id;
			const character = await findCharacter(ctx.db, playerId, input.character);
			const lore = findLore(ctx.lores, character.lore);

			const [created] = await ctx.db
				.insert(adventure)
				.values({
					playerId,
					lore: lore.slug,
					characterId: character.id,
					creationKey: input.key,
				})
				.onConflictDoNothing()
				.returning({ id: adventure.id, generation: adventure.generation });
			if (created) {
				const { id, generation } = created;
				startGeneration(ctx, { adventureId: id, generation, lore, character });
				return { id };
			}
			const existing = await ctx.db.query.adventure.findFirst({
				columns: { id: true },
				where: { playerId, creationKey: input.key },
			});
			if (!existing) throw new Error("The Adventure in conflict has gone");
			return existing;
		}),

	/**
	 * Has the Chapter written again after a failure. Does nothing in any other
	 * state, so it is safe to ask twice: `get` tells what is going on.
	 */
	retry: protectedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ ctx, input }): Promise<void> => {
			const found = await findAdventure(ctx.db, ctx.session.user.id, input.id);
			await retryGeneration(ctx, {
				adventureId: found.id,
				lore: findLore(ctx.lores, found.lore),
				character: characterSchema.parse(found.character),
			});
		}),

	/** The Player's own Adventures, the newest first. */
	list: protectedProcedure.query(async ({ ctx }) => {
		const adventures = await ctx.db.query.adventure.findMany({
			where: { playerId: ctx.session.user.id },
			orderBy: { createdAt: "desc" },
			with: { character: true },
			extras: { statusNow },
		});
		return adventures.map(({ id, statusNow, lore, character, createdAt }) => ({
			id,
			status: statusNow,
			lore: describeLore(ctx.lores, lore),
			character: heroSchema.parse(character),
			createdAt,
		}));
	}),

	/**
	 * What the Player can know now: the Event they have reached and what its
	 * Choices say, or no Chapter until there is one.
	 */
	get: protectedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ ctx, input }) => {
			const found = await findAdventure(ctx.db, ctx.session.user.id, input.id);
			const { id, statusNow, lore, character, currentEvent } = found;
			const [stored] = found.chapters;
			return {
				id,
				status: statusNow,
				lore: describeLore(ctx.lores, lore),
				character: heroSchema.parse(character),
				chapter: stored ? showChapter(stored.document, currentEvent) : null,
			};
		}),
});

/**
 * One of the Player's own Adventures, with `statusNow` to read instead of
 * `status`. Anyone else's is not found.
 */
async function findAdventure(db: Context["db"], playerId: string, id: string) {
	// Some texts that are not an id make Postgres fail instead of finding nothing.
	const found =
		z.uuid().safeParse(id).success &&
		(await db.query.adventure.findFirst({
			where: { id, playerId },
			with: { character: true, chapters: { where: { number: 1 } } },
			extras: { statusNow },
		}));
	if (!found) {
		throw new TRPCError({ code: "NOT_FOUND", message: "No such Adventure" });
	}
	return found;
}

/** An Adventure outlives its Lore, whose file someone may remove. */
function describeLore(lores: Context["lores"], slug: string) {
	return { slug, title: lores.get(slug)?.title ?? slug };
}

/**
 * The part of a Chapter that may leave the server. Where the Choices lead and the
 * difficulty of their tests stay behind, and so does the id of the Event, which
 * the model chose and which can tell where in the story it stands.
 */
function showChapter(document: unknown, currentEvent: string | null) {
	const { title, events } = chapterSchema.parse(document);
	const event = events.find(({ id }) => id === currentEvent);
	if (!event) throw new Error(`The Chapter has no Event "${currentEvent}"`);
	return {
		title,
		event: {
			text: event.text,
			choices: event.choices.map((choice) => ({
				id: choice.id,
				text: choice.text,
				/** The skill it puts to the test, if any. */
				skill: "test" in choice ? choice.test.skill : null,
			})),
		},
	};
}
