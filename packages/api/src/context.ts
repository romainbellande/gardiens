import type { Session } from "@gardiens/auth";
import type { Database } from "@gardiens/db";
import type { LoreSessions, LoreStore } from "@gardiens/lore";

import type { GameMasterEngine } from "./game-master";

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
};
