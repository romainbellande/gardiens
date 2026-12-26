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
import { fitFrame, isMadeFrom, type NextFrame } from "./frame";
import type { Hero } from "./hero";
import type { Lore } from "./lores";
import { NEXT_CHAPTER_FRAMES } from "./next-chapter-frames";
import {
	type StoryKind,
	type StoryMessage,
	type StoryModel,
	StoryModelError,
	type StoryReply,
} from "./story-model";
import { type PastChapter, recallStory } from "./story-so-far";
import { readSummary, writeSummaryPrompt } from "./summary";

/**
 * How many Chapters one Player can have written at the same time. Each one is paid
 * for, and nothing else limits what a client that runs wild can ask.
 */
const MAX_RUNNING = 3;

/** After this long, a generation counts as failed, whatever became of it. */
const TIME_LIMIT_MS = 5 * 60_000;
/** For all the attempts and pauses, so that the end is saved in time. */
const ATTEMPTS_MS = TIME_LIMIT_MS - 10_000;

const CHAPTER_ATTEMPTS = 3;
/** With less time left than this, the model would not finish a Chapter. */
const SHORTEST_CHAPTER_MS = 60_000;

const SUMMARY_ATTEMPTS = 2;
/** For one attempt. The model writes a Summary in much less. */
const SUMMARY_MS = 40_000;

type Services = Pick<Context, "db" | "storyModel">;

type Request = {
	adventureId: string;
	/** Number of this generation. A new Adventure starts with its first. */
	generation: number;
	lore: Lore;
	character: Character;
	/** Number of the Chapter to write, from 1. */
	number: number;
	/** The Chapters before it, in order. The last one may still need its Summary. */
	past: PastChapter[];
	/** As the Chapter will find them, and as they are saved with it. */
	hero: Hero;
};

/** The time of a generation. The Summary and the Chapter share it. */
type Clock = {
	endsAt: number;
	/** Aborts then. */
	signal: AbortSignal;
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
 * Has a Chapter of an Adventure written, in the background. The status of the
 * Adventure tells how it went. Never throws, and logs what goes wrong.
 */
export function startGeneration(services: Services, request: Request): void {
	generate(services, request).catch((error) => {
		log(request, "the end of its generation could not be saved", error);
	});
}

/**
 * Marks an Adventure as being written once more, for the Chapter of this number, and
 * gives the number of the generation to start then.
 */
export async function restartGeneration(
	tx: Transaction,
	adventureId: string,
	number: number,
): Promise<number> {
	const [restarted] = await tx
		.update(adventure)
		.set({
			status: "generating",
			generation: sql`${adventure.generation} + 1`,
			nextChapterGenerations: sql`${adventure.nextChapterGenerations} + ${number > 1 ? 1 : 0}`,
			generationStartedAt: sql`now()`,
		})
		.where(eq(adventure.id, adventureId))
		.returning({ generation: adventure.generation });
	if (!restarted) throw new Error("The Adventure to go on with has gone");
	return restarted.generation;
}

async function generate({ db, storyModel }: Services, request: Request) {
	const clock: Clock = {
		endsAt: Date.now() + ATTEMPTS_MS,
		signal: AbortSignal.timeout(ATTEMPTS_MS),
	};
	try {
		const past = await completePast({ db, storyModel }, request, clock);
		const draft =
			past && (await writeChapter({ db, storyModel }, request, past, clock));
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
 * The first Chapters of a Player take turns with their frames, and the next Chapters
 * of an Adventure with others. Each generation moves on in the list, but skips the
 * shape of the Chapter that has just ended, which never comes back at once. So with
 * two frames for the next Chapters, a retry can get the one that has just failed.
 */
async function nextFrame(db: Database, { adventureId, number, past }: Request) {
	const { generation, nextChapterGenerations, playerId } = adventure;
	const player = db
		.select({ id: playerId })
		.from(adventure)
		.where(eq(adventure.id, adventureId));
	const isFirst = number === 1;
	const [generations] = await db
		.select({
			count: sum(
				isFirst
					? sql`${generation} - ${nextChapterGenerations}`
					: nextChapterGenerations,
			).mapWith(Number),
		})
		.from(adventure)
		.where(isFirst ? eq(playerId, player) : eq(adventure.id, adventureId));
	const frames: NextFrame[] = isFirst ? FRAMES : NEXT_CHAPTER_FRAMES;
	const last = past.at(-1)?.chapter;
	const count = generations?.count ?? 0;
	const frame = [count, count + 1]
		.map((position) => frames[position % frames.length])
		.find((frame) => frame && !(last && isMadeFrom(last, frame)));
	if (!frame) throw new Error("There is no frame for a Chapter");
	return frame;
}

/** With the hero, ready for the Chapter. Tells whether it was still time to. */
async function save(db: Database, request: Request, draft: ChapterDraft) {
	return db.transaction(async (tx) => {
		const started = await tx
			.update(adventure)
			.set({
				status: "in_progress",
				currentEvent: draft.start,
				hero: request.hero,
			})
			.where(isInTime(request))
			.returning({ id: adventure.id });
		if (started.length === 0) return false;
		await tx.insert(chapter).values({
			adventureId: request.adventureId,
			number: request.number,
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

/** What the generation brings can still be saved. */
const isInTime = (request: Request) =>
	and(isCurrent(request), not(isOverdue(adventure)));

/**
 * The earlier Chapters with all their Summaries, those apart that were continued
 * without one, or null when the last could not be written in time.
 */
async function completePast(
	{ db, storyModel }: Services,
	request: Request,
	clock: Clock,
): Promise<PastChapter[] | null> {
	const { past } = request;
	const last = past.at(-1);
	if (!last || last.summary !== null) return past;

	const summary = await ask(storyModel, request, clock, {
		kind: "summary",
		prompt: writeSummaryPrompt(last),
		read: readSummary,
		attempts: SUMMARY_ATTEMPTS,
		attemptMs: SUMMARY_MS,
		// It is of no use to this generation without a Chapter after it.
		neededMs: SUMMARY_MS + SHORTEST_CHAPTER_MS,
	});
	if (summary === null) return null;
	if (!(await saveSummary(db, request, last.number, summary))) {
		log(request, "its Summary came too late and was dropped");
		return null;
	}
	return [...past.slice(0, -1), { ...last, summary }];
}

/**
 * At once, so that a retry does not pay for it again. Tells whether it was still time
 * to.
 */
async function saveSummary(
	db: Database,
	request: Request,
	number: number,
	summary: string,
) {
	return db.transaction(async (tx) => {
		// Locked, or another generation could start in between.
		const current = await tx
			.select({ id: adventure.id })
			.from(adventure)
			.where(isInTime(request))
			.for("update");
		if (current.length === 0) return false;
		await tx
			.update(chapter)
			.set({ summary })
			.where(
				and(
					eq(chapter.adventureId, request.adventureId),
					eq(chapter.number, number),
				),
			);
		return true;
	});
}

/** The Chapter, or null when no attempt gave a valid one. */
async function writeChapter(
	{ db, storyModel }: Services,
	request: Request,
	past: PastChapter[],
	clock: Clock,
): Promise<ChapterDraft | null> {
	const { lore, character, hero } = request;
	const story = recallStory(past);
	const frame = fitFrame(
		await nextFrame(db, request),
		character,
		hero,
		story?.isSettled ?? false,
	);
	return ask(storyModel, request, clock, {
		kind: "chapter",
		prompt: writeChapterPrompt(lore, character, hero, frame, story),
		read: (reply) => readChapter(reply, lore, character, hero),
		repair: writeRepairPrompt,
		attempts: CHAPTER_ATTEMPTS,
		neededMs: SHORTEST_CHAPTER_MS,
	});
}

/** Something to have written by the model. */
type Task<Result> = {
	kind: StoryKind;
	prompt: StoryMessage[];
	/** Gives the list of the problems for a reply that cannot be used. */
	read: (reply: StoryReply) => Result | string[];
	/** What to add to the prompt after such a reply. Without it, the same is asked again. */
	repair?: (reply: StoryReply, problems: string[]) => StoryMessage[];
	attempts: number;
	/** Most that one attempt can take, if less than what is left. */
	attemptMs?: number;
	/** With less time left than this, no other attempt starts. */
	neededMs: number;
};

/** What the model wrote, or null when no attempt gave something to use. */
async function ask<Result>(
	storyModel: StoryModel,
	request: Request,
	clock: Clock,
	{ kind, prompt, read, repair, attempts, attemptMs, neededMs }: Task<Result>,
): Promise<Result | null> {
	let messages = prompt;
	for (let attempt = 1; ; attempt++) {
		const failed = `${kind}, attempt ${attempt} of ${attempts} failed`;
		const signal = attemptMs
			? AbortSignal.any([clock.signal, AbortSignal.timeout(attemptMs)])
			: clock.signal;
		let pause = 0;
		try {
			const reply = await storyModel(messages, signal, kind);
			const result = read(reply);
			if (!Array.isArray(result)) return result;
			log(request, `${failed}, invalid reply\n${listProblems(result)}`);
			if (repair) messages = [...prompt, ...repair(reply, result)];
		} catch (error) {
			if (!(error instanceof StoryModelError)) throw error;
			log(request, `${failed}. ${error.message}`, error.cause);
			if (error.retryAfterMs === null) return null;
			pause = error.retryAfterMs;
		}
		if (attempt === attempts) return null;
		if (Date.now() + pause + neededMs > clock.endsAt) {
			log(request, `${kind}, no time is left for another attempt`);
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
