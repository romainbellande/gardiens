import { beforeEach, expect, test } from "bun:test";

import type { CallTool } from "../src/dnd-mcp";
import type { Ability, Class } from "../src/srd";
import { createCharacterOf, createLoreOfEveryRace } from "./every-race";
import { newKey, playTo, settled } from "./play";
import { recordedDndMcp } from "./recorded-dnd-mcp";
import { setupApi } from "./setup";

/** Ability modifiers that replace those of the recorded builds. */
let modifiers: Partial<Record<Ability, number>>;
beforeEach(() => {
	modifiers = {};
});

const withModifiers: CallTool = async (tool, args) => {
	const result = await recordedDndMcp(tool, args);
	if (tool !== "generate_character_build") return result;
	const { content } = result as { content: [{ type: "text"; text: string }] };
	const build = JSON.parse(content[0].text);
	Object.assign(build.abilityScores.modifiers, modifiers);
	return { content: [{ type: "text", text: JSON.stringify(build) }] };
};

const api = await setupApi({
	loresFolder: await createLoreOfEveryRace(),
	dndMcp: withModifiers,
});

/** A new Adventure of a Character of this class: "bard". */
async function start(name: string) {
	const player = await api.signIn();
	const character = await createCharacterOf(
		player,
		`srd-2024_${name}` as Class,
	);
	const { id } = await player.adventure.create({
		key: newKey(),
		character: character.id,
	});
	return { player, adventure: await settled(player, id) };
}

type Row = [
	name: string,
	hitPoints: number,
	armourClass: number,
	attackBonus: number,
	damage: string,
	weapon: string,
	armour: string | null,
];

// With the recorded builds, whose modifiers go from -1 to +3.
test.each<Row>([
	["barbarian", 13, 13, 4, "1d12+2", "greataxe Hache à deux mains", null],
	["bard", 10, 13, 4, "1d4+2", "dagger Dague", "leather-armor Armure de cuir"],
	[
		"cleric",
		9,
		14,
		5,
		"1d6+3",
		"mace Masse d’armes",
		"chain-shirt Chemise de mailles",
	],
	[
		"druid",
		9,
		13,
		5,
		"1d6+3",
		"quarterstaff Bâton de combat",
		"leather-armor Armure de cuir",
	],
	[
		"fighter",
		12,
		16,
		4,
		"2d6+2",
		"greatsword Épée à deux mains",
		"chain-mail Cotte de mailles",
	],
	["monk", 9, 15, 5, "1d6+3", "spear Lance", null],
	[
		"paladin",
		11,
		16,
		4,
		"1d8+2",
		"longsword Épée longue",
		"chain-mail Cotte de mailles",
	],
	[
		"ranger",
		12,
		14,
		4,
		"1d6+2",
		"shortsword Épée courte",
		"studded-leather-armor Armure de cuir clouté",
	],
	[
		"rogue",
		9,
		14,
		5,
		"1d6+3",
		"shortsword Épée courte",
		"leather-armor Armure de cuir",
	],
	["sorcerer", 7, 14, 5, "1d6+3", "spear Lance", null],
	[
		"warlock",
		9,
		12,
		5,
		"1d4+3",
		"sickle Serpe",
		"leather-armor Armure de cuir",
	],
	["wizard", 7, 14, 5, "1d6+3", "quarterstaff Bâton de combat", null],
])(
	"a %s starts with the gear and the numbers of their class",
	async (...row) => {
		const [name, hitPoints, armourClass, attackBonus, damage, weapon, armour] =
			row;
		const { player, adventure } = await start(name);
		const { hero } = adventure;

		const [, count, sides, damageBonus] =
			/(\d+)d(\d+)\+(\d+)/.exec(damage) ?? [];
		expect(hero).toEqual({
			hitPoints,
			maxHitPoints: hitPoints,
			armourClass,
			attackBonus,
			damage: { count: Number(count), sides: Number(sides) },
			damageBonus: Number(damageBonus),
			capacity: 20,
			carried: expect.any(Array),
			nearby: [],
		});

		const text = { id: expect.any(String), description: expect.any(String) };
		const gear = (kind: string, keyAndLabel: string) => {
			const [key = "", ...label] = keyAndLabel.split(" ");
			const name = label.join(" ");
			return { ...text, kind, key: `srd-2024_${key}`, name, isEquipped: true };
		};
		const potion = {
			...text,
			kind: "potion",
			name: "Potion de guérison",
			isEquipped: false,
		};
		expect<unknown[]>(hero.carried).toEqual([
			gear("weapon", weapon),
			...(armour ? [gear("armour", armour)] : []),
			potion,
			potion,
		]);
		expect(new Set(hero.carried.map(({ id }) => id)).size).toBe(
			hero.carried.length,
		);
		for (const { description } of hero.carried)
			expect(description).not.toBe("");

		// The same ids too.
		const again = await player.adventure.get({ id: adventure.id });
		expect(again.hero).toEqual(hero);
	},
);

type Rule = [string, string, Partial<Record<Ability, number>>, number];

test.each<Rule>([
	["Strength", "fighter", { strength: 1, dexterity: 3 }, 1],
	["a negative Strength", "fighter", { strength: -1 }, -1],
	[
		"Dexterity with a Finesse weapon",
		"rogue",
		{ strength: 1, dexterity: 3 },
		3,
	],
	[
		"Strength with a Finesse weapon, when better",
		"rogue",
		{ strength: 3, dexterity: 1 },
		3,
	],
	["Dexterity with any weapon", "monk", { strength: 1, dexterity: 3 }, 3],
	["Strength, when better", "monk", { strength: 3, dexterity: 1 }, 3],
	["Dexterity with a dagger", "bard", { strength: 0, dexterity: 4 }, 4],
	["Charisma", "bard", { charisma: 4 }, 4],
	["Wisdom", "cleric", { strength: 0, wisdom: 4 }, 4],
	["Strength, when better", "cleric", { strength: 4, wisdom: 1 }, 4],
	["Wisdom", "druid", { strength: 0, wisdom: 4 }, 4],
	["Charisma", "sorcerer", { strength: 0, charisma: 4 }, 4],
	["Charisma", "warlock", { strength: 0, charisma: 4 }, 4],
	["Intelligence", "wizard", { strength: 0, intelligence: 4 }, 4],
	["no Charisma", "paladin", { strength: 1, charisma: 4 }, 1],
	["no Wisdom", "ranger", { strength: 0, dexterity: 1, wisdom: 4 }, 1],
])("%s decides the attack of a %s (%j)", async (_, name, chosen, modifier) => {
	modifiers = chosen;

	const { hero } = (await start(name)).adventure;

	// The proficiency bonus is 2, and adds nothing to the damage.
	expect(hero.attackBonus).toBe(modifier + 2);
	expect(hero.damageBonus).toBe(modifier);
});

test.each<Rule>([
	["all of Dexterity in light armour", "rogue", { dexterity: 4 }, 11 + 4],
	["a negative Dexterity in light armour", "rogue", { dexterity: -1 }, 11 - 1],
	["2 of Dexterity in medium armour", "cleric", { dexterity: 4 }, 13 + 2],
	["a negative Dexterity in medium armour", "cleric", { dexterity: -1 }, 12],
	["no Dexterity in heavy armour", "paladin", { dexterity: 4 }, 16],
	["no negative Dexterity in heavy armour", "paladin", { dexterity: -1 }, 16],
	[
		"Dexterity and Constitution",
		"barbarian",
		{ dexterity: 1, constitution: 4, wisdom: 3 },
		10 + 1 + 4,
	],
	[
		"Dexterity and Wisdom",
		"monk",
		{ dexterity: 1, constitution: 3, wisdom: 4 },
		10 + 1 + 4,
	],
	["13 and Dexterity", "sorcerer", { dexterity: 2, charisma: 4 }, 13 + 2],
	["13 and Dexterity", "wizard", { dexterity: -1, intelligence: 4 }, 13 - 1],
])(
	"%s make the armour class of a %s (%j)",
	async (_, name, chosen, expected) => {
		modifiers = chosen;

		const { hero } = (await start(name)).adventure;

		expect(hero.armourClass).toBe(expected);
	},
);

test("a hero who dies is at 0 hit points, and one who survives is not", async () => {
	const { player, adventure } = await start("rogue");
	const dead = await playTo(player, adventure, "death");
	const saved = await start("rogue");
	const alive = await playTo(saved.player, saved.adventure, "victory");

	expect(dead.hero).toEqual({ ...adventure.hero, hitPoints: 0 });
	expect(alive.hero).toEqual(saved.adventure.hero);

	// The death came before heroes were stored.
	await api.backToMvp(adventure.id);
	expect(await player.adventure.get({ id: adventure.id })).toEqual(dead);
});

test("an Adventure from before heroes were stored shows the starting state", async () => {
	const { player, adventure } = await start("cleric");
	const { id } = adventure;
	await player.adventure.handleItem({
		id,
		action: "take-off",
		item: "starting-armour",
	});

	await api.backToMvp(id);

	expect(await player.adventure.get({ id })).toEqual(adventure);
});
