import { frenchLabel, type TermKind } from "@gardiens/rules";

/** French label for an SRD id, falling back to the id itself. */
export function fr(kind: TermKind, id: string): string {
	const found = frenchLabel(kind, id);
	return found.found ? found.label : id;
}

/** Plain-word definitions shown as sheet tooltips; no separate word list. */
export const TERMS = {
	modifier:
		"Le modificateur est le bonus (ou malus) tiré d'une caractéristique : (score - 10) divisé par 2, arrondi à l'inférieur.",
	proficiency:
		"Le bonus de maîtrise s'ajoute aux jets où votre personnage est compétent : +2 au niveau 1.",
	save: "Un jet de sauvegarde sert à résister à un danger : poison, sort, piège. Deux sont maîtrisés grâce à votre classe.",
	ac: "La classe d'armure (CA) est le score qu'un ennemi doit atteindre pour vous toucher.",
	hp: "Les points de vie (PV) mesurent votre résistance. À 0, vous tombez inconscient.",
	hitDie:
		"Le dé de vie détermine vos PV : maximum au niveau 1, puis valeur moyenne à chaque niveau.",
	skill:
		"Une compétence est un domaine où vous êtes entraîné : vous ajoutez le bonus de maîtrise aux jets correspondants.",
	feat: "Un don d'origine est un petit pouvoir offert par votre historique.",
	reaction:
		"Une réaction est une action spéciale déclenchée hors de votre tour, par exemple quand un ennemi s'éloigne.",
	cantrip:
		"Un tour de magie est un sort mineur que l'on peut lancer à volonté.",
	prepared:
		"Les sorts préparés sont ceux que vous pouvez lancer aujourd'hui. On les change après un repos long.",
	spellDc:
		"Le DD de sauvegarde des sorts est la difficulté que vos cibles doivent égaler pour résister à vos sorts.",
	standardArray:
		"Le tableau standard distribue les valeurs 15, 14, 13, 12, 10 et 8 : chacune une seule fois.",
	pointBuy:
		"L'achat de points vous donne 27 points à dépenser pour monter chaque caractéristique entre 8 et 15.",
	pack: "Le paquetage de départ est l'équipement fourni par votre classe : rien ne s'achète à la création.",
} as const;
export type TermId = keyof typeof TERMS;

export const BACKGROUND_PAGES: Record<string, string> = {
	acolyte: "J'ai servi dans un temple, au service des offices et des fidèles.",
	criminal: "J'ai vécu en marge de la loi, des ruelles aux planques.",
	sage: "J'ai passé mes jours dans les livres, à chercher des réponses.",
	soldier:
		"J'ai porté les armes, dans une garnison ou sur un champ de bataille.",
};

export const CLASS_PAGES: Record<string, string> = {
	fighter: "Je me jette sur elle, arme au poing.",
	rogue: "Je me glisse dans son dos, dans l'ombre.",
	cleric: "Je prie : ma foi protège mes compagnons.",
	wizard: "Je récite une formule apprise dans mes grimoires.",
};

export const SPECIES_PAGES: Record<string, string> = {
	dragonborn: "Descendant des dragons, fier et au souffle redoutable.",
	dwarf: "Robuste et têtu, façonné par la pierre et la forge.",
	elf: "Gracieux et long-vivant, proche de la magie des bois.",
	gnome: "Petit, vif et curieux, inventeur dans l'âme.",
	goliath: "Haut comme un roc, habitué aux sommets.",
	halfling: "Discret et chanceux, attaché à son foyer.",
	human: "Adaptable et ambitieux : un don d'origine en plus.",
	orc: "Endurant et puissant, d'une volonté de fer.",
	tiefling: "Marqué par un héritage infernal, un regard qui trouble.",
};

export const REACTION_LABELS: Record<string, string> = {
	"opportunity-attack": "Attaque d'opportunité",
	shield: "Bouclier (sort)",
	counterspell: "Contresort (sort)",
};
