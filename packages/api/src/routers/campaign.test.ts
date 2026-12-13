import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LoreSessions, LoreStore } from "@gardiens/lore";
import { recommendedBuild } from "@gardiens/rules";

import type { Context } from "../context";
import { fakeDb } from "../test-db";
import { appRouter } from "./index";

type Data = Record<string, Record<string, unknown>[]>;

const firstCharacter = () =>
	(data.character ?? [])[0] as unknown as { shelved: boolean };

let root: string;
let data: Data;
let lore: LoreStore;
let sessions: LoreSessions;

const caller = (userId: string) =>
	appRouter.createCaller({
		db: fakeDb(data),
		lore,
		sessions,
		session: {
			user: { id: userId, name: `User ${userId}`, email: `${userId}@x.io` },
		},
	} as unknown as Context);

const profile = {
	name: "Ysmé",
	pronoun: "elle" as const,
	appearance: "Grande",
	personality: "Têtue",
	origins: "Un port du nord",
	motive: "Retrouver son frère",
	secret: null,
	gmMayAddTies: true,
};

/** A validated Character for `userId` in the Campaign. */
async function validatedCharacter(userId: string, campaignId: string) {
	const api = caller(userId);
	const c = await api.character.create({
		campaignId,
		profile,
		build: recommendedBuild("fighter", "soldier", "human"),
	});
	await api.character.validate({ id: c.id });
	return c;
}

/** u1 is Author of a World and Hosts a Campaign; `joiners` join through an invite. */
async function setup(joiners: string[] = []) {
	data = {
		user: ["u1", ...joiners].map((id) => ({
			id,
			name: `User ${id}`,
			email: `${id}@x.io`,
		})),
	};
	const host = caller("u1");
	const world = await host.world.create({ name: "Eldoria" });
	const created = await host.campaign.create({
		worldId: world.id,
		name: "Les Gardiens",
	});
	const invite = await host.campaign.createInvite({ campaignId: created.id });
	for (const id of joiners)
		await caller(id).campaign.join({ token: invite.token });
	return { host, world, campaign: created, invite };
}

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "api-campaign-"));
	data = {};
	lore = new LoreStore(root);
	sessions = new LoreSessions(lore);
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("campaign creation", () => {
	test("clones the World's Lore into Campaign Lore, which then evolves independently", async () => {
		const { host, world, campaign } = await setup();
		expect(campaign.hostId).toBe("u1");
		expect(campaign.status).toBe("lobby");
		expect(campaign.roundTimer).toBe(true);
		expect(campaign.waitForReplacement).toBe(false);

		await lore.writeEntry(
			campaign.id,
			"npcs/aldric.md",
			{ frontmatter: { title: "Aldric", summary: "" }, body: "Texte" },
			{ name: "GM", email: "gm@x.io" },
		);
		expect((await host.campaign.lore({ campaignId: campaign.id })).length).toBe(
			2,
		);
		expect((await host.world.entries({ worldId: world.id })).length).toBe(1);
	});

	test("only an Author of the World may create a Campaign from it", async () => {
		const { world } = await setup();
		const err = await caller("u2")
			.campaign.create({ worldId: world.id, name: "X" })
			.catch((e) => e);
		expect(err.code).toBe("NOT_FOUND");
	});

	test("the creator is a Player: they see the Campaign in their list", async () => {
		const { host, campaign } = await setup();
		expect((await host.campaign.list()).map((c) => c.id)).toEqual([
			campaign.id,
		]);
		expect(await caller("u2").campaign.list()).toEqual([]);
	});
});

describe("invites", () => {
	test("only the Host issues and revokes; a revoked link stops working", async () => {
		const { host, campaign, invite } = await setup(["u2"]);
		const player = caller("u2");
		expect(
			(
				await player.campaign
					.createInvite({ campaignId: campaign.id })
					.catch((e) => e)
			).code,
		).toBe("FORBIDDEN");
		expect(
			(
				await player.campaign
					.revokeInvite({ campaignId: campaign.id, inviteId: invite.id })
					.catch((e) => e)
			).code,
		).toBe("FORBIDDEN");

		await host.campaign.revokeInvite({
			campaignId: campaign.id,
			inviteId: invite.id,
		});
		data.user?.push({ id: "u3", name: "User u3", email: "u3@x.io" });
		const late = await caller("u3")
			.campaign.join({ token: invite.token })
			.catch((e) => e);
		expect(late.code).toBe("NOT_FOUND");
		expect(
			(await host.campaign.get({ campaignId: campaign.id })).invites,
		).toEqual([]);
	});

	test("a 6th Player is refused", async () => {
		const { campaign, invite } = await setup(["u2", "u3", "u4", "u5"]);
		const err = await caller("u6")
			.campaign.join({ token: invite.token })
			.catch((e) => e);
		expect(err.code).toBe("FORBIDDEN");
		expect(
			(await caller("u1").campaign.get({ campaignId: campaign.id })).players,
		).toHaveLength(5);
	});
});

describe("start gating and settings", () => {
	test("cannot start without a validated Character; starts once the Host has one", async () => {
		const { host, campaign } = await setup(["u2"]);
		const err = await host.campaign
			.start({ campaignId: campaign.id })
			.catch((e) => e);
		expect(err.code).toBe("PRECONDITION_FAILED");

		// Another Player's validated Character does not stand in for the Host's.
		await validatedCharacter("u2", campaign.id);
		expect(
			(await host.campaign.start({ campaignId: campaign.id }).catch((e) => e))
				.code,
		).toBe("PRECONDITION_FAILED");

		const mine = await validatedCharacter("u1", campaign.id);
		const started = await host.campaign.start({ campaignId: campaign.id });
		expect(started.status).toBe("playing");
		// The first Round opens for Actions with the Timer setting as it stands.
		expect(started.roundOpenedAt).toBeInstanceOf(Date);
		expect(started.roundTimed).toBe(true);
		expect((await host.character.get({ id: mine.id })).locked).toBe(true);
	});

	test("only the Host changes settings; the catalog is closed", async () => {
		const { host, campaign } = await setup(["u2"]);
		const update = await host.campaign.updateSettings({
			campaignId: campaign.id,
			roundTimer: false,
			waitForReplacement: true,
		});
		expect(update).toMatchObject({
			roundTimer: false,
			waitForReplacement: true,
		});
		const err = await caller("u2")
			.campaign.updateSettings({ campaignId: campaign.id, roundTimer: true })
			.catch((e) => e);
		expect(err.code).toBe("FORBIDDEN");
	});
});

describe("pause, resume and end", () => {
	async function playing(joiners: string[] = []) {
		const s = await setup(joiners);
		await validatedCharacter("u1", s.campaign.id);
		await s.host.campaign.start({ campaignId: s.campaign.id });
		return s;
	}

	test("pause, resume, then end is Host-only and irreversible", async () => {
		const { host, campaign } = await playing(["u2"]);
		const id = { campaignId: campaign.id };
		expect(
			(
				await caller("u2")
					.campaign.pause(id)
					.catch((e) => e)
			).code,
		).toBe("FORBIDDEN");
		expect((await host.campaign.pause(id)).status).toBe("paused");
		const resumed = await host.campaign.resume(id);
		expect(resumed.status).toBe("playing");
		// Time spent paused is not the Players': the Round Timer restarts.
		expect(resumed.roundOpenedAt).toBeInstanceOf(Date);

		expect(
			(
				await caller("u2")
					.campaign.end(id)
					.catch((e) => e)
			).code,
		).toBe("FORBIDDEN");
		const ended = await host.campaign.end(id);
		expect(ended.status).toBe("ended");
		for (const call of [
			host.campaign.resume(id),
			host.campaign.pause(id),
			host.campaign.end(id),
			host.campaign.updateSettings({ ...id, roundTimer: false }),
			host.campaign.createInvite(id),
		])
			expect((await call.catch((e) => e)).code).toBe("PRECONDITION_FAILED");
	});

	test("an ended Campaign keeps its Lore readable for Authors", async () => {
		const { host, campaign } = await playing();
		await host.campaign.end({ campaignId: campaign.id });
		expect((await host.campaign.lore({ campaignId: campaign.id })).length).toBe(
			1,
		);
	});

	test("the Campaign auto-pauses when it empties", async () => {
		const { host, campaign } = await playing();
		const left = await host.campaign.leave({ campaignId: campaign.id });
		expect(left.status).toBe("paused");
	});
});

describe("Host transfer and leaving", () => {
	test("the Host transfers the role to another Player only", async () => {
		const { host, campaign } = await setup(["u2"]);
		const id = { campaignId: campaign.id };
		expect(
			(
				await host.campaign
					.transferHost({ ...id, userId: "nobody" })
					.catch((e) => e)
			).code,
		).toBe("BAD_REQUEST");
		const moved = await host.campaign.transferHost({ ...id, userId: "u2" });
		expect(moved.hostId).toBe("u2");
		expect((await host.campaign.pause(id).catch((e) => e)).code).toBe(
			"FORBIDDEN",
		);
		expect((await caller("u2").campaign.get(id)).isHost).toBe(true);
	});

	test("the Host leaving passes the role to the longest-standing Player", async () => {
		const { host, campaign } = await setup(["u2", "u3"]);
		const left = await host.campaign.leave({ campaignId: campaign.id });
		expect(left.hostId).toBe("u2");
		expect(
			(await host.campaign.get({ campaignId: campaign.id }).catch((e) => e))
				.code,
		).toBe("NOT_FOUND");
	});

	test("a Player who left reclaims their shelved Character by rejoining", async () => {
		const { host, campaign, invite } = await setup(["u2"]);
		const ch = await validatedCharacter("u2", campaign.id);
		const u2 = caller("u2");
		await u2.campaign.leave({ campaignId: campaign.id });
		expect(firstCharacter().shelved).toBe(true);
		expect(
			(
				await u2.character
					.create({
						campaignId: campaign.id,
						profile,
						build: recommendedBuild("rogue", "criminal", "halfling"),
					})
					.catch((e) => e)
			).code,
		).toBe("NOT_FOUND");

		await u2.campaign.join({ token: invite.token });
		expect(firstCharacter().shelved).toBe(false);
		expect((await u2.character.get({ id: ch.id })).id).toBe(ch.id);
		expect(
			(await host.campaign.get({ campaignId: campaign.id })).players,
		).toHaveLength(2);
	});

	test("the Host removes a Player, shelving their Character", async () => {
		const { host, campaign } = await setup(["u2"]);
		await validatedCharacter("u2", campaign.id);
		await host.campaign.remove({ campaignId: campaign.id, userId: "u2" });
		expect(firstCharacter().shelved).toBe(true);
		expect(await caller("u2").campaign.list()).toEqual([]);
	});

	test("a replacement Character joins at the Party's level", async () => {
		const { host, campaign } = await setup(["u2"]);
		await validatedCharacter("u1", campaign.id);
		await host.campaign.start({ campaignId: campaign.id });
		(data.campaign?.[0] as { partyLevel: number }).partyLevel = 3;
		const replacement = await validatedCharacter("u2", campaign.id);
		const row = data.character?.find((r) => r.id === replacement.id) as {
			level: number;
			locked: boolean;
		};
		expect(row.level).toBe(3);
		expect(row.locked).toBe(true);
	});
});

describe("World Authorship", () => {
	test("Authors are flat-equal and the last Author cannot be removed", async () => {
		const { host, world } = await setup(["u2"]);
		await host.world.addAuthor({ worldId: world.id, email: "u2@x.io" });
		const u2 = caller("u2");
		expect(
			(await u2.world.authors({ worldId: world.id }))
				.map((a) => a.userId)
				.sort(),
		).toEqual(["u1", "u2"]);

		await u2.world.removeAuthor({ worldId: world.id, userId: "u1" });
		const err = await u2.world
			.removeAuthor({ worldId: world.id, userId: "u2" })
			.catch((e) => e);
		expect(err.code).toBe("PRECONDITION_FAILED");
		expect((await host.world.list().catch((e) => e)).length ?? 0).toBe(0);
	});

	test("Campaign Lore access follows Authorship dynamically", async () => {
		const { host, world, campaign } = await setup(["u2"]);
		await host.world.addAuthor({ worldId: world.id, email: "u2@x.io" });
		const u2 = caller("u2");
		expect((await u2.campaign.lore({ campaignId: campaign.id })).length).toBe(
			1,
		);
		await host.world.removeAuthor({ worldId: world.id, userId: "u2" });
		expect(
			(await u2.campaign.lore({ campaignId: campaign.id }).catch((e) => e))
				.code,
		).toBe("NOT_FOUND");
	});
});
