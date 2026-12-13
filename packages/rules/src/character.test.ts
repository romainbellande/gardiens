import { describe, expect, test } from "bun:test";

import {
	deriveSheet,
	EMPTY_PROFILE,
	missingForValidation,
	publicProfile,
	READY_MADE,
	recommendedBuild,
	validateBuild,
} from "./character";

describe("recommended builds", () => {
	test("every class/background pair is valid", () => {
		for (const c of ["fighter", "rogue", "cleric", "wizard"])
			for (const b of ["acolyte", "criminal", "sage", "soldier"])
				expect(validateBuild(recommendedBuild(c, b, "human"))).toEqual([]);
	});

	test("ready-made characters are valid and only miss the backstory", () => {
		expect(READY_MADE).toHaveLength(4);
		for (const r of READY_MADE) {
			expect(validateBuild(r.build)).toEqual([]);
			const missing = missingForValidation(r.build, {
				...EMPTY_PROFILE,
				name: r.suggestedName,
				pronoun: r.pronoun,
			});
			expect(missing).toEqual([
				"appearance",
				"personality",
				"origins",
				"motive",
			]);
		}
	});
});

describe("validation", () => {
	const base = recommendedBuild("wizard", "sage", "elf");
	test("rejects multiclass", () => {
		expect(validateBuild({ ...base, classIds: ["wizard", "cleric"] })).toEqual([
			"Multiclassing is not permitted",
		]);
	});
	test("rejects point buy over budget", () => {
		const errors = validateBuild({
			...base,
			method: "point-buy",
			scores: { str: 15, dex: 15, con: 15, int: 15, wis: 15, cha: 15 },
		});
		expect(errors.join()).toContain("budget");
	});
	test("rejects a pack of another class and bad spells", () => {
		expect(validateBuild({ ...base, packId: "fighter-a" })).not.toEqual([]);
		expect(validateBuild({ ...base, prepared: ["bless"] })).not.toEqual([]);
		expect(validateBuild({ ...base, cantrips: ["fireball"] })).not.toEqual([]);
	});
	test("rejects background increases outside its options", () => {
		expect(
			validateBuild({
				...base,
				backgroundBonus: { plus2: "str", plus1: "int" },
			}),
		).not.toEqual([]);
	});
});

describe("sheet", () => {
	test("fighter: modifiers, hp, ac and saves from the rules", () => {
		const s = deriveSheet(recommendedBuild("fighter", "soldier", "human"));
		// str 15+2, con 14+1, dex 13
		expect(s.abilities).toMatchObject({ str: 17, con: 15, dex: 13 });
		expect(s.hp).toBe(10 + 2);
		expect(s.ac).toBe(18); // chain mail + shield
		expect(s.saves.str).toBe(3 + 2);
		expect(s.saves.dex).toBe(1);
		expect(s.feats).toEqual(["savage-attacker", "tough"]);
		expect(s.spellcasting).toBeUndefined();
	});
	test("wizard: unarmored ac and spell save dc", () => {
		const s = deriveSheet(recommendedBuild("wizard", "sage", "elf"));
		expect(s.abilities.int).toBe(17);
		expect(s.ac).toBe(10 + s.modifiers.dex);
		expect(s.spellcasting?.saveDc).toBe(8 + 2 + 3);
	});
	test("secret is stripped from the public view", () => {
		expect(publicProfile({ name: "A", secret: "x" })).toEqual({ name: "A" });
	});
});
