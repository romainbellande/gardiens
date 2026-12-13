import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth";

/** World metadata only. The World's Lore lives in its git repository, never in Postgres. */
export const world = pgTable("world", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	authorId: text("author_id")
		.notNull()
		.references(() => user.id, { onDelete: "cascade" }),
	createdAt: timestamp("created_at").defaultNow().notNull(),
});
