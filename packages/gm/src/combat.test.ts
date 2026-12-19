import { describe, expect, test } from "bun:test";
import { READY_MADE } from "@gardiens/rules";

import { gameTools } from "./game-tools";
import { closeNarration } from "./narrate-tools";
import { partySnapshot } from "./prompt";
import { characterState, emptyState, type GameState } from "./state";
import { type ToolContext, ToolRunner } from "./tools";

/** rng value that makes a d20 land on `n`. */
const d20 = (n: number) => (n - 1) / 20 + 0.01;

const party = (): GameState => ({
	...emptyState(),
	characters: [
		characterState({
			id: "brann",
			name: "Brann",
			build: READY_MADE[0]?.build as never,
		}),
		characterState({
			id: "pip",
			name: "Pip",
			build: READY_MADE[1]?.build as never,
		}),
		characterState({
			id: "aelis",
			name: "Aelis",
			build: READY_MADE[2]?.build as never,
		}),
	],
});

type Reply = { ok: boolean; result?: Record<string, unknown>; error?: string };

/** A nested object of a tool result, such as an attack outcome. */
const field = (r: Reply, key: string) =>
	r.result?.[key] as Record<string, unknown> | undefined;

/** A tool runner whose dice follow `dice` (rng values), repeating the last one. */
function table(opts: { idle?: string[]; s?: GameState } = {}) {
	const s = opts.s ?? party();
	let dice: number[] = [0.5];
	let i = 0;
	const ctx = {
		state: s,
		rng: () => dice[Math.min(i++, dice.length - 1)] as number,
		scan: () => [],
		rolls: [],
		touched: new Set(),
		activeIds: new Set(s.characters.map((c) => c.id)),
		idleIds: new Set(opts.idle ?? []),
	} as unknown as ToolContext;
	const runner = new ToolRunner([...gameTools, closeNarration], ctx, {
		maxCalls: 200,
	});
	const run = async (
		phase: "resolve" | "narrate",
		name: string,
		args: unknown,
	) =>
		JSON.parse(
			await runner.execute(phase, {
				id: "x",
				name,
				arguments: JSON.stringify(args),
			}),
		) as Reply;
	return {
		s,
		ctx,
		/** Set the next dice (rng values); the last one repeats. */
		roll(...next: number[]) {
			dice = next;
			i = 0;
		},
		call: (name: string, args: unknown) => run("resolve", name, args),
		narrate: (name: string, args: unknown) => run("narrate", name, args),
	};
}

/** A fight against one goblin with a fixed turn order. */
async function fight(order: string[], opts: { idle?: string[] } = {}) {
	const t = table(opts);
	await t.call("spawn_creature", { statBlock: "goblin-warrior" });
	await t.call("start_combat", {});
	t.s.combat.order = order;
	t.s.combat.turn = 0;
	return t;
}

const goblin = (s: GameState) => s.creatures[0];
const pc = (s: GameState, id: string) => s.characters.find((c) => c.id === id);

describe("initiative", () => {
	test("start_combat orders creatures by their rolled initiative, highest first", async () => {
		const t = table();
		await t.call("spawn_creature", { statBlock: "goblin-warrior" });
		// brann, pip, aelis, goblin roll 3, 18, 9 and 14 on the d20.
		t.roll(d20(3), d20(18), d20(9), d20(14));
		const r = await t.call("start_combat", {});
		expect(r.ok).toBe(true);
		const initiative = r.result?.initiative as Record<string, number>;
		expect(t.s.combat.order).toEqual([
			"pip",
			"goblin-warrior-1",
			"aelis",
			"brann",
		]);
		const totals = (t.s.combat.order ?? []).map(
			(id) => initiative[id] as number,
		);
		expect([...totals].sort((a, b) => b - a)).toEqual(totals);
		expect(r.result?.current).toBe("pip");
	});

	test("combat needs two creatures that are up", async () => {
		const t = table({
			s: { ...emptyState(), characters: party().characters.slice(0, 1) },
		});
		expect((await t.call("start_combat", {})).ok).toBe(false);
	});
});

describe("turn cursor", () => {
	test("only the creature whose turn it is may act or move", async () => {
		const t = await fight(["brann", "goblin-warrior-1", "pip", "aelis"]);
		const before = structuredClone(t.s);
		expect((await t.call("take_turn", { creatureId: "pip" })).error).toContain(
			"It is brann's turn",
		);
		expect(
			(
				await t.call("set_range_band", {
					a: "goblin-warrior-1",
					b: "brann",
					band: "engaged",
				})
			).error,
		).toContain("it is brann's turn");
		expect(
			(
				await t.call("request_attack", {
					attackerId: "pip",
					targetId: "goblin-warrior-1",
				})
			).error,
		).toContain("take_turn");
		expect(
			(
				await t.call("cast_spell", {
					casterId: "aelis",
					spellId: "sacred-flame",
					targetIds: ["goblin-warrior-1"],
				})
			).error,
		).toContain("take_turn");
		expect(t.s).toEqual(before);
	});

	test("a refused call rolls nothing and changes nothing", async () => {
		const t = await fight(["brann", "goblin-warrior-1", "pip", "aelis"]);
		const before = structuredClone(t.s);
		// near by default: a longsword cannot reach
		const r = await t.call("take_turn", {
			creatureId: "brann",
			targetId: "goblin-warrior-1",
		});
		expect(r.ok).toBe(false);
		expect(t.s).toEqual(before);
		expect(t.ctx.rolls).toEqual([]);
	});
});

describe("Range Bands", () => {
	test("a melee attack needs its target engaged", async () => {
		const t = await fight(["brann", "goblin-warrior-1", "pip", "aelis"]);
		const near = await t.call("take_turn", {
			creatureId: "brann",
			targetId: "goblin-warrior-1",
		});
		expect(near.error).toContain("out of reach of a melee attack");
		await t.call("set_range_band", {
			a: "brann",
			b: "goblin-warrior-1",
			band: "engaged",
		});
		const engaged = await t.call("take_turn", {
			creatureId: "brann",
			targetId: "goblin-warrior-1",
		});
		expect(engaged.ok).toBe(true);
		expect(engaged.result?.action).toBe("attack");
	});

	test("a ranged attack reaches near and far, with disadvantage when engaged", async () => {
		const t = await fight(["pip", "goblin-warrior-1", "brann", "aelis"]);
		await t.call("set_range_band", {
			a: "pip",
			b: "goblin-warrior-1",
			band: "far",
		});
		const far = await t.call("take_turn", {
			creatureId: "pip",
			targetId: "goblin-warrior-1",
			attack: "shortbow",
		});
		expect(far.ok).toBe(true);
		expect(field(far, "outcome")?.mode).toBe("normal");
		// the goblin closes in and shoots point blank
		await t.call("set_range_band", {
			a: "goblin-warrior-1",
			b: "pip",
			band: "engaged",
		});
		const close = await t.call("take_turn", {
			creatureId: "goblin-warrior-1",
			targetId: "pip",
			attack: "shortbow",
		});
		expect(close.ok).toBe(true);
		expect(field(close, "outcome")?.mode).toBe("disadvantage");
	});

	test("a touch spell needs its target engaged; a ranged one does not", async () => {
		const t = await fight(["aelis", "goblin-warrior-1", "brann", "pip"]);
		const touch = await t.call("take_turn", {
			creatureId: "aelis",
			action: "cast",
			spellId: "cure-wounds",
			targetId: "brann",
		});
		expect(touch.error).toContain("reaches only an engaged target");
		const flame = await t.call("take_turn", {
			creatureId: "aelis",
			action: "cast",
			spellId: "sacred-flame",
			targetId: "goblin-warrior-1",
		});
		expect(flame.ok).toBe(true);
		expect(t.ctx.rolls[0]?.dc).toBe(8 + 2 + 3);
	});
});

describe("automatic reactions", () => {
	test("leaving an engaged enemy provokes one opportunity attack per round", async () => {
		const t = await fight(["goblin-warrior-1", "brann", "pip", "aelis"]);
		await t.call("set_range_band", {
			a: "goblin-warrior-1",
			b: "brann",
			band: "engaged",
		});
		await t.call("set_range_band", {
			a: "goblin-warrior-1",
			b: "pip",
			band: "engaged",
		});
		await t.call("take_turn", {
			creatureId: "goblin-warrior-1",
			action: "dodge",
		});
		// brann steps away from the goblin: the goblin strikes without any GM call
		t.roll(0.99);
		const r = await t.call("set_range_band", {
			a: "brann",
			b: "goblin-warrior-1",
			band: "near",
		});
		expect(r.ok).toBe(true);
		const oa = field(r, "opportunity");
		expect(oa?.attacker).toBe("goblin-warrior-1");
		expect(oa?.hit).toBe(true);
		expect(t.ctx.rolls.at(-1)?.tool).toBe("opportunity_attack");
		expect(t.s.combat.reacted).toContain("goblin-warrior-1");
		await t.call("take_turn", { creatureId: "brann", action: "dodge" });
		// its reaction is spent: pip slips away freely
		const free = await t.call("set_range_band", {
			a: "pip",
			b: "goblin-warrior-1",
			band: "far",
		});
		expect(free.result?.opportunity).toBeUndefined();
	});

	test("Disengage prevents the opportunity attack", async () => {
		const t = await fight(["brann", "goblin-warrior-1", "pip", "aelis"]);
		await t.call("set_range_band", {
			a: "brann",
			b: "goblin-warrior-1",
			band: "engaged",
		});
		await t.call("take_turn", { creatureId: "brann", action: "disengage" });
		// the cursor moved on; give brann his turn back to move away
		t.s.combat.turn = 0;
		const r = await t.call("set_range_band", {
			a: "brann",
			b: "goblin-warrior-1",
			band: "far",
		});
		expect(r.result?.opportunity).toBeUndefined();
	});
});

describe("Dodge", () => {
	test("a Character on the Default Action Dodges, and attacks against them have disadvantage", async () => {
		const t = await fight(["brann", "goblin-warrior-1", "pip", "aelis"], {
			idle: ["brann"],
		});
		const attack = await t.call("take_turn", {
			creatureId: "brann",
			action: "attack",
			targetId: "goblin-warrior-1",
		});
		expect(attack.error).toContain("Default Action");
		const idle = await t.call("take_turn", { creatureId: "brann" });
		expect(idle.result?.action).toBe("dodge");
		expect(t.s.combat.dodging).toContain("brann");
		await t.call("set_range_band", {
			a: "goblin-warrior-1",
			b: "brann",
			band: "engaged",
		});
		const r = await t.call("take_turn", {
			creatureId: "goblin-warrior-1",
			targetId: "brann",
		});
		expect(field(r, "outcome")?.mode).toBe("disadvantage");
	});

	test("a turn with no action Dodges, until the creature's next turn", async () => {
		const t = await fight(["goblin-warrior-1", "brann", "pip", "aelis"]);
		const r = await t.call("take_turn", { creatureId: "goblin-warrior-1" });
		expect(r.result?.action).toBe("dodge");
		expect(t.s.combat.dodging).toEqual(["goblin-warrior-1"]);
		for (const who of ["brann", "pip", "aelis"])
			await t.call("take_turn", { creatureId: who });
		await t.call("take_turn", {
			creatureId: "goblin-warrior-1",
			action: "disengage",
		});
		expect(t.s.combat.dodging).not.toContain("goblin-warrior-1");
	});
});

describe("death", () => {
	const drop = async (
		t: ReturnType<typeof table>,
		id: string,
		amount: number,
	) =>
		t.call("roll_effect", {
			targetId: id,
			effect: "damage",
			count: 1,
			sides: 4,
			bonus: amount - 3,
		});

	test("a creature at 0 hit points dies and loses its turns", async () => {
		const t = await fight(["brann", "goblin-warrior-1", "pip", "aelis"]);
		t.roll(0.5);
		await drop(t, "goblin-warrior-1", 20);
		expect(goblin(t.s)?.hp).toBe(0);
		await t.call("take_turn", { creatureId: "brann" });
		expect(t.s.combat.order?.[t.s.combat.turn ?? 0]).toBe("pip");
		expect(
			(
				await t.call("take_turn", {
					creatureId: "pip",
					targetId: "goblin-warrior-1",
					attack: "shortbow",
				})
			).error,
		).toContain("is dead");
	});

	test("a dying Character rolls death saves on their turn; three failures kill for good", async () => {
		const t = await fight(["brann", "goblin-warrior-1", "pip", "aelis"]);
		t.roll(0.5);
		await drop(t, "brann", pc(t.s, "brann")?.hp ?? 0);
		const brann = pc(t.s, "brann");
		expect(brann?.hp).toBe(0);
		expect(brann?.conditions).toContain("unconscious");
		expect(brann?.deathSaves).toEqual({ successes: 0, failures: 0 });
		// the dying Character cannot act, only roll
		expect(
			(await t.call("take_turn", { creatureId: "brann", action: "dodge" })).ok,
		).toBe(false);
		t.roll(d20(5));
		const save = await t.call("take_turn", { creatureId: "brann" });
		expect(save.result?.action).toBe("death_save");
		expect(save.result?.outcome).toBe("failure");
		expect(t.ctx.rolls.at(-1)?.tool).toBe("death_save");
		// the goblin strikes the unconscious Character: engaged, an automatic critical, two failures
		await t.call("set_range_band", {
			a: "goblin-warrior-1",
			b: "brann",
			band: "engaged",
		});
		t.roll(0.99);
		const hit = await t.call("take_turn", {
			creatureId: "goblin-warrior-1",
			targetId: "brann",
		});
		expect(field(hit, "outcome")?.targetDown).toBe("dead");
		expect(pc(t.s, "brann")?.dead).toBe(true);
		// real death: no healing, no Choices, no more turns
		expect(
			(
				await t.call("roll_effect", {
					targetId: "brann",
					effect: "healing",
					count: 1,
					sides: 4,
				})
			).error,
		).toContain("is dead");
		await t.call("take_turn", { creatureId: "pip" });
		await t.call("take_turn", { creatureId: "aelis" });
		expect(t.s.combat.order?.[t.s.combat.turn ?? 0]).toBe("goblin-warrior-1");
		expect(partySnapshot(t.s)).toContain(
			"brann (Brann) niveau 1, PV 0/12 MORT",
		);
		const close = await t.narrate("close_narration", {
			choices: [
				{ characterId: "brann", choices: ["Je me relève.", "Je hurle."] },
			],
		});
		expect(close.error).toContain("is dead");
	});

	test("a natural 20 brings the Character back with 1 hit point; three successes stabilize", async () => {
		const t = await fight(["brann", "pip", "goblin-warrior-1", "aelis"]);
		t.roll(0.5);
		await drop(t, "brann", pc(t.s, "brann")?.hp ?? 0);
		await drop(t, "pip", pc(t.s, "pip")?.hp ?? 0);
		t.roll(d20(20));
		expect(
			(await t.call("take_turn", { creatureId: "brann" })).result?.outcome,
		).toBe("up");
		expect(pc(t.s, "brann")?.hp).toBe(1);
		expect(pc(t.s, "brann")?.conditions).not.toContain("unconscious");
		t.roll(d20(12));
		for (let round = 0; round < 3; round++) {
			await t.call("take_turn", { creatureId: "pip" });
			await t.call("take_turn", { creatureId: "goblin-warrior-1" });
			await t.call("take_turn", { creatureId: "aelis" });
			if (round < 2) await t.call("take_turn", { creatureId: "brann" });
		}
		expect(pc(t.s, "pip")?.stable).toBe(true);
		expect(pc(t.s, "pip")?.hp).toBe(0);
		// stable Characters no longer take turns
		expect(t.s.combat.order?.[t.s.combat.turn ?? 0]).toBe("brann");
	});

	test("damage that leaves as much as the hit point maximum kills outright", async () => {
		const t = table();
		t.roll(0.5);
		// 10d12 at 7 each: 70 damage against 12 hit points
		await t.call("roll_effect", {
			targetId: "brann",
			effect: "damage",
			count: 10,
			sides: 12,
		});
		expect(pc(t.s, "brann")?.dead).toBe(true);
	});

	test("ending combat settles every dying Character", async () => {
		const t = await fight(["brann", "goblin-warrior-1", "pip", "aelis"]);
		t.roll(0.5);
		await drop(t, "pip", pc(t.s, "pip")?.hp ?? 0);
		t.roll(d20(15));
		const r = await t.call("end_combat", {});
		expect(r.result?.deathSaves).toEqual({ pip: "stable" });
		expect(t.ctx.rolls.filter((x) => x.tool === "death_save")).toHaveLength(3);
	});

	test("spare-the-dying stabilizes; healing a dying Character brings them up", async () => {
		const t = table();
		t.roll(0.5);
		await drop(t, "brann", pc(t.s, "brann")?.hp ?? 0);
		await drop(t, "pip", pc(t.s, "pip")?.hp ?? 0);
		pc(t.s, "aelis")?.spells?.push("spare-the-dying");
		const spare = await t.call("cast_spell", {
			casterId: "aelis",
			spellId: "spare-the-dying",
			targetIds: ["brann"],
		});
		expect(spare.ok).toBe(true);
		expect(pc(t.s, "brann")?.stable).toBe(true);
		const heal = await t.call("cast_spell", {
			casterId: "aelis",
			spellId: "healing-word",
			targetIds: ["pip"],
		});
		expect(heal.ok).toBe(true);
		expect(pc(t.s, "pip")?.hp).toBeGreaterThan(0);
		expect(pc(t.s, "pip")?.deathSaves).toBeUndefined();
		expect(pc(t.s, "aelis")?.slotsLeft).toEqual([1]);
	});
});

describe("spells", () => {
	test("a spell must be prepared and a slot must be left", async () => {
		const t = table();
		expect(
			(
				await t.call("cast_spell", {
					casterId: "aelis",
					spellId: "fireball",
					targetIds: ["brann"],
				})
			).error,
		).toContain("has not prepared");
		for (let i = 0; i < 2; i++)
			await t.call("cast_spell", {
				casterId: "aelis",
				spellId: "healing-word",
				targetIds: ["brann"],
			});
		expect(
			(
				await t.call("cast_spell", {
					casterId: "aelis",
					spellId: "cure-wounds",
					targetIds: ["brann"],
				})
			).error,
		).toContain("no level 1 spell slot left");
		// cantrips spend no slot; a long rest restores slots
		expect(
			(await t.call("cast_spell", { casterId: "aelis", spellId: "light" })).ok,
		).toBe(true);
		await t.call("rest", { kind: "long" });
		expect(pc(t.s, "aelis")?.slotsLeft).toEqual([2]);
	});
});
