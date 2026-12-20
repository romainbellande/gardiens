import type { Ability } from "./abilities";

/**
 * Curated SRD 5.2.1 subset. Ids are the English SRD names in kebab-case.
 * Product-level attribution lives on the legal page: no per-entry credit here.
 */

export const SKILLS = {
	acrobatics: "dex",
	"animal-handling": "wis",
	arcana: "int",
	athletics: "str",
	deception: "cha",
	history: "int",
	insight: "wis",
	intimidation: "cha",
	investigation: "int",
	medicine: "wis",
	nature: "int",
	perception: "wis",
	performance: "cha",
	persuasion: "cha",
	religion: "int",
	"sleight-of-hand": "dex",
	stealth: "dex",
	survival: "wis",
} as const satisfies Record<string, Ability>;
export type SkillId = keyof typeof SKILLS;

export const DAMAGE_TYPES = [
	"acid",
	"bludgeoning",
	"cold",
	"fire",
	"force",
	"lightning",
	"necrotic",
	"piercing",
	"poison",
	"radiant",
	"slashing",
	"thunder",
] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

export interface Damage {
	count: number;
	sides: number;
	bonus?: number;
	type: DamageType;
}

// ---- Species -------------------------------------------------------------

export interface Species {
	id: string;
	size: "small" | "medium" | "medium-or-small";
	/**
	 * Feet, kept as SRD data only. Range Bands (range-band.ts) are the only
	 * distance model: never convert this into a distance or movement rule.
	 */
	speed: number;
}
export const SPECIES: readonly Species[] = [
	{ id: "dragonborn", size: "medium", speed: 30 },
	{ id: "dwarf", size: "medium", speed: 30 },
	{ id: "elf", size: "medium", speed: 30 },
	{ id: "gnome", size: "small", speed: 30 },
	{ id: "goliath", size: "medium", speed: 35 },
	{ id: "halfling", size: "small", speed: 30 },
	{ id: "human", size: "medium-or-small", speed: 30 },
	{ id: "orc", size: "medium", speed: 30 },
	{ id: "tiefling", size: "medium-or-small", speed: 30 },
];

// ---- Backgrounds ---------------------------------------------------------

export interface Background {
	id: string;
	abilityOptions: readonly Ability[];
	skills: readonly SkillId[];
	feat: string;
}
export const BACKGROUNDS: readonly Background[] = [
	{
		id: "acolyte",
		abilityOptions: ["int", "wis", "cha"],
		skills: ["insight", "religion"],
		feat: "magic-initiate-cleric",
	},
	{
		id: "criminal",
		abilityOptions: ["dex", "con", "int"],
		skills: ["sleight-of-hand", "stealth"],
		feat: "alert",
	},
	{
		id: "sage",
		abilityOptions: ["con", "int", "wis"],
		skills: ["arcana", "history"],
		feat: "magic-initiate-wizard",
	},
	{
		id: "soldier",
		abilityOptions: ["str", "dex", "con"],
		skills: ["athletics", "intimidation"],
		feat: "savage-attacker",
	},
];

// ---- Classes -------------------------------------------------------------

export interface CharacterClass {
	id: string;
	hitDie: 6 | 8 | 10;
	savingThrows: readonly [Ability, Ability];
	skillChoices: { count: number; from: readonly SkillId[] };
	spellcastingAbility?: Ability;
}
export const CLASSES: readonly CharacterClass[] = [
	{
		id: "fighter",
		hitDie: 10,
		savingThrows: ["str", "con"],
		skillChoices: {
			count: 2,
			from: [
				"acrobatics",
				"animal-handling",
				"athletics",
				"history",
				"insight",
				"intimidation",
				"persuasion",
				"perception",
				"survival",
			],
		},
	},
	{
		id: "rogue",
		hitDie: 8,
		savingThrows: ["dex", "int"],
		skillChoices: {
			count: 4,
			from: [
				"acrobatics",
				"athletics",
				"deception",
				"insight",
				"intimidation",
				"investigation",
				"perception",
				"persuasion",
				"sleight-of-hand",
				"stealth",
			],
		},
	},
	{
		id: "cleric",
		hitDie: 8,
		savingThrows: ["wis", "cha"],
		skillChoices: {
			count: 2,
			from: ["history", "insight", "medicine", "persuasion", "religion"],
		},
		spellcastingAbility: "wis",
	},
	{
		id: "wizard",
		hitDie: 6,
		savingThrows: ["int", "wis"],
		skillChoices: {
			count: 2,
			from: [
				"arcana",
				"history",
				"insight",
				"investigation",
				"medicine",
				"nature",
				"religion",
			],
		},
		spellcastingAbility: "int",
	},
];

// ---- Spells --------------------------------------------------------------

export type SpellEffect =
	| { kind: "attack"; damage: Damage; rays?: number }
	| { kind: "save"; save: Ability; damage?: Damage; halfOnSave?: boolean }
	| { kind: "auto"; damage: Damage }
	| { kind: "heal"; dice: { count: number; sides: number }; addsModifier: true }
	/** Stabilizes one dying creature at 0 hit points. */
	| { kind: "stabilize" }
	| { kind: "utility" };

export interface Spell {
	id: string;
	level: 0 | 1 | 2 | 3;
	classes: readonly ("cleric" | "wizard")[];
	effect: SpellEffect;
	/** Extra dice per slot level above the spell's level. */
	upcast?: { count: number; sides: number; bonus?: number };
	/** Touch, or a cone or cube from the caster: in combat it reaches only an engaged target. */
	reach?: "engaged";
}

const W = ["wizard"] as const;
const C = ["cleric"] as const;
const WC = ["wizard", "cleric"] as const;
const util: SpellEffect = { kind: "utility" };
const d = (
	count: number,
	sides: number,
	type: DamageType,
	bonus?: number,
): Damage => ({ count, sides, type, ...(bonus ? { bonus } : {}) });

export const SPELLS: readonly Spell[] = [
	// Cantrips
	{
		id: "fire-bolt",
		level: 0,
		classes: W,
		effect: { kind: "attack", damage: d(1, 10, "fire") },
	},
	{
		id: "ray-of-frost",
		level: 0,
		classes: W,
		effect: { kind: "attack", damage: d(1, 8, "cold") },
	},
	{
		id: "shocking-grasp",
		level: 0,
		classes: W,
		reach: "engaged",
		effect: { kind: "attack", damage: d(1, 8, "lightning") },
	},
	{
		id: "sacred-flame",
		level: 0,
		classes: C,
		effect: { kind: "save", save: "dex", damage: d(1, 8, "radiant") },
	},
	{ id: "guidance", level: 0, classes: C, effect: util },
	{ id: "light", level: 0, classes: WC, effect: util },
	{ id: "mage-hand", level: 0, classes: W, effect: util },
	{ id: "minor-illusion", level: 0, classes: W, effect: util },
	{ id: "prestidigitation", level: 0, classes: W, effect: util },
	{ id: "thaumaturgy", level: 0, classes: C, effect: util },
	{
		id: "spare-the-dying",
		level: 0,
		classes: C,
		effect: { kind: "stabilize" },
	},
	// Level 1
	{
		id: "magic-missile",
		level: 1,
		classes: W,
		effect: { kind: "auto", damage: d(3, 4, "force", 3) },
		upcast: { count: 1, sides: 4, bonus: 1 },
	},
	{
		id: "burning-hands",
		level: 1,
		classes: W,
		reach: "engaged",
		effect: {
			kind: "save",
			save: "dex",
			damage: d(3, 6, "fire"),
			halfOnSave: true,
		},
		upcast: { count: 1, sides: 6 },
	},
	{
		id: "thunderwave",
		level: 1,
		classes: W,
		reach: "engaged",
		effect: {
			kind: "save",
			save: "con",
			damage: d(2, 8, "thunder"),
			halfOnSave: true,
		},
		upcast: { count: 1, sides: 8 },
	},
	{
		id: "guiding-bolt",
		level: 1,
		classes: C,
		effect: { kind: "attack", damage: d(4, 6, "radiant") },
		upcast: { count: 1, sides: 6 },
	},
	{
		id: "cure-wounds",
		level: 1,
		classes: C,
		reach: "engaged",
		effect: { kind: "heal", dice: { count: 2, sides: 8 }, addsModifier: true },
		upcast: { count: 2, sides: 8 },
	},
	{
		id: "healing-word",
		level: 1,
		classes: C,
		effect: { kind: "heal", dice: { count: 2, sides: 4 }, addsModifier: true },
		upcast: { count: 2, sides: 4 },
	},
	{ id: "shield", level: 1, classes: W, effect: util },
	{ id: "sleep", level: 1, classes: W, effect: util },
	{ id: "mage-armor", level: 1, classes: W, effect: util },
	{ id: "detect-magic", level: 1, classes: WC, effect: util },
	{ id: "charm-person", level: 1, classes: W, effect: util },
	{ id: "bless", level: 1, classes: C, effect: util },
	{ id: "bane", level: 1, classes: C, effect: util },
	{ id: "command", level: 1, classes: C, effect: util },
	{ id: "shield-of-faith", level: 1, classes: C, effect: util },
	{ id: "sanctuary", level: 1, classes: C, effect: util },
	{ id: "protection-from-evil-and-good", level: 1, classes: WC, effect: util },
	{ id: "identify", level: 1, classes: W, effect: util },
	{ id: "feather-fall", level: 1, classes: W, effect: util },
	// Level 2
	{
		id: "scorching-ray",
		level: 2,
		classes: W,
		effect: { kind: "attack", damage: d(2, 6, "fire"), rays: 3 },
	},
	{
		id: "spiritual-weapon",
		level: 2,
		classes: C,
		effect: { kind: "attack", damage: d(1, 8, "force") },
		upcast: { count: 1, sides: 8 },
	},
	{ id: "misty-step", level: 2, classes: W, effect: util },
	{ id: "hold-person", level: 2, classes: WC, effect: util },
	{ id: "invisibility", level: 2, classes: W, effect: util },
	{ id: "web", level: 2, classes: W, effect: util },
	{ id: "lesser-restoration", level: 2, classes: C, effect: util },
	{ id: "aid", level: 2, classes: C, effect: util },
	{ id: "mirror-image", level: 2, classes: W, effect: util },
	// Level 3
	{
		id: "fireball",
		level: 3,
		classes: W,
		effect: {
			kind: "save",
			save: "dex",
			damage: d(8, 6, "fire"),
			halfOnSave: true,
		},
		upcast: { count: 1, sides: 6 },
	},
	{
		id: "lightning-bolt",
		level: 3,
		classes: W,
		effect: {
			kind: "save",
			save: "dex",
			damage: d(8, 6, "lightning"),
			halfOnSave: true,
		},
		upcast: { count: 1, sides: 6 },
	},
	{
		id: "spirit-guardians",
		level: 3,
		classes: C,
		effect: {
			kind: "save",
			save: "wis",
			damage: d(3, 8, "radiant"),
			halfOnSave: true,
		},
		upcast: { count: 1, sides: 8 },
	},
	{ id: "counterspell", level: 3, classes: W, effect: util },
	{ id: "fly", level: 3, classes: W, effect: util },
	{ id: "revivify", level: 3, classes: C, effect: util },
	{ id: "dispel-magic", level: 3, classes: WC, effect: util },
	{ id: "haste", level: 3, classes: W, effect: util },
];

// ---- Items ---------------------------------------------------------------

/**
 * SRD weapon properties. Versatile is `versatileSides`; Range is not modelled
 * (Range Bands only). "reach" is the SRD property (+5 ft. melee), not the
 * melee/ranged `reach` field below.
 */
export type WeaponProperty =
	| "ammunition"
	| "finesse"
	| "heavy"
	| "light"
	| "loading"
	| "reach"
	| "thrown"
	| "two-handed";
export interface Weapon {
	kind: "weapon";
	id: string;
	category: "simple" | "martial";
	/** Melee or ranged: distance is a Range Band, never feet. */
	reach: "melee" | "ranged";
	damage: Omit<Damage, "bonus">;
	versatileSides?: number;
	properties: readonly WeaponProperty[];
}
export interface Armor {
	kind: "armor";
	id: string;
	category: "light" | "medium" | "heavy" | "shield";
	baseAc: number; // shield: bonus
	dexCap: number | null; // null: no cap, 0: no Dex
	stealthDisadvantage?: boolean;
}
export interface Gear {
	kind: "gear";
	id: string;
}
export type Item = Weapon | Armor | Gear;

const w = (
	id: string,
	category: Weapon["category"],
	reach: Weapon["reach"],
	count: number,
	sides: number,
	type: DamageType,
	properties: readonly WeaponProperty[] = [],
	versatileSides?: number,
): Weapon => ({
	kind: "weapon",
	id,
	category,
	reach,
	damage: { count, sides, type },
	properties,
	...(versatileSides ? { versatileSides } : {}),
});
const a = (
	id: string,
	category: Armor["category"],
	baseAc: number,
	dexCap: number | null,
	stealthDisadvantage = false,
): Armor => ({
	kind: "armor",
	id,
	category,
	baseAc,
	dexCap,
	...(stealthDisadvantage ? { stealthDisadvantage } : {}),
});

export const ITEMS: readonly Item[] = [
	w("club", "simple", "melee", 1, 4, "bludgeoning", ["light"]),
	w("dagger", "simple", "melee", 1, 4, "piercing", [
		"finesse",
		"light",
		"thrown",
	]),
	w("handaxe", "simple", "melee", 1, 6, "slashing", ["light", "thrown"]),
	w("mace", "simple", "melee", 1, 6, "bludgeoning"),
	w("quarterstaff", "simple", "melee", 1, 6, "bludgeoning", [], 8),
	w("spear", "simple", "melee", 1, 6, "piercing", ["thrown"], 8),
	w("light-crossbow", "simple", "ranged", 1, 8, "piercing", [
		"ammunition",
		"loading",
		"two-handed",
	]),
	w("shortbow", "simple", "ranged", 1, 6, "piercing", [
		"ammunition",
		"two-handed",
	]),
	w("battleaxe", "martial", "melee", 1, 8, "slashing", [], 10),
	w("greataxe", "martial", "melee", 1, 12, "slashing", ["heavy", "two-handed"]),
	w("greatsword", "martial", "melee", 2, 6, "slashing", [
		"heavy",
		"two-handed",
	]),
	w("longsword", "martial", "melee", 1, 8, "slashing", [], 10),
	w("rapier", "martial", "melee", 1, 8, "piercing", ["finesse"]),
	w("shortsword", "martial", "melee", 1, 6, "piercing", ["finesse", "light"]),
	w("warhammer", "martial", "melee", 1, 8, "bludgeoning", [], 10),
	w("longbow", "martial", "ranged", 1, 8, "piercing", [
		"ammunition",
		"heavy",
		"two-handed",
	]),
	a("padded-armor", "light", 11, null, true),
	a("leather-armor", "light", 11, null),
	a("studded-leather-armor", "light", 12, null),
	a("chain-shirt", "medium", 13, 2),
	a("scale-mail", "medium", 14, 2, true),
	a("breastplate", "medium", 14, 2),
	a("half-plate-armor", "medium", 15, 2, true),
	a("ring-mail", "heavy", 14, 0, true),
	a("chain-mail", "heavy", 16, 0, true),
	a("splint-armor", "heavy", 17, 0, true),
	a("plate-armor", "heavy", 18, 0, true),
	a("shield", "shield", 2, 0),
	{ kind: "gear", id: "potion-of-healing" },
	{ kind: "gear", id: "thieves-tools" },
	{ kind: "gear", id: "holy-symbol" },
	{ kind: "gear", id: "arcane-focus" },
	{ kind: "gear", id: "rope" },
	{ kind: "gear", id: "torch" },
	{ kind: "gear", id: "healers-kit" },
];

// ---- Monsters ------------------------------------------------------------

export interface MonsterAttack {
	id: string;
	toHit: number;
	damage: Damage;
	reach: "melee" | "ranged";
}
export interface Monster {
	id: string;
	cr: string;
	ac: number;
	hp: number;
	hpDice: { count: number; sides: number; bonus: number };
	abilities: Record<Ability, number>;
	/** Stat-block saving throw bonuses that differ from the ability modifier. */
	saves?: Partial<Record<Ability, number>>;
	attacks: readonly MonsterAttack[];
}
const ab = (
	str: number,
	dex: number,
	con: number,
	int: number,
	wis: number,
	cha: number,
) => ({ str, dex, con, int, wis, cha });

/**
 * Stat blocks per SRD 5.2.1. Only the primary damage of each attack is
 * modelled: riders (Giant Spider 2d6 Poison, Cultist 1 Necrotic, Wolf Prone,
 * Pack Tactics) are left to the Game Master.
 */
export const MONSTERS: readonly Monster[] = [
	{
		id: "giant-rat",
		cr: "1/8",
		ac: 13,
		hp: 7,
		hpDice: { count: 2, sides: 6, bonus: 0 },
		abilities: ab(7, 16, 11, 2, 10, 4),
		saves: { dex: 5 },
		attacks: [
			{ id: "bite", toHit: 5, damage: d(1, 4, "piercing", 3), reach: "melee" },
		],
	},
	{
		id: "goblin-warrior",
		cr: "1/4",
		ac: 15,
		hp: 10,
		hpDice: { count: 3, sides: 6, bonus: 0 },
		abilities: ab(8, 15, 10, 10, 8, 8),
		attacks: [
			{
				id: "scimitar",
				toHit: 4,
				damage: d(1, 6, "slashing", 2),
				reach: "melee",
			},
			{
				id: "shortbow",
				toHit: 4,
				damage: d(1, 6, "piercing", 2),
				reach: "ranged",
			},
		],
	},
	{
		id: "bandit",
		cr: "1/8",
		ac: 12,
		hp: 11,
		hpDice: { count: 2, sides: 8, bonus: 2 },
		abilities: ab(11, 12, 12, 10, 10, 10),
		attacks: [
			{
				id: "scimitar",
				toHit: 3,
				damage: d(1, 6, "slashing", 1),
				reach: "melee",
			},
			{
				id: "light-crossbow",
				toHit: 3,
				damage: d(1, 8, "piercing", 1),
				reach: "ranged",
			},
		],
	},
	{
		id: "cultist",
		cr: "1/8",
		ac: 12,
		hp: 9,
		hpDice: { count: 2, sides: 8, bonus: 0 },
		abilities: ab(11, 12, 10, 10, 11, 10),
		saves: { wis: 2 },
		attacks: [
			{
				id: "ritual-sickle",
				toHit: 3,
				damage: d(1, 4, "slashing", 1),
				reach: "melee",
			},
		],
	},
	{
		id: "skeleton",
		cr: "1/4",
		ac: 14,
		hp: 13,
		hpDice: { count: 2, sides: 8, bonus: 4 },
		abilities: ab(10, 16, 15, 6, 8, 5),
		attacks: [
			{
				id: "shortsword",
				toHit: 5,
				damage: d(1, 6, "piercing", 3),
				reach: "melee",
			},
			{
				id: "shortbow",
				toHit: 5,
				damage: d(1, 6, "piercing", 3),
				reach: "ranged",
			},
		],
	},
	{
		id: "zombie",
		cr: "1/4",
		ac: 8,
		hp: 15,
		hpDice: { count: 2, sides: 8, bonus: 6 },
		abilities: ab(13, 6, 16, 3, 6, 5),
		saves: { wis: 0 },
		attacks: [
			{
				id: "slam",
				toHit: 3,
				damage: d(1, 8, "bludgeoning", 1),
				reach: "melee",
			},
		],
	},
	{
		id: "wolf",
		cr: "1/4",
		ac: 12,
		hp: 11,
		hpDice: { count: 2, sides: 8, bonus: 2 },
		abilities: ab(14, 15, 12, 3, 12, 6),
		attacks: [
			{ id: "bite", toHit: 4, damage: d(1, 6, "piercing", 2), reach: "melee" },
		],
	},
	{
		id: "giant-spider",
		cr: "1",
		ac: 14,
		hp: 26,
		hpDice: { count: 4, sides: 10, bonus: 4 },
		abilities: ab(14, 16, 12, 2, 11, 4),
		attacks: [
			{ id: "bite", toHit: 5, damage: d(1, 8, "piercing", 3), reach: "melee" },
		],
	},
	{
		id: "ogre",
		cr: "2",
		ac: 11,
		hp: 68,
		hpDice: { count: 8, sides: 10, bonus: 24 },
		abilities: ab(19, 8, 16, 5, 7, 7),
		attacks: [
			{
				id: "greatclub",
				toHit: 6,
				damage: d(2, 8, "bludgeoning", 4),
				reach: "melee",
			},
		],
	},
];

// ---- Queries -------------------------------------------------------------

const byId = <T extends { id: string }>(list: readonly T[]) => ({
	list,
	get: (id: string): T | undefined => list.find((e) => e.id === id),
});

export const species = byId(SPECIES);
export const backgrounds = byId(BACKGROUNDS);
export const classes = byId(CLASSES);
export const spells = byId(SPELLS);
export const items = byId(ITEMS);
export const monsters = byId(MONSTERS);
