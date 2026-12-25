import { createStoryModel } from "@gardiens/api/story-model";

import { ENV } from "./env.server";

export const storyModel = createStoryModel({
	apiKey: ENV.MODEL_API_KEY,
	baseUrl: ENV.MODEL_BASE_URL,
	model: ENV.MODEL_NAME,
	// A Chapter usually takes a little over a minute. Three attempts have to fit in the
	// time of a generation, see `packages/api/src/generation.ts`.
	timeoutMs: 95_000,
	pauseMs: 15_000,
});
