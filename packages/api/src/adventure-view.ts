import {
	type Chapter,
	chapterSchema,
	type Enemy,
	type Exit,
	findEvent,
	findLoot,
	followChoice,
	listOpenChoices,
} from "./chapter";
import { type Character, characterSchema } from "./character";
import { type Round, roundSchema } from "./combat";
import type { Context } from "./context";
import { CAPACITY, type Hero, type HeroItem, rate, readHero } from "./hero";
import type { Found } from "./routers/adventure";
import { type Roll, rollSchema } from "./skill-test";
import { CREATURES } from "./srd-gear";

/** An Adventure outlives its Lore, whose file someone may remove. */
export function describeLore(lores: Context["lores"], slug: string) {
	return { slug, title: lores.get(slug)?.title ?? slug };
}

/** An Adventure as its Player may see it now. */
export function showAdventure(lores: Context["lores"], found: Found) {
	const character = characterSchema.parse(found.character);
	const hero = readHero(found.hero, character);
	const chapter = showChapter(found, hero);
	const ending = chapter?.event.ending ?? null;
	const isDead = ending === "death";
	return {
		id: found.id,
		status: found.statusNow,
		/** Whether the Player can ask for the Chapter that follows this one. */
		canContinue: canContinue(found.statusNow, ending),
		lore: describeLore(lores, found.lore),
		/** As created, whatever happened to the hero since. */
		character,
		hero: showHero(hero, character, isDead),
		chapter,
	};
}

/** Whether a Chapter can follow the one of this status, which ended like this. */
export function canContinue(
	status: Found["status"],
	ending: Chapter["events"][number]["ending"],
) {
	// No frame tells yet what follows a victory, which settles the conflict of the Lore.
	return status === "completed" && ending === "other";
}

/** The Character as this Adventure has changed it. */
function showHero(hero: Hero, character: Character, isDead: boolean) {
	const showItems = (place: HeroItem["place"]) =>
		hero.items
			.filter((item) => item.place === place)
			.map(({ place: _, chapter: __, drunk: ___, ...item }) => ({
				...item,
				isEquipped: item.id === hero.weapon || item.id === hero.armour,
			}));
	return {
		/** 0 once dead, even if the wound that killed was only told in the story. */
		hitPoints: isDead ? 0 : hero.hitPoints,
		maxHitPoints: character.sheet.hitPoints,
		...rate(hero, character),
		/** How many Items `carried` can have. */
		capacity: CAPACITY,
		carried: showItems("carried"),
		/** Within reach until the next Turn is played, and then lost. */
		nearby: showItems("nearby"),
		/** The potions drunk outside a fight, with their dice. */
		drunk: hero.items.flatMap(({ id, name, drunk }) =>
			drunk ? [{ id, name, ...drunk }] : [],
		),
	};
}

/**
 * The part of a Chapter that may leave the server. Where the Choices lead and the
 * difficulty of the tests still to roll stay behind, and so do the armour class of an
 * enemy, the ways out of a fight, and the id of the Events, which the model chose and
 * which can tell where in the story they stand.
 */
function showChapter(
	{ chapters: [stored], turns, currentEvent }: Found,
	hero: Hero,
) {
	if (!stored) return null;
	const chapter = chapterSchema.parse(stored.document);
	const event = findEvent(chapter, currentEvent);
	const { passages, rounds } = readTurns(
		chapter,
		turns.filter((played) => played.chapter === stored.number),
	);
	return {
		/** From 1 in the Adventure. */
		number: stored.number,
		title: chapter.title,
		/** Number of the Turn to play next, from 1. A Round is a Turn. */
		turn: nextNumber(turns.at(-1)),
		/**
		 * What led to the Event, from the start of this Chapter: one passage for each
		 * Choice and for each fight, whatever its Rounds.
		 */
		pastTurns: passages,
		event: {
			text: event.text,
			/** What the Ending brings, or null for any other Event. */
			ending: event.ending,
			/** Those the hero can make with what they carry now. */
			choices: listOpenChoices(event, hero).map(({ choice, item }) => ({
				id: choice.id,
				text: choice.text,
				/** The skill it puts to the test, if any. */
				skill: "skill" in choice ? choice.skill : null,
				/** Name of the Item it uses, which the hero keeps, if any. */
				item: item?.name ?? null,
			})),
			/** The enemy and the Rounds played so far, if the Event is a fight. */
			fight: event.fight && showFight(event.fight.enemy, rounds),
		},
	};
}

/** A passage to reread: a Choice with its Skill Test if any, or a whole fight. */
type Passage = {
	/** From 1 in each Chapter. Not that of a Turn, because a fight takes several. */
	number: number;
	/** Text of the Event. */
	event: string;
	/** Text of the Choice, or null for a fight. */
	choice: string | null;
	/** Null for a plain Choice and for a fight. */
	roll: Roll | null;
	/** Null for a Choice. */
	fight: ReturnType<typeof showFight> | null;
	/** What happened then, on the way to the next Event. */
	consequence: string;
	/** The Items it brought. `hero` tells which of them are carried or nearby now. */
	loot: ReturnType<typeof findLoot>;
};

/**
 * The passages that these Turns make, and the Rounds of the fight that goes on. The
 * Choices the Player did not take stay out of it, and so does what another roll would
 * have brought.
 */
function readTurns(chapter: Chapter, turns: Found["turns"]) {
	const passages: Passage[] = [];
	let rounds: Round[] = [];
	for (const played of turns) {
		const { text, choices, fight } = findEvent(chapter, played.event);
		const add = (
			exit: Exit,
			passage: Pick<Passage, "choice" | "roll" | "fight">,
		) =>
			passages.push({
				number: passages.length + 1,
				event: text,
				...passage,
				consequence: exit.consequence,
				loot: findLoot(chapter, exit),
			});

		const round = roundSchema.nullable().parse(played.round);
		if (round && fight) {
			rounds.push(round);
			if (!round.result) continue;
			add(fight[round.result], {
				choice: null,
				roll: null,
				fight: showFight(fight.enemy, rounds),
			});
			rounds = [];
			continue;
		}
		const choice = choices.find(({ id }) => id === played.choice);
		if (!choice) throw new Error("The Chapter lacks a Choice that was played");
		const roll = rollSchema.nullable().parse(played.roll);
		add(followChoice(choice, roll), { choice: choice.text, roll, fight: null });
	}
	return { passages, rounds };
}

/** A fight after these Rounds. */
function showFight({ name, description, creature }: Enemy, rounds: Round[]) {
	const { hitPoints } = CREATURES[creature];
	const last = rounds.at(-1);
	return {
		enemy: {
			name,
			description,
			hitPoints: last?.hitPoints.enemy ?? hitPoints,
			maxHitPoints: hitPoints,
		},
		rounds,
		/** How it ended, or null as long as it goes on. */
		result: last?.result ?? null,
	};
}

export function nextNumber(lastTurn: { number: number } | undefined) {
	return (lastTurn?.number ?? 0) + 1;
}
