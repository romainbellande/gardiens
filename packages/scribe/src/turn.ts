import {
	addUsage,
	collectTurn,
	type GmModel,
	type Message,
	NO_USAGE,
	scanDenylist,
	type ToolCallRecord,
	ToolError,
	type Usage,
} from "@gardiens/gm";
import type { LoreTurn } from "@gardiens/lore";
import { z } from "zod";

import { SCRIBE_PROMPT } from "./prompt";
import {
	isRecoverable,
	type ScribeContext,
	type ScribeProposal,
	scribeTools,
} from "./tools";

/** Per-turn budget (issue #43): the turn stops at 30 tool calls or 3 minutes. */
export const MAX_TOOL_CALLS = 30;
export const TURN_TIMEOUT_MS = 3 * 60_000;

export type ScribeStop = "tool-calls" | "time";

export type ScribeHistory = { user: string; reply: string }[];

export type ScribeTurnResult = {
	reply: string;
	/** One line per change the turn made or proposed. */
	summary: string[];
	/** The turn's single Lore commit; null when it changed nothing. */
	commitId: string | null;
	warnings: string[];
	proposals: ScribeProposal[];
	stoppedBy?: ScribeStop;
	toolCalls: ToolCallRecord[];
	usage: Usage;
	/** Set when the turn failed: nothing was committed. */
	error?: string;
};

export type ScribeDeps = {
	model: GmModel;
	turn: LoreTurn;
	scan?: (text: string) => { term: string }[];
	maxToolCalls?: number;
	timeoutMs?: number;
	maxOutputTokens?: number;
	now?: () => number;
};

const clip = (text: string, max = 2_000) =>
	text.length > max ? `${text.slice(0, max)}…` : text;

/**
 * One Scribe turn: the model reads and writes Lore through tools while every write stays staged
 * in `turn`; when it stops (or the budget does) the staged work is committed as ONE commit.
 * Hitting the budget keeps what was done so far; a failure drops it all.
 */
export async function runScribeTurn(
	deps: ScribeDeps,
	input: { message: string; history: ScribeHistory },
): Promise<ScribeTurnResult> {
	const { model, turn } = deps;
	const now = deps.now ?? Date.now;
	const maxCalls = deps.maxToolCalls ?? MAX_TOOL_CALLS;
	const timeoutMs = deps.timeoutMs ?? TURN_TIMEOUT_MS;
	const deadline = now() + timeoutMs;
	const ctx: ScribeContext = {
		turn,
		scan: deps.scan ?? scanDenylist,
		warnings: new Set(),
		proposals: [],
		changes: [],
	};
	const byName = new Map(scribeTools.map((t) => [t.name, t]));
	const specs = scribeTools.map((t) => {
		const { $schema: _, ...parameters } = z.toJSONSchema(t.schema) as Record<
			string,
			unknown
		>;
		return { name: t.name, description: t.description, parameters };
	});
	const records: ToolCallRecord[] = [];
	const messages: Message[] = [{ role: "system", content: SCRIBE_PROMPT }];
	for (const h of input.history)
		messages.push(
			{ role: "user", content: h.user },
			{ role: "assistant", content: h.reply },
		);
	messages.push({ role: "user", content: input.message });

	let usage = NO_USAGE;
	let reply = "";
	let used = 0;
	let stoppedBy: ScribeStop | undefined;

	const execute = async (call: { name: string; arguments: string }) => {
		const record = (output: string, rejected: boolean) => {
			records.push({
				phase: "chronicle",
				name: call.name,
				input: clip(call.arguments),
				output: clip(output),
				rejected,
			});
			return output;
		};
		const reject = (message: string) =>
			record(JSON.stringify({ ok: false, error: message }), true);
		const tool = byName.get(call.name);
		if (!tool) return reject(`Unknown tool '${call.name}'`);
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
		try {
			const result = await tool.run(ctx, parsed.data as never);
			return record(
				JSON.stringify({ ok: true, result: result ?? null }),
				false,
			);
		} catch (error) {
			if (!isRecoverable(error)) throw error;
			return reject(
				error instanceof ToolError ? error.message : describe(error),
			);
		}
	};

	try {
		turnLoop: for (;;) {
			if (now() >= deadline) {
				stoppedBy = "time";
				break;
			}
			const signal = AbortSignal.timeout(Math.max(1, deadline - now()));
			let modelTurn: Awaited<ReturnType<typeof collectTurn>>;
			try {
				modelTurn = await collectTurn(model, {
					messages,
					tools: specs,
					maxOutputTokens: deps.maxOutputTokens ?? 4_096,
					signal,
				});
			} catch (error) {
				if (signal.aborted) {
					stoppedBy = "time";
					break;
				}
				throw error;
			}
			usage = addUsage(usage, modelTurn.usage);
			if (modelTurn.text) reply = modelTurn.text;
			messages.push({
				role: "assistant",
				content: modelTurn.text,
				toolCalls: modelTurn.toolCalls.length ? modelTurn.toolCalls : undefined,
			});
			if (modelTurn.toolCalls.length === 0) break;
			for (const call of modelTurn.toolCalls) {
				if (used >= maxCalls) {
					stoppedBy = "tool-calls";
					break turnLoop;
				}
				if (now() >= deadline) {
					stoppedBy = "time";
					break turnLoop;
				}
				used++;
				// A hung tool must not outlive the deadline: race it against the clock.
				let timer: ReturnType<typeof setTimeout> | undefined;
				const output = await Promise.race([
					execute(call),
					new Promise<null>((resolve) => {
						timer = setTimeout(
							() => resolve(null),
							Math.max(1, deadline - now()),
						);
					}),
				]).finally(() => clearTimeout(timer));
				if (output === null) {
					stoppedBy = "time";
					break turnLoop;
				}
				messages.push({
					role: "tool",
					toolCallId: call.id,
					content: output,
				});
			}
		}
		const summary = [...ctx.changes];
		const staged = [...turn.touched];
		let commitId: string | null = null;
		if (staged.length > 0)
			commitId = (
				await turn.commit(
					`scribe: ${staged.join(", ")}\n\n${summary.join("\n")}`,
				)
			).commitId;
		else await turn.abort();
		return {
			reply,
			summary,
			commitId,
			warnings: [...ctx.warnings],
			proposals: ctx.proposals,
			stoppedBy,
			toolCalls: records,
			usage,
		};
	} catch (error) {
		await turn.abort().catch(() => {});
		return {
			reply: "",
			summary: [],
			commitId: null,
			warnings: [],
			proposals: [],
			toolCalls: records,
			usage,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

const describe = (error: unknown) =>
	error instanceof Error ? error.message : String(error);
