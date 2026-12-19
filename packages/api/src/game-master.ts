import {
	DEFAULT_BASE_URL,
	DEFAULT_MODEL,
	GameMaster,
	type GmModel,
	type LoreHandoff,
	OpenAiCompatModel,
	type RoundConfig,
	type RoundStore,
	storeLore,
	type WriterLease,
} from "@gardiens/gm";
import type { LoreSessions, LoreStore } from "@gardiens/lore";

/** The Round tables only exist after `bun run db:push`; see the README. */
export type GameMasterOptions = {
	model: GmModel;
	store: RoundStore;
	/** Shared by every server instance (`dbWriterLease`): one writer per Campaign across them all. */
	lease?: WriterLease;
	/** A campaign-scoped LoreStore: the Game Master writes Campaign Lore (journal/, characters/). */
	lore: LoreStore;
	sessions: LoreSessions;
	rng?: () => number;
	config?: Partial<RoundConfig>;
	/** How long Chronicle waits for slow readers before it starts anyway. */
	readTimeoutMs?: number;
};

/** Which Players have read the current Narration of a Campaign. Chronicle waits on it. */
export class ReadTracker {
	private readonly pending = new Map<
		string,
		{ readers: Set<string>; done: () => void }
	>();

	constructor(private readonly timeoutMs = 10 * 60_000) {}

	isPending(campaignId: string) {
		return this.pending.has(campaignId);
	}

	/** Resolves once every Player has read (or the timeout lapses). */
	begin(campaignId: string): Promise<void> {
		return new Promise<void>((resolve) => {
			const timer = setTimeout(() => this.finish(campaignId), this.timeoutMs);
			this.pending.set(campaignId, {
				readers: new Set(),
				done: () => {
					clearTimeout(timer);
					resolve();
				},
			});
		});
	}

	/** `active` is every current Player: one who left meanwhile no longer holds Chronicle back. */
	markRead(campaignId: string, userId: string, active: string[]): boolean {
		const entry = this.pending.get(campaignId);
		if (!entry) return false;
		entry.readers.add(userId);
		if (active.every((id) => entry.readers.has(id))) this.finish(campaignId);
		return true;
	}

	/** Drop the wait without a reader: a Round that failed has nothing to read. */
	finish(campaignId: string) {
		const entry = this.pending.get(campaignId);
		this.pending.delete(campaignId);
		entry?.done();
	}
}

export type GameMasterEngine = {
	master: GameMaster;
	reads: ReadTracker;
};

/** Edit-lock handoff: Author sessions freeze while the Game Master holds the Campaign Lore. */
export const sessionsHandoff = (sessions: LoreSessions): LoreHandoff => ({
	takeOver: (campaignId) => sessions.takeOver(campaignId, "Game Master"),
	resume: (campaignId) => {
		sessions.resume(campaignId);
	},
});

export function createGameMasterEngine(
	options: GameMasterOptions,
): GameMasterEngine {
	return {
		reads: new ReadTracker(options.readTimeoutMs),
		master: new GameMaster({
			model: options.model,
			store: options.store,
			lease: options.lease,
			lore: (campaignId) => storeLore(options.lore, campaignId),
			handoff: sessionsHandoff(options.sessions),
			rng: options.rng,
			config: options.config,
		}),
	};
}

export type GmModelSettings = {
	apiKey?: string;
	baseUrl?: string;
	model?: string;
	reasoningEffort?: string;
};

/** The server-wide model, or undefined when no API key is set: the server then boots without a Game Master. */
export function modelFromSettings(
	settings: GmModelSettings,
): GmModel | undefined {
	if (!settings.apiKey) return undefined;
	const effort = settings.reasoningEffort;
	return new OpenAiCompatModel({
		apiKey: settings.apiKey,
		baseUrl: settings.baseUrl || DEFAULT_BASE_URL,
		model: settings.model || DEFAULT_MODEL,
		reasoningEffort:
			effort === "none" ||
			effort === "low" ||
			effort === "medium" ||
			effort === "high"
				? effort
				: undefined,
	});
}
