import { describe, expect, test } from "bun:test";

import {
	ABILITIES,
	type AbilityScores,
	abilityModifier,
	armorClass,
	assertNoMulticlass,
	attackRoll,
	BACKGROUNDS,
	type CharacterStats,
	CLASS_FEATURES,
	CLASSES,
	cantripDice,
	classes,
	frenchLabel,
	fromPointBuy,
	fromStandardArray,
	halfDamage,
	ITEMS,
	MONSTERS,
	maxHitPoints,
	milestoneLevelUp,
	monsterAttack,
	monsterHp,
	monsterSave,
	monsters,
	pointBuyCost,
	proficiencyBonus,
	RANGE_BANDS,
	requiredTerms,
	rollD20,
	rollDamage,
	rollDice,
	rollDie,
	SPECIES,
	SPELLCASTING,
	SPELLS,
	savingThrow,
	skillCheck,
	skillModifier,
	spellcastingAt,
	spellDamage,
	spellHealing,
	spellSaveDc,
	spells,
	type WeaponProperty,
} from "./index";

const rigged = (sides: number, ...faces: number[]) => {
	let i = 0;
	return () => ((faces[i++ % faces.length] ?? 1) - 1 + 0.5) / sides;
};

const stats = (over: Partial<CharacterStats> = {}): CharacterStats => ({
	level: 3,
	abilities: { str: 16, dex: 14, con: 12, int: 10, wis: 8, cha: 10 },
	saveProficiencies: ["str", "con"],
	skillProficiencies: ["athletics"],
	...over,
});

describe("data subset", () => {
	test("counts match the MVP subset", () => {
		expect(SPECIES).toHaveLength(9);
		expect(BACKGROUNDS).toHaveLength(4);
		expect(CLASSES.map((c) => c.id)).toEqual([
			"fighter",
			"rogue",
			"cleric",
			"wizard",
		]);
		expect(SPELLS.length).toBeGreaterThanOrEqual(40);
	});
	test("ids are unique and queryable", () => {
		for (const list of [
			SPECIES,
			BACKGROUNDS,
			CLASSES,
			SPELLS,
			ITEMS,
			MONSTERS,
		]) {
			expect(new Set(list.map((e) => e.id)).size).toBe(list.length);
		}
		expect(spells.get("fireball")?.level).toBe(3);
		expect(classes.get("barbarian")).toBeUndefined();
	});
	test("no spell above level 3 (level 5 half-casters/full casters cap at 3)", () => {
		expect(Math.max(...SPELLS.map((s) => s.level))).toBe(3);
	});
	test("species speed stays plain data (feet)", () => {
		expect(SPECIES.find((e) => e.id === "goliath")?.speed).toBe(35);
	});
	test("entries carry no credit lines", () => {
		expect(JSON.stringify([SPECIES, SPELLS, ITEMS, MONSTERS])).not.toMatch(
			/Wizards of the Coast|CC-BY|attribution/i,
		);
	});
});

describe("ability scores", () => {
	test("modifier", () => {
		expect([8, 9, 10, 11, 15, 20].map(abilityModifier)).toEqual([
			-1, -1, 0, 0, 2, 5,
		]);
	});
	test("standard array accepts a permutation only", () => {
		const ok: AbilityScores = {
			str: 15,
			dex: 14,
			con: 13,
			int: 12,
			wis: 10,
			cha: 8,
		};
		expect(fromStandardArray(ok)).toEqual(ok);
		expect(() => fromStandardArray({ ...ok, cha: 15 })).toThrow();
	});
	test("point buy", () => {
		const ok: AbilityScores = {
			str: 15,
			dex: 15,
			con: 15,
			int: 8,
			wis: 8,
			cha: 8,
		};
		expect(pointBuyCost(ok)).toBe(27);
		expect(fromPointBuy(ok)).toEqual(ok);
		expect(() => fromPointBuy({ ...ok, int: 9 })).toThrow(/budget/);
		expect(() => fromPointBuy({ ...ok, str: 16 })).toThrow(/range/);
		expect(() => fromPointBuy({ ...ok, str: 7 })).toThrow(/range/);
	});
});

describe("progression", () => {
	test("proficiency bonus and milestones", () => {
		expect([1, 2, 3, 4, 5].map(proficiencyBonus)).toEqual([2, 2, 2, 2, 3]);
		expect(milestoneLevelUp(1)).toBe(2);
		expect(() => milestoneLevelUp(5)).toThrow();
		expect(() => proficiencyBonus(6)).toThrow();
	});
	test("no multiclassing", () => {
		expect(() => assertNoMulticlass(["fighter"])).not.toThrow();
		expect(() => assertNoMulticlass(["fighter", "rogue"])).toThrow();
	});
	test("Cleric and Wizard spellcasting tables, levels 1-5", () => {
		for (const id of ["cleric", "wizard"] as const) {
			expect([1, 2, 3, 4, 5].map((l) => spellcastingAt(id, l))).toEqual([
				{ cantrips: 3, prepared: 4, slots: [2] },
				{ cantrips: 3, prepared: 5, slots: [3] },
				{ cantrips: 3, prepared: 6, slots: [4, 2] },
				{ cantrips: 4, prepared: 7, slots: [4, 3] },
				{ cantrips: 4, prepared: 9, slots: [4, 3, 2] },
			]);
			expect(SPELLCASTING[id][5].slots).toHaveLength(3);
		}
		expect(() => spellcastingAt("wizard", 6)).toThrow();
	});
	test("class features are French labels for every level", () => {
		for (const id of ["cleric", "wizard"] as const) {
			for (const l of [1, 2, 3, 4, 5] as const) {
				expect(CLASS_FEATURES[id][l].length).toBeGreaterThan(0);
			}
		}
		expect(CLASS_FEATURES.cleric[1]).toContain("Ordre divin");
		expect(CLASS_FEATURES.wizard[5]).toEqual(["Mémorisation de sort"]);
	});
	test("hit points", () => {
		// fighter d10, Con 14 (+2): 12 at L1, +8 per level
		expect(maxHitPoints(10, 14, 1)).toBe(12);
		expect(maxHitPoints(10, 14, 5)).toBe(44);
	});
});

describe("dice are server-side", () => {
	test("rollDie stays in range", () => {
		for (let i = 0; i < 500; i++) {
			const r = rollDie(20);
			expect(r).toBeGreaterThanOrEqual(1);
			expect(r).toBeLessThanOrEqual(20);
		}
	});
	test("rollDice rejects a bad count like rollDie", () => {
		for (const count of [-1, Number.NaN, 1.5, Number.POSITIVE_INFINITY]) {
			expect(() => rollDice({ count, sides: 6 })).toThrow(/count/);
		}
		expect(() => rollDie(1)).toThrow();
		expect(rollDice({ count: 0, sides: 6, bonus: 2 })).toEqual({
			rolls: [],
			total: 2,
		});
	});
	test("advantage and disadvantage", () => {
		expect(rollD20("advantage", rigged(20, 4, 17)).natural).toBe(17);
		expect(rollD20("disadvantage", rigged(20, 4, 17)).natural).toBe(4);
		expect(rollD20("normal", rigged(20, 9)).rolls).toEqual([9]);
	});
	test("public roll functions take no die results", () => {
		// Arity guard: results come from rng/stats only.
		expect(savingThrow.length).toBeLessThanOrEqual(4);
		expect(attackRoll.length).toBeLessThanOrEqual(3);
	});
});

describe("checks", () => {
	test("saving throw uses proficiency only for proficient saves", () => {
		const c = stats(); // L3 pb +2
		const str = savingThrow(c, "str", 15, { rng: rigged(20, 10) });
		expect(str.modifier).toBe(5);
		expect(str.total).toBe(15);
		expect(str.success).toBe(true);
		const wis = savingThrow(c, "wis", 10, { rng: rigged(20, 10) });
		expect(wis.modifier).toBe(-1);
		expect(wis.success).toBe(false);
	});
	test("skill check with proficiency and expertise", () => {
		const c = stats({
			skillProficiencies: ["athletics", "stealth"],
			expertise: ["stealth"],
		});
		expect(skillModifier(c, "athletics")).toBe(5);
		expect(skillModifier(c, "stealth")).toBe(6); // +2 Dex, +4 expertise
		expect(skillModifier(c, "arcana")).toBe(0);
		expect(
			skillCheck(c, "athletics", 15, { rng: rigged(20, 10) }).success,
		).toBe(true);
	});
	test("attack: crit hits, fumble misses, otherwise vs AC", () => {
		expect(attackRoll(0, 30, { rng: rigged(20, 20) }).hit).toBe(true);
		expect(attackRoll(0, 30, { rng: rigged(20, 20) }).crit).toBe(true);
		expect(attackRoll(50, 5, { rng: rigged(20, 1) }).hit).toBe(false);
		expect(attackRoll(5, 15, { rng: rigged(20, 10) }).hit).toBe(true);
		expect(attackRoll(4, 15, { rng: rigged(20, 10) }).hit).toBe(false);
	});
	test("damage doubles dice, not bonus, on a crit", () => {
		expect(
			rollDamage({ count: 1, sides: 8, bonus: 3 }, false, rigged(8, 5)).total,
		).toBe(8);
		const crit = rollDamage(
			{ count: 1, sides: 8, bonus: 3 },
			true,
			rigged(8, 5),
		);
		expect(crit.rolls).toEqual([5, 5]);
		expect(crit.total).toBe(13);
	});
	test("spell save DC and armor class", () => {
		expect(
			spellSaveDc(
				stats({ abilities: { ...stats().abilities, int: 16 } }),
				"int",
			),
		).toBe(13);
		expect(armorClass(14)).toBe(12);
		expect(armorClass(18, { baseAc: 14, dexCap: 2 }, true)).toBe(18);
		expect(armorClass(8, { baseAc: 16, dexCap: 0 })).toBe(16);
		expect(armorClass(16, { baseAc: 11, dexCap: null })).toBe(14);
	});
});

describe("spell effects", () => {
	const get = (id: string) => {
		const s = spells.get(id);
		if (!s) throw new Error(id);
		return s;
	};
	test("cantrips scale at level 5", () => {
		expect(cantripDice(1, 4)).toBe(1);
		expect(cantripDice(1, 5)).toBe(2);
		expect(spellDamage(get("fire-bolt"), 5, 0, rigged(10, 3))?.rolls).toEqual([
			3, 3,
		]);
	});
	test("fireball upcasts by 1d6 per slot", () => {
		expect(
			spellDamage(get("fireball"), 5, 3, rigged(6, 4))?.rolls,
		).toHaveLength(8);
		expect(
			spellDamage(get("fireball"), 5, 4, rigged(6, 4))?.rolls,
		).toHaveLength(9);
	});
	test("magic missile adds a dart per slot level", () => {
		// 3 darts at 1d4+1 = 3d4+3; with all 2s: 6+3=9; upcast: 4d4+4 = 12
		expect(spellDamage(get("magic-missile"), 1, 1, rigged(4, 2))?.total).toBe(
			9,
		);
		expect(spellDamage(get("magic-missile"), 3, 2, rigged(4, 2))?.total).toBe(
			12,
		);
	});
	test("healing adds the modifier and upcasts", () => {
		expect(spellHealing(get("cure-wounds"), 3, 1, rigged(8, 4))).toBe(11);
		expect(spellHealing(get("cure-wounds"), 3, 2, rigged(8, 4))).toBe(19);
		expect(spellHealing(get("fireball"), 3)).toBeUndefined();
	});
	test("utility spells have no damage; low slot rejected", () => {
		expect(spellDamage(get("shield"), 1)).toBeUndefined();
		expect(() => spellDamage(get("fireball"), 5, 2)).toThrow();
	});
	test("half damage on a successful save", () => {
		expect(halfDamage(27)).toBe(13);
	});
});

describe("French term table", () => {
	test("every id in the subset has a label", () => {
		for (const [kind, id] of requiredTerms()) {
			const r = frenchLabel(kind, id);
			expect(r.found).toBe(true);
		}
	});
	test("hit returns the label", () => {
		expect(frenchLabel("species", "halfling")).toEqual({
			found: true,
			kind: "species",
			id: "halfling",
			label: "Halfelin",
		});
		expect(frenchLabel("ability", "wis")).toMatchObject({ label: "Sagesse" });
	});
	test("miss is distinguishable and never throws on odd ids", () => {
		expect(frenchLabel("monster", "beholder")).toEqual({
			found: false,
			kind: "monster",
			id: "beholder",
		});
		expect(frenchLabel("spell", "constructor").found).toBe(false);
		expect(frenchLabel("spell", "__proto__").found).toBe(false);
	});
});

describe("range bands", () => {
	test("only engaged, near, far", () => {
		expect(RANGE_BANDS).toEqual(["engaged", "near", "far"]);
		expect(ABILITIES).toHaveLength(6);
	});
});

describe("monster helpers", () => {
	const mon = (id: string) => {
		const m = monsters.get(id);
		if (!m) throw new Error(id);
		return m;
	};
	test("attack uses the stat-block bonus and damage on a hit", () => {
		// wolf bite +4, 1d6+2; natural 12 vs AC 15 hits (16 >= 15)
		const r = monsterAttack(mon("wolf"), "bite", 15, {
			rng: rigged(20, 12),
		});
		expect(r.attack.modifier).toBe(4);
		expect(r.attack.hit).toBe(true);
		expect(r.damage?.total).toBeGreaterThanOrEqual(3);
		expect(r.damage?.rolls).toHaveLength(1);
	});
	test("a miss rolls no damage; a crit doubles the dice", () => {
		expect(
			monsterAttack(mon("wolf"), "bite", 20, { rng: rigged(20, 5) }).damage,
		).toBeUndefined();
		const crit = monsterAttack(mon("ogre"), "greatclub", 30, {
			rng: () => 0.99,
		});
		expect(crit.attack.crit).toBe(true);
		expect(crit.damage?.rolls).toHaveLength(4);
	});
	test("unknown attack throws", () => {
		expect(() => monsterAttack(mon("wolf"), "claw", 10)).toThrow(/Unknown/);
	});
	test("hit points roll the HP dice", () => {
		expect(monsterHp(mon("skeleton"), rigged(8, 5))).toBe(14); // 2d8+4
		expect(monsterHp(mon("ogre"), rigged(10, 1))).toBe(32); // 8d10+24
	});
	test("saves use the stat-block bonus, else the ability modifier", () => {
		// ogre Str 19 (+4): natural 10 -> 14
		expect(
			monsterSave(mon("ogre"), "str", 13, { rng: rigged(20, 10) }),
		).toMatchObject({
			modifier: 4,
			total: 14,
			success: true,
		});
		// giant rat Dex save +5 (stat block), Dex mod only +3
		expect(
			monsterSave(mon("giant-rat"), "dex", undefined, { rng: rigged(20, 10) })
				.modifier,
		).toBe(5);
	});
});

describe("SRD audit regressions", () => {
	test("corrected stat blocks and labels", () => {
		expect(monsters.get("wolf")).toMatchObject({
			ac: 12,
			attacks: [{ damage: { count: 1, sides: 6, bonus: 2 } }],
		});
		expect(monsters.get("skeleton")?.hp).toBe(13);
		expect(spells.get("toll-the-dead")).toBeUndefined(); // not in the SRD
		expect(frenchLabel("spell", "revivify")).toMatchObject({
			label: "Retour à la vie",
		});
		expect(frenchLabel("skill", "insight")).toMatchObject({
			label: "Intuition",
		});
	});
});

describe("weapon properties", () => {
	// SRD 5.2.1 weapon table; versatile is modelled by versatileSides.
	const EXPECTED: Record<
		string,
		{ props: WeaponProperty[]; versatile?: number }
	> = {
		club: { props: ["light"] },
		dagger: { props: ["finesse", "light", "thrown"] },
		handaxe: { props: ["light", "thrown"] },
		mace: { props: [] },
		quarterstaff: { props: [], versatile: 8 },
		spear: { props: ["thrown"], versatile: 8 },
		"light-crossbow": { props: ["ammunition", "loading", "two-handed"] },
		shortbow: { props: ["ammunition", "two-handed"] },
		battleaxe: { props: [], versatile: 10 },
		greataxe: { props: ["heavy", "two-handed"] },
		greatsword: { props: ["heavy", "two-handed"] },
		longsword: { props: [], versatile: 10 },
		rapier: { props: ["finesse"] },
		shortsword: { props: ["finesse", "light"] },
		warhammer: { props: [], versatile: 10 },
		longbow: { props: ["ammunition", "heavy", "two-handed"] },
	};
	const weapons = ITEMS.filter((i) => i.kind === "weapon");
	test("every curated weapon is covered", () => {
		expect(weapons.map((w) => w.id).sort()).toEqual(
			Object.keys(EXPECTED).sort(),
		);
	});
	for (const [id, want] of Object.entries(EXPECTED)) {
		test(`${id} properties`, () => {
			const w = weapons.find((x) => x.id === id);
			expect(w?.kind === "weapon" && [...w.properties].sort()).toEqual(
				[...want.props].sort(),
			);
			expect(w?.kind === "weapon" && w.versatileSides).toBe(want.versatile);
		});
	}
});
