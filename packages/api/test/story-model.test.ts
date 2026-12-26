import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";

import { createStoryModel } from "../src/story-model";
import { openReply, validReply } from "./chapters";
import { createCharacter, newKey, playTo, settled } from "./play";
import { setupApi } from "./setup";

const API_KEY = "not-a-real-key";
const PAUSE_MS = 100;

type Request = {
	at: number;
	path: string;
	key: string | null;
	body: unknown;
};

/** What the provider received, and how it answers. */
let requests: Request[] = [];
let answer: () => Response | Promise<Response>;

const provider = Bun.serve({
	port: 0,
	fetch: async (request) => {
		requests.push({
			at: Date.now(),
			path: new URL(request.url).pathname,
			key: request.headers.get("authorization"),
			body: await request.json(),
		});
		return answer();
	},
});

const storyModel = createStoryModel({
	apiKey: API_KEY,
	baseUrl: `${provider.url}v1`,
	model: "conteur",
	timeoutMs: 300,
	pauseMs: PAUSE_MS,
});
const api = await setupApi({ storyModel, summaryModel: storyModel });

const errorLog = spyOn(console, "error");
const infoLog = spyOn(console, "info");
beforeEach(() => {
	requests = [];
	for (const log of [errorLog, infoLog]) {
		log.mockReset();
		log.mockImplementation(() => {});
	}
});
afterAll(async () => {
	errorLog.mockRestore();
	infoLog.mockRestore();
	await provider.stop(true);
});

/** A reply as it is streamed, in pieces. */
function stream(text: string, finishReason: string | null) {
	const pieces = text.match(/[\s\S]{1,500}/g) ?? [];
	const chunks: unknown[] = pieces.map((content) => ({
		choices: [{ index: 0, delta: { content }, finish_reason: null }],
	}));
	if (finishReason) {
		chunks.push({
			choices: [{ index: 0, delta: {}, finish_reason: finishReason }],
		});
		chunks.push({
			choices: [],
			usage: { prompt_tokens: 8000, completion_tokens: 9000 },
		});
	}
	const events = chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`);
	return new Response(`${events.join("")}data: [DONE]\n\n`, {
		headers: { "content-type": "text/event-stream" },
	});
}

/** A new Adventure once the provider has answered like this. */
async function start(respond: typeof answer) {
	answer = respond;
	const player = await api.signIn();
	const character = await createCharacter(player);
	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	return { player, adventure: await settled(player, id) };
}

const statusAfter = async (respond: typeof answer) =>
	(await start(respond)).adventure.status;

function logged() {
	return [errorLog, infoLog]
		.flatMap((log) => log.mock.calls.flat())
		.map((part) => Bun.inspect(part))
		.join("\n");
}

test("the provider gets the settings and options of the game", async () => {
	const reply = JSON.stringify(validReply());

	expect(await statusAfter(() => stream(reply, "stop"))).toBe("in_progress");

	expect(requests).toEqual([
		{
			at: expect.any(Number),
			path: "/v1/chat/completions",
			key: `Bearer ${API_KEY}`,
			body: expect.objectContaining({
				model: "conteur",
				response_format: { type: "json_object" },
				reasoning_effort: "low",
				max_completion_tokens: 32_000,
				thinking_token_budget: 4000,
			}),
		},
	]);
	expect(logged()).toContain("8000 tokens in, 9000 out");
});

test("a Summary is asked for with less to think and to write", async () => {
	const reply = JSON.stringify(openReply());
	const { player, adventure } = await start(() => stream(reply, "stop"));
	const { id } = await playTo(player, adventure, "other");
	requests = [];
	infoLog.mockClear();
	answer = () =>
		stream(
			requests.length === 1 ? JSON.stringify({ summary: "Fin." }) : reply,
			"stop",
		);

	await player.adventure.startNextChapter({ id, after: 1 });

	expect((await settled(player, id)).chapter?.number).toBe(2);
	expect(requests.map(({ body }) => body)).toEqual([
		expect.objectContaining({
			model: "conteur",
			max_completion_tokens: 4000,
			thinking_token_budget: 1500,
		}),
		expect.objectContaining({ max_completion_tokens: 32_000 }),
	]);
	expect(logged()).toMatch(/summary: 8000 tokens[\s\S]*chapter: 8000 tokens/);
});

test("a reply stopped by the token limit is not a Chapter", async () => {
	const reply = JSON.stringify(validReply());

	expect(await statusAfter(() => stream(reply, "length"))).toBe(
		"generation_failed",
	);
	expect(logged()).toContain("cut off");
});

test("a connection lost in the middle of a reply is a failure", async () => {
	const half = JSON.stringify(validReply()).slice(0, 1200);

	expect(await statusAfter(() => stream(half, null))).toBe("generation_failed");
	expect(logged()).toContain("in the middle");
});

/** Answers that are not a reply, one per request. */
function refusals(
	...answers: [status: number, headers?: Record<string, string>][]
) {
	const reply = JSON.stringify(validReply());
	return () => {
		const refusal = answers[requests.length - 1];
		if (!refusal) return stream(reply, "stop");
		const [status, headers] = refusal;
		return Response.json({ error: { message: "Non" } }, { status, headers });
	};
}

test("a provider in trouble is asked again", async () => {
	expect(await statusAfter(refusals([503], [429]))).toBe("in_progress");
	expect(requests).toHaveLength(3);
});

/** How long the provider was left alone after each of its answers. */
const waits = () =>
	requests.slice(1).map(({ at }, index) => at - (requests[index]?.at ?? 0));

test("the provider decides how long to wait before the next attempt", async () => {
	expect(await statusAfter(refusals([429, { "retry-after": "1.5" }]))).toBe(
		"in_progress",
	);

	expect(requests).toHaveLength(2);
	expect(waits()[0]).toBeGreaterThanOrEqual(1500);
});

test.each([
	"0",
	"0.01",
	"-5",
	"soon",
	new Date(Date.now() - 60_000).toUTCString(),
])(
	"a provider in trouble gets a rest, even when it says %s",
	async (retryAfter) => {
		const refusal: [number, Record<string, string>] = [
			429,
			{ "retry-after": retryAfter },
		];

		expect(await statusAfter(refusals(refusal, refusal))).toBe("in_progress");

		expect(requests).toHaveLength(3);
		expect(Math.min(...waits())).toBeGreaterThanOrEqual(PAUSE_MS);
	},
);

test.each(["3600", new Date(Date.now() + 3_600_000).toUTCString()])(
	"a generation does not wait past its time, until %s",
	async (retryAfter) => {
		const status = await statusAfter(
			refusals([429, { "retry-after": retryAfter }]),
		);

		expect(status).toBe("generation_failed");
		expect(requests).toHaveLength(1);
	},
);

test("a refusal is logged by its code, without the provider's words, and is not repeated", async () => {
	const status = await statusAfter(() =>
		Response.json(
			{ error: { message: `Bad key: ${API_KEY}`, code: "invalid_api_key" } },
			{ status: 401 },
		),
	);

	expect(status).toBe("generation_failed");
	expect(logged()).toContain("401");
	expect(logged()).toContain("invalid_api_key");
	expect(logged()).not.toContain(API_KEY);
	expect(requests).toHaveLength(1);
});

test("a provider that never answers does not hold the Adventure", async () => {
	expect(await statusAfter(() => new Promise(() => {}))).toBe(
		"generation_failed",
	);
	expect(logged()).toContain("not done after 0.3 s");
});

test("a reply that stops coming does not hold the Adventure", async () => {
	const status = await statusAfter(() => {
		const stuck = new ReadableStream({
			start: (controller) => {
				controller.enqueue(
					new TextEncoder().encode(
						'data: {"choices":[{"index":0,"delta":{"content":"{"},"finish_reason":null}]}\n\n',
					),
				);
			},
		});
		return new Response(stuck, {
			headers: { "content-type": "text/event-stream" },
		});
	});

	expect(status).toBe("generation_failed");
	expect(logged()).toContain("not done after 0.3 s");
});
