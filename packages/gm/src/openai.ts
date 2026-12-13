import type { GmModel, Message, ModelEvent, ModelRequest } from "./model";

export type OpenAiCompatConfig = {
	apiKey: string;
	/** OpenAI-compatible root, e.g. https://api.neuralwatt.com/v1 (issue #9). */
	baseUrl?: string;
	model?: string;
	reasoningEffort?: "none" | "low" | "medium" | "high";
	fetch?: typeof fetch;
};

export const DEFAULT_BASE_URL = "https://api.neuralwatt.com/v1";
export const DEFAULT_MODEL = "deepseek-v4.1-flash";

function toWire(message: Message) {
	if (message.role === "assistant")
		return {
			role: "assistant",
			content: message.content || null,
			...(message.toolCalls?.length
				? {
						tool_calls: message.toolCalls.map((c) => ({
							id: c.id,
							type: "function",
							function: { name: c.name, arguments: c.arguments },
						})),
					}
				: {}),
		};
	if (message.role === "tool")
		return {
			role: "tool",
			tool_call_id: message.toolCallId,
			content: message.content,
		};
	return message;
}

type Chunk = {
	choices?: {
		delta?: {
			content?: string | null;
			tool_calls?: {
				index: number;
				id?: string;
				function?: { name?: string; arguments?: string };
			}[];
		};
	}[];
	usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
};

/**
 * Streaming chat-completions client for any OpenAI-compatible API, hand-rolled over `fetch`
 * (no SDK). Every request sends `store: false`. Tool-call fragments are assembled and emitted
 * whole once the stream ends, so callers never see a half-built call.
 */
export class OpenAiCompatModel implements GmModel {
	constructor(private readonly config: OpenAiCompatConfig) {}

	async *stream(request: ModelRequest): AsyncIterable<ModelEvent> {
		const { apiKey, baseUrl = DEFAULT_BASE_URL } = this.config;
		const doFetch = this.config.fetch ?? fetch;
		const response = await doFetch(`${baseUrl}/chat/completions`, {
			method: "POST",
			signal: request.signal,
			headers: {
				"content-type": "application/json",
				authorization: `Bearer ${apiKey}`,
			},
			body: JSON.stringify({
				model: this.config.model ?? DEFAULT_MODEL,
				messages: request.messages.map(toWire),
				...(request.tools.length
					? {
							tools: request.tools.map((t) => ({
								type: "function",
								function: t,
							})),
						}
					: {}),
				stream: true,
				stream_options: { include_usage: true },
				store: false,
				max_tokens: request.maxOutputTokens,
				...(this.config.reasoningEffort
					? { reasoning_effort: this.config.reasoningEffort }
					: {}),
			}),
		});
		if (!response.ok || !response.body)
			throw new Error(
				`model request failed: ${response.status} ${(await response.text().catch(() => "")).slice(0, 200)}`,
			);

		const pending = new Map<
			number,
			{ id: string; name: string; arguments: string }
		>();
		let usage = { inputTokens: 0, outputTokens: 0 };
		const decoder = new TextDecoder();
		let buffer = "";

		const handle = function* (line: string): Generator<ModelEvent> {
			if (!line.startsWith("data:")) return;
			const data = line.slice(5).trim();
			if (!data || data === "[DONE]") return;
			const chunk = JSON.parse(data) as Chunk;
			if (chunk.usage)
				usage = {
					inputTokens: chunk.usage.prompt_tokens ?? 0,
					outputTokens: chunk.usage.completion_tokens ?? 0,
				};
			const delta = chunk.choices?.[0]?.delta;
			if (delta?.content) yield { type: "text", delta: delta.content };
			for (const t of delta?.tool_calls ?? []) {
				const call = pending.get(t.index) ?? {
					id: "",
					name: "",
					arguments: "",
				};
				if (t.id) call.id = t.id;
				if (t.function?.name) call.name += t.function.name;
				if (t.function?.arguments) call.arguments += t.function.arguments;
				pending.set(t.index, call);
			}
		};

		for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
			buffer += decoder.decode(part, { stream: true });
			const lines = buffer.split("\n");
			buffer = lines.pop() ?? "";
			for (const line of lines) yield* handle(line.trim());
		}
		yield* handle(buffer.trim());
		for (const [index, call] of [...pending].sort((a, b) => a[0] - b[0]))
			yield {
				type: "tool_call",
				call: { ...call, id: call.id || `call-${index}` },
			};
		yield { type: "done", usage };
	}
}
