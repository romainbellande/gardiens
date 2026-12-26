import type { Database } from "@gardiens/db";
import { adventure, chapter } from "@gardiens/db/schema/adventure";
import { user } from "@gardiens/db/schema/auth";
import { TRPCError } from "@trpc/server";
import { and, eq, not, type SQL, sql, sum } from "drizzle-orm";

import { type ChapterDraft, sealChapter } from "./chapter";
import { FRAMES } from "./chapter-frames";
import {
	listProblems,
	writeChapterPrompt,
	writeRepairPrompt,
} from "./chapter-prompt";
import { readChapter } from "./chapter-rules";
import type { Character } from "./character";
import type { Context } from "./context";
import { type Frame, fitFrame } from "./frame";
import type { Hero } from "./hero";
import type { Lore } from "./lores";
import { type StoryModel, StoryModelError } from "./story-model";

const MAX_ATTEMPTS = 3;

/**
 * How many Chapters one Player can have written at the same time. Each one is paid
 * for, and nothing else limits what a client that runs wild can ask.
 */
const MAX_RUNNING = 3;

/** After this long, a generation counts as failed, whatever became of it. */
const TIME_LIMIT_MS = 5 * 60_000;
/** For all the attempts and pauses, so that the end is saved in time. */
const ATTEMPTS_MS = TIME_LIMIT_MS - 10_000;
/** With less time left than this, the model would not finish a Chapter. */
const SHORTEST_ATTEMPT_MS = 60_000;

type Services = Pick<Context, "db" | "storyModel">;

type Request = {
	adventureId: string;
	/** Number of this generation. A new Adventure starts with its first. */
	generation: number;
	lore: Lore;
	character: Character;
	/** As the Chapter will find them. */
	hero: Hero;
};

type GenerationColumns = Pick<
	typeof adventure,
	"status" | "generationStartedAt"
>;

/** Measured by the database, the only clock that every server shares. */
const isOverdue = ({ generationStartedAt }: GenerationColumns) =>
	sql`${generationStartedAt} <= now() - ${TIME_LIMIT_MS} * interval '1 millisecond'`;

/**
 * The status of an Adventure, to read instead of the saved one, which nobody
 * corrects when a server stops in the middle of a generation.
 */
export const statusNow = (
	table: GenerationColumns,
): SQL<(typeof adventure.$inferSelect)["status"]> =>
	sql`case when ${table.status} = 'generating' and ${isOverdue(table)} then 'generation_failed' else ${table.status} end`;

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * Runs `claim`, which marks an Adventure of this Player as "generating" and returns
 * it, or undefined when there is nothing to start. Undone with TOO_MANY_REQUESTS
 * when too many others already are.
 */
export async function claimGeneration<Claimed>(
	db: Database,
	playerId: string,
	claim: (tx: Transaction) => Promise<Claimed | undefined>,
): Promise<Claimed | undefined> {
	return db.transaction(async (tx) => {
		// Simultaneous claims of a Player wait for each other, or they would not see
		// one another in the count.
		await tx
			.select({ id: user.id })
			.from(user)
			.where(eq(user.id, playerId))
			.for("no key update");
		const claimed = await claim(tx);
		if (!claimed) return;

		const running = await tx.$count(
			adventure,
			and(
				eq(adventure.playerId, playerId),
				eq(statusNow(adventure), "generating"),
			),
		);
		if (running > MAX_RUNNING) {
			throw new TRPCError({
				code: "TOO_MANY_REQUESTS",
				message: `${MAX_RUNNING} Chapters are already being written`,
			});
		}
		return claimed;
	});
}

/**
 * Has the first Chapter of an Adventure written, in the background. The status of
 * the Adventure tells how it went. Never throws, and logs what goes wrong.
 */
export function startGeneration(services: Services, request: Request): void {
	generate(services, request).catch((error) => {
		log(request, "the end of its generation could not be saved", error);
	});
}

/**
 * Starts a new generation if the last one has failed, and does nothing otherwise.
 * However many ask at the same time, one only succeeds. Refused like any other
 * when the Player has too many running.
 */
export async function retryGeneration(
	services: Services,
	playerId: string,
	request: Omit<Request, "generation">,
): Promise<void> {
	const claimed = await claimGeneration(services.db, playerId, async (tx) => {
		const [retried] = await tx
			.update(adventure)
			.set({
				status: "generating",
				generation: sql`${adventure.generation} + 1`,
				generationStartedAt: sql`now()`,
			})
			.where(
				and(
					eq(adventure.id, request.adventureId),
					eq(statusNow(adventure), "generation_failed"),
				),
			)
			.returning({ generation: adventure.generation });
		return retried;
	});
	if (claimed) startGeneration(services, { ...request, ...claimed });
}

async function generate({ db, storyModel }: Services, request: Request) {
	try {
		const frame = await nextFrame(db, request);
		const draft = await write(storyModel, request, frame);
		if (draft) {
			if (!(await save(db, request, draft))) {
				log(request, "its Chapter came too late and was dropped");
			}
			return;
		}
	} catch (error) {
		log(request, "its Chapter could not be generated", error);
	}
	await db
		.update(adventure)
		.set({ status: "generation_failed" })
		.where(isCurrent(request));
}

/**
 * Every generation of a Player takes the frame after that of the one before, so
 * that playing again never brings back the shape just played.
 */
async function nextFrame(db: Database, { adventureId }: Request) {
	const player = db
		.select({ id: adventure.playerId })
		.from(adventure)
		.where(eq(adventure.id, adventureId));
	const [generations] = await db
		.select({ count: sum(adventure.generation).mapWith(Number) })
		.from(adventure)
		.where(eq(adventure.playerId, player));
	const frame = FRAMES[(generations?.count ?? 0) % FRAMES.length];
	if (!frame) throw new Error("There is no frame for a Chapter");
	return frame;
}

/** Tells whether it was still time to. */
async function save(db: Database, request: Request, draft: ChapterDraft) {
	return db.transaction(async (tx) => {
		const started = await tx
			.update(adventure)
			.set({ status: "in_progress", currentEvent: draft.start })
			.where(and(isCurrent(request), not(isOverdue(adventure))))
			.returning({ id: adventure.id });
		if (started.length === 0) return false;
		await tx.insert(chapter).values({
			adventureId: request.adventureId,
			number: 1,
			document: sealChapter(draft, request.lore),
		});
		return true;
	});
}

/** The generation has not ended, and none has replaced it. */
const isCurrent = ({ adventureId, generation }: Request) =>
	and(
		eq(adventure.id, adventureId),
		eq(adventure.generation, generation),
		eq(adventure.status, "generating"),
	);

/** The Chapter, or null when no attempt gave a valid one. */
async function write(
	storyModel: StoryModel,
	request: Request,
	frame: Frame,
): Promise<ChapterDraft | null> {
	const endsAt = Date.now() + ATTEMPTS_MS;
	const signal = AbortSignal.timeout(ATTEMPTS_MS);
	const prompt = writeChapterPrompt(
		request.lore,
		request.character,
		request.hero,
		fitFrame(frame, request.character),
	);
	let messages = prompt;

	for (let attempt = 1; ; attempt++) {
		const failed = `attempt ${attempt} of ${MAX_ATTEMPTS} failed`;
		let pause = 0;
		try {
			const reply = await storyModel(messages, signal);
			const result = readChapter(
				reply,
				request.lore,
				request.character,
				request.hero,
			);
			if (!Array.isArray(result)) return result;
			log(request, `${failed}, invalid Chapter\n${listProblems(result)}`);
			messages = [...prompt, ...writeRepairPrompt(reply, result)];
		} catch (error) {
			if (!(error instanceof StoryModelError)) throw error;
			log(request, `${failed}. ${error.message}`, error.cause);
			if (error.retryAfterMs === null) return null;
			pause = error.retryAfterMs;
		}
		if (attempt === MAX_ATTEMPTS) return null;
		if (Date.now() + pause + SHORTEST_ATTEMPT_MS > endsAt) {
			log(request, "no time is left for another attempt");
			return null;
		}
		await Bun.sleep(pause);
	}
}

function log(
	{ adventureId, generation }: Request,
	what: string,
	error?: unknown,
) {
	console.error(
		`Adventure ${adventureId}, generation ${generation}: ${what}`,
		...(error === undefined ? [] : [error]),
	);
}
