import { createAuth } from "@gardiens/auth";
import { createDb } from "@gardiens/db";
import { LoreSessions, LoreStore } from "@gardiens/lore";

import { ENV } from "./env.server";

/** Comma-separated terms that raise a soft warning in the Lore editor. Empty until content is defined. */
const denylist = (process.env.LORE_DENYLIST ?? "")
	.split(",")
	.map((term) => term.trim())
	.filter(Boolean);

export const db = createDb(ENV);
export const auth = createAuth(ENV, db);
export const lore = new LoreStore(ENV.LORE_ROOT, { denylist });
export const sessions = new LoreSessions(lore);
export const campaignLore = new LoreStore(ENV.LORE_ROOT, {
	denylist,
	scope: "campaign",
});
export const campaignSessions = new LoreSessions(campaignLore);

// No lease survives a restart: commit autosaved work that was never committed.
// The Campaign-scoped store covers every repository, World ones included.
await campaignLore
	.recoverDirty({ name: "Gardiens", email: "recovery@gardiens.local" })
	.then((recovered) => {
		if (recovered.length > 0)
			console.warn(`lore: recovered ${recovered.length} unsaved edit(s)`);
	})
	.catch((error) => console.error("lore: recovery failed", error));
sessions.startSweeper();
campaignSessions.startSweeper();
