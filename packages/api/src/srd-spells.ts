/**
 * The spells of the SRD 5.2.1 that the game uses, by SRD key, with the names of the
 * official French SRD, and what each class can cast. The descriptions are ours. Nothing
 * here depends on the server, so the web app reads the same table.
 *
 * Never remove or rename an entry: stored Rounds and heroes refer to it by key. The
 * recording of dnd-mcp checks the numbers, see test/srd-spells.test.ts.
 */

import type { Ability, Class } from "./srd";
import type { Creature, Damage } from "./srd-gear";

/** All of level 1. Each does one thing: what else the SRD prints has no effect here. */
export type SpellEffect =
	/** An attack with the spell in place of the weapon. */
	| { kind: "attack"; damage: Damage }
	/** The enemy takes half of it when its saving throw succeeds. */
	| { kind: "save"; ability: keyof Creature["saves"]; damage: Damage }
	/** Never misses. */
	| { kind: "sure"; damage: Damage; damageBonus: number }
	/** With the modifier of the ability to cast. The only one to cast outside a fight. */
	| { kind: "heal"; healing: Damage }
	/** Then the hero attacks. Each of their hits does more, until the fight ends. */
	| { kind: "mark"; damage: Damage }
	/** The hero attacks, and a hit does more. A miss uses nothing up. */
	| { kind: "smite"; damage: Damage };

export type Spell = {
	label: string;
	description: string;
	effect: SpellEffect;
};

export const SPELLS = {
	"srd-2024_guiding-bolt": {
		label: "Rayon traçant",
		description:
			"Un trait de lumière jaillit de votre main, droit sur sa cible.",
		effect: { kind: "attack", damage: { count: 4, sides: 6 } },
	},
	"srd-2024_chromatic-orb": {
		label: "Orbe chromatique",
		description:
			"Une sphère se forme dans votre paume, feu, givre ou foudre, et vous la lancez.",
		effect: { kind: "attack", damage: { count: 3, sides: 8 } },
	},
	"srd-2024_dissonant-whispers": {
		label: "Murmures dissonants",
		description:
			"Une mélodie fausse, que seul votre ennemi entend, et qui fait mal.",
		effect: {
			kind: "save",
			ability: "wisdom",
			damage: { count: 3, sides: 6 },
		},
	},
	"srd-2024_thunderwave": {
		label: "Vague tonnante",
		description: "L’air se tend autour de vous, puis éclate comme un orage.",
		effect: {
			kind: "save",
			ability: "constitution",
			damage: { count: 2, sides: 8 },
		},
	},
	"srd-2024_burning-hands": {
		label: "Mains brûlantes",
		description: "Vous écartez les doigts, et une nappe de flammes en sort.",
		effect: {
			kind: "save",
			ability: "dexterity",
			damage: { count: 3, sides: 6 },
		},
	},
	"srd-2024_magic-missile": {
		label: "Projectile magique",
		description:
			"Trois fléchettes de lumière, qui trouvent seules leur chemin.",
		effect: {
			kind: "sure",
			damage: { count: 3, sides: 4 },
			damageBonus: 3,
		},
	},
	"srd-2024_cure-wounds": {
		label: "Soins",
		description: "Vous posez la main sur la plaie, et elle se referme.",
		effect: { kind: "heal", healing: { count: 2, sides: 8 } },
	},
	"srd-2024_hex": {
		label: "Maléfice",
		description: "Un mot à voix basse, et chaque blessure s’envenime.",
		effect: { kind: "mark", damage: { count: 1, sides: 6 } },
	},
	"srd-2024_hunters-mark": {
		label: "Marque du chasseur",
		description:
			"Votre proie ne le sait pas encore, mais vous voyez ses failles.",
		effect: { kind: "mark", damage: { count: 1, sides: 6 } },
	},
	"srd-2024_divine-smite": {
		label: "Châtiment divin",
		description: "Votre arme s’embrase de lumière au moment où elle touche.",
		effect: { kind: "smite", damage: { count: 2, sides: 8 } },
	},
} as const satisfies Record<string, Spell>;

export type SpellKey = keyof typeof SPELLS;

export const SPELL_KEYS = Object.keys(SPELLS) as SpellKey[];

export type ClassMagic = {
	/** The ability to cast with. */
	ability: Ability;
	/** How many spells the hero can cast before they rest: the slots of level 1. */
	slots: number;
	/** When these come back: with each Chapter, or as soon as a fight is over too. */
	rest: "chapter" | "fight";
	spells: readonly SpellKey[];
};

/**
 * At level 1. Null for a class without magic. The cantrips are not here: those who live
 * by their magic already attack with it, see `attackAbility` in `CLASS_GEAR`.
 */
export const CLASS_MAGIC: Record<Class, ClassMagic | null> = {
	"srd-2024_barbarian": null,
	"srd-2024_bard": {
		ability: "charisma",
		slots: 2,
		rest: "chapter",
		spells: ["srd-2024_dissonant-whispers", "srd-2024_cure-wounds"],
	},
	"srd-2024_cleric": {
		ability: "wisdom",
		slots: 2,
		rest: "chapter",
		spells: ["srd-2024_guiding-bolt", "srd-2024_cure-wounds"],
	},
	"srd-2024_druid": {
		ability: "wisdom",
		slots: 2,
		rest: "chapter",
		spells: ["srd-2024_thunderwave", "srd-2024_cure-wounds"],
	},
	"srd-2024_sorcerer": {
		ability: "charisma",
		slots: 2,
		rest: "chapter",
		spells: ["srd-2024_chromatic-orb", "srd-2024_burning-hands"],
	},
	"srd-2024_fighter": null,
	"srd-2024_wizard": {
		ability: "intelligence",
		slots: 2,
		rest: "chapter",
		spells: ["srd-2024_magic-missile", "srd-2024_chromatic-orb"],
	},
	"srd-2024_monk": null,
	"srd-2024_warlock": {
		ability: "charisma",
		slots: 1,
		rest: "fight",
		spells: ["srd-2024_hex"],
	},
	"srd-2024_paladin": {
		ability: "charisma",
		slots: 2,
		rest: "chapter",
		spells: ["srd-2024_divine-smite", "srd-2024_cure-wounds"],
	},
	"srd-2024_ranger": {
		ability: "wisdom",
		slots: 2,
		rest: "chapter",
		spells: ["srd-2024_hunters-mark", "srd-2024_cure-wounds"],
	},
	"srd-2024_rogue": null,
};
