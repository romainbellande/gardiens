import {
	index,
	jsonb,
	pgTable,
	text,
	timestamp,
	unique,
} from "drizzle-orm/pg-core";

import { user } from "./auth";

/** The API gives the keys and the sheet their types, and checks them on reading. */
export const character = pgTable(
	"character",
	{
		id: text("id")
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		playerId: text("player_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/** Slug of the Lore. */
		lore: text("lore").notNull(),
		/** Name of the race within the Lore. */
		race: text("race").notNull(),
		class: text("class").notNull(),
		background: text("background").notNull(),
		name: text("name").notNull(),
		backstory: text("backstory").notNull(),
		sheet: jsonb("sheet").notNull(),
		/** Chosen by the client, so that asking twice does not save two Characters. */
		creationKey: text("creation_key").notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		index("character_player_lore_idx").on(table.playerId, table.lore),
		unique("character_player_creation_key").on(
			table.playerId,
			table.creationKey,
		),
	],
);
