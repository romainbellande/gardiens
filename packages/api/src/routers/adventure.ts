import type { Session } from "@gardiens/auth";
import { adventure, turn } from "@gardiens/db/schema/adventure";
import { TRPCError } from "@trpc/server";
import { type AnyColumn, eq, sql } from "drizzle-orm";
import { z } from "zod";

import {
	canContinue,
	describeLore,
	nextNumber,
	showAdventure,
	showPastChapter,
} from "../adventure-view";
import { type Chapter, chapterSchema, findEvent } from "../chapter";
import { type Character, characterSchema } from "../character";
import {
	findOngoingRound,
	isSameRound,
	roundRequestSchema,
	roundSchema,
} from "../combat";
import type { Context } from "../context";
import { creationKeySchema } from "../creation-key";
import {
	claimGeneration,
	restartGeneration,
	startGeneration,
	statusNow,
	type Transaction,
} from "../generation";
import { ACTIONS, type Hero, handleItem, prepareHero, readHero } from "../hero";
import { protectedProcedure, router } from "../index";
import { castSpell } from "../magic";
import { playTurn } from "../play-turn";
import { SPELL_KEYS } from "../srd-spells";
import { readPastChapter } from "../story-so-far";
import { findCharacter } from "./character";
import { findLore } from "./lore";

const newAdventureSchema = z.object({
	key: creationKeySchema,
	/** Id of one of the Player's Characters. The Lore is the Character's. */
	character: z.string(),
});

const turnBaseSchema = z.strictObject({
	/** Id of the Adventure. */
	id: z.string(),
	/** The Turn the Player believes they are playing, from `chapter.turn`. */
	turn: z.number(),
});

const newTurnSchema = z.union([
	/** Id of a Choice of the current Event. */
	turnBaseSchema.extend({ choice: z.string() }),
	/** For a fight. */
	turnBaseSchema.extend({ round: roundRequestSchema }),
]);

type NewTurn = z.infer<typeof newTurnSchema>;

type Outcome = NonNullable<Chapter["events"][number]["ending"]>;

const newActionSchema = z.object({
	/** Id of the Adventure. */
	id: z.string(),
	/** Id of an Item of the hero. */
	item: z.string(),
	action: z.enum(ACTIONS),
});

const newCastSchema = z.object({
	/** Id of the Adventure. */
	id: z.string(),
	spell: z.enum(SPELL_KEYS),
	/** The number that this spell takes, from `hero.magic.nextCast`. */
	number: z.int().positive(),
});

const newChapterSchema = z.object({
	/** Id of the Adventure. */
	id: z.string(),
	/** Number of the Chapter to follow, from `chapter.number`. */
	after: z.int().positive(),
});

const pastChapterSchema = z.object({
	/** Id of the Adventure. */
	id: z.string(),
	/** Number of a Chapter, from `pastChapters`. */
	number: z.int(),
});

const listedCharacterSchema = characterSchema.pick({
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
				startGeneration(ctx, {
					adventureId: id,
					generation,
					lore,
					character,
					number: 1,
					past: [],
					hero: readHero(null, character),
				});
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
	 * Has the missing Chapter written again after a failure. Does nothing in any other
	 * state, so it is safe to ask twice: `get` tells what is going on.
	 * TOO_MANY_REQUESTS as for `create`.
	 */
	retry: protectedProcedure
		.input(z.object({ id: z.string() }))
		.mutation(
			({ ctx, input }): Promise<void> =>
				writeMissingChapter(
					ctx,
					input.id,
					({ statusNow }) => statusNow === "generation_failed",
				),
		),

	/**
	 * Has the Chapter written that follows this one, in the background, and gives the
	 * Adventure as `get` does. Safe to ask again: one Chapter follows another, whether
	 * it is being written, has failed, for `retry` to write it, or is there already.
	 * CONFLICT when `canContinue` is false. TOO_MANY_REQUESTS as for `create`.
	 */
	startNextChapter: protectedProcedure
		.input(newChapterSchema)
		.mutation(async ({ ctx, input }) => {
			await writeMissingChapter(ctx, input.id, (found) =>
				isNextChapterMissing(found, input.after),
			);
			return getAdventure(ctx, ctx.db, input.id);
		}),

	/** The Player's own Adventures, the newest first. */
	list: protectedProcedure.query(async ({ ctx }) => {
		const adventures = await ctx.db.query.adventure.findMany({
			where: { playerId: ctx.session.user.id },
			orderBy: { createdAt: "desc" },
			with: {
				character: true,
				chapters: {
					columns: { number: true },
					orderBy: { number: "desc" },
					limit: 1,
					extras: OUTLINE,
				},
			},
			extras: { statusNow },
		});
		return adventures.map(
			({
				id,
				statusNow,
				lore,
				character,
				chapters: [current],
				currentEvent,
				createdAt,
			}) => ({
				id,
				status: statusNow,
				/** As in `get`. */
				canContinue: canContinue(
					statusNow,
					current ? findOutcome(current, currentEvent) : null,
				),
				lore: describeLore(ctx.lores, lore),
				/** Of the current Chapter, or null until there is one. */
				chapterNumber: current?.number ?? null,
				/** The same. */
				title: current?.title ?? null,
				character: listedCharacterSchema.parse(character),
				createdAt,
			}),
		);
	}),

	/**
	 * What the Player can know now: their Character, the state of the hero, the Turns
	 * they played, the Event these led to and what its Choices say, or no Chapter
	 * until there is one. Of the earlier Chapters, only what sums them up:
	 * `rereadChapter` has the rest.
	 */
	get: protectedProcedure
		.input(z.object({ id: z.string() }))
		.query(({ ctx, input }) => getAdventure(ctx, ctx.db, input.id)),

	/**
	 * A Chapter that others followed, as the Player lived it: what they read, did,
	 * rolled and found, up to the Ending. NOT_FOUND for the current Chapter too, which
	 * `get` gives.
	 */
	rereadChapter: protectedProcedure
		.input(pastChapterSchema)
		.query(async ({ ctx, input: { id, number } }) => {
			const {
				chapters: [current],
				turns,
			} = await findAdventure(ctx.db, ctx.session.user.id, id);
			const stored =
				current &&
				// Postgres fails on a number too low for it, instead of finding nothing.
				number >= 1 &&
				number < current.number &&
				(await ctx.db.query.chapter.findFirst({
					where: { adventureId: id, number },
				}));
			if (!stored) {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "No such past Chapter",
				});
			}
			return showPastChapter(readPastChapter(stored, turns));
		}),

	/**
	 * Confirms a Choice or plays a Round of a fight, rolls the dice it takes, and
	 * gives the Adventure as `get` does. Safe to ask again while no other Turn was
	 * played: the same Choice, or the same Round, gives the result it already had.
	 * BAD_REQUEST for what the current Event does not offer. CONFLICT when the Player
	 * or a potion is not where they believe, or when the hero cannot cast the spell now:
	 * `get` tells the current state.
	 */
	playTurn: protectedProcedure.input(newTurnSchema).mutation(({ ctx, input }) =>
		changeAdventure(ctx, input.id, async (tx, found) => {
			const lastTurn = found.turns.at(-1);
			if (lastTurn?.number === input.turn && isSameMove(lastTurn, input)) {
				return;
			}

			const number = nextNumber(lastTurn);
			const [stored] = found.chapters;
			if (found.status !== "in_progress" || !stored || input.turn !== number) {
				throw new TRPCError({
					code: "CONFLICT",
					message: "This is not the current Turn",
				});
			}
			const chapter = chapterSchema.parse(stored.document);
			const event = findEvent(chapter, found.currentEvent);
			const character = characterSchema.parse(found.character);
			const { played, nextEvent, hero } = playTurn(
				ctx.dice,
				{
					chapter,
					number: stored.number,
					event,
					hero: readHero(found.hero, character),
					character,
					lastRound: findOngoingRound(lastTurn),
				},
				input,
			);
			await tx.insert(turn).values({
				adventureId: found.id,
				number,
				chapter: stored.number,
				event: event.id,
				nextEvent: nextEvent.id,
				...played,
			});
			await tx
				.update(adventure)
				.set({
					currentEvent: nextEvent.id,
					status: nextEvent.ending ? "completed" : "in_progress",
					hero,
				})
				.where(eq(adventure.id, found.id));
		}),
	),

	/**
	 * Does something with an Item of the hero, and gives the Adventure as `get`
	 * does. This is not a Turn. Safe to ask again: what is already done stays as it
	 * is, and a potion keeps its dice. BAD_REQUEST for what can never be done, CONFLICT
	 * for what cannot be done now, as during a fight. `get` tells the current state.
	 */
	handleItem: protectedProcedure
		.input(newActionSchema)
		.mutation(({ ctx, input }) =>
			changeHero(ctx, input.id, (hero, character) =>
				handleItem(ctx.dice, hero, character, input.action, input.item),
			),
		),

	/**
	 * Casts a spell that heals, outside a fight, and gives the Adventure as `get` does.
	 * This is not a Turn. Safe to ask again with the same number: the spell keeps its
	 * dice. BAD_REQUEST for a spell that the hero can never cast so, CONFLICT for what
	 * cannot be done now. `get` tells the current state.
	 */
	castSpell: protectedProcedure
		.input(newCastSchema)
		.mutation(({ ctx, input }) =>
			changeHero(ctx, input.id, (hero, character) =>
				castSpell(ctx.dice, hero, character, input.spell, input.number),
			),
		),
});

/**
 * What a list says of a Chapter, read by the database: the whole document is long. The
 * endings are secret, by the id of their Event.
 */
const OUTLINE = {
	title: ({ document }: { document: AnyColumn }) =>
		sql<string>`${document} ->> 'title'`,
	endings: ({ document }: { document: AnyColumn }) =>
		sql<
			Record<string, Outcome>
		>`(select jsonb_object_agg(event ->> 'id', event ->> 'ending') from jsonb_array_elements(${document} -> 'events') event where event ->> 'ending' is not null)`,
};

/** What the Chapter brought when this Event is an Ending, or null. */
function findOutcome(
	{ endings }: { endings: Record<string, Outcome> },
	event: string | null,
) {
	return (event !== null && endings[event]) || null;
}

/** Whether the Player asks again for the Turn they have just played. */
function isSameMove({ choice, round }: Found["turns"][number], asked: NewTurn) {
	if ("choice" in asked) return choice === asked.choice;
	return round !== null && isSameRound(roundSchema.parse(round), asked.round);
}

/** The Event of this Chapter, the current one, that the Player is reading. */
function findCurrentEvent(
	{ currentEvent }: Found,
	{ document }: Found["chapters"][number],
) {
	return findEvent(chapterSchema.parse(document), currentEvent);
}

/**
 * Whether the Chapter after this one was never asked for. Throws CONFLICT when none
 * can follow it now.
 */
function isNextChapterMissing(found: Found, after: number) {
	const { status } = found;
	const [current] = found.chapters;
	if (current && current.number > after) return false;
	if (current?.number === after) {
		if (status === "generating" || status === "generation_failed") return false;
		const { ending } = findCurrentEvent(found, current);
		if (canContinue(status, ending)) return true;
	}
	throw new TRPCError({
		code: "CONFLICT",
		message: "No Chapter can follow this one now",
	});
}

/**
 * Has the Chapter written that comes after the last one of an Adventure, in the
 * background, unless `isMissing` says that there is nothing to do. However many ask
 * at the same time, one only starts it.
 */
async function writeMissingChapter(
	ctx: Context & { session: Session },
	id: string,
	isMissing: (found: Found) => boolean,
): Promise<void> {
	const playerId = ctx.session.user.id;
	await findAdventure(ctx.db, playerId, id);
	const request = await claimGeneration(ctx.db, playerId, async (tx) => {
		const found = await lockAdventure(tx, playerId, id);
		if (!isMissing(found)) return;

		const lore = findLore(ctx.lores, found.lore);
		const character = characterSchema.parse(found.character);
		const chapters = await tx.query.chapter.findMany({
			where: { adventureId: id },
			orderBy: { number: "asc" },
		});
		const number = chapters.length + 1;
		return {
			adventureId: id,
			generation: await restartGeneration(tx, id, number),
			lore,
			character,
			number,
			past: chapters.map((chapter) => readPastChapter(chapter, found.turns)),
			hero: prepareHero(readHero(found.hero, character), character, number),
		};
	});
	if (request) startGeneration(ctx, request);
}

/**
 * Lets `change` update one of the Player's own Adventures, and gives it as `get`
 * does.
 */
async function changeAdventure(
	ctx: Context & { session: Session },
	id: string,
	change: (tx: Transaction, found: Found) => Promise<void>,
) {
	const playerId = ctx.session.user.id;
	await findAdventure(ctx.db, playerId, id);
	return ctx.db.transaction(async (tx) => {
		await change(tx, await lockAdventure(tx, playerId, id));
		return getAdventure(ctx, tx, id);
	});
}

/**
 * The same, for what the hero does apart from the Turns. Throws CONFLICT when they are
 * dead, fighting, or between two Chapters.
 */
function changeHero(
	ctx: Context & { session: Session },
	id: string,
	change: (hero: Hero, character: Character) => Hero,
) {
	return changeAdventure(ctx, id, async (tx, found) => {
		const [stored] = found.chapters;
		const isPlaying =
			found.status === "in_progress" || found.status === "completed";
		if (!isPlaying || !stored) {
			throw new TRPCError({
				code: "CONFLICT",
				message: "There is no Chapter to play",
			});
		}
		if (findCurrentEvent(found, stored).ending === "death") {
			throw new TRPCError({ code: "CONFLICT", message: "The hero is dead" });
		}
		if (findOngoingRound(found.turns.at(-1))) {
			throw new TRPCError({
				code: "CONFLICT",
				message: "The fight is not over",
			});
		}
		const character = characterSchema.parse(found.character);
		const hero = change(readHero(found.hero, character), character);
		await tx.update(adventure).set({ hero }).where(eq(adventure.id, found.id));
	});
}

/** One of the Player's own Adventures, as they may see it now. */
async function getAdventure(
	{ lores, session }: Pick<Context, "lores"> & { session: Session },
	db: Pick<Context["db"], "query">,
	id: string,
) {
	const found = await findAdventure(db, session.user.id, id);
	return showAdventure(lores, found, await listPastChapters(db, found));
}

/** The Chapters before the current one, in order, without their documents. */
export async function listPastChapters(
	db: Pick<Context["db"], "query">,
	{ id, chapters: [current], turns }: Found,
) {
	if (!current || current.number === 1) return [];
	const past = await db.query.chapter.findMany({
		columns: { number: true, summary: true },
		where: { adventureId: id, number: { lt: current.number } },
		orderBy: { number: "asc" },
		extras: OUTLINE,
	});
	return past.map(({ number, title, summary, ...outline }) => {
		const last = turns.findLast((played) => played.chapter === number);
		return {
			number,
			title,
			outcome: findOutcome(outline, last?.nextEvent ?? null),
			/** Null for a Chapter continued before Summaries existed. */
			summary,
		};
	});
}

/**
 * One of the Player's own Adventures, to change. Simultaneous changes to it wait for
 * each other: each finds what the one before saved.
 */
async function lockAdventure(tx: Transaction, playerId: string, id: string) {
	await tx
		.select({ id: adventure.id })
		.from(adventure)
		.where(eq(adventure.id, id))
		.for("update");
	return findAdventure(tx, playerId, id);
}

export type Found = Awaited<ReturnType<typeof findAdventure>>;

/**
 * One of the Player's own Adventures, with its current Chapter alone, the Turns of
 * all of them in order, and `statusNow` to read instead of `status`. Anyone else's
 * is not found.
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
				chapters: { orderBy: { number: "desc" }, limit: 1 },
				turns: { orderBy: { number: "asc" } },
			},
			extras: { statusNow },
		}));
	if (!found) {
		throw new TRPCError({ code: "NOT_FOUND", message: "No such Adventure" });
	}
	return found;
}
