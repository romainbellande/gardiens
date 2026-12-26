/**
 * The weapons, armour and creatures of the SRD 5.2.1 that the game uses, by SRD
 * key, with the terms of the official French SRD, and what each class fights with.
 * Playing and writing a Chapter read this table and never the rules service. Nothing
 * here depends on the server, so the web app reads the same table.
 *
 * Never remove or rename an entry: stored Adventures and Chapters refer to it by
 * key. The recording of dnd-mcp checks the numbers, see test/srd-gear.test.ts.
 */

import type { Ability, Class } from "./srd";

/** Dice to roll and add up. */
export type Damage = { count: number; sides: number };

export type Weapon = {
	label: string;
	damage: Damage;
	/** Or simple. */
	isMartial: boolean;
	isFinesse: boolean;
	isLight: boolean;
};

/**
 * Melee only. Two-handed use, versatile damage and masteries have no effect in the
 * game, so they are not here.
 */
export const WEAPONS = {
	"srd-2024_club": {
		label: "Gourdin",
		damage: { count: 1, sides: 4 },
		isMartial: false,
		isFinesse: false,
		isLight: true,
	},
	"srd-2024_dagger": {
		label: "Dague",
		damage: { count: 1, sides: 4 },
		isMartial: false,
		isFinesse: true,
		isLight: true,
	},
	"srd-2024_greatclub": {
		label: "Massue",
		damage: { count: 1, sides: 8 },
		isMartial: false,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_handaxe": {
		label: "Hachette",
		damage: { count: 1, sides: 6 },
		isMartial: false,
		isFinesse: false,
		isLight: true,
	},
	"srd-2024_javelin": {
		label: "Javeline",
		damage: { count: 1, sides: 6 },
		isMartial: false,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_light-hammer": {
		label: "Marteau léger",
		damage: { count: 1, sides: 4 },
		isMartial: false,
		isFinesse: false,
		isLight: true,
	},
	"srd-2024_mace": {
		label: "Masse d’armes",
		damage: { count: 1, sides: 6 },
		isMartial: false,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_quarterstaff": {
		label: "Bâton de combat",
		damage: { count: 1, sides: 6 },
		isMartial: false,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_sickle": {
		label: "Serpe",
		damage: { count: 1, sides: 4 },
		isMartial: false,
		isFinesse: false,
		isLight: true,
	},
	"srd-2024_spear": {
		label: "Lance",
		damage: { count: 1, sides: 6 },
		isMartial: false,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_battleaxe": {
		label: "Hache d’armes",
		damage: { count: 1, sides: 8 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_flail": {
		label: "Fléau d’armes",
		damage: { count: 1, sides: 8 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_glaive": {
		label: "Coutille",
		damage: { count: 1, sides: 10 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_greataxe": {
		label: "Hache à deux mains",
		damage: { count: 1, sides: 12 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_greatsword": {
		label: "Épée à deux mains",
		damage: { count: 2, sides: 6 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_halberd": {
		label: "Hallebarde",
		damage: { count: 1, sides: 10 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_lance": {
		label: "Lance d’arçon",
		damage: { count: 1, sides: 10 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_longsword": {
		label: "Épée longue",
		damage: { count: 1, sides: 8 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_maul": {
		label: "Maillet d’armes",
		damage: { count: 2, sides: 6 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_morningstar": {
		label: "Morgenstern",
		damage: { count: 1, sides: 8 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_pike": {
		label: "Pique",
		damage: { count: 1, sides: 10 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_rapier": {
		label: "Rapière",
		damage: { count: 1, sides: 8 },
		isMartial: true,
		isFinesse: true,
		isLight: false,
	},
	"srd-2024_scimitar": {
		label: "Cimeterre",
		damage: { count: 1, sides: 6 },
		isMartial: true,
		isFinesse: true,
		isLight: true,
	},
	"srd-2024_shortsword": {
		label: "Épée courte",
		damage: { count: 1, sides: 6 },
		isMartial: true,
		isFinesse: true,
		isLight: true,
	},
	"srd-2024_trident": {
		label: "Trident",
		damage: { count: 1, sides: 8 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_warhammer": {
		label: "Marteau de guerre",
		damage: { count: 1, sides: 8 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_war-pick": {
		label: "Pic de guerre",
		damage: { count: 1, sides: 8 },
		isMartial: true,
		isFinesse: false,
		isLight: false,
	},
	"srd-2024_whip": {
		label: "Fouet",
		damage: { count: 1, sides: 4 },
		isMartial: true,
		isFinesse: true,
		isLight: false,
	},
} satisfies Record<string, Weapon>;

/**
 * The most that Dexterity adds to the armour class. Heavy armour ignores it, even
 * when it is negative.
 */
export const DEXTERITY_LIMITS = {
	light: Number.POSITIVE_INFINITY,
	medium: 2,
	heavy: null,
} as const;

export type ArmourCategory = keyof typeof DEXTERITY_LIMITS;

export type Armour = {
	label: string;
	category: ArmourCategory;
	/** Before Dexterity. */
	armourClass: number;
};

/** Body armour only: the game has no shields. */
export const ARMOURS = {
	"srd-2024_padded-armor": {
		label: "Armure matelassée",
		category: "light",
		armourClass: 11,
	},
	"srd-2024_leather-armor": {
		label: "Armure de cuir",
		category: "light",
		armourClass: 11,
	},
	"srd-2024_studded-leather-armor": {
		label: "Armure de cuir clouté",
		category: "light",
		armourClass: 12,
	},
	"srd-2024_hide-armor": {
		label: "Armure de peaux",
		category: "medium",
		armourClass: 12,
	},
	"srd-2024_chain-shirt": {
		label: "Chemise de mailles",
		category: "medium",
		armourClass: 13,
	},
	"srd-2024_scale-mail": {
		label: "Armure d’écailles",
		category: "medium",
		armourClass: 14,
	},
	"srd-2024_breastplate": {
		label: "Cuirasse",
		category: "medium",
		armourClass: 14,
	},
	"srd-2024_half-plate-armor": {
		label: "Demi-plate",
		category: "medium",
		armourClass: 15,
	},
	"srd-2024_ring-mail": {
		label: "Broigne",
		category: "heavy",
		armourClass: 14,
	},
	"srd-2024_chain-mail": {
		label: "Cotte de mailles",
		category: "heavy",
		armourClass: 16,
	},
	"srd-2024_splint-armor": {
		label: "Clibanion",
		category: "heavy",
		armourClass: 17,
	},
	"srd-2024_plate-armor": {
		label: "Harnois",
		category: "heavy",
		armourClass: 18,
	},
} satisfies Record<string, Armour>;

/** The only potion of the game. dnd-mcp does not know it. */
export const HEALING_POTION = {
	label: "Potion de guérison",
	healing: { count: 2, sides: 4 },
	healingBonus: 2,
};

export type Creature = {
	armourClass: number;
	hitPoints: number;
	initiativeBonus: number;
	attackBonus: number;
	damage: Damage;
	damageBonus: number;
	/** What it adds to a saving throw, for the abilities that the spells test. */
	saves: Record<"dexterity" | "constitution" | "wisdom", number>;
};

/**
 * What gives an enemy of a Lore its numbers. The Lore names the enemies, so these
 * have no label. Each has one melee attack, without the extra damage or effects
 * that the SRD prints with some.
 */
export const CREATURES = {
	"srd-2024_giant-rat": {
		armourClass: 13,
		hitPoints: 7,
		initiativeBonus: 3,
		attackBonus: 5,
		damage: { count: 1, sides: 4 },
		damageBonus: 3,
		saves: { dexterity: 5, constitution: 0, wisdom: 0 },
	},
	"srd-2024_mastiff": {
		armourClass: 12,
		hitPoints: 5,
		initiativeBonus: 2,
		attackBonus: 3,
		damage: { count: 1, sides: 6 },
		damageBonus: 1,
		saves: { dexterity: 2, constitution: 1, wisdom: 1 },
	},
	"srd-2024_cultist": {
		armourClass: 12,
		hitPoints: 9,
		initiativeBonus: 1,
		attackBonus: 3,
		damage: { count: 1, sides: 4 },
		damageBonus: 1,
		saves: { dexterity: 1, constitution: 0, wisdom: 2 },
	},
	"srd-2024_bandit": {
		armourClass: 12,
		hitPoints: 11,
		initiativeBonus: 1,
		attackBonus: 3,
		damage: { count: 1, sides: 6 },
		damageBonus: 1,
		saves: { dexterity: 1, constitution: 1, wisdom: 0 },
	},
	"srd-2024_guard": {
		armourClass: 16,
		hitPoints: 11,
		initiativeBonus: 1,
		attackBonus: 3,
		damage: { count: 1, sides: 6 },
		damageBonus: 1,
		saves: { dexterity: 1, constitution: 1, wisdom: 0 },
	},
	"srd-2024_goblin-minion": {
		armourClass: 12,
		hitPoints: 7,
		initiativeBonus: 2,
		attackBonus: 4,
		damage: { count: 1, sides: 4 },
		damageBonus: 2,
		saves: { dexterity: 2, constitution: 0, wisdom: -1 },
	},
	"srd-2024_goblin-warrior": {
		armourClass: 15,
		hitPoints: 10,
		initiativeBonus: 2,
		attackBonus: 4,
		damage: { count: 1, sides: 6 },
		damageBonus: 2,
		saves: { dexterity: 2, constitution: 0, wisdom: -1 },
	},
	"srd-2024_wolf": {
		armourClass: 12,
		hitPoints: 11,
		initiativeBonus: 2,
		attackBonus: 4,
		damage: { count: 1, sides: 6 },
		damageBonus: 2,
		saves: { dexterity: 2, constitution: 1, wisdom: 1 },
	},
	"srd-2024_zombie": {
		armourClass: 8,
		hitPoints: 15,
		initiativeBonus: -2,
		attackBonus: 3,
		damage: { count: 1, sides: 8 },
		damageBonus: 1,
		saves: { dexterity: -2, constitution: 3, wisdom: 0 },
	},
} satisfies Record<string, Creature>;

export type WeaponKey = keyof typeof WEAPONS;
export type ArmourKey = keyof typeof ARMOURS;
export type CreatureKey = keyof typeof CREATURES;

export const WEAPON_KEYS = Object.keys(WEAPONS) as WeaponKey[];
export const ARMOUR_KEYS = Object.keys(ARMOURS) as ArmourKey[];
export const CREATURE_KEYS = Object.keys(CREATURES) as CreatureKey[];

type StartingItem<Key> = { key: Key; description: string };

export type ClassGear = {
	/** From option A of the starting equipment in the SRD. The descriptions are ours. */
	weapon: StartingItem<WeaponKey>;
	armour: StartingItem<ArmourKey> | null;
	/** The armour class without armour: this, Dexterity, and an ability for some. */
	unarmoured: { armourClass: number; ability: Ability | null };
	/**
	 * May replace Strength to attack, with any weapon. For those who cast spells it is
	 * the ability they cast with, as some cantrips of the SRD allow, or they could hardly
	 * fight once their spells are used up. This attack stands for all their cantrips.
	 */
	attackAbility: Ability | null;
	/** Of the SRD, without the optional orders of the Cleric and the Druid. */
	training: {
		/** Every class is trained in the simple ones. */
		martialWeapons: "all" | "finesse-or-light" | "light" | "none";
		armour: readonly ArmourCategory[];
	};
};

const UNARMOURED = { armourClass: 10, ability: null };
/** As if the spell Mage Armor were always on. */
const MAGE_ARMOUR = { armourClass: 13, ability: null };

export const CLASS_GEAR: Record<Class, ClassGear> = {
	"srd-2024_barbarian": {
		weapon: {
			key: "srd-2024_greataxe",
			description:
				"Un fer large sur un manche plus haut qu’un enfant. Personne ne vous l’emprunte.",
		},
		armour: null,
		unarmoured: { armourClass: 10, ability: "constitution" },
		attackAbility: null,
		training: { martialWeapons: "all", armour: ["light", "medium"] },
	},
	"srd-2024_bard": {
		weapon: {
			key: "srd-2024_dagger",
			description:
				"Assez fine pour disparaître dans une manche, entre deux chansons.",
		},
		armour: {
			key: "srd-2024_leather-armor",
			description:
				"Un cuir souple, teint et repris bien des fois, qui passe pour un costume de scène.",
		},
		unarmoured: UNARMOURED,
		attackAbility: "charisma",
		training: { martialWeapons: "none", armour: ["light"] },
	},
	"srd-2024_cleric": {
		weapon: {
			key: "srd-2024_mace",
			description: "Une tête de fer à ailettes, bénie avant votre départ.",
		},
		armour: {
			key: "srd-2024_chain-shirt",
			description: "Des anneaux d’acier serrés, à porter sous l’habit.",
		},
		unarmoured: UNARMOURED,
		attackAbility: "wisdom",
		training: { martialWeapons: "none", armour: ["light", "medium"] },
	},
	"srd-2024_druid": {
		weapon: {
			key: "srd-2024_quarterstaff",
			description:
				"Une branche noueuse, tombée d’un arbre que la foudre a épargné.",
		},
		armour: {
			key: "srd-2024_leather-armor",
			description: "Un cuir tanné à l’écorce, qui sent encore la forêt.",
		},
		unarmoured: UNARMOURED,
		attackAbility: "wisdom",
		training: { martialWeapons: "none", armour: ["light"] },
	},
	"srd-2024_sorcerer": {
		weapon: {
			key: "srd-2024_spear",
			description:
				"Une hampe de frêne et une pointe d’acier, pour tenir le danger à distance.",
		},
		armour: null,
		unarmoured: MAGE_ARMOUR,
		attackAbility: "charisma",
		training: { martialWeapons: "none", armour: [] },
	},
	"srd-2024_fighter": {
		weapon: {
			key: "srd-2024_greatsword",
			description:
				"Une longue lame qui demande les deux mains et beaucoup d’entraînement.",
		},
		armour: {
			key: "srd-2024_chain-mail",
			description:
				"Des mailles lourdes sur un vêtement matelassé. Vous en connaissez chaque anneau.",
		},
		unarmoured: UNARMOURED,
		attackAbility: null,
		training: { martialWeapons: "all", armour: ["light", "medium", "heavy"] },
	},
	"srd-2024_wizard": {
		weapon: {
			key: "srd-2024_quarterstaff",
			description: "Un bâton de marche, gravé de vos notes les plus courtes.",
		},
		armour: null,
		unarmoured: MAGE_ARMOUR,
		attackAbility: "intelligence",
		training: { martialWeapons: "none", armour: [] },
	},
	"srd-2024_monk": {
		weapon: {
			key: "srd-2024_spear",
			description:
				"Une lance d’exercice, au bois poli par des milliers de gestes.",
		},
		armour: null,
		unarmoured: { armourClass: 10, ability: "wisdom" },
		attackAbility: "dexterity",
		training: { martialWeapons: "light", armour: [] },
	},
	"srd-2024_warlock": {
		weapon: {
			key: "srd-2024_sickle",
			description:
				"Une lame courbe, froide même au soleil. Elle vous est venue avec le pacte.",
		},
		armour: {
			key: "srd-2024_leather-armor",
			description: "Un cuir sombre, sur lequel aucune tache ne reste.",
		},
		unarmoured: UNARMOURED,
		attackAbility: "charisma",
		training: { martialWeapons: "none", armour: ["light"] },
	},
	"srd-2024_paladin": {
		weapon: {
			key: "srd-2024_longsword",
			description: "La lame sur laquelle vous avez prêté serment.",
		},
		armour: {
			key: "srd-2024_chain-mail",
			description: "Des mailles lourdes, que vous astiquez chaque matin.",
		},
		unarmoured: UNARMOURED,
		attackAbility: null,
		training: { martialWeapons: "all", armour: ["light", "medium", "heavy"] },
	},
	"srd-2024_ranger": {
		weapon: {
			key: "srd-2024_shortsword",
			description: "Une lame légère, qui ne s’accroche pas aux branches.",
		},
		armour: {
			key: "srd-2024_studded-leather-armor",
			description: "Un cuir renforcé de clous, patiné par la pluie.",
		},
		unarmoured: UNARMOURED,
		attackAbility: null,
		training: { martialWeapons: "all", armour: ["light", "medium"] },
	},
	"srd-2024_rogue": {
		weapon: {
			key: "srd-2024_shortsword",
			description: "Une lame au fourreau graissé, qui sort sans un bruit.",
		},
		armour: {
			key: "srd-2024_leather-armor",
			description: "Un cuir mat et souple, sans une boucle qui tinte.",
		},
		unarmoured: UNARMOURED,
		attackAbility: null,
		training: { martialWeapons: "finesse-or-light", armour: ["light"] },
	},
};

/** Only these become loot, so that the hero can use whatever they find. */
export function trainedWeapons(key: Class): WeaponKey[] {
	const { martialWeapons } = CLASS_GEAR[key].training;
	return WEAPON_KEYS.filter((weapon) => {
		const { isMartial, isFinesse, isLight } = WEAPONS[weapon];
		if (!isMartial || martialWeapons === "all") return true;
		if (martialWeapons === "none") return false;
		return isLight || (isFinesse && martialWeapons === "finesse-or-light");
	});
}

/** As for weapons. Some classes have none. */
export function trainedArmours(key: Class): ArmourKey[] {
	const { armour } = CLASS_GEAR[key].training;
	return ARMOUR_KEYS.filter((worn) => armour.includes(ARMOURS[worn].category));
}
