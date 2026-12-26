import { expect, test } from "bun:test";

import { CLASS_KEYS } from "../src/srd";
import {
	CLASS_MAGIC,
	SPELL_KEYS,
	SPELLS,
	type SpellEffect,
} from "../src/srd-spells";
import { nameSpell, recordedDndMcp } from "./recorded-dnd-mcp";

async function recorded(tool: string, args: Record<string, unknown>) {
	const result = await recordedDndMcp(tool, { ...args, sources: ["srd-2024"] });
	const { content } = result as { content: [{ text: string }] };
	return JSON.parse(content[0].text);
}

/** The dice as dnd-mcp writes them: "4d6". */
function writeDice(effect: SpellEffect) {
	// Three darts of 1d4 + 1 each.
	if (effect.kind === "sure") return "1d4 + 1";
	const { count, sides } =
		effect.kind === "heal" ? effect.healing : effect.damage;
	return `${count}d${sides}`;
}

test.each(SPELL_KEYS)("%s has the numbers of dnd-mcp", async (key) => {
	const spell = await recorded("get_spell_details", {
		spell_name: nameSpell(key),
	});
	const effect: SpellEffect = SPELLS[key].effect;

	expect(spell).toMatchObject({
		key,
		level: 1,
		damageRoll: writeDice(effect),
		castingTime:
			effect.kind === "mark" || effect.kind === "smite"
				? "1 bonus action"
				: "1 action",
	});
	expect(spell.savingThrow ?? null).toBe(
		effect.kind === "save" ? effect.ability : null,
	);
	if (effect.kind === "attack") expect(spell.attackRoll).toBe(true);
	if (effect.kind === "save") {
		expect(spell.description).toMatch(/half as much damage/);
	}
	if (effect.kind === "sure") {
		expect(spell.description).toMatch(/three glowing darts/);
		expect(effect).toMatchObject({
			damage: { count: 3, sides: 4 },
			damageBonus: 3,
		});
	}
});

test.each(CLASS_KEYS)("%s casts what dnd-mcp says", async (key) => {
	const taught = await recorded("get_class_details", {
		class_name: key.replace("srd-2024_", ""),
	});
	const magic = CLASS_MAGIC[key];

	expect(magic?.ability ?? null).toBe(taught.spellcastingAbility ?? null);
	expect(magic?.slots ?? null).toBe(taught.spellSlotsByLevel?.[0]?.[0] ?? null);
	for (const spell of magic?.spells ?? []) {
		const { classes } = await recorded("get_spell_details", {
			spell_name: nameSpell(spell),
		});
		expect(classes).toContain(taught.name);
	}
});

test("every spell is known by a class", () => {
	const known = Object.values(CLASS_MAGIC).flatMap((it) => it?.spells ?? []);
	expect(new Set(known)).toEqual(new Set(SPELL_KEYS));
});
