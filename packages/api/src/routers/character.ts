import { character } from "@gardiens/db/schema/character";
import {
	type CharacterBuild,
	type CharacterProfile,
	deriveSheet,
	missingForValidation,
	PROFILE_LIMITS,
	PRONOUNS,
	publicProfile,
	READY_MADE,
	SKILLS,
	type SkillId,
	validateBuild,
	validatePrepared,
} from "@gardiens/rules";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import type { Context } from "../context";
import { protectedProcedure, router } from "../index";

type Authed = Context & { session: NonNullable<Context["session"]> };
type Row = typeof character.$inferSelect;

const abilityScores = z.object({
	str: z.number().int(),
	dex: z.number().int(),
	con: z.number().int(),
	int: z.number().int(),
	wis: z.number().int(),
	cha: z.number().int(),
});
const ability = z.enum(["str", "dex", "con", "int", "wis", "cha"]);
const skillIds = z
	.array(z.enum(Object.keys(SKILLS) as [SkillId, ...SkillId[]]))
	.max(18);
const ids = z.array(z.string().max(60)).max(30);

const buildInput = z.object({
	backgroundId: z.string(),
	classIds: z.array(z.string()).min(1).max(4),
	speciesId: z.string(),
	scores: abilityScores,
	backgroundBonus: z.object({ plus2: ability, plus1: ability }),
	skills: skillIds,
	packId: z.string(),
	cantrips: ids,
	prepared: ids,
	reactions: ids,
});

const text = (max: number) => z.string().trim().max(max);
const profileInput = z.object({
	name: text(PROFILE_LIMITS.name),
	pronoun: z.enum(PRONOUNS).nullable(),
	appearance: text(PROFILE_LIMITS.text),
	personality: text(PROFILE_LIMITS.text),
	origins: text(PROFILE_LIMITS.text),
	motive: text(PROFILE_LIMITS.text),
	secret: text(PROFILE_LIMITS.secret).nullable(),
	gmMayAddTies: z.boolean(),
});

const rowProfile = (row: Row): CharacterProfile => ({
	name: row.name,
	pronoun: row.pronoun,
	appearance: row.appearance,
	personality: row.personality,
	origins: row.origins,
	motive: row.motive,
	secret: row.secret,
	gmMayAddTies: row.gmMayAddTies,
});

/** What the owner sees: the stored row plus the sheet the server computed. */
function present(row: Row) {
	return {
		id: row.id,
		campaignId: row.campaignId,
		build: row.build,
		profile: rowProfile(row),
		validated: row.validated,
		locked: row.locked,
		sheet: deriveSheet(row.build),
		missing: missingForValidation(row.build, rowProfile(row)),
	};
}

/**
 * Other Players never read a Character's secret. Only the owner may fetch a
 * Character for now; Party reads (#38) must go through this view.
 */
export function partyView(row: Row) {
	return {
		id: row.id,
		campaignId: row.campaignId,
		profile: publicProfile(rowProfile(row)),
		sheet: deriveSheet(row.build),
	};
}

function assertValid(build: CharacterBuild) {
	const errors = validateBuild(build);
	if (errors.length)
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: errors.join("; "),
		});
}

/** Only the owning Player may touch a Character; anyone else gets NOT_FOUND. */
async function owned(ctx: Authed, id: string): Promise<Row> {
	const found = await ctx.db.query.character.findFirst({
		where: { id, playerId: ctx.session.user.id },
	});
	if (!found)
		throw new TRPCError({ code: "NOT_FOUND", message: "Character not found" });
	return found;
}

/** A Character is made inside a live Campaign the caller currently plays in. */
async function joinedCampaign(ctx: Authed, campaignId: string) {
	const member = await ctx.db.query.campaignPlayer.findFirst({
		where: {
			campaignId,
			userId: ctx.session.user.id,
			leftAt: { isNull: true },
		},
	});
	const found =
		member &&
		(await ctx.db.query.campaign.findFirst({ where: { id: campaignId } }));
	if (!found)
		throw new TRPCError({ code: "NOT_FOUND", message: "Campaign not found" });
	if (found.status === "ended")
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "The Campaign has ended",
		});
	return found;
}

async function insert(
	ctx: Authed,
	campaignId: string,
	build: CharacterBuild,
	profile: CharacterProfile,
) {
	assertValid(build);
	const joined = await joinedCampaign(ctx, campaignId);
	const [created] = await ctx.db
		.insert(character)
		.values({
			id: crypto.randomUUID(),
			campaignId,
			playerId: ctx.session.user.id,
			build,
			// After start a new Character is a replacement and joins at the Party's level (#15).
			level: joined.status === "lobby" ? 1 : joined.partyLevel,
			...profile,
		})
		.returning();
	if (!created) throw new Error("Character insert returned no row");
	return present(created);
}

const campaignInput = z.object({ campaignId: z.string().min(1) });
const idInput = z.object({ id: z.string().min(1) });

export const characterRouter = router({
	readyMade: protectedProcedure.query(() => READY_MADE),

	create: protectedProcedure
		.input(campaignInput.extend({ build: buildInput, profile: profileInput }))
		.mutation(({ ctx, input }) =>
			insert(ctx, input.campaignId, input.build, input.profile),
		),

	/** Adopt a ready-made Character in one step; the Player edits it after. */
	adoptReadyMade: protectedProcedure
		.input(
			campaignInput.extend({
				readyMadeId: z.string(),
				name: text(PROFILE_LIMITS.name).min(1),
			}),
		)
		.mutation(({ ctx, input }) => {
			const ready = READY_MADE.find((r) => r.id === input.readyMadeId);
			if (!ready)
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Unknown ready-made",
				});
			return insert(ctx, input.campaignId, structuredClone(ready.build), {
				name: input.name,
				pronoun: ready.pronoun,
				appearance: "",
				personality: "",
				origins: "",
				motive: "",
				secret: null,
				gmMayAddTies: true,
			});
		}),

	list: protectedProcedure
		.input(campaignInput)
		.query(async ({ ctx, input }) => {
			const rows = await ctx.db.query.character.findMany({
				where: { campaignId: input.campaignId, playerId: ctx.session.user.id },
			});
			return rows.map(present);
		}),

	get: protectedProcedure
		.input(idInput)
		.query(async ({ ctx, input }) => present(await owned(ctx, input.id))),

	/**
	 * Before the Campaign starts the whole sheet is editable (and needs a new
	 * validation); after, only reactions and prepared spells change.
	 */
	update: protectedProcedure
		.input(idInput.extend({ build: buildInput, profile: profileInput }))
		.mutation(async ({ ctx, input }) => {
			const row = await owned(ctx, input.id);
			let build: CharacterBuild = input.build;
			let values: Partial<Row>;
			if (row.locked) {
				if (JSON.stringify(input.profile) !== JSON.stringify(rowProfile(row)))
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: "The profile cannot change after the Campaign starts",
					});
				const classId = row.build.classIds[0] as string;
				const errors = validatePrepared(
					classId,
					row.build.cantrips,
					input.build.prepared,
				);
				if (errors.length)
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: errors.join("; "),
					});
				build = {
					...row.build,
					prepared: input.build.prepared,
					reactions: input.build.reactions,
				};
				assertValid(build);
				values = { build };
			} else {
				assertValid(build);
				values = { build, ...input.profile, validated: false };
			}
			const [updated] = await ctx.db
				.update(character)
				.set(values)
				.where(
					and(eq(character.id, row.id), eq(character.playerId, row.playerId)),
				)
				.returning();
			if (!updated) throw new Error("Character update returned no row");
			return present(updated);
		}),

	/** Mark validated: only a complete, valid Character qualifies. */
	validate: protectedProcedure
		.input(idInput)
		.mutation(async ({ ctx, input }) => {
			const row = await owned(ctx, input.id);
			if (row.locked)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Character is locked",
				});
			assertValid(row.build);
			const missing = missingForValidation(row.build, rowProfile(row));
			if (missing.length)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: `Character is incomplete: ${missing.join(", ")}`,
				});
			const joined = await joinedCampaign(ctx, row.campaignId);
			// A replacement validated mid-Campaign is locked at once, like the founders at start.
			const [updated] = await ctx.db
				.update(character)
				.set({
					validated: true,
					...(joined.status === "lobby" ? {} : { locked: true }),
				})
				.where(eq(character.id, row.id))
				.returning();
			if (!updated) throw new Error("Character update returned no row");
			return present(updated);
		}),
});
