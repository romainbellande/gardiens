import { adventure, turn } from "@gardiens/db/schema/adventure";
import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { type Chapter, chapterSchema } from "../chapter";
import { characterSchema } from "../character";
import type { Context } from "../context";
import { creationKeySchema } from "../creation-key";
import {
	claimGeneration,
	retryGeneration,
	startGeneration,
	statusNow,
} from "../generation";
import { protectedProcedure, router } from "../index";
import { type Roll, rollSchema, rollSkillTest } from "../skill-test";
import { findCharacter } from "./character";
import { findLore } from "./lore";

const newAdventureSchema = z.object({
	key: creationKeySchema,
	/** Id of one of the Player's Characters. The Lore is the Character's. */
	character: z.string(),
});

const newTurnSchema = z.object({
	/** Id of the Adventure. */
	id: z.string(),
	/** The Turn the Player believes they are playing, from `chapter.turn`. */
	turn: z.number(),
	/** Id of a Choice of the current Event. */
	choice: z.string(),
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
	 * TOO_MANY_REQUESTS while the Player already has several being written.
	 */
	create: protectedProcedure
		.input(newAdventureSchema)
		.mutation(async ({ ctx, input }): Promise<{ id: string }> => {
			const playerId = ctx.session.user.id;
			const character = await findCharacter(ctx.db, playerId, input.character);
			const lore = findLore(ctx.lores, character.lore);

			const created = await claimGeneration(ctx.db, playerId, async (tx) => {
				const [inserted] = await tx
					.insert(adventure)
					.values({
						playerId,
						lore: lore.slug,
						characterId: character.id,
						creationKey: input.key,
					})
					.onConflictDoNothing()
					.returning({ id: adventure.id, generation: adventure.generation });
				return inserted;
			});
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
	 * TOO_MANY_REQUESTS as for `create`.
	 */
	retry: protectedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ ctx, input }): Promise<void> => {
			const playerId = ctx.session.user.id;
			const found = await findAdventure(ctx.db, playerId, input.id);
			await retryGeneration(ctx, playerId, {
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
			with: {
				character: true,
				chapters: {
					columns: {},
					where: { number: 1 },
					// Without the rest of the document, which is long and secret.
					extras: {
						title: ({ document }) => sql<string>`${document} ->> 'title'`,
					},
				},
			},
			extras: { statusNow },
		});
		return adventures.map(
			({ id, statusNow, lore, character, chapters, createdAt }) => ({
				id,
				status: statusNow,
				lore: describeLore(ctx.lores, lore),
				/** Of the Chapter, or null until there is one. */
				title: chapters[0]?.title ?? null,
				character: heroSchema.parse(character),
				createdAt,
			}),
		);
	}),

	/**
	 * What the Player can know now: their Character, the Turns they played, the Event
	 * these led to and what its Choices say, or no Chapter until there is one.
	 */
	get: protectedProcedure
		.input(z.object({ id: z.string() }))
		.query(async ({ ctx, input }) =>
			showAdventure(
				ctx.lores,
				await findAdventure(ctx.db, ctx.session.user.id, input.id),
			),
		),

	/**
	 * Confirms a Choice, rolls the die if it is a Skill Test, and gives the
	 * Adventure as `get` does. Safe to ask again while no other Turn was played:
	 * the same Choice gives the result it already had. CONFLICT when the Player is
	 * not where they believe, `get` tells where they are.
	 */
	playTurn: protectedProcedure
		.input(newTurnSchema)
		.mutation(async ({ ctx, input }) => {
			const playerId = ctx.session.user.id;
			const { id } = await findAdventure(ctx.db, playerId, input.id);

			return ctx.db.transaction(async (tx) => {
				// Makes simultaneous confirmations wait for each other, so that only one
				// rolls the die. They then see the Turn it saved.
				await tx
					.select({ id: adventure.id })
					.from(adventure)
					.where(eq(adventure.id, id))
					.for("update");
				const found = await findAdventure(tx, playerId, id);
				const lastTurn = found.turns.at(-1);
				if (
					lastTurn?.number === input.turn &&
					lastTurn.choice === input.choice
				) {
					return showAdventure(ctx.lores, found);
				}

				const number = nextNumber(lastTurn);
				const [stored] = found.chapters;
				if (
					found.status !== "in_progress" ||
					!stored ||
					input.turn !== number
				) {
					throw new TRPCError({
						code: "CONFLICT",
						message: "This is not the current Turn",
					});
				}
				const { events } = chapterSchema.parse(stored.document);
				const event = findEvent(events, found.currentEvent);
				const choice = event.choices.find(({ id }) => id === input.choice);
				if (!choice) {
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: "This Choice is not on the current Event",
					});
				}

				const { sheet } = characterSchema.parse(found.character);
				const roll =
					"skill" in choice ? rollSkillTest(ctx.dice, sheet, choice) : null;
				const nextEvent = findEvent(events, followChoice(choice, roll).to);
				await tx.insert(turn).values({
					adventureId: id,
					number,
					event: event.id,
					choice: choice.id,
					nextEvent: nextEvent.id,
					roll,
				});
				await tx
					.update(adventure)
					.set({
						currentEvent: nextEvent.id,
						status: nextEvent.ending ? "completed" : "in_progress",
					})
					.where(eq(adventure.id, id));
				return showAdventure(ctx.lores, await findAdventure(tx, playerId, id));
			});
		}),
});

type Found = Awaited<ReturnType<typeof findAdventure>>;

/**
 * One of the Player's own Adventures, with its Turns in order, and with `statusNow`
 * to read instead of `status`. Anyone else's is not found.
 */
async function findAdventure(
	db: Pick<Context["db"], "query">,
	playerId: string,
	id: string,
) {
	// Some texts that are not an id make Postgres fail instead of finding nothing.
	const found =
		z.uuid().safeParse(id).success &&
		(await db.query.adventure.findFirst({
			where: { id, playerId },
			with: {
				character: true,
				chapters: { where: { number: 1 } },
				turns: { orderBy: { number: "asc" } },
			},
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

function showAdventure(lores: Context["lores"], found: Found) {
	return {
		id: found.id,
		status: found.statusNow,
		lore: describeLore(lores, found.lore),
		character: characterSchema.parse(found.character),
		chapter: showChapter(found),
	};
}

/**
 * The part of a Chapter that may leave the server. Where the Choices lead and the
 * difficulty of the tests still to roll stay behind, and so does the id of the
 * Events, which the model chose and which can tell where in the story they stand.
 */
function showChapter({ chapters: [stored], turns, currentEvent }: Found) {
	if (!stored) return null;
	const { title, events } = chapterSchema.parse(stored.document);
	const { text, ending, choices } = findEvent(events, currentEvent);
	return {
		title,
		/** Number of the Turn to play next, from 1. */
		turn: nextNumber(turns.at(-1)),
		/** What led to the Event, from the first Turn to the last. */
		pastTurns: turns.map((played) => showTurn(events, played)),
		event: {
			text,
			/** What the Ending brings, or null for any other Event. */
			ending,
			choices: choices.map((choice) => ({
				id: choice.id,
				text: choice.text,
				/** The skill it puts to the test, if any. */
				skill: "skill" in choice ? choice.skill : null,
			})),
		},
	};
}

/**
 * A Turn to reread. The Choices the Player did not take stay out of it, and so does
 * what another roll would have brought.
 */
function showTurn(events: Chapter["events"], played: Found["turns"][number]) {
	const { text, choices } = findEvent(events, played.event);
	const choice = choices.find(({ id }) => id === played.choice);
	if (!choice) throw new Error("The Chapter lacks a Choice that was played");
	const roll = rollSchema.nullable().parse(played.roll);
	return {
		number: played.number,
		/** Text of the Event. */
		event: text,
		/** Text of the Choice. */
		choice: choice.text,
		/** Null for a plain Choice. */
		roll,
		/** What happened then, on the way to the next Event. */
		consequence: followChoice(choice, roll).consequence,
	};
}

function nextNumber(lastTurn: { number: number } | undefined) {
	return (lastTurn?.number ?? 0) + 1;
}

function findEvent(events: Chapter["events"], id: string | null) {
	const event = events.find((candidate) => candidate.id === id);
	if (!event) throw new Error(`The Chapter has no Event "${id}"`);
	return event;
}

/** What a Choice did, and the Event it led to. The roll is that of its test, if any. */
function followChoice(
	choice: Chapter["events"][number]["choices"][number],
	roll: Roll | null,
) {
	if ("to" in choice) return choice;
	return roll?.isSuccess ? choice.success : choice.failure;
}
