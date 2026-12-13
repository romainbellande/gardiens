import {
	index,
	pgTable,
	primaryKey,
	text,
	timestamp,
} from "drizzle-orm/pg-core";

import { user } from "./auth";

/** World metadata only. The World's Lore lives in its git repository, never in Postgres. */
export const world = pgTable("world", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	createdAt: timestamp("created_at").defaultNow().notNull(),
});

/**
 * World Authorship is flat-equal: every row is a full Author, with no owner.
 * A World always keeps at least one Author (guarded in the API).
 */
export const worldAuthor = pgTable(
	"world_author",
	{
		worldId: text("world_id")
			.notNull()
			.references(() => world.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [
		primaryKey({ columns: [t.worldId, t.userId] }),
		index("world_author_user_idx").on(t.userId),
	],
);
