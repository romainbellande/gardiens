import { expect, test } from "bun:test";

import {
	ARMOURS,
	type Armour,
	CREATURE_KEYS,
	CREATURES,
	DEXTERITY_LIMITS,
	WEAPONS,
	type Weapon,
} from "../src/srd-gear";
import { recordedDndMcp } from "./recorded-dnd-mcp";

/**
 * Where dnd-mcp differs from the SRD 5.2.1, which wins: it takes the Dart for a
 * melee weapon and the Shield for heavy armour. Neither is in the table.
 */
const DART = "srd-2024_dart";
const SHIELD = "srd-2024_shield";

/** The JSON that dnd-mcp gave when it was recorded. */
async function recorded(tool: string, args: Record<string, unknown>) {
	const result = await recordedDndMcp(tool, { ...args, sources: ["srd-2024"] });
	const { content } = result as { content: [{ text: string }] };
	return JSON.parse(content[0].text);
}

type RecordedWeapon = {
	key: string;
	damageDice: string;
	properties: Record<"martial" | "melee" | "finesse" | "light", boolean>;
};

test("the weapons are the melee weapons of dnd-mcp", async () => {
	const { weapons } = await recorded("search_weapons", { limit: 50 });

	const melee = (weapons as RecordedWeapon[]).filter(
		({ key, properties }) => properties.melee && key !== DART,
	);
	expect(
		Object.entries<Weapon>(WEAPONS)
			.map(([key, { label: _, ...numbers }]) => ({ key, ...numbers }))
			.sort(byKey),
	).toEqual(
		melee
			.map(({ key, damageDice, properties }) => ({
				key,
				damage: readDice(damageDice),
				isMartial: properties.martial,
				isFinesse: properties.finesse,
				isLight: properties.light,
			}))
			.sort(byKey),
	);
});

type RecordedArmour = {
	key: string;
	category: keyof typeof DEXTERITY_LIMITS;
	acBase: number;
	acAddDexMod: boolean;
	acCapDexMod: number | null;
};

test("the armour is the body armour of dnd-mcp", async () => {
	const { armor } = await recorded("search_armor", { limit: 50 });

	const worn = (armor as RecordedArmour[]).filter(({ key }) => key !== SHIELD);
	expect(
		Object.entries<Armour>(ARMOURS)
			.map(([key, { category, armourClass }]) => ({
				key,
				category,
				armourClass,
				dexterityLimit: DEXTERITY_LIMITS[category],
			}))
			.sort(byKey),
	).toEqual(
		worn
			.map(({ key, category, acBase, acAddDexMod, acCapDexMod }) => ({
				key,
				category,
				armourClass: acBase,
				dexterityLimit: acAddDexMod
					? (acCapDexMod ?? Number.POSITIVE_INFINITY)
					: null,
			}))
			.sort(byKey),
	);
});

type RecordedCreature = {
	key: string;
	armorClass: number;
	hitPoints: number;
	abilities: { dexterity: number };
	actions: { desc: string }[];
};

test.each(CREATURE_KEYS)("%s has the numbers of dnd-mcp", async (key) => {
	const query = key.replace("srd-2024_", "").replaceAll("-", " ");
	const { monsters } = await recorded("search_monsters", { query });

	const creature = (monsters as RecordedCreature[]).find(
		(monster) => monster.key === key,
	);
	if (!creature) throw new Error(`No ${key} in the recording`);
	// The first attack in melee, "+3, reach 5 ft. 4 (1d6 + 1) Slashing damage".
	const attack = creature.actions
		.map(({ desc }) =>
			/^Melee .*?Roll: \+(\d+), .*?\((\d+d\d+) \+ (\d+)\)/.exec(desc),
		)
		.find((match) => match);
	expect(CREATURES[key]).toEqual({
		armourClass: creature.armorClass,
		hitPoints: creature.hitPoints,
		// dnd-mcp leaves the bonus out. For these creatures, it is that of Dexterity.
		initiativeBonus: Math.floor((creature.abilities.dexterity - 10) / 2),
		attackBonus: Number(attack?.[1]),
		damage: readDice(attack?.[2] ?? ""),
		damageBonus: Number(attack?.[3]),
	});
});

/** "2d6" */
function readDice(dice: string) {
	const [count, sides] = dice.split("d");
	return { count: Number(count), sides: Number(sides) };
}

function byKey(a: { key: string }, b: { key: string }) {
	return a.key < b.key ? -1 : 1;
}
