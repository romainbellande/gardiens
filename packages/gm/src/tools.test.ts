import { describe, expect, test } from "bun:test";
import { READY_MADE } from "@gardiens/rules";

import { denylistScanner, scanDenylist } from "./denylist";
import { gameTools } from "./game-tools";
import { characterState, emptyState, type GameState } from "./state";
import { type ToolContext, ToolRunner } from "./tools";

const state = (): GameState => ({
	...emptyState(),
	characters: [
		characterState({
			id: "brann",
			name: "Brann",
			build: READY_MADE[0]?.build as never,
		}),
		characterState({
			id: "lorien",
			name: "Lorien",
			build: READY_MADE[3]?.build as never,
		}),
	],
});

const runner = (s = state(), rng = () => 0.5) => {
	const ctx = {
		state: s,
		rng,
		scan: () => [],
		rolls: [],
		touched: new Set(),
		activeIds: new Set(["brann", "lorien"]),
	} as unknown as ToolContext;
	const r = new ToolRunner(gameTools, ctx, { maxCalls: 50 });
	return {
		ctx,
		call: async (name: string, args: unknown) =>
			JSON.parse(
				await r.execute("resolve", {
					id: "x",
					name,
					arguments: JSON.stringify(args),
				}),
			) as {
				ok: boolean;
				result?: Record<string, unknown>;
				error?: string;
			},
	};
};

describe("SRD denylist", () => {
	test("matches whole words, ignoring case, accents and plurals", () => {
		expect(
			scanDenylist("Un BEHOLDER et deux Tyrannœils").map((h) => h.term),
		).toEqual(["beholder", "tyrannoeil"]);
		expect(scanDenylist("Un gobelin dans la brume")).toEqual([]);
		expect(scanDenylist("Les Mind   Flayers arrivent")).toHaveLength(1);
	});
	test("accepts a custom list", () => {
		expect(denylistScanner(["zorb"])("un zorb")).toHaveLength(1);
	});
});

describe("game tools", () => {
	test("dice come from the server: a check ignores any value the model supplies", async () => {
		const { call } = runner();
		const r = await call("request_check", {
			characterId: "brann",
			skill: "athletics",
			dc: 10,
			natural: 20,
			roll: 20,
		});
		expect(r.ok).toBe(true);
		expect(r.result?.natural).toBe(11);
	});

	test("advantage rolls two dice and keeps the better", async () => {
		let i = 0;
		const rolls = [0.0, 0.99];
		const { call, ctx } = runner(state(), () => rolls[i++ % 2] as number);
		const r = await call("request_check", {
			characterId: "brann",
			skill: "athletics",
			dc: 10,
			mode: "advantage",
		});
		expect(r.result?.natural).toBe(20);
		expect(ctx.rolls[0]?.rolls).toEqual([1, 20]);
	});

	test("unknown ids, bad enums and out-of-range numbers are rejected without effect", async () => {
		const s = state();
		const { call } = runner(s);
		expect(
			(
				await call("request_save", {
					targetId: "brann",
					ability: "luck",
					dc: 10,
				})
			).ok,
		).toBe(false);
		expect(
			(
				await call("roll_effect", {
					targetId: "brann",
					effect: "damage",
					count: 1,
					sides: 7,
				})
			).ok,
		).toBe(false);
		expect(
			(
				await call("roll_effect", {
					targetId: "brann",
					effect: "damage",
					count: 99,
					sides: 6,
				})
			).ok,
		).toBe(false);
		expect(
			(await call("spawn_creature", { statBlock: "beholder" })).error,
		).toContain("not an SRD stat block");
		expect(
			(
				await call("grant_item", {
					characterId: "brann",
					itemId: "vorpal-sword",
				})
			).ok,
		).toBe(false);
		expect(
			(await call("set_range_band", { a: "brann", b: "brann", band: "near" }))
				.ok,
		).toBe(false);
		expect(
			(await call("set_range_band", { a: "brann", b: "lorien", band: "30ft" }))
				.ok,
		).toBe(false);
		expect(s.characters[0]?.hp).toBe(s.characters[0]?.maxHp);
	});

	test("damage drops a Character to 0 hp and unconscious; healing brings them back", async () => {
		const s = state();
		const { call } = runner(s);
		await call("roll_effect", {
			targetId: "lorien",
			effect: "damage",
			count: 10,
			sides: 12,
		});
		expect(s.characters[1]?.hp).toBe(0);
		expect(s.characters[1]?.conditions).toContain("unconscious");
		await call("roll_effect", {
			targetId: "lorien",
			effect: "healing",
			count: 1,
			sides: 4,
		});
		expect(s.characters[1]?.hp).toBeGreaterThan(0);
		expect(s.characters[1]?.conditions).not.toContain("unconscious");
	});

	test("a creature's attack uses its SRD stat block", async () => {
		const s = state();
		const { call } = runner(s, () => 0.99);
		await call("spawn_creature", { statBlock: "wolf" });
		const r = await call("request_attack", {
			attackerId: "wolf-1",
			targetId: "brann",
		});
		expect(r.result?.hit).toBe(true);
		expect(s.characters[0]?.hp).toBeLessThan(s.characters[0]?.maxHp ?? 0);
		expect(
			(
				await call("request_attack", {
					attackerId: "wolf-1",
					targetId: "brann",
					attack: "tail-slap",
				})
			).ok,
		).toBe(false);
	});

	test("milestones stop at level 5; long rest restores hp; no rest in combat", async () => {
		const s = state();
		const { call } = runner(s);
		for (let i = 0; i < 4; i++)
			expect((await call("grant_milestone", {})).ok).toBe(true);
		expect(s.partyLevel).toBe(5);
		expect((await call("grant_milestone", {})).ok).toBe(false);
		await call("roll_effect", {
			targetId: "brann",
			effect: "damage",
			count: 2,
			sides: 6,
		});
		await call("start_combat", {});
		expect((await call("rest", { kind: "long" })).ok).toBe(false);
		await call("end_combat", {});
		await call("rest", { kind: "long" });
		expect(s.characters[0]?.hp).toBe(s.characters[0]?.maxHp);
	});
});
