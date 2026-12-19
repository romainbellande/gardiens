import { campaign } from "@gardiens/db/schema/campaign";
import type { character } from "@gardiens/db/schema/character";
import { roundAction } from "@gardiens/db/schema/round";
import type {
	ChronicleResult,
	GameState,
	PartyCharacter,
	PlayRoundInput,
	ResolveOutcome,
	RoundAction,
} from "@gardiens/gm";
import { eq } from "drizzle-orm";

import type { Context } from "./context";
import {
	closingActions,
	cutAfter,
	deadline,
	dueClose,
	type Seat,
	type Timing,
} from "./round-play";
import { dbRoundStore } from "./round-store";

type Db = Context["db"];
type CharacterRow = typeof character.$inferSelect;

/** The part of the Game Master the Table needs: run one Round. */
export interface RoundRunner {
	playRound(input: PlayRoundInput): Promise<{
		resolved: ResolveOutcome;
		chronicle?: Promise<ChronicleResult>;
	}>;
}

export type CoordinatorDeps = {
	db: Db;
	runner: RoundRunner;
	now?: () => number;
	/** Reports what the Table could not handle (a Chronicle that failed to save, for instance). */
	onError?: (error: unknown) => void;
	/**
	 * Inheritance into the Campaign, run at every between-Rounds point (never during a Round, never
	 * into an ended Campaign). A failure is reported and retried at the next point.
	 */
	inherit?: (campaignId: string) => Promise<unknown>;
};

/** Everything the Table shows about the open Round, read in one go. */
export type Table = {
	campaign: typeof campaign.$inferSelect;
	characters: CharacterRow[];
	seats: Seat[];
	timing: Timing;
	/** The latest Round failed: Players may retry it, nothing else happens. */
	stuck: { actions: RoundAction[] } | null;
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Runs the synchronous Round loop for every Campaign: collects Actions and Ready states, closes
 * the Round when everyone is Ready or the Round Timer runs out, hands the Actions to the Game
 * Master, runs Inheritance and opens the next Round once the Narration has ended. State lives in
 * Postgres, so a restart only loses the Round being resolved; the Timer is checked on every read
 * and by a timer.
 */
export class RoundCoordinator {
	private readonly now: () => number;
	private readonly store;
	private readonly inflight = new Map<string, Promise<void>>();
	private readonly narrations = new Map<string, string>();
	private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

	constructor(private readonly deps: CoordinatorDeps) {
		this.now = deps.now ?? Date.now;
		this.store = dbRoundStore(deps.db);
	}

	/** True while the Game Master resolves or narrates this Campaign's Round. */
	isResolving(campaignId: string): boolean {
		return this.inflight.has(campaignId);
	}

	/** The Narration streamed so far for the Round being resolved. */
	streamed(campaignId: string): string {
		return this.narrations.get(campaignId) ?? "";
	}

	/** Resolves once the Round being resolved, if any, has been saved. For tests and shutdown. */
	async idle(campaignId: string): Promise<void> {
		await this.inflight.get(campaignId);
	}

	/** The open Round's Seats and Timer. Opens the Round when the Campaign has none yet. */
	async table(campaignId: string): Promise<Table | undefined> {
		const { db } = this.deps;
		let found = await db.query.campaign.findFirst({
			where: { id: campaignId },
		});
		if (!found) return undefined;
		if (found.status === "playing" && !found.roundOpenedAt) {
			found = await this.openRound(found);
		}
		const characters = (
			await db.query.character.findMany({
				where: { campaignId, validated: true, shelved: false },
			})
		).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
		const drafts = await db.query.roundAction.findMany({
			where: { campaignId },
		});
		const state = await this.store.loadState(campaignId);
		const [last] = await db.query.round.findMany({
			where: { campaignId },
			orderBy: { number: "desc" },
			limit: 1,
		});
		const seats = characters.map((c): Seat => {
			const d = drafts.find((x) => x.characterId === c.id);
			return {
				characterId: c.id,
				ready: d?.ready ?? false,
				draft: d?.kind ? { kind: d.kind, text: d.text } : null,
			};
		});
		return {
			campaign: found,
			characters,
			seats,
			timing: {
				timed: found.roundTimed,
				openedAt: (found.roundOpenedAt ?? new Date(this.now())).getTime(),
				cutAt: found.roundCutAt?.getTime() ?? null,
				combat: (state as GameState | undefined)?.combat.active ?? false,
			},
			stuck:
				last?.status === "failed"
					? { actions: last.actions as RoundAction[] }
					: null,
		};
	}

	/** A new Round opens for Actions now: the Timer restarts, nobody is Ready. */
	private async openRound(c: typeof campaign.$inferSelect) {
		const [updated] = await this.deps.db
			.update(campaign)
			.set({
				roundOpenedAt: new Date(this.now()),
				roundTimed: c.roundTimer,
				roundCutAt: null,
			})
			.where(eq(campaign.id, c.id))
			.returning();
		return updated ?? c;
	}

	/** Restart the Round Timer, for example when a paused Campaign resumes. */
	async reopen(campaignId: string): Promise<void> {
		const found = await this.deps.db.query.campaign.findFirst({
			where: { id: campaignId },
		});
		if (found) await this.openRound(found);
	}

	/** Keep the 30 s cut in line with who is Ready, after Ready states changed. */
	async syncCut(campaignId: string): Promise<void> {
		const table = await this.table(campaignId);
		if (!table) return;
		const cut = cutAfter(table.timing.cutAt, table.seats, this.now());
		if (cut === table.timing.cutAt) return;
		await this.deps.db
			.update(campaign)
			.set({ roundCutAt: cut === null ? null : new Date(cut) })
			.where(eq(campaign.id, campaignId));
	}

	/**
	 * Close the Round if everyone is Ready or the Timer ran out, and arm a timer for the deadline
	 * otherwise. Cheap enough to call on every read and write.
	 */
	async evaluate(campaignId: string): Promise<void> {
		if (this.inflight.has(campaignId)) return;
		const table = await this.table(campaignId);
		if (!table || table.campaign.status !== "playing" || table.stuck) return;
		const now = this.now();
		if (dueClose(table.timing, table.seats, now)) {
			void this.close(campaignId, "auto");
			return;
		}
		this.arm(campaignId, table);
	}

	private arm(campaignId: string, table: Table) {
		clearTimeout(this.timers.get(campaignId));
		this.timers.delete(campaignId);
		const cut = cutAfter(table.timing.cutAt, table.seats, this.now());
		const limit = deadline({ ...table.timing, cutAt: cut });
		if (limit === null) return;
		const timer = setTimeout(
			() => {
				this.timers.delete(campaignId);
				void this.evaluate(campaignId).catch((e) => this.deps.onError?.(e));
			},
			Math.max(0, limit - this.now()) + 25,
		);
		timer.unref?.();
		this.timers.set(campaignId, timer);
	}

	/**
	 * Close the Round now. "auto" re-checks that the Round is still due; "manual" is a Player closing
	 * a Timer-less Round; "retry" re-runs a stuck Round with its stored Actions.
	 */
	close(campaignId: string, reason: "auto" | "manual" | "retry") {
		const running = this.inflight.get(campaignId);
		if (running) return running;
		const run = this.run(campaignId, reason)
			.catch((e) => this.deps.onError?.(e))
			.finally(() => {
				this.inflight.delete(campaignId);
				this.narrations.delete(campaignId);
			});
		this.inflight.set(campaignId, run);
		return run;
	}

	private async run(campaignId: string, reason: "auto" | "manual" | "retry") {
		const table = await this.table(campaignId);
		if (!table || table.campaign.status !== "playing") return;
		if (table.characters.length === 0) return;
		if (reason === "retry" ? !table.stuck : table.stuck) return;
		if (reason === "auto" && !dueClose(table.timing, table.seats, this.now()))
			return;

		const head = await this.store.nextRound(campaignId);
		const actions =
			table.stuck?.actions ?? closingActions(table.seats, table.timing.combat);

		let readDone: () => void = () => {};
		const playersRead = new Promise<void>((r) => {
			readDone = r;
		});
		let outcome: Awaited<ReturnType<RoundRunner["playRound"]>>;
		try {
			outcome = await this.deps.runner.playRound({
				campaignId,
				campaignName: table.campaign.name,
				worldId: table.campaign.worldId,
				party: table.characters.map(partyCharacter),
				actions,
				playersRead,
				events: {
					narration: (delta) =>
						this.narrations.set(
							campaignId,
							(this.narrations.get(campaignId) ?? "") + delta,
						),
					narrationReset: () => this.narrations.delete(campaignId),
				},
			});
		} catch (error) {
			readDone();
			// The Round never reached the Game Master's own failure record: stick it ourselves.
			await this.store.saveFailed({
				campaignId,
				number: head.number,
				actions,
				startCommit: "",
				error: message(error),
				attempts: 0,
				usage: { inputTokens: 0, outputTokens: 0 },
			});
			throw error;
		}
		// The Narration has streamed to every Player: they have read, Chronicle may start.
		readDone();
		outcome.chronicle?.catch((e) => this.deps.onError?.(e));
		if (!outcome.resolved.ok) return; // stuck: Actions live on in the failed Round record

		await this.deps.db
			.delete(roundAction)
			.where(eq(roundAction.campaignId, campaignId));
		const fresh = await this.deps.db.query.campaign.findFirst({
			where: { id: campaignId },
		});
		if (!fresh) return;
		await this.inheritBetweenRounds(fresh);
		await this.openRound(fresh);
	}

	/** Between Rounds: World changes flow in. Never blocks the next Round. */
	private async inheritBetweenRounds(c: typeof campaign.$inferSelect) {
		const { inherit, onError } = this.deps;
		if (!inherit || c.status === "ended") return;
		try {
			await inherit(c.id);
		} catch (error) {
			onError?.(error);
		}
	}
}

function partyCharacter(c: CharacterRow): PartyCharacter {
	return {
		id: c.id,
		name: c.name,
		build: c.build,
		level: c.level,
		shelved: c.shelved,
	};
}
