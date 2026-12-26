import { afterAll } from "bun:test";
import { fileURLToPath } from "node:url";
import { createAuth, type Session } from "@gardiens/auth";
import { adventure, chapter } from "@gardiens/db/schema/adventure";
import { createTestDatabase } from "@gardiens/db/testing";
import { eq, sql } from "drizzle-orm";

import type { Dice } from "../src/dice";
import type { CallTool } from "../src/dnd-mcp";
import { loadLores } from "../src/lores";
import { appRouter } from "../src/routers/index";
import { createRules } from "../src/rules";
import type { StoryModel } from "../src/story-model";
import { validReply } from "./chapters";
import { toMvpChapter } from "./mvp";
import { recordedDndMcp } from "./recorded-dnd-mcp";

const AUTH_CONFIG = {
	BETTER_AUTH_URL: "http://localhost:3000",
	BETTER_AUTH_SECRET: "test-only-secret-of-at-least-32-characters",
	CORS_ORIGIN: "http://localhost:3001",
};

const SMALL_LORES = fileURLToPath(new URL("./fixtures/lores", import.meta.url));

type Options = {
	/** Folder of Lore files. Two small Lores by default. */
	loresFolder?: string;
	/** The rules service. Answers recorded from the real one by default. */
	dndMcp?: CallTool;
	/** Writes the same valid Chapter every time by default. */
	storyModel?: StoryModel;
	/** The same for a Summary. */
	summaryModel?: StoryModel;
	/** Refuses to roll by default. */
	dice?: Dice;
};

/** A story model that wrote this. */
export function replyWith(reply: unknown): StoryModel {
	const text = typeof reply === "string" ? reply : JSON.stringify(reply);
	return async () => ({ text, isCutOff: false });
}

/** A reply that comes when the test says so. */
export function lateReply(model: StoryModel) {
	const { promise, resolve } = Promise.withResolvers<void>();
	return {
		reply: (async (...request) => {
			await promise;
			return model(...request);
		}) satisfies StoryModel,
		/** Lets it come, and the server deal with it. */
		arrives: async () => {
			resolve();
			await Bun.sleep(100);
		},
	};
}

/** Dice that show what a test chose, in order, and fail once it is used up. */
export function chosenDice() {
	let next: number[] = [];
	let rolled: number[] = [];
	return {
		/** What to show from now on. Forgets everything before. */
		choose: (...values: number[]) => {
			next = values;
			rolled = [];
		},
		/** The number of sides of each die rolled since, in order. */
		rolled: () => rolled,
		roll: (sides: number) => {
			const value = next.shift();
			if (value === undefined) {
				throw new Error(`No roll chosen for a d${sides}`);
			}
			if (!Number.isInteger(value) || value < 1 || value > sides) {
				throw new Error(`A d${sides} has no ${value}`);
			}
			rolled.push(sides);
			return value;
		},
	};
}

/**
 * The game's API as its clients see it, called in-process on a real Postgres.
 *
 * Call it once at the top of a test file: `const api = await setupApi();`. The
 * file gets its own empty database, deleted when its tests are done.
 */
export async function setupApi({
	loresFolder = SMALL_LORES,
	dndMcp = recordedDndMcp,
	storyModel = replyWith(validReply()),
	summaryModel = replyWith({ summary: "Vous avez bravé la mine." }),
	dice = chosenDice(),
}: Options = {}) {
	const lores = new Map(loadLores(loresFolder));
	const rules = createRules(dndMcp);
	const { db, drop } = await createTestDatabase();
	afterAll(drop);
	const auth = createAuth(AUTH_CONFIG, db);

	const callAs = (session: Session | null) =>
		appRouter.createCaller({
			db,
			session,
			lores,
			rules,
			storyModel: (messages, signal, kind) =>
				(kind === "summary" ? summaryModel : storyModel)(
					messages,
					signal,
					kind,
				),
			dice,
		});

	return {
		/** A caller without a session. */
		visitor: callAs(null),
		/** A caller signed in as a new Player, different on each call. */
		signIn: async () => {
			const { internalAdapter } = await auth.$context;
			const user = await internalAdapter.createUser(
				{
					name: "Joueur",
					email: `joueur-${crypto.randomUUID()}@example.com`,
					emailVerified: false,
				},
				{ method: "email-password" },
			);
			const session = await internalAdapter.createSession(user.id);
			return callAs({ session, user });
		},
		/**
		 * Puts an Adventure back into the form it had when heroes were not stored and
		 * Chapters had no Items.
		 */
		backToMvp: async (id: string) => {
			const ofAdventure = eq(chapter.adventureId, id);
			const [stored] = await db.select().from(chapter).where(ofAdventure);
			await db
				.update(chapter)
				.set({ document: toMvpChapter(stored?.document) })
				.where(ofAdventure);
			await db
				.update(adventure)
				.set({ hero: null })
				.where(eq(adventure.id, id));
		},
		/** Makes the Chapters of an Adventure as old as if there were no Summaries then. */
		forgetSummaries: async (id: string) => {
			await db
				.update(chapter)
				.set({ summary: null })
				.where(eq(chapter.adventureId, id));
		},
		/** What the server knows of the Lores, to change as if it had started again. */
		lores,
		/** Makes every generation as old as if this many minutes had gone by. */
		minutesPass: async (minutes: number) => {
			await db.update(adventure).set({
				generationStartedAt: sql`${adventure.generationStartedAt} - ${minutes} * interval '1 minute'`,
			});
		},
	};
}
