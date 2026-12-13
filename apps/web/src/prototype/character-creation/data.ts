// PROTOTYPE — throwaway. Character creation flow (wayfinder ticket #15).
// French SRD 5.2.1 terms are approximate: check them against the official French SRD
// before anything ships. Spells are a placeholder subset of the ~40 curated spells.

export type Ability = "for" | "dex" | "con" | "int" | "sag" | "cha";

export const ABILITIES: {
	id: Ability;
	name: string;
	short: string;
	help: string;
}[] = [
	{
		id: "for",
		name: "Force",
		short: "FOR",
		help: "Puissance physique : frapper fort, soulever, grimper.",
	},
	{
		id: "dex",
		name: "Dextérité",
		short: "DEX",
		help: "Agilité et réflexes : esquiver, viser, se faufiler.",
	},
	{
		id: "con",
		name: "Constitution",
		short: "CON",
		help: "Endurance : vos points de vie en dépendent.",
	},
	{
		id: "int",
		name: "Intelligence",
		short: "INT",
		help: "Mémoire et raisonnement : la magie du magicien.",
	},
	{
		id: "sag",
		name: "Sagesse",
		short: "SAG",
		help: "Perception et intuition : la magie du clerc.",
	},
	{
		id: "cha",
		name: "Charisme",
		short: "CHA",
		help: "Présence et force de persuasion.",
	},
];

export type ClassId = "guerrier" | "roublard" | "clerc" | "magicien";

export interface ClassDef {
	id: ClassId;
	name: string;
	pitch: string;
	forNewcomers: string;
	hitDie: number;
	primary: Ability[];
	saves: Ability[];
	recommendedArray: Record<Ability, number>;
	recommendedBackground: BackgroundId;
	skillsToPick: number;
	skillOptions: string[];
	subclass: string;
	casts: boolean;
	equipment: {
		id: string;
		label: string;
		items: string;
		recommended?: boolean;
	}[];
	features: { level: number; name: string; text: string }[];
}

export const CLASSES: ClassDef[] = [
	{
		id: "guerrier",
		name: "Guerrier",
		pitch: "Maître des armes et des armures, au cœur de la mêlée.",
		forNewcomers:
			"Le plus simple pour commencer : beaucoup de points de vie, peu de règles à retenir.",
		hitDie: 10,
		primary: ["for", "dex"],
		saves: ["for", "con"],
		recommendedArray: { for: 15, dex: 13, con: 14, int: 8, sag: 12, cha: 10 },
		recommendedBackground: "soldat",
		skillsToPick: 2,
		skillOptions: [
			"Acrobaties",
			"Athlétisme",
			"Dressage",
			"Histoire",
			"Intimidation",
			"Intuition",
			"Perception",
			"Persuasion",
			"Survie",
		],
		subclass: "Champion",
		casts: false,
		equipment: [
			{
				id: "A",
				label: "Lourd",
				items:
					"Cotte de mailles, épée à deux mains, fléau, 8 javelines, sac d'exploration souterraine, 4 po",
				recommended: true,
			},
			{
				id: "B",
				label: "Mobile",
				items:
					"Armure de cuir clouté, cimeterre, épée courte, arc long, 20 flèches, carquois, sac d'exploration souterraine, 11 po",
			},
			{
				id: "C",
				label: "Or seul",
				items:
					"155 po (rien à acheter maintenant : le MJ en tient compte dans le récit)",
			},
		],
		features: [
			{
				level: 1,
				name: "Style de combat",
				text: "Un bonus permanent selon votre façon de vous battre.",
			},
			{
				level: 1,
				name: "Second souffle",
				text: "Récupérez des points de vie en pleine bataille.",
			},
			{
				level: 1,
				name: "Maîtrise des armes",
				text: "Débloque la botte spéciale de 3 armes.",
			},
			{
				level: 2,
				name: "Fougue",
				text: "Une action supplémentaire, une fois par repos.",
			},
			{
				level: 3,
				name: "Sous-classe : Champion",
				text: "Coups critiques sur 19–20.",
			},
			{
				level: 4,
				name: "Amélioration de caractéristiques",
				text: "+2 / +1+1, ou un don.",
			},
			{
				level: 5,
				name: "Attaque supplémentaire",
				text: "Deux attaques par action d'attaque.",
			},
		],
	},
	{
		id: "roublard",
		name: "Roublard",
		pitch: "Discret, précis, toujours là où on ne l'attend pas.",
		forNewcomers: "Pour qui aime les plans malins et les coups décisifs.",
		hitDie: 8,
		primary: ["dex"],
		saves: ["dex", "int"],
		recommendedArray: { for: 8, dex: 15, con: 14, int: 13, sag: 12, cha: 10 },
		recommendedBackground: "criminel",
		skillsToPick: 4,
		skillOptions: [
			"Acrobaties",
			"Athlétisme",
			"Discrétion",
			"Escamotage",
			"Intimidation",
			"Intuition",
			"Investigation",
			"Perception",
			"Persuasion",
			"Représentation",
			"Tromperie",
		],
		subclass: "Voleur",
		casts: false,
		equipment: [
			{
				id: "A",
				label: "Cambrioleur",
				items:
					"Armure de cuir, 2 dagues, épée courte, arc court, 20 flèches, carquois, outils de voleur, sac de cambrioleur, 8 po",
				recommended: true,
			},
			{
				id: "B",
				label: "Or seul",
				items: "100 po (rien à acheter maintenant)",
			},
		],
		features: [
			{
				level: 1,
				name: "Attaque sournoise",
				text: "Dégâts en plus quand vous avez l'avantage ou un allié à côté.",
			},
			{
				level: 1,
				name: "Expertise",
				text: "Double maîtrise dans deux compétences.",
			},
			{ level: 1, name: "Argot des voleurs", text: "Un langage secret." },
			{
				level: 2,
				name: "Ruse",
				text: "Foncer, Se désengager ou Se cacher en action bonus.",
			},
			{
				level: 3,
				name: "Sous-classe : Voleur",
				text: "Mains lestes, grimpeur hors pair.",
			},
			{
				level: 4,
				name: "Amélioration de caractéristiques",
				text: "+2 / +1+1, ou un don.",
			},
			{
				level: 5,
				name: "Esquive instinctive",
				text: "Réaction : divise par deux les dégâts d'une attaque.",
			},
		],
	},
	{
		id: "clerc",
		name: "Clerc",
		pitch: "Serviteur d'une puissance divine, soigne et protège.",
		forNewcomers:
			"Le soutien du groupe : soins, protections, et une bonne armure.",
		hitDie: 8,
		primary: ["sag"],
		saves: ["sag", "cha"],
		recommendedArray: { for: 13, dex: 10, con: 14, int: 8, sag: 15, cha: 12 },
		recommendedBackground: "acolyte",
		skillsToPick: 2,
		skillOptions: [
			"Histoire",
			"Intuition",
			"Médecine",
			"Persuasion",
			"Religion",
		],
		subclass: "Domaine de la Vie",
		casts: true,
		equipment: [
			{
				id: "A",
				label: "Prêtre combattant",
				items:
					"Chemise de mailles, bouclier, masse d'armes, symbole sacré, sac d'ecclésiastique, 7 po",
				recommended: true,
			},
			{
				id: "B",
				label: "Or seul",
				items: "110 po (rien à acheter maintenant)",
			},
		],
		features: [
			{
				level: 1,
				name: "Incantation",
				text: "Prépare des sorts de clerc chaque matin.",
			},
			{
				level: 1,
				name: "Ordre divin",
				text: "Protecteur (armure lourde, armes de guerre) ou Thaumaturge (un tour de magie en plus).",
			},
			{
				level: 2,
				name: "Conduit divin",
				text: "Renvoi des morts-vivants, Étincelle divine.",
			},
			{
				level: 3,
				name: "Sous-classe : Domaine de la Vie",
				text: "Vos soins sont plus puissants.",
			},
			{
				level: 4,
				name: "Amélioration de caractéristiques",
				text: "+2 / +1+1, ou un don.",
			},
			{
				level: 5,
				name: "Sorts du 3e niveau",
				text: "Dont Revigorer, si le MJ l'autorise.",
			},
		],
	},
	{
		id: "magicien",
		name: "Magicien",
		pitch: "Érudit des arcanes, son grimoire est son arme.",
		forNewcomers:
			"Fragile mais redoutable : beaucoup de choix à faire à chaque Round.",
		hitDie: 6,
		primary: ["int"],
		saves: ["int", "sag"],
		recommendedArray: { for: 8, dex: 14, con: 13, int: 15, sag: 12, cha: 10 },
		recommendedBackground: "sage",
		skillsToPick: 2,
		skillOptions: [
			"Arcanes",
			"Histoire",
			"Intuition",
			"Investigation",
			"Médecine",
			"Religion",
		],
		subclass: "Évocateur",
		casts: true,
		equipment: [
			{
				id: "A",
				label: "Érudit",
				items:
					"2 dagues, focaliseur arcanique (bâton), robe, grimoire, sac d'érudit, 5 po",
				recommended: true,
			},
			{ id: "B", label: "Or seul", items: "55 po (rien à acheter maintenant)" },
		],
		features: [
			{
				level: 1,
				name: "Incantation",
				text: "Un grimoire de 6 sorts, en prépare quelques-uns chaque matin.",
			},
			{
				level: 1,
				name: "Restauration arcanique",
				text: "Récupère des emplacements de sort au repos court.",
			},
			{
				level: 2,
				name: "Érudit",
				text: "Expertise dans une compétence de savoir.",
			},
			{
				level: 3,
				name: "Sous-classe : Évocateur",
				text: "Sculpte vos sorts pour épargner vos alliés.",
			},
			{
				level: 4,
				name: "Amélioration de caractéristiques",
				text: "+2 / +1+1, ou un don.",
			},
			{
				level: 5,
				name: "Sorts du 3e niveau",
				text: "Boule de feu, Contresort…",
			},
		],
	},
];

export type SpeciesId =
	| "drakeide"
	| "elfe"
	| "gnome"
	| "goliath"
	| "halfelin"
	| "humain"
	| "nain"
	| "orc"
	| "tieffelin";

export const SPECIES: {
	id: SpeciesId;
	name: string;
	size: string;
	speed: string;
	traits: string[];
	lineage?: string[];
}[] = [
	{
		id: "humain",
		name: "Humain",
		size: "M ou P",
		speed: "9 m",
		traits: [
			"Ingénieux : Inspiration héroïque à chaque repos long",
			"Doué : une compétence en plus",
			"Polyvalent : un don d'origine en plus",
		],
	},
	{
		id: "elfe",
		name: "Elfe",
		size: "M",
		speed: "9 m",
		traits: [
			"Vision dans le noir 18 m",
			"Ascendance féerique",
			"Sens aiguisés",
			"Transe",
		],
		lineage: ["Drow", "Haut-elfe", "Elfe sylvestre"],
	},
	{
		id: "nain",
		name: "Nain",
		size: "M",
		speed: "9 m",
		traits: [
			"Vision dans le noir 36 m",
			"Résistance naine (poison)",
			"Robustesse naine (+1 PV par niveau)",
			"Connaissance de la pierre",
		],
	},
	{
		id: "halfelin",
		name: "Halfelin",
		size: "P",
		speed: "9 m",
		traits: [
			"Brave",
			"Agilité halfeline",
			"Chanceux (relancer les 1)",
			"Discrétion naturelle",
		],
	},
	{
		id: "drakeide",
		name: "Drakéide",
		size: "M",
		speed: "9 m",
		traits: [
			"Ascendance draconique",
			"Souffle",
			"Résistance aux dégâts",
			"Vision dans le noir 18 m",
			"Vol draconique (niveau 5)",
		],
		lineage: [
			"Bleu",
			"Rouge",
			"Vert",
			"Noir",
			"Blanc",
			"Or",
			"Argent",
			"Bronze",
			"Cuivre",
			"Airain",
		],
	},
	{
		id: "gnome",
		name: "Gnome",
		size: "P",
		speed: "9 m",
		traits: ["Vision dans le noir 18 m", "Ruse gnome", "Lignée gnome"],
		lineage: ["Gnome des forêts", "Gnome des roches"],
	},
	{
		id: "goliath",
		name: "Goliath",
		size: "M",
		speed: "10,5 m",
		traits: [
			"Ascendance géante",
			"Forme imposante (niveau 5)",
			"Carrure puissante",
		],
		lineage: ["Nuages", "Feu", "Givre", "Collines", "Pierre", "Tempête"],
	},
	{
		id: "orc",
		name: "Orc",
		size: "M",
		speed: "9 m",
		traits: [
			"Poussée d'adrénaline",
			"Vision dans le noir 36 m",
			"Endurance implacable",
		],
	},
	{
		id: "tieffelin",
		name: "Tieffelin",
		size: "M ou P",
		speed: "9 m",
		traits: [
			"Vision dans le noir 18 m",
			"Héritage fiélon",
			"Présence d'outre-monde (Thaumaturgie)",
		],
		lineage: ["Abyssal", "Chthonien", "Infernal"],
	},
];

export type BackgroundId = "acolyte" | "criminel" | "sage" | "soldat";

export const BACKGROUNDS: {
	id: BackgroundId;
	name: string;
	abilities: [Ability, Ability, Ability];
	feat: string;
	featText: string;
	skills: string[];
	tool: string;
	equipment: string;
	storySeed: string;
}[] = [
	{
		id: "acolyte",
		name: "Acolyte",
		abilities: ["int", "sag", "cha"],
		feat: "Initié à la magie (clerc)",
		featText: "Deux tours de magie et un sort du 1er niveau de clerc.",
		skills: ["Intuition", "Religion"],
		tool: "Matériel de calligraphie",
		equipment:
			"Matériel de calligraphie, livre de prières, symbole sacré, parchemin, robe, 8 po",
		storySeed: "Vous avez servi dans un temple.",
	},
	{
		id: "criminel",
		name: "Criminel",
		abilities: ["dex", "con", "int"],
		feat: "Vigilant",
		featText: "Bonus à l'initiative, on ne vous surprend pas.",
		skills: ["Escamotage", "Discrétion"],
		tool: "Outils de voleur",
		equipment:
			"2 dagues, outils de voleur, pied-de-biche, 2 bourses, vêtements de voyage, 16 po",
		storySeed: "Vous avez vécu en marge de la loi.",
	},
	{
		id: "sage",
		name: "Sage",
		abilities: ["con", "int", "sag"],
		feat: "Initié à la magie (magicien)",
		featText: "Deux tours de magie et un sort du 1er niveau de magicien.",
		skills: ["Arcanes", "Histoire"],
		tool: "Matériel de calligraphie",
		equipment:
			"Bâton, matériel de calligraphie, livre d'histoire, parchemin, robe, 8 po",
		storySeed: "Vous avez passé des années dans les livres.",
	},
	{
		id: "soldat",
		name: "Soldat",
		abilities: ["for", "dex", "con"],
		feat: "Attaquant sauvage",
		featText:
			"Une fois par tour, relancez les dés de dégâts d'une arme et gardez le meilleur.",
		skills: ["Athlétisme", "Intimidation"],
		tool: "Jeu (dés, cartes…)",
		equipment:
			"Lance, arc court, 20 flèches, jeu, trousse de soins, carquois, vêtements de voyage, 14 po",
		storySeed: "Vous avez porté l'uniforme.",
	},
];

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
export const POINT_BUY_COST: Record<number, number> = {
	8: 0,
	9: 1,
	10: 2,
	11: 3,
	12: 4,
	13: 5,
	14: 7,
	15: 9,
};

export interface Spell {
	id: string;
	name: string;
	level: 0 | 1 | 2 | 3;
	classes: ("clerc" | "magicien")[];
	text: string;
	recommended?: boolean;
	reaction?: boolean;
}

export const SPELLS: Spell[] = [
	{
		id: "trait-de-feu",
		name: "Trait de feu",
		level: 0,
		classes: ["magicien"],
		text: "Attaque à distance, 1d10 feu.",
		recommended: true,
	},
	{
		id: "main-du-mage",
		name: "Main de mage",
		level: 0,
		classes: ["magicien"],
		text: "Une main spectrale manipule les objets.",
		recommended: true,
	},
	{
		id: "rayon-de-givre",
		name: "Rayon de givre",
		level: 0,
		classes: ["magicien"],
		text: "1d8 froid, ralentit la cible.",
	},
	{
		id: "poigne",
		name: "Poigne électrique",
		level: 0,
		classes: ["magicien"],
		text: "1d8 foudre au corps à corps, la cible perd sa réaction.",
	},
	{
		id: "prestidigitation",
		name: "Prestidigitation",
		level: 0,
		classes: ["magicien"],
		text: "Petits effets magiques.",
	},
	{
		id: "lumiere",
		name: "Lumière",
		level: 0,
		classes: ["magicien", "clerc"],
		text: "Un objet brille comme une torche.",
		recommended: true,
	},
	{
		id: "flamme-sacree",
		name: "Flamme sacrée",
		level: 0,
		classes: ["clerc"],
		text: "Jet de sauvegarde de DEX ou 1d8 radiant.",
		recommended: true,
	},
	{
		id: "assistance",
		name: "Assistance",
		level: 0,
		classes: ["clerc"],
		text: "+1d4 à un test de caractéristique d'un allié.",
		recommended: true,
	},
	{
		id: "thaumaturgie",
		name: "Thaumaturgie",
		level: 0,
		classes: ["clerc"],
		text: "Voix tonnante, flammes vacillantes…",
	},
	{
		id: "epargner",
		name: "Épargner les mourants",
		level: 0,
		classes: ["clerc"],
		text: "Stabilise une créature à 0 PV.",
	},
	{
		id: "projectile",
		name: "Projectile magique",
		level: 1,
		classes: ["magicien"],
		text: "3 fléchettes, touchent toujours, 1d4+1 chacune.",
		recommended: true,
	},
	{
		id: "bouclier",
		name: "Bouclier",
		level: 1,
		classes: ["magicien"],
		text: "Réaction : +5 CA jusqu'à votre prochain tour.",
		recommended: true,
		reaction: true,
	},
	{
		id: "armure-mage",
		name: "Armure de mage",
		level: 1,
		classes: ["magicien"],
		text: "CA 13 + DEX pendant 8 heures.",
		recommended: true,
	},
	{
		id: "sommeil",
		name: "Sommeil",
		level: 1,
		classes: ["magicien"],
		text: "Endort les créatures d'une zone.",
		recommended: true,
	},
	{
		id: "mains-brulantes",
		name: "Mains brûlantes",
		level: 1,
		classes: ["magicien"],
		text: "Cône de feu, 3d6.",
		recommended: true,
	},
	{
		id: "detection-magie",
		name: "Détection de la magie",
		level: 1,
		classes: ["magicien", "clerc"],
		text: "Sent la magie proche (rituel).",
		recommended: true,
	},
	{
		id: "feuille-morte",
		name: "Feuille morte",
		level: 1,
		classes: ["magicien"],
		text: "Réaction : ralentit une chute.",
		reaction: true,
	},
	{
		id: "graisse",
		name: "Graisse",
		level: 1,
		classes: ["magicien"],
		text: "Sol glissant, les créatures tombent.",
	},
	{
		id: "charme",
		name: "Charme-personne",
		level: 1,
		classes: ["magicien"],
		text: "Une personne vous considère comme un ami.",
	},
	{
		id: "soins",
		name: "Soins",
		level: 1,
		classes: ["clerc"],
		text: "Rend 2d8 + SAG PV au toucher.",
		recommended: true,
	},
	{
		id: "mot-guerison",
		name: "Mot de guérison",
		level: 1,
		classes: ["clerc"],
		text: "Action bonus, à distance : 2d4 + SAG PV.",
		recommended: true,
	},
	{
		id: "benediction",
		name: "Bénédiction",
		level: 1,
		classes: ["clerc"],
		text: "+1d4 aux attaques et sauvegardes de 3 alliés.",
		recommended: true,
	},
	{
		id: "eclair-tracant",
		name: "Éclair traçant",
		level: 1,
		classes: ["clerc"],
		text: "4d6 radiant, la prochaine attaque a l'avantage.",
		recommended: true,
	},
	{
		id: "injonction",
		name: "Injonction",
		level: 1,
		classes: ["clerc"],
		text: "Un ordre d'un mot : fuis, tombe, halte…",
	},
	{
		id: "sanctuaire",
		name: "Sanctuaire",
		level: 1,
		classes: ["clerc"],
		text: "Les ennemis hésitent à attaquer la cible.",
	},
	{
		id: "bouclier-foi",
		name: "Bouclier de la foi",
		level: 1,
		classes: ["clerc"],
		text: "+2 CA (concentration).",
	},
	{
		id: "image-miroir",
		name: "Image miroir",
		level: 2,
		classes: ["magicien"],
		text: "Trois doubles illusoires.",
	},
	{
		id: "pas-brumeux",
		name: "Foulée brumeuse",
		level: 2,
		classes: ["magicien"],
		text: "Téléportation de 9 m en action bonus.",
	},
	{
		id: "arme-spirituelle",
		name: "Arme spirituelle",
		level: 2,
		classes: ["clerc"],
		text: "Une arme spectrale frappe en action bonus.",
	},
	{
		id: "aide",
		name: "Aide",
		level: 2,
		classes: ["clerc"],
		text: "+5 PV max à trois alliés.",
	},
	{
		id: "invisibilite",
		name: "Invisibilité",
		level: 2,
		classes: ["magicien"],
		text: "Une créature devient invisible (concentration).",
	},
	{
		id: "vol",
		name: "Vol",
		level: 3,
		classes: ["magicien"],
		text: "Une créature vole à 18 m (concentration).",
	},
	{
		id: "boule-feu",
		name: "Boule de feu",
		level: 3,
		classes: ["magicien"],
		text: "8d6 feu dans une zone.",
	},
	{
		id: "contresort",
		name: "Contresort",
		level: 3,
		classes: ["magicien"],
		text: "Réaction : interrompt un sort.",
		reaction: true,
	},
	{
		id: "revigorer",
		name: "Revigorer",
		level: 3,
		classes: ["clerc"],
		text: "Ramène à la vie une créature morte depuis moins d'une minute.",
	},
	{
		id: "esprits-gardiens",
		name: "Esprits gardiens",
		level: 3,
		classes: ["clerc"],
		text: "Des esprits blessent les ennemis proches.",
	},
];

// Approximate SRD 5.2.1 progression for levels 1–5 (exact numbers go in the spec).
export const SPELLCASTING: Record<
	ClassId,
	| {
			cantrips: number[];
			prepared: number[];
			book?: number[];
			maxSpellLevel: number[];
	  }
	| undefined
> = {
	guerrier: undefined,
	roublard: undefined,
	clerc: {
		cantrips: [3, 3, 3, 4, 4],
		prepared: [4, 5, 6, 7, 9],
		maxSpellLevel: [1, 1, 2, 2, 3],
	},
	magicien: {
		cantrips: [3, 3, 3, 4, 4],
		prepared: [4, 5, 6, 7, 9],
		book: [6, 8, 10, 12, 14],
		maxSpellLevel: [1, 1, 2, 2, 3],
	},
};

export const ORIGIN_FEATS = [
	"Vigilant",
	"Attaquant sauvage",
	"Initié à la magie (clerc)",
	"Initié à la magie (magicien)",
	"Chanceux",
	"Robuste",
	"Bagarreur",
	"Doué",
	"Guérisseur",
	"Musicien",
	"Artisan",
];

// Terms a newcomer meets during creation. In the real thing this would come from the
// French rules vocabulary list (fog item on the map).
export const GLOSSARY: Record<string, string> = {
	"Classe d'armure":
		"CA. Le nombre qu'un ennemi doit atteindre avec son d20 pour vous toucher.",
	"Points de vie": "PV. À 0, vous tombez et faites des jets contre la mort.",
	"Bonus de maîtrise":
		"+2 aux niveaux 1–4, +3 au niveau 5. S'ajoute à tout ce que vous maîtrisez.",
	Modificateur:
		"Ce qu'une caractéristique ajoute au d20 : (valeur − 10) ÷ 2, arrondi à l'inférieur.",
	"Jet de sauvegarde":
		"Un d20 lancé pour résister à un danger (poison, sort, piège).",
	"Don d'origine": "Un talent donné par votre historique, dès le niveau 1.",
	Historique:
		"Ce que vous faisiez avant l'aventure. Il donne +3 en caractéristiques, un don et deux compétences.",
	"Tour de magie": "Un sort lançable à volonté, sans emplacement.",
	"Emplacement de sort": "Une « charge » de magie, récupérée au repos long.",
	Réaction:
		"Une action instantanée hors de votre tour, une fois par round. Ici, elle se déclenche automatiquement selon vos préférences.",
	"Attaque d'opportunité":
		"Une attaque gratuite quand un ennemi au contact s'éloigne de vous.",
	"Dé de vie": "Le dé de vos points de vie par niveau (d6 à d10).",
};

export const REACTIONS: {
	id: string;
	label: string;
	when: (c: { classId?: ClassId; level: number; spells: string[] }) => boolean;
	options: string[];
	default: string;
	help: string;
}[] = [
	{
		id: "opportunite",
		label: "Attaques d'opportunité",
		when: () => true,
		options: [
			"Toujours",
			"Seulement si je ne suis pas en danger (PV > 50 %)",
			"Jamais",
		],
		default: "Toujours",
		help: "Quand un ennemi au contact s'éloigne.",
	},
	{
		id: "bouclier",
		label: "Bouclier (sort)",
		when: (c) => c.spells.includes("bouclier"),
		options: [
			"Quand il transforme un coup en raté",
			"Seulement si je risque de tomber à 0 PV",
			"Jamais",
		],
		default: "Quand il transforme un coup en raté",
		help: "Coûte un emplacement de sort du 1er niveau.",
	},
	{
		id: "feuille-morte",
		label: "Feuille morte (sort)",
		when: (c) => c.spells.includes("feuille-morte"),
		options: ["Pour moi et les alliés proches", "Pour moi seulement", "Jamais"],
		default: "Pour moi et les alliés proches",
		help: "Quand quelqu'un chute.",
	},
	{
		id: "contresort",
		label: "Contresort (sort)",
		when: (c) => c.spells.includes("contresort"),
		options: [
			"Contre tout sort ennemi",
			"Seulement les sorts de niveau 3+",
			"Jamais",
		],
		default: "Seulement les sorts de niveau 3+",
		help: "Coûte un emplacement du 3e niveau.",
	},
	{
		id: "esquive",
		label: "Esquive instinctive",
		when: (c) => c.classId === "roublard" && c.level >= 5,
		options: ["Toujours", "Seulement contre les coups lourds", "Jamais"],
		default: "Toujours",
		help: "Divise par deux les dégâts d'une attaque.",
	},
	{
		id: "emplacements",
		label: "Garder des emplacements en réserve",
		when: (c) => c.classId === "clerc" || c.classId === "magicien",
		options: ["Non", "Garder 1 emplacement pour soigner/fuir"],
		default: "Garder 1 emplacement pour soigner/fuir",
		help: "Les réactions qui coûtent un emplacement ne dépensent jamais le dernier.",
	},
];

// The Party a replacement Character joins (mock).
export const MOCK_CAMPAIGN = {
	name: "Les Cendres de Valombre",
	party: [
		{ name: "Brunhilde", summary: "Naine, Guerrière" },
		{ name: "Sylas", summary: "Elfe, Magicien" },
		{ name: "Mirabelle", summary: "Halfeline, Roublarde" },
	],
	journalHighlights: [
		"Valombre, bourg minier sous la cendre du mont Ardent.",
		"Le baron Ortolan a disparu ; sa fille Isaure gouverne.",
		"Le groupe campe aux ruines du Prieuré, au nord du bourg.",
	],
	fallen: { name: "Aldo", summary: "Humain, Clerc, mort au Prieuré" },
};
