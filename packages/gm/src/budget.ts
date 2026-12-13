import type { Usage } from "./model";

/** Daily token budgets (server settings, operator-raised only), reset at 00:00 UTC. */
export type TokenBudgets = {
	global: number;
	perCampaign: number;
	perWorld: number;
};

export const DEFAULT_TOKEN_BUDGETS: TokenBudgets = {
	global: 300_000_000,
	perCampaign: 30_000_000,
	perWorld: 10_000_000,
};

export type BudgetScopeName = "global" | "campaign" | "world";
export type UsageKind = "resolve" | "chronicle" | "creation" | "scribe";
export type BudgetTarget = { campaignId: string; worldId: string };
export type Spent = Record<BudgetScopeName, number>;

/** Where every GM model call's tokens are written down. The real one is a Postgres table. */
export interface UsageLedger {
	/** Tokens spent since `since`: overall, in this Campaign, in this World. */
	spent(target: BudgetTarget, since: Date): Promise<Spent>;
	record(
		target: BudgetTarget & { kind: UsageKind; usage: Usage; at: Date },
	): Promise<void>;
}

export const utcDayStart = (now: Date) =>
	new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
export const nextUtcReset = (now: Date) =>
	new Date(utcDayStart(now).getTime() + 86_400_000);

/** A new GM call was refused before it started because a daily budget is used up. */
export class BudgetExhaustedError extends Error {
	constructor(
		readonly budget: BudgetScopeName,
		readonly resetsAt: Date,
	) {
		super(
			`Daily token budget reached (${budget}), resets at ${resetsAt.toISOString()}`,
		);
		this.name = "BudgetExhaustedError";
	}
}

export type Audience = "player" | "host" | "author";

const hhmm = (d: Date) =>
	`${String(d.getUTCHours()).padStart(2, "0")}h${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;

/**
 * What a refusal says, per viewer. Players never see numbers (nor which budget): only "budget
 * atteint" and the reset time. Hosts and Authors also learn which budget, for their own scope.
 */
export function refusalMessage(
	e: BudgetExhaustedError,
	audience: Audience,
): string {
	const reset = `reprise à ${hhmm(e.resetsAt)}`;
	if (audience === "player") return `Budget atteint, ${reset}.`;
	const own = audience === "host" ? "campaign" : "world";
	const which =
		e.budget === "global"
			? "du serveur"
			: e.budget === own
				? audience === "host"
					? "de la Campagne"
					: "du Monde"
				: "de la Campagne ou du Monde";
	return `Budget quotidien ${which} atteint, ${reset}.`;
}

export type BudgetState = {
	resetsAt: Date;
	campaign?: { used: number; limit: number };
	world?: { used: number; limit: number };
};

/**
 * The three daily budgets, checked before each new Resolve attempt, Scribe turn and
 * character-creation GM call. Work already admitted is never cut: only the next call is refused.
 */
export class TokenBudget {
	constructor(
		private readonly ledger: UsageLedger,
		private readonly limits: TokenBudgets = DEFAULT_TOKEN_BUDGETS,
		private readonly clock: () => Date = () => new Date(),
	) {}

	/** Throws BudgetExhaustedError when the global, Campaign or World budget is used up. */
	async admit(target: BudgetTarget): Promise<void> {
		const now = this.clock();
		const spent = await this.ledger.spent(target, utcDayStart(now));
		const limits: Record<BudgetScopeName, number> = {
			global: this.limits.global,
			campaign: this.limits.perCampaign,
			world: this.limits.perWorld,
		};
		for (const scope of ["global", "campaign", "world"] as const)
			if (spent[scope] >= limits[scope])
				throw new BudgetExhaustedError(scope, nextUtcReset(now));
	}

	record(target: BudgetTarget, kind: UsageKind, usage: Usage): Promise<void> {
		return this.ledger.record({ ...target, kind, usage, at: this.clock() });
	}

	/** Budget figures a viewer may see: Hosts their Campaign's, Authors their World's, Players none. */
	async state(target: BudgetTarget, audience: Audience): Promise<BudgetState> {
		const now = this.clock();
		const spent = await this.ledger.spent(target, utcDayStart(now));
		return {
			resetsAt: nextUtcReset(now),
			...(audience === "host" && {
				campaign: { used: spent.campaign, limit: this.limits.perCampaign },
			}),
			...(audience === "author" && {
				world: { used: spent.world, limit: this.limits.perWorld },
			}),
		};
	}
}
