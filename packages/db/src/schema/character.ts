import type { CharacterBuild } from "@gardiens/rules";
import {
	boolean,
	index,
	integer,
	jsonb,
	pgTable,
	text,
	timestamp,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { campaign } from "./campaign";

/**
 * A Player's Character, bound to exactly one Campaign.
 * `secret` is GM-only: never select it for other Players.
 */
export const character = pgTable(
	"character",
	{
		id: text("id").primaryKey(),
		campaignId: text("campaign_id")
			.notNull()
			.references(() => campaign.id, { onDelete: "cascade" }),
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
		/** Party level at creation: 1 for the founding Party, the Party's level for a replacement (#15). */
		level: integer("level").notNull().default(1),
		/** Set when the Player leaves; the same Player can reclaim it by rejoining. */
		shelved: boolean("shelved").notNull().default(false),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull(),
	},
	(t) => [index("character_campaign_idx").on(t.campaignId, t.playerId)],
);
