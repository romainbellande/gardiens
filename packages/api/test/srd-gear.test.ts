import { expect, test } from "bun:test";

import { CLASS_KEYS } from "../src/srd";
import {
	ARMOUR_KEYS,
	ARMOURS,
	type Armour,
	CLASS_GEAR,
	CREATURE_KEYS,
	CREATURES,
	DEXTERITY_LIMITS,
	trainedArmours,
	trainedWeapons,
	WEAPON_KEYS,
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
	savingThrows: Record<string, number>;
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
		saves: {
			dexterity: creature.savingThrows.dexterity as number,
			constitution: creature.savingThrows.constitution as number,
			wisdom: creature.savingThrows.wisdom as number,
		},
	});
});

/**
 * What dnd-mcp says of the Paladin and the Ranger too. The game leaves their
 * spellcasting ability out, because these two fight with their weapons.
 */
const FIGHTING_CASTERS = ["srd-2024_paladin", "srd-2024_ranger"];

test.each(CLASS_KEYS)("%s starts with gear of dnd-mcp", async (key) => {
	const { equipment, spellcastingAbility } = await recorded(
		"get_class_details",
		{ class_name: key.replace("srd-2024_", "") },
	);
	const { weapon, armour, attackAbility } = CLASS_GEAR[key];

	// "Choose A or B: (A) Leather Ar mor, Shield, Sickle, ...; or (B) 50 GP". Open5e
	// has some spaces too many, so only letters count.
	const optionA = lettersOf(/\(A\)(.*?);/.exec(equipment)?.[1] ?? "");
	expect(optionA).toContain(lettersOf(weapon.key.replace("srd-2024_", "")));
	if (armour) {
		expect(optionA).toContain(lettersOf(armour.key.replace("srd-2024_", "")));
	} else {
		expect(optionA).not.toMatch(/armor|mail|shirt/);
	}
	if (key !== "srd-2024_monk" && !FIGHTING_CASTERS.includes(key)) {
		expect(attackAbility).toBe(spellcastingAbility ?? null);
	}
});

test.each(CLASS_KEYS)("%s is trained as dnd-mcp says", async (key) => {
	const { proficiencies } = await recorded("get_class_details", {
		class_name: key.replace("srd-2024_", ""),
	});

	const categories = ["light", "medium", "heavy"].filter((category) =>
		proficiencies.armor.toLowerCase().includes(category),
	);
	expect(trainedArmours(key)).toEqual(
		ARMOUR_KEYS.filter((armour) =>
			categories.includes(ARMOURS[armour].category),
		),
	);

	// "Simple weapons", "Simple and Martial weapons", or "Simple weapons and Martial
	// weapons that have the Finesse or Light property".
	const [, martial = "", properties = ""] =
		/ and (Martial) weapons(?: that have the (.*) property)?$/.exec(
			proficiencies.weapons,
		) ?? [];
	expect(trainedWeapons(key)).toEqual(
		WEAPON_KEYS.filter((weapon) => {
			const { isMartial, isFinesse, isLight } = WEAPONS[weapon];
			return (
				!isMartial ||
				(martial &&
					(!properties ||
						(isFinesse && properties.includes("Finesse")) ||
						(isLight && properties.includes("Light"))))
			);
		}),
	);
});

function lettersOf(text: string) {
	return text.toLowerCase().replace(/[^a-z]/g, "");
}

/** "2d6" */
function readDice(dice: string) {
	const [count, sides] = dice.split("d");
	return { count: Number(count), sides: Number(sides) };
}

function byKey(a: { key: string }, b: { key: string }) {
	return a.key < b.key ? -1 : 1;
}
