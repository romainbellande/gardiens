import { beforeEach, describe, expect, test } from "bun:test";

import { recommendedBuild } from "@gardiens/rules";

import type { Context } from "../context";
import { partyView } from "./character";
import { appRouter } from "./index";

type Row = Record<string, unknown> & { id: string; playerId: string };

/** In-memory stand-in for the character table. */
function fakeDb(rows: Row[]) {
	let current: Row | undefined;
	return {
		insert: () => ({
			values: (v: Row) => ({
				returning: async () => {
					const row = {
						validated: false,
						locked: false,
						secret: null,
						...v,
					} as Row;
					rows.push(row);
					return [row];
				},
			}),
		}),
		update: () => ({
			set: (values: Record<string, unknown>) => ({
				where: () => ({
					returning: async () => [Object.assign(current as Row, values)],
				}),
			}),
		}),
		query: {
			character: {
				findFirst: async ({ where }: { where: Partial<Row> }) => {
					current = rows.find(
						(r) => r.id === where.id && r.playerId === where.playerId,
					);
					return current;
				},
				findMany: async ({ where }: { where: Partial<Row> }) =>
					rows.filter(
						(r) =>
							r.campaignId === where.campaignId &&
							r.playerId === where.playerId,
					),
			},
		},
	} as unknown as Context["db"];
}

let rows: Row[];
const caller = (userId: string) =>
	appRouter.createCaller({
		db: fakeDb(rows),
		lore: {},
		session: { user: { id: userId, name: userId, email: `${userId}@x.io` } },
	} as unknown as Context);

const profile = {
	name: "Ysmé",
	pronoun: "elle" as const,
	appearance: "Grande",
	personality: "Têtue",
	origins: "Un port du nord",
	motive: "Retrouver son frère",
	secret: "Elle a trahi sa guilde",
	gmMayAddTies: true,
};

beforeEach(() => {
	rows = [];
});

describe("character router", () => {
	test("adopts a ready-made Character in one step", async () => {
		const a = caller("u1");
		expect(await a.character.readyMade()).toHaveLength(4);
		const c = await a.character.adoptReadyMade({
			campaignId: "c1",
			readyMadeId: "ready-fighter",
			name: "Gro",
		});
		expect(c.profile.name).toBe("Gro");
		expect(c.sheet.hp).toBeGreaterThan(0);
		expect(c.missing).toContain("origins");
	});

	test("rejects invalid builds: point buy budget and multiclass", async () => {
		const build = recommendedBuild("wizard", "sage", "elf");
		const a = caller("u1");
		await expect(
			a.character.create({
				campaignId: "c1",
				profile,
				build: {
					...build,
					method: "point-buy",
					scores: { str: 15, dex: 15, con: 15, int: 15, wis: 15, cha: 15 },
				},
			}),
		).rejects.toThrow(/budget/);
		await expect(
			a.character.create({
				campaignId: "c1",
				profile,
				build: { ...build, classIds: ["wizard", "cleric"] },
			}),
		).rejects.toThrow(/Multiclassing/);
		expect(rows).toHaveLength(0);
	});

	test("validation requires a complete Character", async () => {
		const a = caller("u1");
		const draft = await a.character.adoptReadyMade({
			campaignId: "c1",
			readyMadeId: "ready-wizard",
			name: "Lo",
		});
		await expect(a.character.validate({ id: draft.id })).rejects.toThrow(
			/incomplete/,
		);
		Object.assign(rows[0] as Row, profile);
		const ok = await a.character.validate({ id: draft.id });
		expect(ok.missing).toEqual([]);
	});

	test("the secret and the Character are not readable by other Players", async () => {
		const a = caller("u1");
		const c = await a.character.create({
			campaignId: "c1",
			profile,
			build: recommendedBuild("rogue", "criminal", "halfling"),
		});
		expect((await a.character.get({ id: c.id })).profile.secret).toBe(
			"Elle a trahi sa guilde",
		);
		const b = caller("u2");
		await expect(b.character.get({ id: c.id })).rejects.toThrow(/not found/);
		expect(await b.character.list({ campaignId: "c1" })).toEqual([]);
	});

	test("after Campaign start only reactions and prepared spells change", async () => {
		const a = caller("u1");
		const c = await a.character.adoptReadyMade({
			campaignId: "c1",
			readyMadeId: "ready-wizard",
			name: "Lo",
		});
		(rows[0] as Row).locked = true;
		const build = {
			...c.build,
			scores: { str: 8, dex: 8, con: 8, int: 15, wis: 15, cha: 15 },
			prepared: ["burning-hands"],
			reactions: ["shield"],
		};
		const out = await a.character.update({
			id: c.id,
			build,
			profile: c.profile,
		});
		expect(out.build.prepared).toEqual(["burning-hands"]);
		expect(out.build.reactions).toEqual(["shield"]);
		expect(out.build.scores).toEqual(c.build.scores);
		expect(out.profile.name).toBe("Lo");
		await expect(
			a.character.update({
				id: c.id,
				build,
				profile: { ...c.profile, name: "Renamed" },
			}),
		).rejects.toThrow(/profile cannot change/);
		await expect(a.character.validate({ id: c.id })).rejects.toThrow(/locked/);
		await expect(
			a.character.update({
				id: c.id,
				build: { ...build, prepared: ["bless"] },
				profile: c.profile,
			}),
		).rejects.toThrow(/not available/);
	});

	test("the Party view strips the secret", async () => {
		const a = caller("u1");
		await a.character.create({
			campaignId: "c1",
			profile,
			build: recommendedBuild("rogue", "criminal", "halfling"),
		});
		const view = partyView(rows[0] as never);
		expect(JSON.stringify(view)).not.toContain("trahi");
		expect(view.profile).not.toHaveProperty("secret");
	});
});
