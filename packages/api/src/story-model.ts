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

/** What a request asks for. */
export type StoryKind = "summary" | "chapter";

/**
 * Whoever writes the story. Gives up when the signal says so. Fails with a
 * `StoryModelError` when no reply comes.
 */
export type StoryModel = (
	messages: StoryMessage[],
	signal: AbortSignal,
	kind: StoryKind,
) => Promise<StoryReply>;

/** No reply came. The message is safe to log. */
export class StoryModelError extends Error {
	/**
	 * How long to leave the model alone before asking again. Null when asking
	 * again is no use, as with a wrong key.
	 */
	readonly retryAfterMs: number | null;

	constructor(
		message: string,
		{ retryAfterMs, cause }: { retryAfterMs: number | null; cause?: unknown },
	) {
		super(message, { cause });
		this.name = "StoryModelError";
		this.retryAfterMs = retryAfterMs;
	}
}

type Options = {
	apiKey: string;
	/** Of an API that follows OpenAI's chat completions. */
	baseUrl: string;
	/** Name of the model. */
	model: string;
	/** For one whole reply. */
	timeoutMs: number;
	/** Before asking again after a failure. More if the provider wants more. */
	pauseMs: number;
};

/**
 * How long a reply can be, reasoning included.
 *
 * Even at low effort, the default model can draft the whole text over and over while
 * it reasons, and leave no token or no time for the reply. `thinking_token_budget`
 * is not OpenAI's: vLLM has it, and so has Neuralwatt.
 */
const TOKEN_LIMITS: Record<
	StoryKind,
	{ max_completion_tokens: number; thinking_token_budget: number }
> = {
	summary: { max_completion_tokens: 4000, thinking_token_budget: 1500 },
	chapter: { max_completion_tokens: 32_000, thinking_token_budget: 4000 },
};

/**
 * Below the usual 1, at which some Chapters had a dozen words that do not exist
 * or do not belong.
 */
const TEMPERATURE = 0.7;

export function createStoryModel({
	apiKey,
	baseUrl,
	model,
	timeoutMs,
	pauseMs,
}: Options): StoryModel {
	const client = new OpenAI({
		apiKey,
		baseURL: baseUrl,
		// Each try can last as long as the timeout, so the caller decides.
		maxRetries: 0,
	});

	return async (messages, givenUp, kind) => {
		const startedAt = Date.now();
		const secondsSoFar = () => ((Date.now() - startedAt) / 1000).toFixed(1);
		const signal = AbortSignal.any([givenUp, AbortSignal.timeout(timeoutMs)]);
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
					temperature: TEMPERATURE,
					...TOKEN_LIMITS[kind],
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
			if (!signal.aborted) throw explain(error, pauseMs);
		}
		if (!finishReason) {
			// When the signal stops the stream, the client may end it without an error.
			throw signal.aborted
				? new StoryModelError(
						`The story model was still not done after ${secondsSoFar()} s`,
						// That was a wait already.
						{ retryAfterMs: 0 },
					)
				: new StoryModelError(
						"The story model stopped in the middle of its reply",
						{ retryAfterMs: pauseMs },
					);
		}
		console.info(
			`Story model, ${kind}: ${usage?.prompt_tokens} tokens in, ${usage?.completion_tokens} out, ${secondsSoFar()} s.`,
		);
		return { text, isCutOff: finishReason === "length" };
	};
}

/** Without the provider's own words, which could quote the prompt or the key. */
function explain(error: unknown, pauseMs: number) {
	if (error instanceof APIConnectionError) {
		return new StoryModelError("The story model is out of reach", {
			retryAfterMs: pauseMs,
			cause: error.cause,
		});
	}
	if (error instanceof APIError) {
		return new StoryModelError(
			`The story model refused: HTTP ${error.status}, code ${error.code}, request ${error.requestID}`,
			{
				retryAfterMs: isTemporary(error.status)
					? Math.max(readRetryAfter(error.headers), pauseMs)
					: null,
			},
		);
	}
	return new StoryModelError("The story model gave no usable reply", {
		retryAfterMs: pauseMs,
		cause: error,
	});
}

/** An error sent in the middle of a reply has no status. */
function isTemporary(status: number | undefined) {
	return !status || status >= 500 || [408, 409, 429].includes(status);
}

/**
 * In milliseconds, from a number of seconds or a date. Not above 0 when it says
 * nothing useful, such as a date that is past for our clock.
 */
function readRetryAfter(headers: Headers | undefined) {
	const value = headers?.get("retry-after");
	if (!value) return 0;
	const seconds = Number(value);
	if (!Number.isNaN(seconds)) return seconds * 1000;
	return Date.parse(value) - Date.now() || 0;
}
