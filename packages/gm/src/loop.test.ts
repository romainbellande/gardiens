import { describe, expect, test } from "bun:test";

import { runToolLoop, UsageMeter } from "./loop";
import type { Message } from "./model";
import { ScriptedModel } from "./testing";
import { BudgetExceededError, type ToolRunner } from "./tools";

const runner = {
	specs: () => [],
	execute: async () => "ok",
} as unknown as ToolRunner;

const run = (
	model: ScriptedModel,
	meter: UsageMeter,
	extra: Partial<Parameters<typeof runToolLoop>[0]> = {},
) => {
	const messages: Message[] = [];
	const done = runToolLoop({
		model,
		runner,
		phase: "resolve",
		messages,
		signal: new AbortController().signal,
		maxTurnTokens: 100,
		meter,
		...extra,
	});
	return { messages, done };
};

describe("UsageMeter", () => {
	test("accumulates usage and throws once over the output cap", () => {
		const m = new UsageMeter(10);
		m.add({ inputTokens: 5, outputTokens: 10 });
		expect(m.usage).toEqual({ inputTokens: 5, outputTokens: 10 });
		expect(() => m.add({ inputTokens: 1, outputTokens: 1 })).toThrow(
			BudgetExceededError,
		);
	});
});

describe("runToolLoop", () => {
	test("runs tool calls then stops on a turn without calls", async () => {
		const model = new ScriptedModel([
			{ calls: [{ name: "x", args: {} }] },
			{ text: "end" },
		]);
		const { messages, done } = run(model, new UsageMeter(1000));
		await done;
		expect(model.calls).toBe(2);
		expect(messages.map((m) => m.role)).toEqual(["assistant", "tool"]);
	});

	test("a nudge verdict adds a user message and loops again", async () => {
		const model = new ScriptedModel([{ text: "a" }, { text: "b" }]);
		const { messages, done } = run(model, new UsageMeter(1000), {
			next: (_t) => (model.calls < 2 ? { nudge: "again" } : "done"),
		});
		await done;
		expect(model.calls).toBe(2);
		expect(messages).toEqual([
			{ role: "assistant", content: "a" },
			{ role: "user", content: "again" },
		]);
	});

	test("fails when the meter budget is exceeded", async () => {
		const model = new ScriptedModel([
			{ text: "a", usage: { inputTokens: 1, outputTokens: 50 } },
		]);
		const { done } = run(model, new UsageMeter(10));
		await expect(done).rejects.toThrow(BudgetExceededError);
	});
});
