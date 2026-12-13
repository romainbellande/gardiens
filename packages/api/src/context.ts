import type { Session } from "@gardiens/auth";
import type { Database } from "@gardiens/db";
import type { LoreStore } from "@gardiens/lore";

export type Context = {
	session: Session | null;
	db: Database;
	lore: LoreStore;
};
