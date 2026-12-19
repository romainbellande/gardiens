import {
	createGameMasterEngine,
	modelFromSettings,
} from "@gardiens/api/game-master";
import { inheritCampaign } from "@gardiens/api/inheritance";
import {
	RoundCoordinator,
	type RoundRunner,
} from "@gardiens/api/round-coordinator";
import { dbRoundStore } from "@gardiens/api/round-store";
import { dbWriterLease } from "@gardiens/api/writer-lease";
import { createAuth } from "@gardiens/auth";
import { createDb } from "@gardiens/db";
import { OpenAiCompatModel } from "@gardiens/gm";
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

/** The Game Master needs a model; without GM_API_KEY the server boots and Round procedures refuse. */
const model = modelFromSettings({
	apiKey: ENV.GM_API_KEY,
	baseUrl: ENV.GM_BASE_URL,
	model: ENV.GM_MODEL,
	reasoningEffort: ENV.GM_REASONING_EFFORT,
});
export const gm = model
	? createGameMasterEngine({
			model,
			store: dbRoundStore(db),
			// A Round never starts while another instance's Chronicle is pending.
			lease: dbWriterLease(db),
			// Campaign Lore has its own layout (journal/, characters/) over the same repositories.
			lore: campaignLore,
			sessions,
		})
	: undefined;

/** The Scribe's model is its own setting (issue #43); without an API key the Scribe stays off. */
export const scribe = ENV.SCRIBE_API_KEY
	? {
			model: new OpenAiCompatModel({
				apiKey: ENV.SCRIBE_API_KEY,
				baseUrl: ENV.SCRIBE_BASE_URL,
				model: ENV.SCRIBE_MODEL,
			}),
		}
	: undefined;

/** Without a Game Master (no GM_API_KEY) Rounds go stuck and say why. */
const runner: RoundRunner = gm
	? gm.master
	: {
			playRound: async () => {
				throw new Error("The Game Master is not configured (GM_API_KEY)");
			},
		};
export const rounds = new RoundCoordinator({
	db,
	runner,
	onError: (error) => console.error("round loop failed", error),
	// World changes reach the Campaign at every between-Rounds point, with no Author action.
	inherit: (campaignId) => inheritCampaign({ db, sessions }, campaignId),
});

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
