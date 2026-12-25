import { z } from "zod";

import { ABILITY_KEYS, type Ability } from "./srd";

type Answer = {
	text: string;
	/** The ability this answer shows most, then the one it also hints at. */
	favours: readonly [Ability, Ability];
};

type Question = {
	key: string;
	title: string;
	scene: string;
	answers: Record<string, Answer>;
};

/**
 * The scenes that decide the abilities of a Character. They fit any Lore, any
 * class, and say nothing of the Character's gender.
 *
 * To keep the abilities equally likely, each one is the first of four answers and
 * the second of four others. Clients only get the texts.
 */
const QUESTIONS: readonly Question[] = [
	{
		key: "ford",
		title: "Le gué",
		scene:
			"L’orage a gonflé la rivière. Au milieu du gué, une charrette s’est couchée sur le flanc, et une enfant s’agrippe au banc. L’eau monte. Sur la rive, vingt personnes regardent, et personne ne bouge.",
		answers: {
			push: {
				text: "Vous entrez dans le courant, vous calez votre épaule sous la charrette et vous la redressez, un pas après l’autre.",
				favours: ["strength", "constitution"],
			},
			leap: {
				text: "Vous sautez de rocher en rocher, l’eau glacée aux chevilles, et vous attrapez l’enfant avant que le banc ne cède.",
				favours: ["dexterity", "constitution"],
			},
			rope: {
				text: "Vous avez vu le vieux chêne, la corde et la pente. Trois nœuds rapides, et c’est la rivière elle-même qui ramène la charrette.",
				favours: ["intelligence", "dexterity"],
			},
			rally: {
				text: "Vous repérez ceux qui n’attendaient qu’un ordre, et vous le donnez. Une chaîne de bras se forme derrière vous.",
				favours: ["charisma", "wisdom"],
			},
		},
	},
	{
		key: "dice",
		title: "La quatrième partie",
		scene:
			"À l’auberge, un voyageur affable vous propose une partie de dés. Vous gagnez trois fois de suite. À la quatrième, il double la mise, et sa main gauche disparaît sous la table.",
		answers: {
			face: {
				text: "Vous ne regardez plus les dés, seulement son visage. Vous lui parlez doucement, et vous attendez qu’il mente.",
				favours: ["wisdom", "charisma"],
			},
			count: {
				text: "Vous comptez les lancers depuis le début. Le six sort trop souvent, et toujours quand cet homme se tait.",
				favours: ["intelligence", "wisdom"],
			},
			swap: {
				text: "Vous aviez prévu le coup. Le temps qu’il lève son verre, ses dés sont dans votre manche et les vôtres sur la table.",
				favours: ["dexterity", "intelligence"],
			},
			crowd: {
				text: "Vous acceptez en riant, assez fort pour que toute la salle s’approche. Avec vingt témoins penchés sur ses mains, il devra jouer honnêtement.",
				favours: ["charisma", "intelligence"],
			},
		},
	},
	{
		key: "pass",
		title: "Le col",
		scene:
			"Trois jours de neige, et le col est encore loin. Il reste un pain pour deux. Derrière vous, le vieil homme rencontré en chemin commence à traîner les pieds.",
		answers: {
			bread: {
				text: "Vous lui donnez le pain. Vous connaissez votre corps : il marchera encore un jour le ventre vide, peut-être deux.",
				favours: ["constitution", "wisdom"],
			},
			carry: {
				text: "Vous chargez son sac sur vos épaules, puis le vieil homme lui-même. Et vous repartez.",
				favours: ["strength", "constitution"],
			},
			tracks: {
				text: "Vous cherchez des traces dans la neige. Là où les bêtes s’abritent du vent, deux voyageurs s’abriteront aussi.",
				favours: ["wisdom", "intelligence"],
			},
			talk: {
				text: "Vous réglez votre pas sur le sien et vous le faites parler de sa fille, de sa maison, du repas qui l’attend. La nuit tombe, et il marche toujours.",
				favours: ["charisma", "constitution"],
			},
		},
	},
	{
		key: "door",
		title: "La porte de bronze",
		scene:
			"La nuit vous surprend dans une tour en ruine, devant une porte de bronze sans poignée ni serrure. Une phrase à demi effacée court le long du cadre. De l’autre côté, quelque chose gratte.",
		answers: {
			inscription: {
				text: "Vous retrouvez les mots manquants, puis vous suivez les lettres du bout du doigt, jusqu’à celle qui s’enfonce.",
				favours: ["intelligence", "dexterity"],
			},
			beam: {
				text: "Une poutre, une pierre pour faire levier, et tout votre poids au bout. Le bronze gémit, puis cède.",
				favours: ["strength", "intelligence"],
			},
			wait: {
				text: "Vous vous asseyez face à la porte. Ce qui gratte finira par se lasser. Vous savez veiller jusqu’au matin, et vous savez attendre.",
				favours: ["constitution", "wisdom"],
			},
			climb: {
				text: "Vous grimpez le long du mur, de fissure en corniche, à la force des doigts. Là-haut, il y a une fenêtre.",
				favours: ["dexterity", "strength"],
			},
		},
	},
	{
		key: "market",
		title: "La corde",
		scene:
			"Sur la place du marché, on accuse un garçon d’avoir volé une bourse. Il jure que non. La foule gronde, et quelqu’un est allé chercher une corde.",
		answers: {
			speech: {
				text: "Vous montez sur un étal, et votre voix couvre toutes les autres. Quand vous en redescendez, plus personne ne parle de corde.",
				favours: ["charisma", "strength"],
			},
			thief: {
				text: "Vous observez ceux qui évitent de regarder le garçon. L’un d’eux recule déjà, et votre main se referme sur son poignet.",
				favours: ["wisdom", "dexterity"],
			},
			shield: {
				text: "Vous vous placez devant lui. Les premières pierres vous atteignent, et vous ne bougez pas.",
				favours: ["constitution", "strength"],
			},
			grip: {
				text: "Vous arrachez la corde à celui qui la tient, puis vous regardez la foule. À qui le tour ?",
				favours: ["strength", "charisma"],
			},
		},
	},
	{
		key: "well",
		title: "La voix du puits",
		scene:
			"Vous veillez près d’un puits à sec. Passé minuit, une voix monte du fond. Elle connaît votre nom, et elle vous demande de descendre.",
		answers: {
			listen: {
				text: "Vous soufflez votre lanterne et vous approchez sans un bruit. Une voix qui ment ne respire pas comme une voix qui a peur.",
				favours: ["wisdom", "dexterity"],
			},
			descend: {
				text: "Vous descendez, un barreau rouillé après l’autre. La peur est là, le froid aussi. Vos mains ne lâchent pas.",
				favours: ["constitution", "strength"],
			},
			elder: {
				text: "Vous réveillez la doyenne du village et vous lui faites raconter l’histoire du puits. Avant de répondre à cette voix, vous voulez savoir à qui elle appartient.",
				favours: ["intelligence", "charisma"],
			},
			echo: {
				text: "Vous vous glissez le long de la paroi, dans le noir, et vous lui répondez tout bas, juste derrière elle.",
				favours: ["dexterity", "charisma"],
			},
		},
	},
];

/** One answer to every question: the question's key, then the answer's. */
export const answersSchema = z.object(
	Object.fromEntries(
		QUESTIONS.map(({ key, answers }) => [key, z.enum(Object.keys(answers))]),
	),
);

/** What a Player reads: the scenes in order, without what the answers are worth. */
export const storyQuestions = QUESTIONS.map(
	({ key, title, scene, answers }) => ({
		key,
		title,
		scene,
		answers: Object.entries(answers).map(([answer, { text }]) => ({
			key: answer,
			text,
		})),
	}),
);

/**
 * Every ability, the one the answers show most first. Ties keep the order of the
 * SRD. The first ability of an answer weighs enough for ties to be rare.
 */
export function rankAbilities(
	answers: z.infer<typeof answersSchema>,
): Ability[] {
	const points = Object.fromEntries(
		ABILITY_KEYS.map((ability) => [ability, 0]),
	) as Record<Ability, number>;
	for (const question of QUESTIONS) {
		const answer = question.answers[answers[question.key] ?? ""];
		if (!answer) throw new Error(`No valid answer to "${question.key}"`);
		const [first, second] = answer.favours;
		points[first] += 3;
		points[second] += 1;
	}
	return ABILITY_KEYS.toSorted((a, b) => points[b] - points[a]);
}
