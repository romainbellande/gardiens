/**
 * The parts of the 2024 SRD the game uses, by SRD key, with the terms of the
 * official French SRD 5.2.1. The descriptions are ours. Nothing here depends on
 * the server, so the web app reads the same table.
 */

/** In the order of the SRD. */
export const ABILITIES = {
	strength: "Force",
	dexterity: "Dextérité",
	constitution: "Constitution",
	intelligence: "Intelligence",
	wisdom: "Sagesse",
	charisma: "Charisme",
} as const;

/**
 * Each with the ability it depends on, and what it is good for, for a Player who
 * knows none of the rules.
 */
export const SKILLS = {
	acrobatics: {
		label: "Acrobaties",
		ability: "dexterity",
		description:
			"Garder l’équilibre, rouler, se faufiler, retomber sur ses pieds.",
	},
	"animal-handling": {
		label: "Dressage",
		ability: "wisdom",
		description: "Calmer une bête, la guider, deviner ce qu’elle va faire.",
	},
	arcana: {
		label: "Arcanes",
		ability: "intelligence",
		description: "Reconnaître un sort, un symbole, une créature magique.",
	},
	athletics: {
		label: "Athlétisme",
		ability: "strength",
		description: "Grimper, nager, sauter loin, lutter à mains nues.",
	},
	deception: {
		label: "Tromperie",
		ability: "charisma",
		description: "Mentir sans ciller, donner le change, brouiller les pistes.",
	},
	history: {
		label: "Histoire",
		ability: "intelligence",
		description:
			"Se souvenir des guerres, des royaumes et des peuples disparus.",
	},
	insight: {
		label: "Intuition",
		ability: "wisdom",
		description: "Flairer un mensonge, lire une intention dans un geste.",
	},
	intimidation: {
		label: "Intimidation",
		ability: "charisma",
		description: "Faire céder par la menace ou par la seule présence.",
	},
	investigation: {
		label: "Investigation",
		ability: "intelligence",
		description: "Fouiller, relever les indices, en tirer des conclusions.",
	},
	medicine: {
		label: "Médecine",
		ability: "wisdom",
		description:
			"Soigner une plaie, reconnaître un mal ou la cause d’une mort.",
	},
	nature: {
		label: "Nature",
		ability: "intelligence",
		description: "Connaître les plantes, les bêtes, le temps et le terrain.",
	},
	perception: {
		label: "Perception",
		ability: "wisdom",
		description: "Voir, entendre et sentir ce qui échappe aux autres.",
	},
	performance: {
		label: "Représentation",
		ability: "charisma",
		description: "Captiver un public par le chant, le jeu ou le récit.",
	},
	persuasion: {
		label: "Persuasion",
		ability: "charisma",
		description: "Convaincre avec tact et de bonne foi.",
	},
	religion: {
		label: "Religion",
		ability: "intelligence",
		description: "Connaître les dieux, les rites et les cultes.",
	},
	"sleight-of-hand": {
		label: "Escamotage",
		ability: "dexterity",
		description:
			"Faire les poches, cacher un objet sur soi, occuper le regard ailleurs.",
	},
	stealth: {
		label: "Discrétion",
		ability: "dexterity",
		description: "Se déplacer sans bruit, se cacher, passer inaperçu.",
	},
	survival: {
		label: "Survie",
		ability: "wisdom",
		description: "Suivre une piste, trouver à manger, ne pas se perdre.",
	},
} as const;

/** Every class of the SRD, with one line for a Player who knows none of the rules. */
export const CLASSES = {
	"srd-2024_barbarian": {
		label: "Barbare",
		description:
			"La rage décuple vos forces et vous garde debout quand les autres tombent.",
	},
	"srd-2024_bard": {
		label: "Barde",
		description:
			"Musique et belles paroles portent votre magie. Vous charmez, vous encouragez, vous touchez à tout.",
	},
	"srd-2024_cleric": {
		label: "Clerc",
		description:
			"Une puissance divine répond à vos prières. Vous soignez, vous protégez, vous châtiez en son nom.",
	},
	"srd-2024_druid": {
		label: "Druide",
		description:
			"Votre magie vient de la nature : les bêtes, les plantes et l’orage vous écoutent.",
	},
	"srd-2024_sorcerer": {
		label: "Ensorceleur",
		description:
			"Personne ne vous a enseigné la magie : elle coule dans vos veines depuis la naissance.",
	},
	"srd-2024_fighter": {
		label: "Guerrier",
		description:
			"Le combat est votre métier. Aucune arme, aucune armure ne vous est étrangère.",
	},
	"srd-2024_wizard": {
		label: "Magicien",
		description:
			"Vous avez appris la magie dans les livres. Votre corps est fragile, votre savoir redoutable.",
	},
	"srd-2024_monk": {
		label: "Moine",
		description:
			"Votre corps est votre arme : de la discipline, de la vitesse et des coups portés à mains nues.",
	},
	"srd-2024_warlock": {
		label: "Occultiste",
		description:
			"Vos pouvoirs vous viennent d’un pacte avec une entité mystérieuse, qui n’oublie pas ses débiteurs.",
	},
	"srd-2024_paladin": {
		label: "Paladin",
		description:
			"Un serment sacré guide votre bras. Vous combattez en armure et vous soignez les vôtres.",
	},
	"srd-2024_ranger": {
		label: "Rôdeur",
		description:
			"Vous pistez, vous chassez et vous survivez loin des villes, avec un peu de magie de la nature.",
	},
	"srd-2024_rogue": {
		label: "Roublard",
		description:
			"Discrétion, adresse et ruse : vous agissez là où personne ne regarde.",
	},
} as const;

export const BACKGROUNDS = {
	"srd-2024_acolyte": {
		label: "Acolyte",
		description:
			"Vous avez servi dans un temple. Vous en connaissez les rites, et vous savez lire dans les cœurs.",
	},
	"srd-2024_criminal": {
		label: "Criminel",
		description:
			"Vous avez vécu de vols et de combines. Il vous en reste des doigts agiles et un pas silencieux.",
	},
	"srd-2024_sage": {
		label: "Sage",
		description:
			"Vous avez passé des années dans les livres. L’histoire et la magie vous ont livré bien des secrets.",
	},
	"srd-2024_soldier": {
		label: "Soldat",
		description:
			"Vous avez connu la guerre et ses marches forcées. Vous y avez gagné un corps endurci et un regard qui impose le respect.",
	},
} as const;

export type Ability = keyof typeof ABILITIES;
export type Skill = keyof typeof SKILLS;
export type Class = keyof typeof CLASSES;
export type Background = keyof typeof BACKGROUNDS;

export const ABILITY_KEYS = Object.keys(ABILITIES) as Ability[];
export const SKILL_KEYS = Object.keys(SKILLS) as Skill[];
export const CLASS_KEYS = Object.keys(CLASSES) as Class[];
export const BACKGROUND_KEYS = Object.keys(BACKGROUNDS) as Background[];

/** The rules of a race. Lores name the races, so these have no label. */
export const SPECIES_KEYS = [
	"srd-2024_dragonborn",
	"srd-2024_dwarf",
	"srd-2024_elf",
	"srd-2024_gnome",
	"srd-2024_goliath",
	"srd-2024_halfling",
	"srd-2024_human",
	"srd-2024_orc",
	"srd-2024_tiefling",
] as const;

export type Species = (typeof SPECIES_KEYS)[number];
