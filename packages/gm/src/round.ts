import { LORE_INDEX_TOKEN_BUDGET } from "@gardiens/lore";
import { type Rng, secureRng } from "@gardiens/rules";

import {
	BudgetExhaustedError,
	type BudgetTarget,
	refusalMessage,
	type TokenBudget,
} from "./budget";
import {
	CreationFailedError,
	type CreationResult,
	createCharacterLore,
} from "./character-creation";
import { type DenylistHit, scanDenylist } from "./denylist";
import { gameTools } from "./game-tools";
import type { CampaignLore } from "./lore-access";
import { brokenLinks, loreTools, SUMMARY_PATH } from "./lore-tools";
import {
	addUsage,
	collectTurn,
	type GmModel,
	type Message,
	NO_USAGE,
	type Usage,
} from "./model";
import { closeNarration } from "./narrate-tools";
import {
	actionsSection,
	buildContext,
	CHRONICLE_PROMPT,
	NARRATE_PROMPT,
	NUDGE_CLOSE,
	type RecentRound,
	type RoundAction,
	resolutionSection,
	SYSTEM_PROMPT,
} from "./prompt";
import {
	cloneState,
	emptyState,
	type GameState,
	type PartyCharacter,
	syncParty,
} from "./state";
import {
	BudgetExceededError,
	type NarrationChoices,
	type RollRecord,
	type ToolCallRecord,
	type ToolContext,
	ToolRunner,
} from "./tools";

/** Per-Round budgets and retry counts (issue #9): server settings, none of them a Campaign setting. */
export type RoundConfig = {
	maxResolveToolCalls: number;
	maxChronicleToolCalls: number;
	/** Output-token cap for one attempt (Resolve + Narrate, or Chronicle). */
	maxOutputTokens: number;
	maxTurnTokens: number;
	/** Wall-clock limit for Resolve plus Narrate. */
	resolveTimeoutMs: number;
	chronicleTimeoutMs: number;
	/** Extra attempts after the first for Resolve and Narrate. */
	resolveRetries: number;
	chronicleRetries: number;
	recentRounds: number;
	/** Tokens above which the unprotected Lore index drops to the folder tier. */
	loreIndexTokenBudget: number;
};

export const DEFAULT_ROUND_CONFIG: RoundConfig = {
	maxResolveToolCalls: 40,
	maxChronicleToolCalls: 20,
	maxOutputTokens: 16_000,
	maxTurnTokens: 4_096,
	resolveTimeoutMs: 3 * 60_000,
	chronicleTimeoutMs: 5 * 60_000,
	resolveRetries: 2,
	chronicleRetries: 1,
	recentRounds: 3,
	loreIndexTokenBudget: LORE_INDEX_TOKEN_BUDGET,
};

export type ResolvedRound = {
	campaignId: string;
	number: number;
	/** Game state after the Round, committed together with the Round record. */
	state: GameState;
	actions: RoundAction[];
	narration: string;
	choices: NarrationChoices;
	rolls: RollRecord[];
	toolCalls: ToolCallRecord[];
	/** Narration passages that slipped non-SRD content: review-and-acknowledge only. */
	flags: DenylistHit[];
	startCommit: string;
	/** Token usage of the successful attempt. */
	usage: Usage;
	attempts: number;
};

export type FailedRound = {
	campaignId: string;
	number: number;
	actions: RoundAction[];
	startCommit: string;
	error: string;
	attempts: number;
	usage: Usage;
};

export type ChronicleResult = {
	campaignId: string;
	number: number;
	status: "done" | "failed";
	/** The Round's single GM commit; the Round-start commit when there are no Lore changes. */
	loreCommit: string;
	toolCalls: ToolCallRecord[];
	usage: Usage;
	attempts: number;
	error?: string;
};

/** Where the Campaign stands when a Round opens. */
export type RoundHead = {
	number: number;
	/** Lore commit stored by the previous Round, for "changed since your last Round". */
	previousLoreCommit?: string;
	/** Earlier Rounds, oldest first, with their Actions and Narration. */
	recent: RecentRound[];
};

/** Persistence port. The real one runs each save in one Postgres transaction. */
export interface RoundStore {
	loadState(campaignId: string): Promise<GameState | undefined>;
	nextRound(campaignId: string): Promise<RoundHead>;
	/** Atomic: the new game state and the Round record, or neither. */
	saveResolved(round: ResolvedRound): Promise<void>;
	saveFailed(round: FailedRound): Promise<void>;
	saveChronicle(result: ChronicleResult): Promise<void>;
}

/** Edit-lock handoff (#21): the GM takes every lock at Round close and hands it back after Chronicle. */
export interface LoreHandoff {
	takeOver(campaignId: string): Promise<void>;
	resume(campaignId: string): void | Promise<void>;
}

export type RoundEvents = {
	/** A chunk of the Narration, streamed as it is written. */
	narration?(delta: string): void;
	/** An attempt failed after text was shown: discard it, a new attempt starts. */
	narrationReset?(): void;
};

export type PlayRoundInput = {
	campaignId: string;
	worldId: string;
	campaignName: string;
	party: PartyCharacter[];
	actions: RoundAction[];
	/** Resolves once every Player has read the Narration: Chronicle never starts before it. */
	playersRead: Promise<void>;
	events?: RoundEvents;
};

export type ResolveOutcome =
	({ ok: true } & ResolvedRound) | ({ ok: false } & FailedRound);

export type GameMasterDeps = {
	model: GmModel;
	lore: (campaignId: string) => CampaignLore;
	store: RoundStore;
	handoff?: LoreHandoff;
	/** Daily token budgets. Absent: no budget (tests, evals). */
	budget?: TokenBudget;
	rng?: Rng;
	config?: Partial<RoundConfig>;
	scan?: (text: string) => DenylistHit[];
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Runs Rounds: Resolve, Narrate, then Chronicle once Players have read. Each Round starts from a
 * fresh context. A failed attempt leaves game state and Campaign Lore as they were at Round start.
 */
export class GameMaster {
	private readonly config: RoundConfig;
	private readonly rng: Rng;
	private readonly scan: (text: string) => DenylistHit[];
	/** Per Campaign: settles when the previous Round's Chronicle has finished. */
	private readonly tails = new Map<string, Promise<void>>();
	/** Campaigns whose Round is between playRound() and the end of Resolve. */
	private readonly admitting = new Set<string>();

	constructor(private readonly deps: GameMasterDeps) {
		this.config = { ...DEFAULT_ROUND_CONFIG, ...deps.config };
		this.rng = deps.rng ?? secureRng;
		this.scan = deps.scan ?? scanDenylist;
	}

	/** Takes the Campaign's single-writer slot: resolves once the previous holder has released it. */
	private async acquire(id: string): Promise<() => void> {
		const previous = this.tails.get(id) ?? Promise.resolve();
		let release = () => {};
		this.tails.set(
			id,
			new Promise<void>((r) => {
				release = r;
			}),
		);
		await previous;
		return release;
	}

	/**
	 * Character creation shares the Round loop's single writer: it waits for a running Chronicle,
	 * freezes Author sessions like a Round does, and never overlaps a Round's Lore writes.
	 */
	async createCharacter(
		campaignId: string,
		input: Parameters<typeof createCharacterLore>[1] & { worldId: string },
	): Promise<CreationResult> {
		const release = await this.acquire(campaignId);
		try {
			const target = { campaignId, worldId: input.worldId };
			await this.deps.budget?.admit(target);
			await this.deps.handoff?.takeOver(campaignId);
			try {
				const result = await createCharacterLore(
					{
						model: this.deps.model,
						lore: this.deps.lore(campaignId),
						scan: this.deps.scan,
					},
					input,
				);
				await this.deps.budget?.record(target, "creation", result.usage);
				return result;
			} catch (error) {
				if (error instanceof CreationFailedError)
					await this.deps.budget?.record(target, "creation", error.usage);
				throw error;
			} finally {
				await this.deps.handoff?.resume(campaignId);
			}
		} finally {
			release();
		}
	}

	/**
	 * Resolve and Narrate now; Chronicle starts later, after `playersRead`. The next Round's
	 * Resolve waits for this Round's Chronicle, so there is never more than one writer.
	 */
	async playRound(input: PlayRoundInput): Promise<{
		resolved: ResolveOutcome;
		chronicle?: Promise<ChronicleResult>;
	}> {
		const id = input.campaignId;
		// One attempt in flight per Round: « Réessayer » is refused, not queued, while one runs.
		if (this.admitting.has(id)) throw new RoundInFlightError();
		this.admitting.add(id);
		const release = await this.acquire(id).catch((e) => {
			this.admitting.delete(id);
			throw e;
		});

		const finish = async () => {
			try {
				await this.deps.handoff?.resume(id);
			} finally {
				release();
			}
		};
		let resolved: ResolveOutcome;
		let round: RoundHead;
		try {
			// Refused before anything starts when a daily budget is used up.
			await this.deps.budget?.admit({ campaignId: id, worldId: input.worldId });
			await this.deps.handoff?.takeOver(id);
			round = await this.deps.store.nextRound(id);
			resolved = await this.resolve(input, round);
		} catch (error) {
			this.admitting.delete(id);
			await finish();
			throw error;
		}
		this.admitting.delete(id);
		if (!resolved.ok) {
			await finish();
			return { resolved };
		}
		const chronicle = this.chronicle(input, resolved, round).finally(finish);
		chronicle.catch(() => {}); // the caller sees the failure through the returned promise
		return { resolved, chronicle };
	}

	private async resolve(
		input: PlayRoundInput,
		round: RoundHead,
	): Promise<ResolveOutcome> {
		const { campaignId } = input;
		const lore = this.deps.lore(campaignId);
		const startCommit = await lore.head();
		const stored = await this.deps.store.loadState(campaignId);
		const base = syncParty(stored ?? emptyState(), input.party);
		const changedPaths = round.previousLoreCommit
			? await lore.changedSince(round.previousLoreCommit).catch(() => [])
			: [];

		let usage = NO_USAGE;
		let lastError = "";
		const attempts = 1 + this.config.resolveRetries;
		const target: BudgetTarget = { campaignId, worldId: input.worldId };
		let attemptsMade = 0;
		for (let attempt = 1; attempt <= attempts; attempt++) {
			// The first attempt was admitted by playRound; each retry is a new attempt to admit.
			if (attempt > 1 && this.deps.budget)
				try {
					await this.deps.budget.admit(target);
				} catch (error) {
					if (!(error instanceof BudgetExhaustedError)) throw error;
					lastError = refusalMessage(error, "player");
					break;
				}
			attemptsMade = attempt;
			try {
				const result = await this.attemptResolve({
					input,
					lore,
					base,
					round,
					changedPaths,
				});
				const resolved: ResolvedRound = {
					campaignId,
					number: round.number,
					state: result.state,
					actions: input.actions,
					narration: result.narration,
					choices: result.choices,
					rolls: result.rolls,
					toolCalls: result.toolCalls,
					flags: result.flags,
					startCommit,
					usage: result.usage,
					attempts: attempt,
				};
				await this.deps.budget?.record(target, "resolve", result.usage);
				await this.deps.store.saveResolved(resolved);
				return { ok: true, ...resolved };
			} catch (error) {
				lastError = message(error);
				if (error instanceof AttemptFailure) {
					usage = addUsage(usage, error.usage);
					await this.deps.budget?.record(target, "resolve", error.usage);
				}
				// Back to the Round-start commit: state was only ever a copy, Lore is reset here.
				await lore.reset(startCommit);
				input.events?.narrationReset?.();
			}
		}
		const failed: FailedRound = {
			campaignId,
			number: round.number,
			actions: input.actions,
			startCommit,
			error: lastError,
			attempts: Math.max(1, attemptsMade),
			usage,
		};
		await this.deps.store.saveFailed(failed);
		return { ok: false, ...failed };
	}

	private toolContext(
		state: GameState,
		lore: CampaignLore,
		party: PartyCharacter[],
	): ToolContext {
		return {
			state,
			rng: this.rng,
			lore,
			scan: this.scan,
			activeIds: new Set(party.filter((p) => !p.shelved).map((p) => p.id)),
			rolls: [],
			touched: new Set(),
		};
	}

	private async attemptResolve(a: {
		input: PlayRoundInput;
		lore: CampaignLore;
		base: GameState;
		round: { number: number; recent: RecentRound[] };
		changedPaths: string[];
	}) {
		const { model } = this.deps;
		const state = cloneState(a.base);
		const ctx = this.toolContext(state, a.lore, a.input.party);
		const runner = new ToolRunner(
			[...gameTools, ...loreTools, closeNarration],
			ctx,
			{ maxCalls: this.config.maxResolveToolCalls },
		);
		const signal = AbortSignal.timeout(this.config.resolveTimeoutMs);
		let usage = NO_USAGE;
		const spend = (turn: Usage) => {
			usage = addUsage(usage, turn);
			if (usage.outputTokens > this.config.maxOutputTokens)
				throw new BudgetExceededError(
					`more than ${this.config.maxOutputTokens} output tokens`,
				);
		};
		try {
			const context = await buildContext({
				lore: a.lore,
				state,
				recent: a.round.recent.slice(-this.config.recentRounds),
				changedPaths: a.changedPaths,
				roundNumber: a.round.number,
				indexTokenBudget: this.config.loreIndexTokenBudget,
			});
			const messages: Message[] = [
				{ role: "system", content: SYSTEM_PROMPT },
				{
					role: "user",
					content: `${context}\n\n${actionsSection(a.round.number, a.input.actions)}`,
				},
			];
			const request = (phase: "resolve" | "narrate") => ({
				messages,
				tools: runner.specs(phase),
				maxOutputTokens: this.config.maxTurnTokens,
				signal,
			});
			const runCalls = async (
				phase: "resolve" | "narrate",
				turn: Awaited<ReturnType<typeof collectTurn>>,
			) => {
				messages.push({
					role: "assistant",
					content: turn.text,
					toolCalls: turn.toolCalls,
				});
				for (const call of turn.toolCalls)
					messages.push({
						role: "tool",
						toolCallId: call.id,
						content: await runner.execute(phase, call),
					});
			};

			// Resolve: tools only, until the GM stops calling them.
			for (;;) {
				signal.throwIfAborted();
				const turn = await collectTurn(model, request("resolve"));
				spend(turn.usage);
				if (turn.toolCalls.length === 0) break;
				await runCalls("resolve", turn);
			}

			// Narrate: the first text streams to Players as it is written.
			messages.push({ role: "user", content: NARRATE_PROMPT });
			let narration = "";
			let nudged = false;
			for (;;) {
				signal.throwIfAborted();
				const turn = await collectTurn(
					model,
					request("narrate"),
					narration === "" ? a.input.events?.narration : undefined,
				);
				spend(turn.usage);
				if (narration === "" && turn.text.trim() !== "")
					narration = turn.text.trim();
				if (turn.toolCalls.length > 0) await runCalls("narrate", turn);
				if (ctx.choices) break;
				if (turn.toolCalls.length === 0) {
					if (nudged)
						throw new Error(
							"the Game Master never closed the Narration with Choices",
						);
					nudged = true;
					messages.push({ role: "assistant", content: turn.text });
					messages.push({ role: "user", content: NUDGE_CLOSE });
				}
			}
			if (narration === "")
				throw new Error("the Game Master wrote no Narration");

			const choices = ctx.choices ?? [];
			const flags = this.scan(
				`${narration}\n${choices.flatMap((c) => c.choices).join("\n")}`,
			);
			return {
				state,
				narration,
				choices,
				rolls: ctx.rolls,
				toolCalls: runner.records,
				flags,
				usage,
			};
		} catch (error) {
			throw new AttemptFailure(error, usage);
		}
	}

	private async chronicle(
		input: PlayRoundInput,
		resolved: ResolvedRound,
		round: RoundHead,
	): Promise<ChronicleResult> {
		// A rejected playersRead must not leave the Chronicle pending forever: treat it as read.
		await input.playersRead.catch(() => {});
		const lore = this.deps.lore(input.campaignId);
		let usage = NO_USAGE;
		let lastError = "";
		const attempts = 1 + this.config.chronicleRetries;
		const target: BudgetTarget = {
			campaignId: input.campaignId,
			worldId: input.worldId,
		};
		for (let attempt = 1; attempt <= attempts; attempt++) {
			try {
				const out = await this.attemptChronicle(input, resolved, lore, round);
				usage = addUsage(usage, out.usage);
				// Admitted work finishes: Chronicle is never refused, only counted.
				await this.deps.budget?.record(target, "chronicle", out.usage);
				const loreCommit = await lore.squash(
					resolved.startCommit,
					`Round ${resolved.number} — ${input.campaignName}\n\nChronique du Maître du Jeu.`,
				);
				const result: ChronicleResult = {
					campaignId: input.campaignId,
					number: resolved.number,
					status: "done",
					loreCommit,
					toolCalls: out.toolCalls,
					usage: out.usage,
					attempts: attempt,
				};
				// The Lore is committed: a failing save is retried on its own, never by re-running the model.
				await this.saveChronicle(result);
				return result;
			} catch (error) {
				if (error instanceof SaveFailure) throw error.cause;
				lastError = message(error);
				if (error instanceof AttemptFailure) {
					usage = addUsage(usage, error.usage);
					await this.deps.budget?.record(target, "chronicle", error.usage);
				}
				await lore.reset(resolved.startCommit);
			}
		}
		// Game state is already committed; the Round simply has no Lore changes.
		const result: ChronicleResult = {
			campaignId: input.campaignId,
			number: resolved.number,
			status: "failed",
			loreCommit: resolved.startCommit,
			toolCalls: [],
			usage,
			attempts,
			error: lastError,
		};
		await this.saveChronicle(result);
		return result;
	}

	private async saveChronicle(result: ChronicleResult): Promise<void> {
		let failure: unknown;
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				return await this.deps.store.saveChronicle(result);
			} catch (error) {
				failure = error;
			}
		}
		throw new SaveFailure(failure);
	}

	private async attemptChronicle(
		input: PlayRoundInput,
		resolved: ResolvedRound,
		lore: CampaignLore,
		round: RoundHead,
	) {
		const { model } = this.deps;
		const ctx = this.toolContext(cloneState(resolved.state), lore, input.party);
		const runner = new ToolRunner(loreTools, ctx, {
			maxCalls: this.config.maxChronicleToolCalls,
		});
		const signal = AbortSignal.timeout(this.config.chronicleTimeoutMs);
		let usage = NO_USAGE;
		try {
			const context = await buildContext({
				lore,
				state: ctx.state,
				recent: round.recent.slice(-this.config.recentRounds),
				changedPaths: [],
				roundNumber: resolved.number,
				indexTokenBudget: this.config.loreIndexTokenBudget,
			});
			const messages: Message[] = [
				{ role: "system", content: SYSTEM_PROMPT },
				{
					role: "user",
					content: [
						context,
						actionsSection(resolved.number, resolved.actions),
						resolutionSection(resolved.narration, resolved.rolls),
						CHRONICLE_PROMPT,
					].join("\n\n"),
				},
			];
			let nudges = 0;
			for (;;) {
				signal.throwIfAborted();
				const turn = await collectTurn(model, {
					messages,
					tools: runner.specs("chronicle"),
					maxOutputTokens: this.config.maxTurnTokens,
					signal,
				});
				usage = addUsage(usage, turn.usage);
				if (usage.outputTokens > this.config.maxOutputTokens)
					throw new BudgetExceededError(
						`more than ${this.config.maxOutputTokens} output tokens`,
					);
				messages.push({
					role: "assistant",
					content: turn.text,
					toolCalls: turn.toolCalls.length ? turn.toolCalls : undefined,
				});
				if (turn.toolCalls.length > 0) {
					for (const call of turn.toolCalls)
						messages.push({
							role: "tool",
							toolCallId: call.id,
							content: await runner.execute("chronicle", call),
						});
					continue;
				}
				// The GM says it is done. Links are checked now, at commit time, so it may link to an
				// Entry it created later in the same Chronicle; the Summary must have been rewritten.
				const problems = await brokenLinks(ctx);
				if (!ctx.touched.has(SUMMARY_PATH))
					problems.push(
						"The Campaign Summary has not been rewritten: call write_campaign_summary",
					);
				if (problems.length === 0) break;
				if (++nudges > 2)
					throw new Error(`Chronicle left problems: ${problems.join("; ")}`);
				messages.push({
					role: "user",
					content: `Fix this before the Chronicle can be committed:\n${problems.join("\n")}`,
				});
			}
			return { toolCalls: runner.records, usage };
		} catch (error) {
			throw new AttemptFailure(error, usage);
		}
	}
}

/** A Round of this Campaign is already being admitted: « Réessayer » never runs two attempts at once. */
export class RoundInFlightError extends Error {
	constructor() {
		super("A Round of this Campaign is already being resolved");
		this.name = "RoundInFlightError";
	}
}

/** The Chronicle was committed to Lore but its record could not be saved. */
class SaveFailure extends Error {
	constructor(readonly cause: unknown) {
		super(message(cause));
		this.name = "SaveFailure";
	}
}

/** An attempt's error plus the tokens it burned, so failed Rounds still report usage. */
class AttemptFailure extends Error {
	constructor(
		cause: unknown,
		readonly usage: Usage,
	) {
		super(message(cause), { cause });
		this.name = "AttemptFailure";
	}
}
