import {
	collectTurn,
	type GmModel,
	type Message,
	type ModelTurn,
	NO_USAGE,
	type Usage,
} from "./model";
import { BudgetExceededError, type Phase, type ToolRunner } from "./tools";

/** Running token total for one attempt; going over the output cap fails the attempt. */
export class UsageMeter {
	usage: Usage = NO_USAGE;

	constructor(private readonly maxOutputTokens: number) {}

	add(turn: Usage) {
		this.usage = {
			inputTokens: this.usage.inputTokens + turn.inputTokens,
			outputTokens: this.usage.outputTokens + turn.outputTokens,
		};
		if (this.usage.outputTokens > this.maxOutputTokens)
			throw new BudgetExceededError(
				`more than ${this.maxOutputTokens} output tokens`,
			);
	}
}

/** What to do once a turn's tool calls have run: stop, ask for another turn, or nudge the GM first. */
export type Verdict = "done" | "continue" | { nudge: string };

/**
 * Runs the GM's turns, executing every tool call, until `next` says "done". By default a turn
 * without tool calls ends the loop. Appends to `messages` as it goes.
 */
export async function runToolLoop(o: {
	model: GmModel;
	runner: ToolRunner;
	phase: Phase;
	messages: Message[];
	signal: AbortSignal;
	maxTurnTokens: number;
	meter: UsageMeter;
	onText?: (delta: string) => void;
	next?: (turn: ModelTurn) => Verdict | Promise<Verdict>;
}): Promise<void> {
	for (;;) {
		o.signal.throwIfAborted();
		const turn = await collectTurn(
			o.model,
			{
				messages: o.messages,
				tools: o.runner.specs(o.phase),
				maxOutputTokens: o.maxTurnTokens,
				signal: o.signal,
			},
			o.onText,
		);
		o.meter.add(turn.usage);
		const hasCalls = turn.toolCalls.length > 0;
		if (hasCalls) {
			o.messages.push({
				role: "assistant",
				content: turn.text,
				toolCalls: turn.toolCalls,
			});
			for (const call of turn.toolCalls)
				o.messages.push({
					role: "tool",
					toolCallId: call.id,
					content: await o.runner.execute(o.phase, call),
				});
		}
		const verdict = await (o.next?.(turn) ?? (hasCalls ? "continue" : "done"));
		if (verdict === "done") return;
		if (verdict !== "continue") {
			if (!hasCalls) o.messages.push({ role: "assistant", content: turn.text });
			o.messages.push({ role: "user", content: verdict.nudge });
		}
	}
}
