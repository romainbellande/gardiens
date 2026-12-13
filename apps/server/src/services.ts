import { createAuth } from "@gardiens/auth";
import { createDb } from "@gardiens/db";
import { LoreSessions, LoreStore } from "@gardiens/lore";

import { ENV } from "./env.server";

export const db = createDb(ENV);
export const auth = createAuth(ENV, db);
export const lore = new LoreStore(ENV.LORE_ROOT);
export const sessions = new LoreSessions(lore);
sessions.startSweeper();
