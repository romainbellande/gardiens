import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import {
	BudgetExhaustedError,
	nextUtcReset,
	refusalMessage,
	TokenBudget,
} from "./budget";
import { LIST_LORE_MAX_ENTRIES, loreTools } from "./lore-tools";
import { buildContext } from "./prompt";
import { GameMaster, RoundInFlightError } from "./round";
import { emptyState } from "./state";
import {
	CLOSE_CALL,
	createFixture,
	MemoryRoundStore,
	MemoryUsageLedger,
	ScriptedModel,
	type ScriptedTurn,
	SUMMARY_CALL,
} from "./testing";
import type { ToolContext } from "./tools";

type Fixture = Awaited<ReturnType<typeof createFixture>>;
let fx: Fixture;
beforeEach(async () => {
	fx = await createFixture();
});
afterEach(() => fx.cleanup());

const context = (indexTokenBudget?: number) =>
	buildContext({
		lore: fx.lore,
		state: emptyState(),
		recent: [],
		changedPaths: [],
		roundNumber: 1,
		indexTokenBudget,
	});

describe("Lore index tiers in the GM context", () => {
	test("below the budget: one line per Entry, Protected marked", async () => {
		const text = await context();
		expect(text).toContain("- places/gue.md | Le Gué | Un village sur le gué");
		expect(text).toContain("npcs/aldric.md | Aldric le forgeron");
		expect(text).toContain("PROTÉGÉ");
		expect(text).not.toContain("Index tronqué");
	});

	test("above it: folder tier, truncation notice, Protected still in full", async () => {
		const text = await context(1);
		expect(text).toContain("Index tronqué");
		expect(text).toContain("- places | 1 entrée");
		expect(text).not.toContain("Le Gué | Un village");
		expect(text).toContain(
			"- npcs/aldric.md | Aldric le forgeron | Forgeron du village | PROTÉGÉ",
		);
	});

	test("list_lore(folder) returns that folder's Entries", async () => {
		const list = loreTools.find((t) => t.name === "list_lore");
		const out = (await list?.run(
			{ lore: fx.lore } as ToolContext,
			{
				folder: "places",
			} as never,
		)) as string[];
		expect(out).toEqual(["- places/gue.md | Le Gué | Un village sur le gué"]);
	});

	test("list_lore caps a big folder with a truncation notice", async () => {
		const list = loreTools.find((t) => t.name === "list_lore");
		const many = Array.from({ length: LIST_LORE_MAX_ENTRIES + 5 }, (_, i) => ({
			path: `npcs/n${i}.md`,
			title: `N${i}`,
			summary: "x",
			protected: false,
		}));
		const out = (await list?.run(
			{ lore: { list: async () => many } } as unknown as ToolContext,
			{ folder: "npcs" } as never,
		)) as string[];
		expect(out).toHaveLength(LIST_LORE_MAX_ENTRIES + 1);
		expect(out.at(-1)).toContain("tronquée");
	});
});

describe("TokenBudget", () => {
	const target = { campaignId: "c1", worldId: "w1" };
	const noon = new Date("2026-12-13T12:00:00Z");
	const limits = { global: 1_000, perCampaign: 100, perWorld: 500 };
	const setup = (now = noon) => {
		const ledger = new MemoryUsageLedger();
		return { ledger, budget: new TokenBudget(ledger, limits, () => now) };
	};

	test("admits below every budget", async () => {
		const { budget, ledger } = setup();
		ledger.seed(target, 99, noon);
		await budget.admit(target);
	});

	test("refuses once the per-Campaign budget is used up", async () => {
		const { budget, ledger } = setup();
		ledger.seed(target, 100, noon);
		const error = await budget.admit(target).catch((e) => e);
		expect(error).toBeInstanceOf(BudgetExhaustedError);
		expect(error.budget).toBe("campaign");
		// another Campaign of the same World is still fine
		await budget.admit({ campaignId: "c2", worldId: "w1" });
	});

	test("refuses on the per-World budget across Campaigns", async () => {
		const { budget, ledger } = setup();
		ledger.seed({ campaignId: "c2", worldId: "w1" }, 500, noon);
		const error = await budget.admit(target).catch((e) => e);
		expect(error.budget).toBe("world");
	});

	test("refuses on the global budget across Worlds", async () => {
		const { budget, ledger } = setup();
		ledger.seed({ campaignId: "c9", worldId: "w9" }, 1_000, noon);
		const error = await budget.admit(target).catch((e) => e);
		expect(error.budget).toBe("global");
	});

	test("resets at 00:00 UTC", async () => {
		const { ledger } = setup();
		ledger.seed(target, 100, new Date("2026-12-13T23:59:59Z"));
		const late = new TokenBudget(
			ledger,
			limits,
			() => new Date("2026-12-13T23:59:59Z"),
		);
		const error = await late.admit(target).catch((e) => e);
		expect(error.resetsAt.toISOString()).toBe("2026-12-14T00:00:00.000Z");
		const next = new TokenBudget(
			ledger,
			limits,
			() => new Date("2026-12-14T00:00:00Z"),
		);
		await next.admit(target);
		expect(nextUtcReset(new Date("2026-12-14T00:00:00Z")).toISOString()).toBe(
			"2026-12-15T00:00:00.000Z",
		);
	});

	test("refusal messages follow the visibility rules", () => {
		const e = new BudgetExhaustedError(
			"campaign",
			new Date("2026-12-14T00:00:00Z"),
		);
		const player = refusalMessage(e, "player");
		expect(player).toBe("Budget atteint, reprise à 00h00 UTC.");
		expect(player).not.toMatch(/Campagne|Monde|\d{4,}/);
		expect(refusalMessage(e, "host")).toContain("de la Campagne");
		expect(refusalMessage(e, "author")).not.toContain("serveur");
	});

	test("state shows Hosts their Campaign, Authors their World, Players nothing", async () => {
		const { budget, ledger } = setup();
		ledger.seed(target, 40, noon);
		expect((await budget.state(target, "host")).campaign).toEqual({
			used: 40,
			limit: 100,
		});
		expect((await budget.state(target, "host")).world).toBeUndefined();
		expect((await budget.state(target, "author")).world).toEqual({
			used: 40,
			limit: 500,
		});
		const player = await budget.state(target, "player");
		expect(player.campaign).toBeUndefined();
		expect(player.world).toBeUndefined();
	});
});

describe("the Round loop and the budgets", () => {
	const RESOLVED: ScriptedTurn = { text: "ok" };
	const NARRATE: ScriptedTurn = {
		text: "Une salle froide.",
		calls: [CLOSE_CALL()],
	};
	const CHRONICLE: ScriptedTurn[] = [
		{ calls: [SUMMARY_CALL] },
		{ text: "fini" },
	];
	const now = new Date("2026-12-13T12:00:00Z");
	const target = { campaignId: "c1", worldId: "w1" };
	const limits = { global: 1_000_000, perCampaign: 1_000, perWorld: 1_000_000 };

	const setup = (script: ScriptedTurn[]) => {
		const ledger = new MemoryUsageLedger();
		const store = new MemoryRoundStore();
		const model = new ScriptedModel(script);
		const gm = new GameMaster({
			model,
			lore: () => fx.lore,
			store,
			budget: new TokenBudget(ledger, limits, () => now),
			rng: () => 0.5,
		});
		const input = (extra = {}) => ({
			...target,
			campaignName: "La Brume",
			party: fx.party,
			actions: [],
			playersRead: Promise.resolve(),
			...extra,
		});
		return { gm, ledger, store, model, input };
	};

	test("a new Round is refused before starting when the budget is used up", async () => {
		const { gm, ledger, store, model, input } = setup([RESOLVED]);
		ledger.seed(target, 1_000, now);
		await expect(gm.playRound(input())).rejects.toBeInstanceOf(
			BudgetExhaustedError,
		);
		expect(model.calls).toBe(0);
		expect(store.resolved).toHaveLength(0);
		expect(store.failed).toHaveLength(0); // no Author flag, no failed Round record
	});

	test("admitted work finishes: Chronicle runs even if the budget ran out meanwhile", async () => {
		const { gm, ledger, store, input } = setup([
			RESOLVED,
			NARRATE,
			...CHRONICLE,
		]);
		const { resolved, chronicle } = await gm.playRound(input());
		expect(resolved.ok).toBe(true);
		ledger.seed(target, 5_000, now); // exhausted before Chronicle
		expect((await chronicle)?.status).toBe("done");
		expect(store.chronicles).toHaveLength(1);
	});

	test("per-attempt usage is recorded for Resolve and Chronicle", async () => {
		const { gm, ledger, input } = setup([RESOLVED, NARRATE, ...CHRONICLE]);
		const { chronicle } = await gm.playRound(input());
		await chronicle;
		expect(ledger.entries.map((e) => e.kind)).toEqual(["resolve", "chronicle"]);
		expect(ledger.entries[0]?.usage.inputTokens).toBeGreaterThan(0);
	});

	test("a failed attempt still counts, and the retry is budget-bound", async () => {
		// 1st attempt burns 900 tokens then fails; the 2nd is admitted (900 < 1000) and burns 900 more
		// and fails; the 3rd is refused: the Round is saved failed, with no extra model call.
		const burn: ScriptedTurn = {
			text: "ok",
			usage: { inputTokens: 400, outputTokens: 500 },
		};
		const { gm, ledger, store, model, input } = setup([
			burn, // attempt 1 resolve
			{ text: "pas de choix", usage: { inputTokens: 0, outputTokens: 0 } }, // narrate, never closed
			{ text: "toujours pas", usage: { inputTokens: 0, outputTokens: 0 } },
			burn, // attempt 2 resolve
			{ text: "x" },
			{ text: "x" },
		]);
		const { resolved } = await gm.playRound(input());
		expect(resolved.ok).toBe(false);
		expect(model.calls).toBe(6);
		expect(store.failed[0]?.attempts).toBe(2);
		expect(store.failed[0]?.error).toContain("Budget atteint");
		expect(ledger.entries.length).toBe(2);
		// and a manual « Réessayer » is refused up front, not counted as an Author flag
		await expect(gm.playRound(input())).rejects.toBeInstanceOf(
			BudgetExhaustedError,
		);
	});

	test("one attempt in flight per Campaign: a concurrent Retry is refused", async () => {
		const { gm, input } = setup([RESOLVED, NARRATE, ...CHRONICLE]);
		const first = gm.playRound(input());
		await expect(gm.playRound(input())).rejects.toBeInstanceOf(
			RoundInFlightError,
		);
		const { chronicle } = await first;
		await chronicle;
	});

	test("character creation is refused when a budget is used up and its usage is recorded", async () => {
		const { gm, ledger } = setup([]);
		ledger.seed(target, 1_000, now);
		await expect(
			gm.createCharacter("c1", {
				worldId: "w1",
				campaignName: "La Brume",
				character: {
					id: "x",
					name: "Mira",
					pronoun: null,
					appearance: "",
					personality: "",
					origins: "",
					motive: "",
					secret: null,
					gmMayAddTies: false,
					sheet: "s",
				},
			}),
		).rejects.toBeInstanceOf(BudgetExhaustedError);
	});
});
