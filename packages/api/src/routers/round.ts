import { roundAction } from "@gardiens/db/schema/round";
import type { GameState, RollRecord } from "@gardiens/gm";
import { deriveSheet, frenchLabel } from "@gardiens/rules";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import type { Context } from "../context";
import { fail } from "../errors";
import { protectedProcedure, router } from "../index";
import type { Table } from "../round-coordinator";
import {
	canCloseNow,
	DEFAULT_ACTION_TEXT,
	deadline,
	WRITTEN_ACTION_MAX,
} from "../round-play";
import { assertNotEnded, memberOf } from "./campaign";

type Authed = Context & { session: NonNullable<Context["session"]> };

/** Earlier Rounds sent to the Table with the current one. */
const LOG_ROUNDS = 20;

/** The Game Master needs server model settings; without them the rest of the app still works. */
function engineOf(ctx: Context) {
	if (!ctx.gm)
		throw fail("PRECONDITION_FAILED", "The Game Master is not configured");
	return ctx.gm;
}

const idInput = z.object({ campaignId: z.string().min(1) });

type Offered = { characterId: string; choices: string[] }[];
type Played = { characterId: string; kind: string; text: string }[];

/** The caller's Character and the Table, for a Campaign they currently play in. */
async function seated(ctx: Authed, campaignId: string) {
	await memberOf(ctx, campaignId);
	const table = await ctx.rounds.table(campaignId);
	if (!table) throw fail("NOT_FOUND", "Campaign not found");
	const mine = table.characters.find((c) => c.playerId === ctx.session.user.id);
	return { table, mine };
}

/** Actions are accepted only while the Round is open: playing, nothing resolving, nothing stuck. */
function assertOpen(ctx: Authed, table: Table) {
	if (table.campaign.status !== "playing")
		throw fail("PRECONDITION_FAILED", "The Campaign is not being played");
	if (ctx.rounds.isResolving(table.campaign.id) || table.stuck)
		throw fail("PRECONDITION_FAILED", "The Round is closed to new Actions");
}

async function mySeat(ctx: Authed, campaignId: string) {
	const { table, mine } = await seated(ctx, campaignId);
	if (!mine)
		throw fail("PRECONDITION_FAILED", "You have no Character in this Campaign");
	if (!table.seats.some((s) => s.characterId === mine.id))
		throw fail("PRECONDITION_FAILED", "Your Character is dead");
	assertOpen(ctx, table);
	return { table, mine };
}

/** Write the caller's pending Action: any change makes them not Ready again unless `ready` says so. */
async function save(
	ctx: Authed,
	table: Table,
	characterId: string,
	values: Partial<typeof roundAction.$inferInsert>,
) {
	const campaignId = table.campaign.id;
	const existing = await ctx.db.query.roundAction.findFirst({
		where: { campaignId, characterId },
	});
	const changed = { ...values, updatedAt: new Date() };
	if (existing)
		await ctx.db
			.update(roundAction)
			.set(changed)
			.where(
				and(
					eq(roundAction.campaignId, campaignId),
					eq(roundAction.characterId, characterId),
				),
			);
	else
		await ctx.db.insert(roundAction).values({
			id: crypto.randomUUID(),
			campaignId,
			characterId,
			userId: ctx.session.user.id,
			...changed,
		});
	await ctx.rounds.syncCut(campaignId);
	await ctx.rounds.evaluate(campaignId);
}

/** The Choices the GM offered this Character in the latest Narration. */
async function offeredTo(ctx: Authed, campaignId: string, characterId: string) {
	const [last] = await ctx.db.query.round.findMany({
		where: { campaignId, status: "narrated" },
		orderBy: { number: "desc" },
		limit: 1,
	});
	const offered = (last?.choices ?? []) as Offered;
	return offered.find((o) => o.characterId === characterId)?.choices ?? [];
}

/** Where a Character stands under the SRD death rules, for the Party cards. */
function lifeOf(c: GameState["characters"][number] | undefined) {
	if (!c || c.hp > 0) return "up" as const;
	if (c.dead) return "dead" as const;
	return c.stable ? ("stable" as const) : ("dying" as const);
}

export const roundRouter = router({
	/**
	 * Everything the Table needs, polled. Other Players appear only as Ready or thinking: their
	 * Actions never leave the server before the Round closes.
	 */
	state: protectedProcedure.input(idInput).query(async ({ ctx, input }) => {
		await memberOf(ctx, input.campaignId);
		await ctx.rounds.evaluate(input.campaignId);
		const { table, mine } = await seated(ctx, input.campaignId);
		const { campaign: c, seats, timing } = table;
		const id = c.id;
		const state = (await ctx.db.query.campaignState.findFirst({
			where: { campaignId: id },
		})) as { state: GameState } | undefined;
		const rows = await ctx.db.query.round.findMany({
			where: { campaignId: id },
			orderBy: { number: "desc" },
			limit: LOG_ROUNDS + 1,
		});
		const resolving = ctx.rounds.isResolving(id);
		const narrated = rows.filter((r) => r.status === "narrated");
		const current = narrated[0];
		const myId = mine?.id;

		const phase =
			c.status !== "playing"
				? c.status
				: resolving
					? "resolving"
					: table.stuck
						? "stuck"
						: "open";
		const mySeat = seats.find((s) => s.characterId === myId);
		const limit = deadline(timing);
		const now = Date.now();

		return {
			campaignId: id,
			name: c.name,
			phase,
			isHost: c.hostId === ctx.session.user.id,
			roundNumber: (rows[0]?.status === "failed"
				? rows[0].number
				: (rows[0]?.number ?? 0) + 1) as number,
			timer: {
				on: timing.timed,
				combat: timing.combat,
				deadline: phase === "open" ? limit : null,
				now,
			},
			party: table.characters.map((ch) => {
				const seat = seats.find((s) => s.characterId === ch.id);
				const live = state?.state.characters.find((x) => x.id === ch.id);
				const sheet = deriveSheet(ch.build);
				const klass = ch.build.classIds[0] as string;
				const label = frenchLabel("class", klass);
				return {
					characterId: ch.id,
					name: ch.name,
					className: label.found ? label.label : "",
					hp: live?.hp ?? sheet.hp,
					maxHp: live?.maxHp ?? sheet.hp,
					conditions: live?.conditions ?? [],
					life: lifeOf(live),
					deathSaves: live?.deathSaves ?? null,
					ready: seat?.ready ?? false,
					mine: ch.id === myId,
				};
			}),
			me: mine
				? {
						characterId: mine.id,
						pronoun: mine.pronoun,
						ready: mySeat?.ready ?? false,
						draft: mySeat?.draft ?? null,
						choices: await offeredTo(ctx, id, mine.id),
						defaultAction:
							DEFAULT_ACTION_TEXT[timing.combat ? "combat" : "exploration"],
					}
				: null,
			canClose: phase === "open" && canCloseNow(timing, seats),
			streaming: resolving ? ctx.rounds.streamed(id) : null,
			log: narrated
				.slice(0, LOG_ROUNDS)
				.reverse()
				.map((r) => {
					const played = r.actions as Played;
					const own = played.find((a) => a.characterId === myId);
					return {
						number: r.number,
						narration: r.narration,
						// Rolls show only next to a finished Narration, which a saved Round always is.
						rolls: r.rolls as RollRecord[],
						myAction: own ? { kind: own.kind, text: own.text } : null,
					};
				}),
			currentRound: current?.number ?? null,
		};
	}),

	/** Select a Choice or write a Written Action. Any change makes the Player not Ready. */
	setAction: protectedProcedure
		.input(
			idInput.extend({
				action: z.discriminatedUnion("kind", [
					z.object({
						kind: z.literal("choice"),
						index: z.number().int().min(0),
					}),
					z.object({
						kind: z.literal("written"),
						text: z.string().trim().min(1).max(WRITTEN_ACTION_MAX),
					}),
				]),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const { table, mine } = await mySeat(ctx, input.campaignId);
			let text: string;
			if (input.action.kind === "choice") {
				const choice = (await offeredTo(ctx, input.campaignId, mine.id))[
					input.action.index
				];
				if (choice === undefined)
					throw fail("BAD_REQUEST", "That Choice is not on offer");
				text = choice;
			} else text = input.action.text;
			await save(ctx, table, mine.id, {
				kind: input.action.kind,
				text,
				ready: false,
			});
			return { ok: true };
		}),

	/** Withdraw the selected or typed Action. */
	clearAction: protectedProcedure
		.input(idInput)
		.mutation(async ({ ctx, input }) => {
			const { table, mine } = await mySeat(ctx, input.campaignId);
			await save(ctx, table, mine.id, { kind: null, text: "", ready: false });
			return { ok: true };
		}),

	/** « Je suis prêt·e »: confirm the Action (or none, for the Default Action), or take it back. */
	setReady: protectedProcedure
		.input(idInput.extend({ ready: z.boolean() }))
		.mutation(async ({ ctx, input }) => {
			const { table, mine } = await mySeat(ctx, input.campaignId);
			await save(ctx, table, mine.id, { ready: input.ready });
			return { ok: true };
		}),

	/** With the Round Timer off, any Player closes the Round once every other Player is Ready. */
	close: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		const { table } = await mySeat(ctx, input.campaignId);
		if (!canCloseNow(table.timing, table.seats))
			throw fail(
				"PRECONDITION_FAILED",
				"The Round closes by itself, or other Players are not Ready yet",
			);
		void ctx.rounds.close(input.campaignId, "manual");
		return { ok: true };
	}),

	/** Any Player may retry a stuck Game Master, without a count limit. */
	retry: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		const { table } = await seated(ctx, input.campaignId);
		if (table.campaign.status !== "playing" || !table.stuck)
			throw fail("PRECONDITION_FAILED", "The Round is not stuck");
		void ctx.rounds.close(input.campaignId, "retry");
		return { ok: true };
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
