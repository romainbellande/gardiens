import {
	index,
	integer,
	jsonb,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";

import { campaign } from "./campaign";

export const FLAG_STATUSES = [
	/** Waiting for an Author. */
	"open",
	/** An Author kept the Campaign's text: the World's change stays out. */
	"kept",
	/** An Author took the World's text. */
	"taken",
] as const;
export type FlagStatus = (typeof FLAG_STATUSES)[number];

/**
 * An Inheritance conflict: a World change that met a Campaign change on the same or
 * neighbouring lines. The Campaign's text stayed; an Author decides what to do with it.
 */
export const inheritanceConflict = pgTable(
	"inheritance_conflict",
	{
		id: text("id").primaryKey(),
		campaignId: text("campaign_id")
			.notNull()
			.references(() => campaign.id, { onDelete: "cascade" }),
		path: text("path").notNull(),
		status: text("status").$type<FlagStatus>().notNull().default("open"),
		/** Text before either change, the World's text and the Campaign's text. */
		before: jsonb("before").$type<string[]>().notNull(),
		world: jsonb("world").$type<string[]>().notNull(),
		campaignText: jsonb("campaign_text").$type<string[]>().notNull(),
		/** Line of the conflict in the Campaign Entry when it was flagged. */
		at: integer("at").notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [
		index("inheritance_conflict_campaign_idx").on(t.campaignId, t.status),
	],
);

/** "Not for the World": one exact change (its chunk id) that Promotion review stops offering. */
export const promotionDismissal = pgTable(
	"promotion_dismissal",
	{
		id: text("id").primaryKey(),
		campaignId: text("campaign_id")
			.notNull()
			.references(() => campaign.id, { onDelete: "cascade" }),
		chunkId: text("chunk_id").notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [
		uniqueIndex("promotion_dismissal_unique").on(t.campaignId, t.chunkId),
	],
);
