import type { Session } from "@gardiens/auth";
import type { Database } from "@gardiens/db";

import type { Lores } from "./lores";

export type Context = {
	session: Session | null;
	db: Database;
	/** The Lore folder, read and checked. */
	lores: Lores;
};
