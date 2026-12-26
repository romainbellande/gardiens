import { sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	primaryKey,
	text,
	timestamp,
	unique,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { character } from "./character";

export const adventureStatus = pgEnum("adventure_status", [
	"generating",
	"generation_failed",
	"in_progress",
	"completed",
]);

/** One Player's way through a Lore with one Character. */
export const adventure = pgTable(
	"adventure",
	{
		id: text("id")
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		playerId: text("player_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/** Slug of the Lore. */
		lore: text("lore").notNull(),
		characterId: text("character_id")
			.notNull()
			.references(() => character.id, { onDelete: "cascade" }),
		/** As last saved: a generation that never ended is still "generating" here. */
		status: adventureStatus("status").default("generating").notNull(),
		/** Which generation is the current one, from 1. Only that one may save its end. */
		generation: integer("generation").default(1).notNull(),
		/** How many of these generations were for another Chapter than the first. */
		nextChapterGenerations: integer("next_chapter_generations")
			.default(0)
			.notNull(),
		generationStartedAt: timestamp("generation_started_at", {
			withTimezone: true,
		})
			.defaultNow()
			.notNull(),
		/** Id, within the current Chapter, of the Event the Player is reading. Null until there is a Chapter. */
		currentEvent: text("current_event"),
		/**
		 * The hit points and Items of the hero, which the API checks on reading. Null
		 * until there is a Chapter, and as long as nothing changed them in an Adventure
		 * older than this column: the Character then tells the starting state.
		 */
		hero: jsonb("hero"),
		/** Chosen by the client, so that asking twice does not start two Adventures. */
		creationKey: text("creation_key").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("adventure_player_idx").on(table.playerId, table.createdAt),
		unique("adventure_player_creation_key").on(
			table.playerId,
			table.creationKey,
		),
	],
);

/** Written once, whole, and never changed, apart from the Summary that comes later. */
export const chapter = pgTable(
	"chapter",
	{
		adventureId: text("adventure_id")
			.notNull()
			.references(() => adventure.id, { onDelete: "cascade" }),
		/** From 1. The current Chapter is the one with the highest. */
		number: integer("number").notNull(),
		/** The Events and Choices, secrets included. The API checks it on reading. */
		document: jsonb("document").notNull(),
		/**
		 * What the Player lived through in it, for the Chapters that follow. Null until the
		 * next one is asked for.
		 */
		summary: text("summary"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [primaryKey({ columns: [table.adventureId, table.number] })],
);

/** One confirmed Choice, or one Round of a fight, and what came of it. Never changed. */
export const turn = pgTable(
	"turn",
	{
		adventureId: text("adventure_id")
			.notNull()
			.references(() => adventure.id, { onDelete: "cascade" }),
		/**
		 * From 1, without a gap, across the Chapters of the Adventure. The key below
		 * allows one result for each.
		 */
		number: integer("number").notNull(),
		/**
		 * Number of its Chapter: the ids below repeat from one Chapter to the next. 1 for
		 * the Turns saved when an Adventure had only one.
		 */
		chapter: integer("chapter").default(1).notNull(),
		/**
		 * Ids within the Chapter: the Event, the Choice made there, and where it led. A
		 * Round has no Choice, and leads to the same Event until the fight ends.
		 */
		event: text("event").notNull(),
		choice: text("choice"),
		nextEvent: text("next_event").notNull(),
		/** The Skill Test, if the Choice was one. The API checks it on reading. */
		roll: jsonb("roll"),
		/** The Round, with its dice, in place of a Choice. The API checks it on reading. */
		round: jsonb("round"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.adventureId, table.number] }),
		check(
			"turn_choice_or_round",
			sql`num_nonnulls(${table.choice}, ${table.round}) = 1`,
		),
	],
);
