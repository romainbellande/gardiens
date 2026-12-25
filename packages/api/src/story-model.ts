import OpenAI, { APIConnectionError, APIError } from "openai";
import type { CompletionUsage } from "openai/resources/completions";

export type StoryMessage = {
	role: "system" | "user" | "assistant";
	content: string;
};

export type StoryReply = {
	/** As received. Expected to be JSON, but nothing was checked. */
	text: string;
	/** The text stops where the model had to, not where it wanted to. */
	isCutOff: boolean;
};

/** Whoever writes the story. Fails when no reply comes, for a reason that is safe to log. */
export type StoryModel = (messages: StoryMessage[]) => Promise<StoryReply>;

type Options = {
	apiKey: string;
	/** Of an API that follows OpenAI's chat completions. */
	baseUrl: string;
	/** Name of the model. */
	model: string;
	/** For one whole reply. */
	timeoutMs: number;
};

/** Reasoning included. */
const MAX_OUTPUT_TOKENS = 32_000;

/**
 * Even at low effort, the default model can draft the whole Chapter over and over
 * while it reasons, and leave no token for the reply. This setting is not
 * OpenAI's: vLLM has it, and so has Neuralwatt.
 */
const REASONING_BUDGET = { thinking_token_budget: 6000 };

export function createStoryModel({
	apiKey,
	baseUrl,
	model,
	timeoutMs,
}: Options): StoryModel {
	const client = new OpenAI({
		apiKey,
		baseURL: baseUrl,
		// Each try can last as long as the timeout, so the caller decides.
		maxRetries: 0,
	});

	return async (messages) => {
		const startedAt = Date.now();
		const signal = AbortSignal.timeout(timeoutMs);
		let text = "";
		let finishReason: string | null = null;
		let usage: CompletionUsage | null = null;
		try {
			// Streamed, because a whole Chapter takes longer than the silence that a
			// proxy on the way tolerates.
			const chunks = await client.chat.completions.create(
				{
					model,
					messages,
					response_format: { type: "json_object" },
					reasoning_effort: "low",
					max_completion_tokens: MAX_OUTPUT_TOKENS,
					...REASONING_BUDGET,
					stream: true,
					stream_options: { include_usage: true },
				},
				{ signal },
			);
			for await (const chunk of chunks) {
				const [choice] = chunk.choices;
				text += choice?.delta.content ?? "";
				finishReason = choice?.finish_reason ?? finishReason;
				usage = chunk.usage ?? usage;
			}
		} catch (error) {
			if (!signal.aborted) throw explain(error);
		}
		if (!finishReason) {
			// When the signal stops the stream, the client may end it without an error.
			throw new Error(
				signal.aborted
					? `The story model took more than ${timeoutMs / 1000} s`
					: "The story model stopped in the middle of its reply",
			);
		}
		const seconds = Math.round((Date.now() - startedAt) / 1000);
		console.info(
			`Story model: ${usage?.prompt_tokens} tokens in, ${usage?.completion_tokens} out, ${seconds} s.`,
		);
		return { text, isCutOff: finishReason === "length" };
	};
}

/** Without the provider's own words, which could quote the prompt or the key. */
function explain(error: unknown) {
	if (error instanceof APIConnectionError) {
		return new Error("The story model is out of reach", { cause: error.cause });
	}
	if (error instanceof APIError) {
		return new Error(
			`The story model refused: HTTP ${error.status}, code ${error.code}, request ${error.requestID}`,
		);
	}
	return new Error("The story model gave no usable reply", { cause: error });
}
