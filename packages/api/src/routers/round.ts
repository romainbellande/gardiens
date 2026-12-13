import type { character } from "@gardiens/db/schema/character";
import type {
	NarrationChoices,
	PartyCharacter,
	RoundAction,
} from "@gardiens/gm";
import { deriveSheet } from "@gardiens/rules";
import { z } from "zod";

import type { Context } from "../context";
import { fail } from "../errors";
import { protectedProcedure, router } from "../index";
import { assertNotEnded, memberOf } from "./campaign";

type Authed = Context & { session: NonNullable<Context["session"]> };
type Row = typeof character.$inferSelect;

/** The Game Master needs server model settings; without them the rest of the app still works. */
function engineOf(ctx: Context) {
	if (!ctx.gm)
		throw fail("PRECONDITION_FAILED", "The Game Master is not configured");
	return ctx.gm;
}

const toParty = (row: Row): PartyCharacter => ({
	id: row.id,
	name: row.name,
	build: row.build,
	level: row.level,
	shelved: row.shelved,
});

async function hostOf(ctx: Authed, campaignId: string) {
	const found = await memberOf(ctx, campaignId);
	if (found.campaign.hostId !== ctx.session.user.id)
		throw fail("FORBIDDEN", "Only the Host can do this");
	return found;
}

const campaignInput = z.object({ campaignId: z.string().min(1) });
const actionInput = z.object({
	characterId: z.string().min(1),
	kind: z.enum(["choice", "written", "default"]),
	text: z.string().trim().min(1).max(2000),
});

export type RoundEvent =
	| { type: "narration"; delta: string }
	| { type: "narrationReset" }
	| {
			type: "resolved";
			number: number;
			narration: string;
			choices: NarrationChoices;
	  }
	| { type: "failed"; number: number; error: string };

export const roundRouter = router({
	/**
	 * Starts a Round from the Players' Actions and streams the Narration. The stream ends with
	 * `resolved` or `failed`; Chronicle then waits for every Player to call `markRead`.
	 */
	play: protectedProcedure
		.input(
			campaignInput.extend({ actions: z.array(actionInput).min(1).max(5) }),
		)
		.subscription(async function* ({ ctx, input, signal }) {
			const engine = engineOf(ctx);
			// Claim the Campaign before any await: concurrent plays must not both start a Round.
			if (engine.reads.isPending(input.campaignId))
				throw fail(
					"PRECONDITION_FAILED",
					"A Round is running or Players have not all read the last Narration yet",
				);
			const playersRead = engine.reads.begin(input.campaignId);
			let campaign: Awaited<ReturnType<typeof hostOf>>["campaign"];
			let party: PartyCharacter[];
			const actions: RoundAction[] = input.actions;
			try {
				({ campaign } = await hostOf(ctx, input.campaignId));
				assertNotEnded(campaign);
				if (campaign.status !== "playing")
					throw fail("PRECONDITION_FAILED", "The Campaign is not playing");
				const rows = await ctx.db.query.character.findMany({
					where: { campaignId: campaign.id, validated: true },
				});
				party = rows.filter((r) => !r.shelved).map(toParty);
				const ids = new Set(party.map((c) => c.id));
				if (actions.some((a) => !ids.has(a.characterId)))
					throw fail(
						"BAD_REQUEST",
						"An Action names a Character outside the Party",
					);
			} catch (error) {
				engine.reads.finish(input.campaignId);
				throw error;
			}

			const queue: RoundEvent[] = [];
			let wake: (() => void) | undefined;
			const push = (event: RoundEvent) => {
				queue.push(event);
				wake?.();
			};
			const run = engine.master
				.playRound({
					campaignId: campaign.id,
					campaignName: campaign.name,
					worldId: campaign.worldId,
					party,
					actions,
					playersRead,
					events: {
						narration: (delta) => push({ type: "narration", delta }),
						narrationReset: () => push({ type: "narrationReset" }),
					},
				})
				.then(({ resolved }) => {
					if (resolved.ok)
						push({
							type: "resolved",
							number: resolved.number,
							narration: resolved.narration,
							choices: resolved.choices,
						});
					else {
						engine.reads.finish(campaign.id);
						push({
							type: "failed",
							number: resolved.number,
							error: resolved.error,
						});
					}
				})
				.catch((error) => {
					engine.reads.finish(campaign.id);
					push({
						type: "failed",
						number: 0,
						error: error instanceof Error ? error.message : String(error),
					});
				});
			let over = false;
			void run.then(() => {
				over = true;
				wake?.();
			});

			// A dropped client does not cancel the Round: it is saved and Chronicle still runs.
			while (!signal?.aborted) {
				const next = queue.shift();
				if (next) yield next;
				else if (over) return;
				else
					await new Promise<void>((resolve) => {
						wake = resolve;
						signal?.addEventListener("abort", () => resolve(), { once: true });
					});
			}
		}),

	/** A Player has read the Narration; Chronicle starts once every current Player has. */
	markRead: protectedProcedure
		.input(campaignInput)
		.mutation(async ({ ctx, input }) => {
			const engine = engineOf(ctx);
			const { players } = await memberOf(ctx, input.campaignId);
			const waiting = engine.reads.markRead(
				input.campaignId,
				ctx.session.user.id,
				players.map((p) => p.userId),
			);
			return { waiting };
		}),

	/**
	 * Runs the Game Master's character-creation call for one of the caller's validated
	 * Characters. Serialised with Rounds: it waits for a running Chronicle.
	 */
	createCharacter: protectedProcedure
		.input(z.object({ characterId: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			const engine = engineOf(ctx);
			const row = await ctx.db.query.character.findFirst({
				where: { id: input.characterId, playerId: ctx.session.user.id },
			});
			if (!row) throw fail("NOT_FOUND", "Character not found");
			const { campaign } = await memberOf(ctx, row.campaignId);
			assertNotEnded(campaign);
			if (!row.validated)
				throw fail("PRECONDITION_FAILED", "The Character is not validated");
			const sheet = deriveSheet(row.build);
			const result = await engine.master.createCharacter(campaign.id, {
				campaignName: campaign.name,
				worldId: campaign.worldId,
				character: {
					id: row.id,
					name: row.name,
					pronoun: row.pronoun,
					appearance: row.appearance,
					personality: row.personality,
					origins: row.origins,
					motive: row.motive,
					secret: row.secret,
					gmMayAddTies: row.gmMayAddTies,
					sheet: `${row.build.classIds.join("/")} ${row.build.speciesId}, ${row.build.backgroundId} (niveau ${sheet.level})`,
				},
			});
			return {
				backstoryPath: result.backstoryPath,
				journalPath: result.journalPath,
			};
		}),
});
