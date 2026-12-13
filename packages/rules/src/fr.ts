import { ABILITIES } from "./abilities";
import {
	BACKGROUNDS,
	CLASSES,
	DAMAGE_TYPES,
	ITEMS,
	MONSTERS,
	SKILLS,
	SPECIES,
	SPELLS,
} from "./data";
import { RANGE_BANDS } from "./range-band";

/**
 * Server-owned French term table keyed by English SRD id. Labels only:
 * definitions stay in structured data. Single source for GM context,
 * structured-data labels and Player UI.
 *
 * Audited against the official French SRD 5.2.1 (FR_SRD_CC_v5.2.1.pdf,
 * https://www.dndbeyond.com/srd). Damage-type labels follow the SRD table
 * (plural adjectives: "Contondants", "Nécrotiques").
 */
export type TermKind =
	| "ability"
	| "skill"
	| "damage-type"
	| "range-band"
	| "species"
	| "background"
	| "class"
	| "spell"
	| "item"
	| "monster";

const FR: Record<TermKind, Record<string, string>> = {
	ability: {
		str: "Force",
		dex: "Dextérité",
		con: "Constitution",
		int: "Intelligence",
		wis: "Sagesse",
		cha: "Charisme",
	},
	skill: {
		acrobatics: "Acrobaties",
		"animal-handling": "Dressage",
		arcana: "Arcanes",
		athletics: "Athlétisme",
		deception: "Tromperie",
		history: "Histoire",
		insight: "Intuition",
		intimidation: "Intimidation",
		investigation: "Investigation",
		medicine: "Médecine",
		nature: "Nature",
		perception: "Perception",
		performance: "Représentation",
		persuasion: "Persuasion",
		religion: "Religion",
		"sleight-of-hand": "Escamotage",
		stealth: "Discrétion",
		survival: "Survie",
	},
	"damage-type": {
		acid: "Acide",
		bludgeoning: "Contondants",
		cold: "Froid",
		fire: "Feu",
		force: "Force",
		lightning: "Foudre",
		necrotic: "Nécrotiques",
		piercing: "Perforants",
		poison: "Poison",
		radiant: "Radiants",
		slashing: "Tranchants",
		thunder: "Tonnerre",
	},
	"range-band": { engaged: "Au contact", near: "Proche", far: "Lointain" },
	species: {
		dragonborn: "Drakéide",
		dwarf: "Nain",
		elf: "Elfe",
		gnome: "Gnome",
		goliath: "Goliath",
		halfling: "Halfelin",
		human: "Humain",
		orc: "Orc",
		tiefling: "Tieffelin",
	},
	background: {
		acolyte: "Acolyte",
		criminal: "Criminel",
		sage: "Sage",
		soldier: "Soldat",
	},
	class: {
		fighter: "Guerrier",
		rogue: "Roublard",
		cleric: "Clerc",
		wizard: "Magicien",
	},
	spell: {
		"fire-bolt": "Trait de feu",
		"ray-of-frost": "Rayon de givre",
		"shocking-grasp": "Poigne électrique",
		"sacred-flame": "Flamme sacrée",
		guidance: "Assistance",
		light: "Lumière",
		"mage-hand": "Main du mage",
		"minor-illusion": "Illusion mineure",
		prestidigitation: "Prestidigitation",
		thaumaturgy: "Thaumaturgie",
		"spare-the-dying": "Stabilisation",
		"magic-missile": "Projectile magique",
		"burning-hands": "Mains brûlantes",
		thunderwave: "Vague tonnante",
		"guiding-bolt": "Rayon traçant",
		"cure-wounds": "Soins",
		"healing-word": "Mot de guérison",
		shield: "Bouclier",
		sleep: "Sommeil",
		"mage-armor": "Armure du mage",
		"detect-magic": "Détection de la magie",
		"charm-person": "Charme-personne",
		bless: "Bénédiction",
		bane: "Imprécation",
		command: "Injonction",
		"shield-of-faith": "Bouclier de la foi",
		sanctuary: "Sanctuaire",
		"protection-from-evil-and-good": "Protection contre le mal et le bien",
		identify: "Identification",
		"feather-fall": "Feuille morte",
		"scorching-ray": "Rayon ardent",
		"spiritual-weapon": "Arme spirituelle",
		"misty-step": "Foulée brumeuse",
		"hold-person": "Immobilisation de personne",
		invisibility: "Invisibilité",
		web: "Toile d'araignée",
		"lesser-restoration": "Restauration partielle",
		aid: "Aide",
		"mirror-image": "Image miroir",
		fireball: "Boule de feu",
		"lightning-bolt": "Éclair",
		"spirit-guardians": "Esprits gardiens",
		counterspell: "Contresort",
		fly: "Vol",
		revivify: "Retour à la vie",
		"dispel-magic": "Dissipation de la magie",
		haste: "Hâte",
	},
	item: {
		club: "Gourdin",
		dagger: "Dague",
		handaxe: "Hachette",
		mace: "Masse d'armes",
		quarterstaff: "Bâton de combat",
		spear: "Lance",
		"light-crossbow": "Arbalète légère",
		shortbow: "Arc court",
		battleaxe: "Hache d'armes",
		greataxe: "Hache à deux mains",
		greatsword: "Épée à deux mains",
		longsword: "Épée longue",
		rapier: "Rapière",
		shortsword: "Épée courte",
		warhammer: "Marteau de guerre",
		longbow: "Arc long",
		"padded-armor": "Armure matelassée",
		"leather-armor": "Armure de cuir",
		"studded-leather-armor": "Armure de cuir clouté",
		"chain-shirt": "Chemise de mailles",
		"scale-mail": "Armure d'écailles",
		breastplate: "Cuirasse",
		"half-plate-armor": "Demi-plate",
		"ring-mail": "Broigne",
		"chain-mail": "Cotte de mailles",
		"splint-armor": "Clibanion",
		"plate-armor": "Harnois",
		shield: "Bouclier",
		"potion-of-healing": "Potion de guérison",
		"thieves-tools": "Outils de voleur",
		"holy-symbol": "Symbole sacré",
		"arcane-focus": "Focaliseur arcanique",
		rope: "Corde",
		torch: "Torche",
		"healers-kit": "Trousse de soins",
	},
	monster: {
		"giant-rat": "Rat géant",
		"goblin-warrior": "Combattant gobelin",
		bandit: "Bandit",
		cultist: "Sectateur",
		skeleton: "Squelette",
		zombie: "Zombi",
		wolf: "Loup",
		"giant-spider": "Araignée géante",
		ogre: "Ogre",
	},
};

export type FrenchLookup =
	| { found: true; kind: TermKind; id: string; label: string }
	| { found: false; kind: TermKind; id: string };

/** A miss is explicit so callers paraphrase instead of inventing a term. */
export function frenchLabel(kind: TermKind, id: string): FrenchLookup {
	const label = Object.hasOwn(FR[kind], id) ? FR[kind][id] : undefined;
	return label === undefined
		? { found: false, kind, id }
		: { found: true, kind, id, label };
}

/** Every id that must have a label; used by tests to catch drift. */
export function requiredTerms(): [TermKind, string][] {
	return [
		...ABILITIES.map((i): [TermKind, string] => ["ability", i]),
		...Object.keys(SKILLS).map((i): [TermKind, string] => ["skill", i]),
		...DAMAGE_TYPES.map((i): [TermKind, string] => ["damage-type", i]),
		...RANGE_BANDS.map((i): [TermKind, string] => ["range-band", i]),
		...SPECIES.map((e): [TermKind, string] => ["species", e.id]),
		...BACKGROUNDS.map((e): [TermKind, string] => ["background", e.id]),
		...CLASSES.map((e): [TermKind, string] => ["class", e.id]),
		...SPELLS.map((e): [TermKind, string] => ["spell", e.id]),
		...ITEMS.map((e): [TermKind, string] => ["item", e.id]),
		...MONSTERS.map((e): [TermKind, string] => ["monster", e.id]),
	];
}
