import { createStoryModel } from "@gardiens/api/story-model";

import { ENV } from "./env.server";

export const storyModel = createStoryModel({
	apiKey: ENV.MODEL_API_KEY,
	baseUrl: ENV.MODEL_BASE_URL,
	model: ENV.MODEL_NAME,
	// A Chapter usually takes about a minute. Three attempts have to fit in the
	// 5 minutes after which a generation counts as failed.
	timeoutMs: 95_000,
});
