// PROTOTYPE — throwaway (wayfinder ticket #19, "Player play screen").
// Mock Campaign content. French text, names and SRD terms are placeholders.

export type Mode = "exploration" | "combat";

export interface Roll {
	who: string;
	what: string;
	dice: string; // e.g. "14 + 5"
	total: number;
	against?: string; // e.g. "DD 13", "CA 12"
	ok?: boolean;
}

export interface RoundScript {
	n: number;
	mode: Mode;
	narration: string; // paragraphs separated by blank lines
	rolls: Roll[];
	choices: string[]; // the Choices offered to *my* Character (2–4, may be empty)
}

export const ME = {
	name: "Maëlle",
	pronoun: "elle",
	klass: "Roublarde",
	level: 2,
	species: "Elfe",
	background: "Criminelle",
	hp: 17,
	hpMax: 17,
	ac: 14,
	speed: "9 m",
	abilities: [
		["FOR", 10],
		["DEX", 17],
		["CON", 14],
		["INT", 12],
		["SAG", 13],
		["CHA", 8],
	] as [string, number][],
	skills: [
		"Discrétion +5",
		"Escamotage +5",
		"Acrobaties +5",
		"Perception +3",
		"Tromperie +1",
		"Investigation +3",
	],
	features: [
		"Attaque sournoise (1d6)",
		"Ruse (action bonus : Foncer, Se désengager, Se cacher)",
		"Expertise : Discrétion, outils de voleur",
		"Vision dans le noir (18 m)",
	],
	inventory: [
		"Rapière",
		"Arc court et 20 flèches",
		"Armure de cuir",
		"Outils de voleur",
		"2 dagues",
		"Sac d'exploration souterraine",
		"Pied-de-biche",
		"16 po",
	],
	reactions: "Esquive instinctive : non disponible avant le niveau 5",
	conditions: [] as string[],
};

export interface Companion {
	name: string;
	klass: string;
	hp: number;
	hpMax: number;
	readyAfter: number | null; // simulated: seconds after the Round opens; null = keeps thinking
}

export const COMPANIONS: Companion[] = [
	{ name: "Kael", klass: "Guerrier", hp: 22, hpMax: 24, readyAfter: 6 },
	{ name: "Brune", klass: "Clerc", hp: 15, hpMax: 19, readyAfter: 18 },
	{ name: "Oren", klass: "Magicien", hp: 13, hpMax: 13, readyAfter: null },
];

export const CAMPAIGN = {
	title: "Les Gardiens de Valombre",
	world: "Les Marches grises",
};

export const ROUNDS: RoundScript[] = [
	{
		n: 12,
		mode: "exploration",
		narration: `Le soir tombe sur Valombre quand vous franchissez le pont de pierre. Les cheminées fument à peine, les volets sont clos, et une odeur âcre, comme d'œuf pourri, flotte jusque dans la grand-rue.

Dame Hesta, l'aubergiste du Chaudron Fêlé, vous fait signe depuis le seuil. « Entrez vite. Depuis que la mine s'est tue, plus personne ne traîne dehors après la cloche. »

Au comptoir, Aldric le forgeron boit seul. Ses mains sont noires de suie et il ne quitte pas la porte des yeux.`,
		rolls: [],
		choices: [],
	},
	{
		n: 13,
		mode: "exploration",
		narration: `Kael pose sa chope à côté de celle du forgeron et lui parle de soldats, de routes, de mines qu'il a vu tomber. Aldric finit par lâcher ce qu'il sait : six mineurs sont descendus il y a quatre jours, dont son propre fils, Tomas. Aucun n'est remonté.

« Ils disent que c'est la Bouche de soufre qui s'est réveillée. Moi je dis qu'on a entendu frapper. De l'autre côté de la roche. »

Brune remarque, sur le tablier d'Aldric, des traces de pas minuscules, griffues, cuites dans la boue séchée. Maëlle, elle, voit Dame Hesta glisser une clé de fer sous le comptoir dès que le mot « mine » est prononcé.`,
		rolls: [
			{
				who: "Kael",
				what: "Persuasion (CHA)",
				dice: "16 + 1",
				total: 17,
				against: "DD 15",
				ok: true,
			},
			{
				who: "Brune",
				what: "Perception (SAG)",
				dice: "11 + 4",
				total: 15,
				against: "DD 12",
				ok: true,
			},
			{
				who: "Maëlle",
				what: "Perspicacité (SAG)",
				dice: "13 + 1",
				total: 14,
				against: "DD 14",
				ok: true,
			},
		],
		choices: [],
	},
	{
		n: 14,
		mode: "exploration",
		narration: `La galerie principale de la mine descend en pente douce, étayée de poutres noircies. Vos torches font danser des ombres sur la roche humide, et l'odeur de soufre s'épaissit à chaque pas, jusqu'à piquer les yeux. Plus aucun bruit ne vient du fond, sinon le goutte-à-goutte de l'eau dans les flaques.

Brune s'accroupit près d'un wagonnet renversé. Les traces sont là, les mêmes que sur le tablier d'Aldric : petites, griffues, nombreuses. Elles vont et viennent entre la galerie et une paroi où quelqu'un a gratté la roche à mains nues. Elle compte au moins une dizaine de créatures, peut-être plus, qui ont traîné quelque chose de lourd.

Oren lève sa torche vers la paroi. Une porte y est taillée, à peine plus haute qu'un enfant, cerclée de fer et couverte de runes qu'il ne parvient pas à lire. Il fronce les sourcils : ce n'est ni du nain, ni de l'elfique, et l'encre est encore fraîche par endroits. Quelqu'un a tracé ces signes il y a quelques jours à peine.

Maëlle, restée un peu en arrière, entend ce que les autres n'entendent pas : derrière la porte, des voix. Des voix aiguës qui se disputent dans une langue rauque, et, plus bas, quelqu'un qui pleure en parlant la langue commune. « Laissez-moi… laissez-moi remonter… »

Kael a déjà la main sur la poignée de son épée. La serrure de la petite porte est grossière, une plaque de fer rivée à la hâte. À gauche, une fissure dans la roche laisse passer un filet d'air chaud : elle semble mener plus loin, de l'autre côté de la paroi. Derrière vous, la galerie remonte vers la nuit et vers Valombre, où la clé de Dame Hesta attend peut-être encore sous son comptoir.`,
		rolls: [
			{
				who: "Brune",
				what: "Survie (SAG)",
				dice: "8 + 4",
				total: 12,
				against: "DD 10",
				ok: true,
			},
			{
				who: "Oren",
				what: "Arcanes (INT)",
				dice: "4 + 5",
				total: 9,
				against: "DD 15",
				ok: false,
			},
			{
				who: "Maëlle",
				what: "Perception (SAG)",
				dice: "14 + 3",
				total: 17,
				against: "DD 13",
				ok: true,
			},
		],
		choices: [
			"Crocheter la serrure sans un bruit",
			"Coller l'oreille à la porte pour compter les voix",
			"Se glisser dans la fissure pour contourner la paroi",
			"Remonter chercher la clé de Dame Hesta",
		],
	},
	{
		n: 15,
		mode: "combat",
		narration: `La serrure cède sous les crochets de Maëlle avec un déclic à peine audible. La porte s'entrouvre sur une salle basse, éclairée par un brasero de charbon. Cinq gobelins s'y tiennent autour d'une cage de bois où un jeune homme couvert de suie se recroqueville : Tomas, le fils d'Aldric.

Le plus grand des gobelins porte une plaque de fer sur le torse et un fouet à la ceinture. Il se retourne au moment précis où Kael pousse la porte de l'épaule. Pendant une seconde, personne ne bouge. Puis le chef hurle un ordre, et deux gobelins se jettent sur Kael, lances en avant, pendant que les trois autres reculent vers le fond de la salle en tirant leurs arcs courts.

Kael pare la première lance sur sa garde ; la seconde glisse sur son bouclier. Brune lève son symbole sacré et une lueur dorée emplit l'embrasure. Oren, lui, a déjà les doigts tendus vers le brasero.

Le chef gobelin est près de la cage, à portée moyenne de Maëlle. Les deux lanciers sont au corps à corps avec Kael. Les archers sont loin, à demi cachés derrière des caisses. Tomas a cessé de pleurer : il fixe Maëlle, et ses lèvres forment un seul mot. « Derrière. »`,
		rolls: [
			{
				who: "Maëlle",
				what: "Outils de voleur (DEX)",
				dice: "15 + 7",
				total: 22,
				against: "DD 15",
				ok: true,
			},
			{ who: "Maëlle", what: "Initiative", dice: "17 + 3", total: 20 },
			{ who: "Kael", what: "Initiative", dice: "9 + 1", total: 10 },
			{ who: "Brune", what: "Initiative", dice: "12 + 0", total: 12 },
			{ who: "Oren", what: "Initiative", dice: "6 + 2", total: 8 },
			{ who: "Gobelins", what: "Initiative", dice: "13 + 2", total: 15 },
		],
		choices: [
			"Tirer une flèche sur le chef gobelin (attaque sournoise si Kael l'occupe)",
			"Foncer vers la cage pour libérer Tomas",
			"Se cacher derrière le wagonnet, puis tirer",
		],
	},
	{
		n: 16,
		mode: "combat",
		narration: `La flèche de Maëlle siffle à travers la salle et se plante sous la plaque du chef gobelin, qui titube contre la cage en jurant. Kael profite de la confusion : son épée longue fend la hampe d'une lance, puis le lancier qui la tenait.

Un archer riposte. Sa flèche frôle la joue de Brune et va se ficher dans le chambranle. Brune répond par une prière brève et le second lancier s'effondre, les yeux grands ouverts, saisi d'une terreur sacrée.

Oren fait jaillir les flammes du brasero en une gerbe de feu qui enveloppe les caisses. Deux archers en sortent en hurlant, les vêtements fumants.

Le chef gobelin arrache le fouet de sa ceinture. Il a vu d'où venait la flèche. Il fixe Maëlle, puis la cage, puis la petite porte derrière vous, et vous comprenez qu'il hésite entre se battre et fuir en emmenant Tomas.`,
		rolls: [
			{
				who: "Maëlle",
				what: "Attaque, arc court",
				dice: "12 + 5",
				total: 17,
				against: "CA 15",
				ok: true,
			},
			{
				who: "Maëlle",
				what: "Dégâts + attaque sournoise",
				dice: "1d6 4 + 1d6 5 + 3",
				total: 12,
			},
			{
				who: "Kael",
				what: "Attaque, épée longue",
				dice: "14 + 5",
				total: 19,
				against: "CA 13",
				ok: true,
			},
			{
				who: "Archer gobelin",
				what: "Attaque contre Brune",
				dice: "9 + 4",
				total: 13,
				against: "CA 18",
				ok: false,
			},
			{
				who: "Lancier gobelin",
				what: "Sauvegarde de SAG",
				dice: "3 + 0",
				total: 3,
				against: "DD 13",
				ok: false,
			},
		],
		choices: [
			"Tirer à nouveau sur le chef avant qu'il ne fuie",
			"Se désengager et barrer la petite porte",
			"Lui crier de lâcher Tomas, en mentant sur les renforts qui arrivent",
		],
	},
];

/** The Round that is open when the prototype starts. */
export const START_ROUND = 2;

export const DEFAULT_ACTION: Record<Mode, string> = {
	exploration: "Suivre le groupe",
	combat: "Esquiver",
};

export const ROUND_TIMER: Record<Mode, number> = {
	exploration: 120,
	combat: 60,
};

export interface JournalEntry {
	id: string;
	kind: "Lieux" | "Personnages" | "Quêtes" | "Rumeurs" | "Groupe";
	title: string;
	body: string; // [[id|label]] links to other Journal Entries
	updatedRound: number;
}

export const JOURNAL: JournalEntry[] = [
	{
		id: "valombre",
		kind: "Lieux",
		title: "Valombre",
		body: "Village de mineurs au pied des Marches grises. Depuis que la mine s'est tue, les habitants se terrent après la cloche du soir. On y dort au Chaudron Fêlé, tenu par [[hesta|Dame Hesta]].",
		updatedRound: 12,
	},
	{
		id: "mine",
		kind: "Lieux",
		title: "La mine de Valombre",
		body: "Galerie principale étayée de poutres noircies, odeur de soufre. Des traces griffues mènent à une petite porte cerclée de fer, couverte de runes fraîches qu'Oren n'a pas su lire. Une fissure à gauche laisse passer de l'air chaud.",
		updatedRound: 14,
	},
	{
		id: "aldric",
		kind: "Personnages",
		title: "Aldric, le forgeron",
		body: "Forgeron de Valombre. Son fils Tomas fait partie des [[mineurs|mineurs disparus]]. Il dit avoir entendu frapper « de l'autre côté de la roche ».",
		updatedRound: 13,
	},
	{
		id: "hesta",
		kind: "Personnages",
		title: "Dame Hesta",
		body: "Aubergiste du Chaudron Fêlé, à [[valombre|Valombre]]. Elle a caché une clé de fer sous son comptoir quand on a parlé de la mine. Elle semble en savoir plus qu'elle ne le dit.",
		updatedRound: 13,
	},
	{
		id: "mineurs",
		kind: "Quêtes",
		title: "Les mineurs disparus",
		body: "Six mineurs, dont Tomas, le fils d'[[aldric|Aldric]], sont descendus dans la [[mine|mine]] il y a quatre jours et ne sont pas remontés. Des voix se disputent derrière la petite porte ; quelqu'un y supplie qu'on le laisse remonter.",
		updatedRound: 14,
	},
	{
		id: "bouche",
		kind: "Rumeurs",
		title: "La Bouche de soufre",
		body: "Les villageois disent qu'une « Bouche de soufre » s'est réveillée sous la montagne. Personne ne sait ce que c'est. (Le groupe pense qu'il s'agit d'un volcan endormi.)",
		updatedRound: 13,
	},
	{
		id: "kael",
		kind: "Groupe",
		title: "Kael",
		body: "Ancien soldat, large d'épaules, peu bavard. Il a vu tomber des mines pendant la guerre et n'aime pas les galeries.",
		updatedRound: 1,
	},
	{
		id: "maelle",
		kind: "Groupe",
		title: "Maëlle",
		body: "Elfe aux cheveux courts et au sourire en coin. On dit qu'elle a quitté la capitale pressée, sans dire pourquoi.",
		updatedRound: 1,
	},
];
