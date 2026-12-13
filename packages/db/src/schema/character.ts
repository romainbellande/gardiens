import type { CharacterBuild } from "@gardiens/rules";
import {
	boolean,
	index,
	jsonb,
	pgTable,
	text,
	timestamp,
} from "drizzle-orm/pg-core";

import { user } from "./auth";

/**
 * A Player's Character, bound to exactly one Campaign. `campaignId` has no
 * foreign key yet: the campaign table arrives with Campaign start (#38).
 * `secret` is GM-only: never select it for other Players.
 */
export const character = pgTable(
	"character",
	{
		id: text("id").primaryKey(),
		campaignId: text("campaign_id").notNull(),
		playerId: text("player_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		build: jsonb("build").$type<CharacterBuild>().notNull(),
		name: text("name").notNull().default(""),
		pronoun: text("pronoun").$type<"il" | "elle">(),
		appearance: text("appearance").notNull().default(""),
		personality: text("personality").notNull().default(""),
		origins: text("origins").notNull().default(""),
		motive: text("motive").notNull().default(""),
		secret: text("secret"),
		gmMayAddTies: boolean("gm_may_add_ties").notNull().default(true),
		/** Set once the Player confirms a complete, valid sheet. */
		validated: boolean("validated").notNull().default(false),
		/** Set when the Campaign starts: only reactions and prepared spells change. */
		locked: boolean("locked").notNull().default(false),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull(),
	},
	(t) => [index("character_campaign_idx").on(t.campaignId, t.playerId)],
);
