import { campaign } from "@gardiens/db/schema/campaign";
import type { character } from "@gardiens/db/schema/character";
import { type RoundClose, round, roundAction } from "@gardiens/db/schema/round";
import {
	BudgetExhaustedError,
	type ChronicleResult,
	type GameState,
	type PartyCharacter,
	type PlayRoundInput,
	type RerunChronicleInput,
	type ResolveOutcome,
	type RollRecord,
	type RoundAction,
} from "@gardiens/gm";
import { and, eq } from "drizzle-orm";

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

/** The part of the Game Master the Table needs: run one Round, re-run a failed Chronicle. */
export interface RoundRunner {
	playRound(input: PlayRoundInput): Promise<{
		resolved: ResolveOutcome;
		chronicle?: Promise<ChronicleResult>;
	}>;
	/** Absent when no Game Master is configured. */
	rerunChronicle?(input: RerunChronicleInput): Promise<ChronicleResult>;
}

export type CoordinatorDeps = {
	db: Db;
	runner: RoundRunner;
	now?: () => number;
	/** Reports what the Table could not handle (a Chronicle that failed to save, for instance). */
	onError?: (error: unknown) => void;
};

/** Everything the Table shows about the open Round, read in one go. */
export type Table = {
	campaign: typeof campaign.$inferSelect;
	characters: CharacterRow[];
	seats: Seat[];
	timing: Timing;
	/** The latest Round failed: Players may retry it, nothing else happens. */
	stuck: { actions: RoundAction[] } | null;
	/**
	 * The previous Round's Chronicle failed (or an Author is re-running it): the Round takes
	 * Actions but its Resolve waits for an Author's exit (issue #22).
	 */
	awaitingAuthor: boolean;
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Runs the synchronous Round loop for every Campaign: collects Actions and Ready states, closes
 * the Round when everyone is Ready or the Round Timer runs out, hands the Actions to the Game
 * Master and opens the next Round once the Narration has ended. State lives in Postgres, so a
 * restart only loses the Round being resolved; the Timer is checked on every read and by a timer.
 */
export class RoundCoordinator {
	private readonly now: () => number;
	private readonly store;
	private readonly inflight = new Map<string, Promise<void>>();
	private readonly narrations = new Map<string, string>();
	private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
	/** Campaigns whose failed Chronicle an Author is re-running. */
	private readonly chronicling = new Map<string, Promise<unknown>>();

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

	/** True while an Author's re-run of a failed Chronicle is in progress. */
	isRechronicling(campaignId: string): boolean {
		return this.chronicling.has(campaignId);
	}

	/** Resolves once the Round being resolved, if any, has been saved. For tests and shutdown. */
	async idle(campaignId: string): Promise<void> {
		await this.chronicling.get(campaignId);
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
		const [narrated] = await db.query.round.findMany({
			where: { campaignId, status: "narrated" },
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
			awaitingAuthor:
				narrated?.chronicleStatus === "failed" ||
				this.chronicling.has(campaignId),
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
		if (table.awaitingAuthor) return; // Actions wait; the Author's exit re-evaluates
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
		if (table.awaitingAuthor) return;
		const due = dueClose(table.timing, table.seats, this.now());
		if (reason === "auto" && !due) return;
		const closedBy: RoundClose | null =
			reason === "retry" ? null : reason === "manual" ? "manual" : due;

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
				phase: "start",
				budgetExhausted: error instanceof BudgetExhaustedError,
			});
			await this.markClosed(campaignId, head.number, closedBy);
			throw error;
		}
		await this.markClosed(campaignId, head.number, closedBy);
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
		if (fresh) await this.openRound(fresh);
	}

	/** How the Round closed, on its record: a retry keeps the original close. */
	private async markClosed(
		campaignId: string,
		number: number,
		closedBy: RoundClose | null,
	) {
		if (!closedBy) return;
		await this.deps.db
			.update(round)
			.set({ closedBy })
			.where(and(eq(round.campaignId, campaignId), eq(round.number, number)));
	}

	/**
	 * An Author's escape hatch for a stuck Round: its Actions become drafts again (nobody Ready),
	 * the Round Timer restarts and the Round keeps its number. False when the Round is not stuck.
	 */
	async reopenStuck(campaignId: string): Promise<boolean> {
		if (this.inflight.has(campaignId)) return false;
		const table = await this.table(campaignId);
		if (!table?.stuck || table.campaign.status !== "playing") return false;
		const { db } = this.deps;
		await db.delete(roundAction).where(eq(roundAction.campaignId, campaignId));
		for (const action of table.stuck.actions) {
			const owner = table.characters.find((c) => c.id === action.characterId);
			if (!owner || action.kind === "default") continue;
			await db.insert(roundAction).values({
				id: crypto.randomUUID(),
				campaignId,
				characterId: owner.id,
				userId: owner.playerId,
				kind: action.kind,
				text: action.text,
				ready: false,
			});
		}
		const [last] = await db.query.round.findMany({
			where: { campaignId },
			orderBy: { number: "desc" },
			limit: 1,
		});
		if (last)
			await db
				.update(round)
				.set({ status: "reopened" })
				.where(
					and(eq(round.campaignId, campaignId), eq(round.number, last.number)),
				);
		await this.openRound(table.campaign);
		return true;
	}

	/**
	 * « Relancer la Chronicle »: run the failed Chronicle of the latest narrated Round again, in
	 * the background. The next Resolve keeps waiting until it is done; failing again keeps the flag.
	 */
	async rechronicle(campaignId: string): Promise<boolean> {
		const rerun = this.deps.runner.rerunChronicle?.bind(this.deps.runner);
		if (!rerun || this.chronicling.has(campaignId)) return false;
		const { db } = this.deps;
		const found = await db.query.campaign.findFirst({
			where: { id: campaignId },
		});
		const [last] = await db.query.round.findMany({
			where: { campaignId, status: "narrated" },
			orderBy: { number: "desc" },
			limit: 1,
		});
		if (!found || last?.chronicleStatus !== "failed") return false;
		const characters = await db.query.character.findMany({
			where: { campaignId, validated: true, shelved: false },
		});
		const run = rerun({
			campaignId,
			worldId: found.worldId,
			campaignName: found.name,
			party: characters.map(partyCharacter),
			round: {
				number: last.number,
				actions: last.actions as RoundAction[],
				narration: last.narration,
				rolls: last.rolls as RollRecord[],
			},
		})
			.catch((e) => this.deps.onError?.(e))
			.finally(() => {
				this.chronicling.delete(campaignId);
				void this.evaluate(campaignId).catch((e) => this.deps.onError?.(e));
			});
		this.chronicling.set(campaignId, run);
		return true;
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
