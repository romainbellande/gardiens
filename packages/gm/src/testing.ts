import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LoreStore } from "@gardiens/lore";
import { READY_MADE } from "@gardiens/rules";
import type { BudgetTarget, Spent, UsageKind, UsageLedger } from "./budget";
import { storeLore } from "./lore-access";
import type {
	GmModel,
	ModelEvent,
	ModelRequest,
	ToolCall,
	Usage,
} from "./model";
import type {
	ChronicleResult,
	FailedRound,
	ResolvedRound,
	RoundHead,
	RoundStore,
	WriterLease,
} from "./round";
import type { GameState, PartyCharacter } from "./state";

/** One scripted model response: streamed text, tool calls, or an error thrown mid-stream. */
export type ScriptedTurn = {
	text?: string;
	calls?: { name: string; args: unknown }[];
	usage?: Usage;
	fail?: string;
};

/**
 * A mockable provider: replays `turns` in order and records every request it received.
 * `script` may be a function to decide the turn from the request (for per-phase scripts).
 */
export class ScriptedModel implements GmModel {
	readonly requests: ModelRequest[] = [];
	private index = 0;

	constructor(
		private readonly script:
			| ScriptedTurn[]
			| ((request: ModelRequest, index: number) => ScriptedTurn),
	) {}

	get calls() {
		return this.requests.length;
	}

	async *stream(request: ModelRequest): AsyncIterable<ModelEvent> {
		this.requests.push(request);
		const i = this.index++;
		const turn =
			typeof this.script === "function"
				? this.script(request, i)
				: (this.script[i] ?? { text: "" });
		if (turn.fail) throw new Error(turn.fail);
		// Split the text in a few chunks so streaming is observable.
		const text = turn.text ?? "";
		for (let at = 0; at < text.length; at += 12)
			yield { type: "text", delta: text.slice(at, at + 12) };
		for (const [n, c] of (turn.calls ?? []).entries()) {
			const call: ToolCall = {
				id: `call-${i}-${n}`,
				name: c.name,
				arguments:
					typeof c.args === "string" ? c.args : JSON.stringify(c.args ?? {}),
			};
			yield { type: "tool_call", call };
		}
		yield {
			type: "done",
			usage: turn.usage ?? { inputTokens: 100, outputTokens: 50 },
		};
	}
}

/** In-memory Round persistence: saves are atomic by construction, state is copied on the way in and out. */
export class MemoryRoundStore implements RoundStore {
	states = new Map<string, GameState>();
	resolved: ResolvedRound[] = [];
	failed: FailedRound[] = [];
	chronicles: ChronicleResult[] = [];
	/** Make the next `saveResolved` calls throw, to exercise retries. */
	failSaves = 0;

	async loadState(campaignId: string) {
		const s = this.states.get(campaignId);
		return s ? structuredClone(s) : undefined;
	}

	async nextRound(campaignId: string): Promise<RoundHead> {
		const rounds = this.resolved.filter((r) => r.campaignId === campaignId);
		const last = rounds.at(-1);
		const chronicle = last
			? this.chronicles.find(
					(c) => c.campaignId === campaignId && c.number === last.number,
				)
			: undefined;
		return {
			number: (last?.number ?? 0) + 1,
			previousLoreCommit: chronicle?.loreCommit,
			recent: rounds.map((r) => ({
				number: r.number,
				actions: r.actions,
				narration: r.narration,
			})),
		};
	}

	async saveResolved(round: ResolvedRound) {
		if (this.failSaves > 0) {
			this.failSaves--;
			throw new Error("database unavailable");
		}
		this.states.set(round.campaignId, structuredClone(round.state));
		this.resolved.push(round);
	}

	async saveFailed(round: FailedRound) {
		this.failed.push(round);
	}

	async saveChronicle(result: ChronicleResult) {
		this.chronicles.push(result);
	}

	async pendingChronicles(campaignId: string) {
		return this.resolved
			.filter(
				(r) =>
					r.campaignId === campaignId &&
					!this.chronicles.some(
						(c) => c.campaignId === campaignId && c.number === r.number,
					),
			)
			.map((r) => ({ number: r.number, startCommit: r.startCommit }));
	}
}

/** One Writer lease table shared by every GameMaster built on it, as two server instances share Postgres. */
export class MemoryWriterLease implements WriterLease {
	leases = new Map<string, { holder: string; expiresAt: number }>();

	async acquire(campaignId: string, holder: string, ttlMs: number) {
		const held = this.leases.get(campaignId);
		if (held && held.expiresAt > Date.now()) return false;
		this.leases.set(campaignId, { holder, expiresAt: Date.now() + ttlMs });
		return true;
	}

	async renew(campaignId: string, holder: string, ttlMs: number) {
		const held = this.leases.get(campaignId);
		if (held?.holder !== holder) return false;
		held.expiresAt = Date.now() + ttlMs;
		return true;
	}

	async release(campaignId: string, holder: string) {
		if (this.leases.get(campaignId)?.holder === holder)
			this.leases.delete(campaignId);
	}
}

/** A real git-backed Campaign Lore in a temp directory: a World with a protected NPC, cloned into Campaign "c1". */
export async function createFixture() {
	const root = await mkdtemp(join(tmpdir(), "gm-"));
	const author = { name: "Ada", email: "ada@example.com" };
	const world = new LoreStore(root);
	const campaign = new LoreStore(root, { scope: "campaign" });
	await world.createWorld("w1", "Eldoria", author);
	await world.writeEntry(
		"w1",
		"overview.md",
		{
			frontmatter: { title: "Eldoria", summary: "Un monde de brumes" },
			body: "Un monde de brumes et de marais, ton sombre mais chaleureux.",
		},
		author,
	);
	await world.writeEntry(
		"w1",
		"npcs/aldric.md",
		{
			frontmatter: {
				title: "Aldric le forgeron",
				summary: "Forgeron du village",
				protected: true,
				stat_block: "commoner",
			},
			body: "Aldric cache une dette envers la guilde des voleurs.",
		},
		author,
	);
	await world.writeEntry(
		"w1",
		"places/gue.md",
		{
			frontmatter: { title: "Le Gué", summary: "Un village sur le gué" },
			body: "Un village de pêcheurs.",
		},
		author,
	);
	await campaign.cloneWorld("w1", "c1");
	const lore = storeLore(campaign, "c1");
	const party: PartyCharacter[] = [
		{ id: "brann", name: "Brann", build: READY_MADE[0]?.build as never },
		{ id: "pip", name: "Pip", build: READY_MADE[1]?.build as never },
	];
	return {
		root,
		campaign,
		lore,
		party,
		cleanup: () => rm(root, { recursive: true, force: true }),
	};
}

export const SUMMARY_CALL = {
	name: "write_campaign_summary",
	args: { body: "Le groupe est arrivé au Gué." },
};

export const CLOSE_CALL = (ids: string[] = ["brann", "pip"]) => ({
	name: "close_narration",
	args: {
		choices: ids.map((characterId) => ({
			characterId,
			choices: ["Je fouille la salle.", "J'écoute à la porte."],
		})),
	},
});

/** In-memory usage ledger for budget tests. */
export class MemoryUsageLedger implements UsageLedger {
	entries: (BudgetTarget & { kind: UsageKind; usage: Usage; at: Date })[] = [];

	/** Pre-spend tokens (as output tokens) at `at`. */
	seed(target: BudgetTarget, tokens: number, at: Date) {
		this.entries.push({
			...target,
			kind: "resolve",
			usage: { inputTokens: 0, outputTokens: tokens },
			at,
		});
	}

	async spent(target: BudgetTarget, since: Date): Promise<Spent> {
		const sum: Spent = { global: 0, campaign: 0, world: 0 };
		for (const e of this.entries) {
			if (e.at < since) continue;
			const n = e.usage.inputTokens + e.usage.outputTokens;
			sum.global += n;
			if (e.campaignId === target.campaignId) sum.campaign += n;
			if (e.worldId === target.worldId) sum.world += n;
		}
		return sum;
	}

	async record(entry: (typeof this.entries)[number]) {
		this.entries.push(entry);
	}
}
