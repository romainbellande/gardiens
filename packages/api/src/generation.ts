import { adventure, chapter } from "@gardiens/db/schema/adventure";
import { and, DrizzleQueryError, eq } from "drizzle-orm";

import { type ChapterDraft, readChapter, sealChapter } from "./chapter";
import { writeChapterPrompt } from "./chapter-prompt";
import type { Character } from "./character";
import type { Context } from "./context";
import type { Lore } from "./lores";
import type { StoryModel } from "./story-model";

type Services = Pick<Context, "db" | "storyModel">;

type Request = {
	adventureId: string;
	lore: Lore;
	character: Character;
};

/**
 * Has the first Chapter of an Adventure written, in the background. The status of
 * the Adventure tells how it went. Never throws, and logs what goes wrong.
 */
export function startGeneration(services: Services, request: Request): void {
	generate(services, request).catch((error) => {
		log(request, "the end of its generation could not be saved", error);
	});
}

async function generate({ db, storyModel }: Services, request: Request) {
	const { adventureId } = request;
	// A generation only ends once.
	const isGenerating = and(
		eq(adventure.id, adventureId),
		eq(adventure.status, "generating"),
	);
	try {
		const draft = await write(storyModel, request);
		await db.transaction(async (tx) => {
			const started = await tx
				.update(adventure)
				.set({ status: "in_progress", currentEvent: draft.start })
				.where(isGenerating)
				.returning({ id: adventure.id });
			if (started.length === 0) return;
			await tx
				.insert(chapter)
				.values({ adventureId, number: 1, document: sealChapter(draft) });
		});
	} catch (error) {
		log(request, "its Chapter could not be generated", error);
		await db
			.update(adventure)
			.set({ status: "generation_failed" })
			.where(isGenerating);
	}
}

async function write(
	storyModel: StoryModel,
	{ lore, character }: Request,
): Promise<ChapterDraft> {
	const reply = await storyModel(writeChapterPrompt(lore, character));
	const result = readChapter(reply);
	if (Array.isArray(result)) {
		const problems = result.map((problem) => `- ${problem}`).join("\n");
		throw new Error(`The story model wrote an invalid Chapter\n${problems}`);
	}
	return result;
}

function log({ adventureId }: Request, what: string, error: unknown) {
	// Drizzle's own message quotes the values of the query, the story included.
	const reason = error instanceof DrizzleQueryError ? error.cause : error;
	console.error(`Adventure ${adventureId}: ${what}.`, reason);
}
