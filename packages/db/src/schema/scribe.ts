import {
	index,
	jsonb,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { world } from "./world";

export const SCRIBE_TURN_STATUSES = ["done", "failed"] as const;
export type ScribeTurnStatus = (typeof SCRIBE_TURN_STATUSES)[number];
export const SCRIBE_STOPS = ["tool-calls", "time"] as const;
export type ScribeStop = (typeof SCRIBE_STOPS)[number];
export const SCRIBE_PROPOSAL_KINDS = ["overview", "journal"] as const;
export type ScribeProposalKind = (typeof SCRIBE_PROPOSAL_KINDS)[number];
export const SCRIBE_PROPOSAL_STATUSES = [
	"pending",
	"applied",
	"dismissed",
] as const;
export type ScribeProposalStatus = (typeof SCRIBE_PROPOSAL_STATUSES)[number];

/** The Scribe's private chat: exactly one per (Author, World), kept across sessions. */
export const scribeThread = pgTable(
	"scribe_thread",
	{
		id: text("id").primaryKey(),
		worldId: text("world_id")
			.notNull()
			.references(() => world.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [
		uniqueIndex("scribe_thread_world_user_unique").on(t.worldId, t.userId),
	],
);

/**
 * One Author message and the Scribe's reply: the unit of chat history and of "Undo this turn".
 * `commitId` is the turn's single Lore commit (null when it changed nothing); the Lore itself
 * stays in git (ADR 0001), this row only points at it.
 */
export const scribeTurn = pgTable(
	"scribe_turn",
	{
		id: text("id").primaryKey(),
		threadId: text("thread_id")
			.notNull()
			.references(() => scribeThread.id, { onDelete: "cascade" }),
		userMessage: text("user_message").notNull(),
		reply: text("reply").notNull().default(""),
		/** Plain-language list of what the turn changed. */
		summary: text("summary").notNull().default(""),
		status: text("status").$type<ScribeTurnStatus>().notNull(),
		error: text("error"),
		commitId: text("commit_id"),
		undoCommitId: text("undo_commit_id"),
		undoneAt: timestamp("undone_at"),
		/** Set when the turn hit its tool-call or time budget. */
		stoppedBy: text("stopped_by").$type<ScribeStop>(),
		/** Soft warnings (denylist, broken links...) the Author should see. */
		warnings: jsonb("warnings").$type<unknown>().notNull().default([]),
		toolCalls: jsonb("tool_calls").$type<unknown>().notNull().default([]),
		usage: jsonb("usage").$type<unknown>().notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [index("scribe_turn_thread_idx").on(t.threadId)],
);

/**
 * An Entry the Scribe suggests but never writes itself: a Journal seed, or a revision of the
 * World Overview. Written only when the Author says yes (a click).
 */
export const scribeProposal = pgTable(
	"scribe_proposal",
	{
		id: text("id").primaryKey(),
		threadId: text("thread_id")
			.notNull()
			.references(() => scribeThread.id, { onDelete: "cascade" }),
		turnId: text("turn_id")
			.notNull()
			.references(() => scribeTurn.id, { onDelete: "cascade" }),
		kind: text("kind").$type<ScribeProposalKind>().notNull(),
		path: text("path").notNull(),
		title: text("title").notNull(),
		summary: text("summary").notNull().default(""),
		body: text("body").notNull(),
		status: text("status")
			.$type<ScribeProposalStatus>()
			.notNull()
			.default("pending"),
		commitId: text("commit_id"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(t) => [index("scribe_proposal_thread_idx").on(t.threadId)],
);
