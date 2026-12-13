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

export const ROUND_STATUSES = ["narrated", "failed"] as const;
export type RoundStatus = (typeof ROUND_STATUSES)[number];
export const CHRONICLE_STATUSES = ["pending", "done", "failed"] as const;
export type ChronicleStatus = (typeof CHRONICLE_STATUSES)[number];

/** The Campaign's game state (HP, conditions, creatures...). Server-owned; the GM changes it only through tools. */
export const campaignState = pgTable("campaign_state", {
	campaignId: text("campaign_id")
		.primaryKey()
		.references(() => campaign.id, { onDelete: "cascade" }),
	state: jsonb("state").$type<unknown>().notNull(),
	updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * One Round of a Campaign: Actions in, Narration and Choices out, plus the audit trail (every GM
 * tool call, rolls, token usage) and the Lore commit the Round ended on. The GM's thinking is
 * never stored.
 */
export const round = pgTable(
	"round",
	{
		id: text("id").primaryKey(),
		campaignId: text("campaign_id")
			.notNull()
			.references(() => campaign.id, { onDelete: "cascade" }),
		number: integer("number").notNull(),
		status: text("status").$type<RoundStatus>().notNull(),
		actions: jsonb("actions").$type<unknown>().notNull(),
		narration: text("narration").notNull().default(""),
		choices: jsonb("choices").$type<unknown>().notNull().default([]),
		rolls: jsonb("rolls").$type<unknown>().notNull().default([]),
		toolCalls: jsonb("tool_calls").$type<unknown>().notNull().default([]),
		/** Narration passages that slipped non-SRD content: review-and-acknowledge only. */
		srdFlags: jsonb("srd_flags").$type<unknown>().notNull().default([]),
		startCommit: text("start_commit").notNull(),
		/** The Round's single GM commit, or the Round-start commit when Chronicle changed no Lore. */
		loreCommit: text("lore_commit"),
		/** Token usage of the successful Resolve + Narrate attempt (all attempts when failed). */
		usage: jsonb("usage").$type<unknown>().notNull(),
		attempts: integer("attempts").notNull().default(1),
		error: text("error"),
		chronicleStatus: text("chronicle_status")
			.$type<ChronicleStatus>()
			.notNull()
			.default("pending"),
		chronicleUsage: jsonb("chronicle_usage").$type<unknown>(),
		chronicleToolCalls: jsonb("chronicle_tool_calls").$type<unknown>(),
		chronicleError: text("chronicle_error"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [
		uniqueIndex("round_campaign_number_unique").on(t.campaignId, t.number),
		index("round_campaign_idx").on(t.campaignId),
	],
);

export const USAGE_KINDS = [
	"resolve",
	"chronicle",
	"creation",
	"scribe",
] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];

/**
 * Every GM model call's tokens, per attempt (failed ones too): what the daily token budgets sum.
 * No foreign keys: the global budget must survive a deleted Campaign. Timestamps are UTC.
 */
export const gmUsage = pgTable(
	"gm_usage",
	{
		id: text("id").primaryKey(),
		campaignId: text("campaign_id").notNull(),
		worldId: text("world_id").notNull(),
		kind: text("kind").$type<UsageKind>().notNull(),
		inputTokens: integer("input_tokens").notNull(),
		outputTokens: integer("output_tokens").notNull(),
		createdAt: timestamp("created_at").notNull(),
	},
	(t) => [
		index("gm_usage_created_idx").on(t.createdAt),
		index("gm_usage_campaign_idx").on(t.campaignId, t.createdAt),
		index("gm_usage_world_idx").on(t.worldId, t.createdAt),
	],
);
