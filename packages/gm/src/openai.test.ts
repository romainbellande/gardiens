import { describe, expect, test } from "bun:test";

import { collectTurn } from "./model";
import { OpenAiCompatModel } from "./openai";

const sse = (...chunks: unknown[]) =>
	new Response(
		[
			...chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`),
			"data: [DONE]\n\n",
		].join(""),
		{ headers: { "content-type": "text/event-stream" } },
	);

describe("OpenAiCompatModel", () => {
	test("streams text, assembles tool-call fragments and reports usage; sends store:false", async () => {
		let body: Record<string, unknown> = {};
		const model = new OpenAiCompatModel({
			apiKey: "k",
			reasoningEffort: "low",
			fetch: (async (url: string, init: RequestInit) => {
				expect(url).toBe("https://api.neuralwatt.com/v1/chat/completions");
				body = JSON.parse(init.body as string);
				return sse(
					{ choices: [{ delta: { content: "Bon" } }] },
					{ choices: [{ delta: { content: "jour" } }] },
					{
						choices: [
							{
								delta: {
									tool_calls: [
										{
											index: 0,
											id: "c1",
											function: { name: "request_check", arguments: '{"dc":' },
										},
									],
								},
							},
						],
					},
					{
						choices: [
							{
								delta: {
									tool_calls: [{ index: 0, function: { arguments: "10}" } }],
								},
							},
						],
					},
					{ choices: [], usage: { prompt_tokens: 12, completion_tokens: 7 } },
				);
			}) as never,
		});
		const seen: string[] = [];
		const turn = await collectTurn(
			model,
			{
				messages: [{ role: "user", content: "x" }],
				tools: [{ name: "request_check", description: "d", parameters: {} }],
				maxOutputTokens: 100,
			},
			(d) => seen.push(d),
		);
		expect(seen).toEqual(["Bon", "jour"]);
		expect(turn.toolCalls).toEqual([
			{ id: "c1", name: "request_check", arguments: '{"dc":10}' },
		]);
		expect(turn.usage).toEqual({ inputTokens: 12, outputTokens: 7 });
		expect(body.store).toBe(false);
		expect(body.reasoning_effort).toBe("low");
		expect(body.stream).toBe(true);
	});

	test("a failing HTTP status throws", async () => {
		const model = new OpenAiCompatModel({
			apiKey: "k",
			fetch: (async () => new Response("nope", { status: 401 })) as never,
		});
		await expect(
			collectTurn(model, { messages: [], tools: [], maxOutputTokens: 1 }),
		).rejects.toThrow("401");
	});
});
