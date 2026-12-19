import { LoreNotFoundError, LoreValidationError } from "@gardiens/lore";
import type { Rng } from "@gardiens/rules";
import { z } from "zod";
import type { CampaignLore } from "./lore-access";
import type { ToolCall, ToolSpec } from "./model";
import { type GameState, ToolError } from "./state";

export type Phase = "resolve" | "narrate" | "chronicle";

/** A server-rolled result shown to Players next to the Narration. */
export type RollRecord = {
	tool: string;
	actor: string;
	label: string;
	rolls: number[];
	total: number;
	dc?: number;
	success?: boolean;
	detail?: string;
};

export type NarrationChoices = { characterId: string; choices: string[] }[];

/** Everything a tool may touch during one attempt. The state here is the attempt's own copy. */
export type ToolContext = {
	state: GameState;
	rng: Rng;
	lore: CampaignLore;
	/** Non-SRD names found in a text. */
	scan: (text: string) => { term: string }[];
	/** Characters that act this Round: the ones close_narration must offer Choices to. */
	activeIds: ReadonlySet<string>;
	/** Characters on the Default Action this Round: in combat they Dodge. */
	idleIds?: ReadonlySet<string>;
	rolls: RollRecord[];
	/** Lore paths the GM wrote this attempt. */
	touched: Set<string>;
	choices?: NarrationChoices;
};

export interface Tool<S extends z.ZodType = z.ZodType> {
	name: string;
	description: string;
	phases: readonly Phase[];
	schema: S;
	run(ctx: ToolContext, args: z.infer<S>): unknown | Promise<unknown>;
}

export const defineTool = <S extends z.ZodType>(tool: Tool<S>): Tool<S> => tool;

export type ToolCallRecord = {
	phase: Phase;
	name: string;
	input: string;
	output: string;
	rejected: boolean;
};

/** Going over a per-Round budget counts as a failed attempt. */
export class BudgetExceededError extends Error {
	constructor(what: string) {
		super(`Round budget exceeded: ${what}`);
		this.name = "BudgetExceededError";
	}
}

const jsonSchema = (schema: z.ZodType): Record<string, unknown> => {
	const { $schema: _, ...rest } = z.toJSONSchema(schema) as Record<
		string,
		unknown
	>;
	return rest;
};

/**
 * Validates and runs the GM's tool calls. The model's `strict` mode is not relied on: every call
 * is parsed here, and an illegal one comes back as a readable error for the GM to correct. It is
 * never applied.
 */
export class ToolRunner {
	readonly records: ToolCallRecord[] = [];
	private readonly byName: Map<string, Tool>;
	private used = 0;

	constructor(
		tools: readonly Tool[],
		private readonly ctx: ToolContext,
		private readonly options: { maxCalls: number },
	) {
		this.byName = new Map(tools.map((t) => [t.name, t]));
	}

	specs(phase: Phase): ToolSpec[] {
		return [...this.byName.values()]
			.filter((t) => t.phases.includes(phase))
			.map((t) => ({
				name: t.name,
				description: t.description,
				parameters: jsonSchema(t.schema),
			}));
	}

	async execute(phase: Phase, call: ToolCall): Promise<string> {
		if (++this.used > this.options.maxCalls)
			throw new BudgetExceededError(
				`more than ${this.options.maxCalls} tool calls`,
			);
		const reject = (message: string) => {
			const output = JSON.stringify({ ok: false, error: message });
			this.records.push({
				phase,
				name: call.name,
				input: call.arguments,
				output,
				rejected: true,
			});
			return output;
		};
		const tool = this.byName.get(call.name);
		if (!tool?.phases.includes(phase))
			return reject(`Unknown tool '${call.name}' in the ${phase} phase`);
		let raw: unknown;
		try {
			raw = call.arguments.trim() === "" ? {} : JSON.parse(call.arguments);
		} catch {
			return reject("Arguments are not valid JSON");
		}
		const parsed = tool.schema.safeParse(raw);
		if (!parsed.success)
			return reject(
				`Invalid arguments: ${parsed.error.issues
					.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
					.join("; ")}`,
			);
		// A refused call changes nothing: game state and rolls go back to how they were.
		const before = structuredClone(this.ctx.state);
		const rollCount = this.ctx.rolls.length;
		const undo = (message: string) => {
			const state = this.ctx.state as Record<string, unknown>;
			for (const key of Object.keys(state)) delete state[key];
			Object.assign(state, before);
			this.ctx.rolls.length = rollCount;
			return reject(message);
		};
		try {
			const result = await tool.run(this.ctx, parsed.data);
			const output = JSON.stringify({ ok: true, result: result ?? null });
			this.records.push({
				phase,
				name: call.name,
				input: call.arguments,
				output,
				rejected: false,
			});
			return output;
		} catch (error) {
			if (error instanceof ToolError) return undo(error.message);
			if (error instanceof LoreValidationError)
				return undo(
					error.errors.map((e) => `${e.field}: ${e.message}`).join("; "),
				);
			if (error instanceof LoreNotFoundError) return undo(error.message);
			throw error; // infrastructure failure: the attempt fails
		}
	}
}
