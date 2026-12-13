import {
	boolean,
	index,
	integer,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { world } from "./world";

export const CAMPAIGN_STATUSES = [
	"lobby",
	"playing",
	"paused",
	"ended",
] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/**
 * A Campaign's metadata and closed settings. Its Lore is a git clone of the
 * World's Lore, stored under the Campaign id (ADR 0001), never in Postgres.
 */
export const campaign = pgTable(
	"campaign",
	{
		id: text("id").primaryKey(),
		worldId: text("world_id")
			.notNull()
			.references(() => world.id, { onDelete: "restrict" }),
		/** The Host: always a Player of the Campaign while anyone is in it. */
		hostId: text("host_id")
			.notNull()
			.references(() => user.id, { onDelete: "restrict" }),
		name: text("name").notNull(),
		status: text("status").$type<CampaignStatus>().notNull().default("lobby"),
		/** Setting: Round Timer on/off (default on). */
		roundTimer: boolean("round_timer").notNull().default(true),
		/** Setting: wait for a replacement Character (default: keep playing). */
		waitForReplacement: boolean("wait_for_replacement")
			.notNull()
			.default(false),
		/** Level a replacement Character joins at (#15). Raised by the Round loop. */
		partyLevel: integer("party_level").notNull().default(1),
		/** When the current Round opened for Actions (the previous Narration's end): the Round Timer counts from here. */
		roundOpenedAt: timestamp("round_opened_at"),
		/** Round Timer on for the current Round: a setting change applies from the next Round. */
		roundTimed: boolean("round_timed").notNull().default(true),
		/** When only one Player was left not Ready: the Round Timer is cut to 30 s from here. */
		roundCutAt: timestamp("round_cut_at"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		startedAt: timestamp("started_at"),
		endedAt: timestamp("ended_at"),
	},
	(t) => [index("campaign_world_idx").on(t.worldId)],
);

/** Membership. `leftAt` set means the Player left (their Character is shelved). */
export const campaignPlayer = pgTable(
	"campaign_player",
	{
		id: text("id").primaryKey(),
		campaignId: text("campaign_id")
			.notNull()
			.references(() => campaign.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/** Standing: the earliest `joinedAt` among current Players is the longest-standing. */
		joinedAt: timestamp("joined_at").defaultNow().notNull(),
		leftAt: timestamp("left_at"),
	},
	(t) => [uniqueIndex("campaign_player_unique").on(t.campaignId, t.userId)],
);

/** A revocable invite link: anyone signed in who holds the token may join until it is revoked. */
export const campaignInvite = pgTable(
	"campaign_invite",
	{
		id: text("id").primaryKey(),
		campaignId: text("campaign_id")
			.notNull()
			.references(() => campaign.id, { onDelete: "cascade" }),
		token: text("token").notNull().unique(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		revokedAt: timestamp("revoked_at"),
	},
	(t) => [index("campaign_invite_campaign_idx").on(t.campaignId)],
);
