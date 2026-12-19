import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LoreSessions, LoreStore } from "@gardiens/lore";

import type { Context } from "../context";
import { fakeDb } from "../test-db";
import { appRouter } from "./index";

type Data = Record<string, Record<string, unknown>[]>;

const PATH = "npcs/aldric.md";
const fm = { title: "Aldric", summary: "Forgeron" };
const text = (...l: string[]) => `${l.join("\n\n")}\n`;

let root: string;
let data: Data;
let lore: LoreStore;
let sessions: LoreSessions;
let campaignLore: LoreStore;
let campaignSessions: LoreSessions;

const caller = (userId: string) =>
	appRouter.createCaller({
		db: fakeDb(data),
		lore,
		sessions,
		campaignLore,
		campaignSessions,
		session: {
			user: { id: userId, name: `User ${userId}`, email: `${userId}@x.io` },
		},
	} as unknown as Context);

const gm = { name: "GM", email: "gm@x.io" };
const bodyOf = async (id: string) => (await lore.readEntry(id, PATH)).body;
const swap = async (id: string, from: string, to: string) =>
	lore.writeEntry(
		id,
		PATH,
		{ frontmatter: fm, body: (await bodyOf(id)).replace(from, to) },
		gm,
	);

/** u1 is Author of a World that holds one NPC and Hosts a Campaign started from it. */
async function setup() {
	data = {
		user: ["u1", "u2"].map((id) => ({
			id,
			name: `User ${id}`,
			email: `${id}@x.io`,
		})),
	};
	const api = caller("u1");
	const world = await api.world.create({ name: "Eldoria" });
	await lore.writeEntry(
		world.id,
		PATH,
		{ frontmatter: fm, body: text("un", "deux", "trois", "quatre", "cinq") },
		gm,
	);
	const created = await api.campaign.create({
		worldId: world.id,
		name: "Les Gardiens",
	});
	return { api, world, campaign: created };
}

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "api-promotion-"));
	data = {};
	lore = new LoreStore(root);
	sessions = new LoreSessions(lore);
	campaignLore = new LoreStore(root, { scope: "campaign" });
	campaignSessions = new LoreSessions(campaignLore);
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("Inheritance", () => {
	test("brings World changes in, and flags a conflict while keeping the Campaign's text", async () => {
		const { api, world, campaign } = await setup();
		await swap(world.id, "deux", "DEUX");
		await swap(world.id, "trois", "WORLD");
		await swap(campaign.id, "trois", "CAMPAIGN");
		const result = await api.promotion.inherit({ campaignId: campaign.id });
		expect(result.merged).toEqual([PATH]);
		expect(result.conflicts).toBe(1);
		const text = await bodyOf(campaign.id);
		expect(text).toContain("DEUX");
		expect(text).toContain("CAMPAIGN");
		expect(text).not.toContain("WORLD");

		const waiting = await api.promotion.waiting({ campaignId: campaign.id });
		expect(waiting.count).toBe(1);
		expect(waiting.byPath).toEqual({ [PATH]: 1 });
		expect(waiting.items[0]?.world.join("")).toContain("WORLD");
	});

	test("only Authors of the World act on its Campaigns", async () => {
		const { campaign } = await setup();
		const err = await caller("u2")
			.promotion.waiting({ campaignId: campaign.id })
			.catch((e) => e);
		expect(err.code).toBe("NOT_FOUND");
	});

	test("an ended Campaign no longer inherits", async () => {
		const { api, campaign } = await setup();
		await api.campaign.end({ campaignId: campaign.id });
		const err = await api.promotion
			.inherit({ campaignId: campaign.id })
			.catch((e) => e);
		expect(err.code).toBe("PRECONDITION_FAILED");
	});

	test("'keep' settles the item; 'take' replaces the chunk and opens the editor under lock", async () => {
		const { api, world, campaign } = await setup();
		await swap(world.id, "trois", "WORLD");
		await swap(campaign.id, "trois", "CAMPAIGN");
		await swap(world.id, "cinq", "WORLD5");
		await swap(campaign.id, "cinq", "CAMPAIGN5");
		await api.promotion.inherit({ campaignId: campaign.id });
		const { items } = await api.promotion.waiting({ campaignId: campaign.id });
		expect(items).toHaveLength(2);
		const [first, second] = items;

		await api.promotion.resolveConflict({
			campaignId: campaign.id,
			conflictId: first?.id as string,
			action: "keep",
		});
		const taken = await api.promotion.resolveConflict({
			campaignId: campaign.id,
			conflictId: second?.id as string,
			action: "take",
			sessionId: "tab1",
		});
		expect(taken.session?.entry.path).toBe(PATH);
		expect(sessions.locks(campaign.id).map((l) => l.path)).toEqual([PATH]);
		expect(
			(await api.promotion.waiting({ campaignId: campaign.id })).count,
		).toBe(0);
		const takenText = second?.world.find((l) => l.startsWith("WORLD"));
		expect(await bodyOf(campaign.id)).toContain(takenText as string);
	});
});

describe("Promotion review", () => {
	test("lists chunks; promoting a clean one commits it to the World", async () => {
		const { api, world, campaign } = await setup();
		await swap(campaign.id, "deux", "DEUX");
		const chunks = await api.promotion.chunks({ campaignId: campaign.id });
		expect(chunks).toHaveLength(1);
		expect(chunks[0]?.conflict).toBeNull();
		await api.promotion.promote({
			campaignId: campaign.id,
			chunkId: chunks[0]?.id as string,
		});
		expect(await bodyOf(world.id)).toContain("DEUX");
		expect(await api.promotion.chunks({ campaignId: campaign.id })).toEqual([]);
	});

	test("a conflict needs 'resolve'; the result is written back into the Campaign", async () => {
		const { api, world, campaign } = await setup();
		await swap(world.id, "trois", "WORLD");
		await swap(campaign.id, "trois", "CAMPAIGN");
		const [chunk] = await api.promotion.chunks({ campaignId: campaign.id });
		expect(chunk?.conflict?.reason).toBe("world-changed");
		const refused = await api.promotion
			.promote({ campaignId: campaign.id, chunkId: chunk?.id as string })
			.catch((e) => e);
		expect(refused.code).toBe("BAD_REQUEST");
		expect(await bodyOf(world.id)).toContain("WORLD");

		await api.promotion.resolve({
			campaignId: campaign.id,
			chunkId: chunk?.id as string,
			choice: { type: "custom", text: "MIX" },
		});
		expect(await bodyOf(world.id)).toContain("MIX");
		expect(await bodyOf(campaign.id)).toContain("MIX");
		// nothing to flag at the next Inheritance
		expect(
			(await api.promotion.inherit({ campaignId: campaign.id })).conflicts,
		).toBe(0);
	});

	test("kept Campaign text shows as a conflict, never clean", async () => {
		const { api, world, campaign } = await setup();
		await swap(world.id, "trois", "WORLD");
		await swap(campaign.id, "trois", "CAMPAIGN");
		await api.promotion.inherit({ campaignId: campaign.id });
		const [item] = (await api.promotion.waiting({ campaignId: campaign.id }))
			.items;
		await api.promotion.resolveConflict({
			campaignId: campaign.id,
			conflictId: item?.id as string,
			action: "keep",
		});
		const [chunk] = await api.promotion.chunks({ campaignId: campaign.id });
		expect(chunk?.conflict?.reason).toBe("kept-text");
		expect(chunk?.conflict?.world.join("")).toContain("WORLD");
	});

	test("'Not for the World' dismisses exactly that change", async () => {
		const { api, campaign } = await setup();
		await swap(campaign.id, "deux", "DEUX");
		const [chunk] = await api.promotion.chunks({ campaignId: campaign.id });
		await api.promotion.dismiss({
			campaignId: campaign.id,
			chunkId: chunk?.id as string,
		});
		expect(await api.promotion.chunks({ campaignId: campaign.id })).toEqual([]);
		await swap(campaign.id, "DEUX", "DEUX!"); // the text changes: offered again
		expect(
			await api.promotion.chunks({ campaignId: campaign.id }),
		).toHaveLength(1);
	});

	test("an ended Campaign can still be promoted from; Journal Entries never are", async () => {
		const { api, world, campaign } = await setup();
		await swap(campaign.id, "deux", "DEUX");
		await lore.writeEntry(
			campaign.id,
			"journal/npcs/note.md",
			{ frontmatter: { title: "Note", summary: "" }, body: "Rumeur\n" },
			gm,
		);
		await api.campaign.end({ campaignId: campaign.id });
		const chunks = await api.promotion.chunks({ campaignId: campaign.id });
		expect(chunks.map((c) => c.path)).toEqual([PATH]);
		await api.promotion.promote({
			campaignId: campaign.id,
			chunkId: chunks[0]?.id as string,
		});
		expect(await bodyOf(world.id)).toContain("DEUX");
	});

	test("an ended Campaign keeps its text: only the Campaign's text settles a conflict", async () => {
		const { api, world, campaign } = await setup();
		await swap(world.id, "trois", "WORLD");
		await swap(campaign.id, "trois", "CAMPAIGN");
		await api.campaign.end({ campaignId: campaign.id });
		const [chunk] = await api.promotion.chunks({ campaignId: campaign.id });
		const base = { campaignId: campaign.id, chunkId: chunk?.id as string };
		for (const choice of [
			{ type: "world" as const },
			{ type: "custom" as const, text: "MIX" },
		]) {
			const refused = await api.promotion
				.resolve({ ...base, choice })
				.catch((e) => e);
			expect(refused.code).toBe("PRECONDITION_FAILED");
		}
		expect(await bodyOf(campaign.id)).toContain("CAMPAIGN");
		expect(campaignSessions.locks(campaign.id)).toEqual([]);
		await api.promotion.resolve({ ...base, choice: { type: "campaign" } });
		expect(await bodyOf(world.id)).toContain("CAMPAIGN");
	});

	test("'Take the World's text' writes it back and opens the Campaign Entry in the editor's lock", async () => {
		const { api, world, campaign } = await setup();
		await swap(world.id, "trois", "WORLD");
		await swap(campaign.id, "trois", "CAMPAIGN");
		const [chunk] = await api.promotion.chunks({ campaignId: campaign.id });
		const result = await api.promotion.resolve({
			campaignId: campaign.id,
			chunkId: chunk?.id as string,
			choice: { type: "world" },
			sessionId: "tab1",
		});
		expect(result.session?.entry.path).toBe(PATH);
		expect(await bodyOf(campaign.id)).toContain("WORLD");
		expect(await bodyOf(campaign.id)).not.toContain("CAMPAIGN");
		// The workspace editor of the Campaign sees the lock and keeps editing under it.
		expect(campaignSessions.locks(campaign.id).map((l) => l.path)).toEqual([
			PATH,
		]);
		await api.world.saveDraft({
			worldId: world.id,
			campaignId: campaign.id,
			path: PATH,
			content: result.session?.entry.content as string,
			sessionId: "tab1",
		});
	});

	test("refused while someone else edits the Campaign Entry; nothing changes", async () => {
		const { api, world, campaign } = await setup();
		await swap(world.id, "trois", "WORLD");
		await swap(campaign.id, "trois", "CAMPAIGN");
		await api.world.openEdit({
			worldId: world.id,
			campaignId: campaign.id,
			path: PATH,
			sessionId: "tab2",
		});
		const [chunk] = await api.promotion.chunks({ campaignId: campaign.id });
		const refused = await api.promotion
			.resolve({
				campaignId: campaign.id,
				chunkId: chunk?.id as string,
				choice: { type: "campaign" },
				sessionId: "tab1",
			})
			.catch((e) => e);
		expect(refused.code).toBe("CONFLICT");
		expect(refused.message).toBe("User u1 (another tab) is editing");
		// The structured holder the error formatter sends as `data.lock`.
		expect(refused.cause).toMatchObject({ holder: "User u1", ownTab: true });
		expect(await bodyOf(world.id)).toContain("WORLD");
	});

	test("other Campaigns keep their text and are flagged at their next Inheritance", async () => {
		const { api, world, campaign } = await setup();
		const other = await api.campaign.create({
			worldId: world.id,
			name: "Autre",
		});
		await swap(other.id, "trois", "OTHER");
		await swap(campaign.id, "trois", "CAMPAIGN");
		const [chunk] = await api.promotion.chunks({ campaignId: campaign.id });
		await api.promotion.promote({
			campaignId: campaign.id,
			chunkId: chunk?.id as string,
		});
		const result = await api.promotion.inherit({ campaignId: other.id });
		expect(result.conflicts).toBe(1);
		expect(await bodyOf(other.id)).toContain("OTHER");
	});
});
