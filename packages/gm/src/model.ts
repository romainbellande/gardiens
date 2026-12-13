/**
 * The thin GM model interface (issue #9): stream text, call tools. The provider and model are a
 * server-wide setting, so everything above this file talks to `GmModel` only and tests plug in
 * a scripted one.
 */

export type ToolCall = { id: string; name: string; arguments: string };

export type Message =
	| { role: "system" | "user"; content: string }
	| { role: "assistant"; content: string; toolCalls?: ToolCall[] }
	| { role: "tool"; toolCallId: string; content: string };

/** A tool as the model sees it: `parameters` is a JSON Schema. */
export type ToolSpec = {
	name: string;
	description: string;
	parameters: Record<string, unknown>;
};

export type Usage = { inputTokens: number; outputTokens: number };
export const NO_USAGE: Usage = { inputTokens: 0, outputTokens: 0 };
export const addUsage = (a: Usage, b: Usage): Usage => ({
	inputTokens: a.inputTokens + b.inputTokens,
	outputTokens: a.outputTokens + b.outputTokens,
});

export type ModelEvent =
	| { type: "text"; delta: string }
	| { type: "tool_call"; call: ToolCall }
	| { type: "done"; usage: Usage };

export type ModelRequest = {
	messages: Message[];
	tools: ToolSpec[];
	maxOutputTokens: number;
	signal?: AbortSignal;
};

export interface GmModel {
	stream(request: ModelRequest): AsyncIterable<ModelEvent>;
}

export type ModelTurn = {
	text: string;
	toolCalls: ToolCall[];
	usage: Usage;
};

/** Drain one model response, forwarding text as it arrives. */
export async function collectTurn(
	model: GmModel,
	request: ModelRequest,
	onText?: (delta: string) => void,
): Promise<ModelTurn> {
	const turn: ModelTurn = { text: "", toolCalls: [], usage: NO_USAGE };
	for await (const event of model.stream(request)) {
		if (event.type === "text") {
			turn.text += event.delta;
			onText?.(event.delta);
		} else if (event.type === "tool_call") turn.toolCalls.push(event.call);
		else turn.usage = event.usage;
	}
	return turn;
}
