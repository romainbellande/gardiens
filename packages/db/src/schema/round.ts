import {
	boolean,
	index,
	integer,
	jsonb,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { campaign } from "./campaign";
import { character } from "./character";

export const ROUND_STATUSES = [
	"narrated",
	/** The Game Master is stuck on it: Players and Authors may retry. */
	"failed",
	/** An Author reopened it for submissions: it keeps its number and its Actions are drafts again. */
	"reopened",
] as const;
export type RoundStatus = (typeof ROUND_STATUSES)[number];
export const CHRONICLE_STATUSES = [
	"pending",
	"done",
	"failed",
	/** An Author closed a failed Chronicle without a re-run (see `chronicleExit`). */
	"dismissed",
] as const;
export type ChronicleStatus = (typeof CHRONICLE_STATUSES)[number];
/** How a Round closed: everyone Ready, the Round Timer ran out, or a Player closed it (Timer off). */
export const ROUND_CLOSES = ["all-ready", "timer", "manual"] as const;
export type RoundClose = (typeof ROUND_CLOSES)[number];
/** How an Author dismissed a failed Chronicle: after fixing the Lore by hand, or as it is. */
export const CHRONICLE_EXITS = ["hand-fixed", "as-is"] as const;
export type ChronicleExit = (typeof CHRONICLE_EXITS)[number];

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
 * never stored. The record is immutable: Authors only acknowledge flags and pick a Chronicle exit.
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
		/** Every failed run of the Round (each with its attempts, tokens and diagnosis), oldest first. */
		failures: jsonb("failures").$type<unknown>().notNull().default([]),
		closedBy: text("closed_by").$type<RoundClose>(),
		srdAcknowledgedAt: timestamp("srd_acknowledged_at"),
		srdAcknowledgedBy: text("srd_acknowledged_by"),
		chronicleStatus: text("chronicle_status")
			.$type<ChronicleStatus>()
			.notNull()
			.default("pending"),
		chronicleUsage: jsonb("chronicle_usage").$type<unknown>(),
		chronicleToolCalls: jsonb("chronicle_tool_calls").$type<unknown>(),
		chronicleError: text("chronicle_error"),
		/** Every failed Chronicle run (error, attempts, tokens, tool log), oldest first: a re-run keeps them. */
		chronicleFailures: jsonb("chronicle_failures")
			.$type<unknown>()
			.notNull()
			.default([]),
		/** The Round's own GM commit; null when Chronicle wrote no Lore. Revert undoes this one. */
		chronicleCommit: text("chronicle_commit"),
		chronicleExit: text("chronicle_exit").$type<ChronicleExit>(),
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

export const ACTION_KINDS = ["choice", "written"] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

/**
 * A Player's pending Action for the open Round: what they selected or typed and whether they are
 * Ready. Never shown to other Players; deleted once the Round has been resolved.
 */
export const roundAction = pgTable(
	"round_action",
	{
		id: text("id").primaryKey(),
		campaignId: text("campaign_id")
			.notNull()
			.references(() => campaign.id, { onDelete: "cascade" }),
		characterId: text("character_id")
			.notNull()
			.references(() => character.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/** Null when the Player is Ready with nothing picked: they get the Default Action. */
		kind: text("kind").$type<ActionKind>(),
		text: text("text").notNull().default(""),
		ready: boolean("ready").notNull().default(false),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(t) => [
		uniqueIndex("round_action_character_unique").on(
			t.campaignId,
			t.characterId,
		),
	],
);
