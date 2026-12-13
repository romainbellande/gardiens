import type { Session } from "@gardiens/auth";
import type { Database } from "@gardiens/db";
import type { GmModel } from "@gardiens/gm";
import type { LoreSessions, LoreStore } from "@gardiens/lore";
import type { GameMasterEngine } from "./game-master";
import type { RoundCoordinator } from "./round-coordinator";

/** The Scribe's own model setting and per-turn limits; absent when no model is configured. */
export type ScribeConfig = {
	model: GmModel;
	/** Test seams: the defaults are the issue's 30 tool calls and 3 minutes. */
	maxToolCalls?: number;
	timeoutMs?: number;
};

export type Context = {
	session: Session | null;
	db: Database;
	lore: LoreStore;
	sessions: LoreSessions;
	/** The same repositories read as Campaign Lore (`campaign/` and `characters/` folders allowed). */
	campaignLore: LoreStore;
	campaignSessions: LoreSessions;
	/** Absent when the server has no model settings: Round procedures then refuse. */
	gm?: GameMasterEngine;
	scribe?: ScribeConfig;
	rounds: RoundCoordinator;
};
