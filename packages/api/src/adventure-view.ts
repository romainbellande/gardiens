import {
	type Chapter,
	chapterSchema,
	findEvent,
	listOpenChoices,
} from "./chapter";
import { type Character, characterSchema } from "./character";
import type { Context } from "./context";
import {
	countCapacity,
	findBag,
	type Hero,
	type HeroItem,
	rate,
	readHero,
} from "./hero";
import { rateMagic } from "./magic";
import { readTurns, showFight } from "./passages";
import type { Found, listPastChapters } from "./routers/adventure";
import type { PastChapter } from "./story-so-far";

/** An Adventure outlives its Lore, whose file someone may remove. */
export function describeLore(lores: Context["lores"], slug: string) {
	return { slug, title: lores.get(slug)?.title ?? slug };
}

/** An Adventure as its Player may see it now. */
export function showAdventure(
	lores: Context["lores"],
	found: Found,
	pastChapters: Awaited<ReturnType<typeof listPastChapters>>,
) {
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
		/**
		 * The current one, which stays there while the next is being written or has failed.
		 */
		chapter,
		/** Those before it, in order. */
		pastChapters,
	};
}

/** What the Player lived through in an earlier Chapter, and nothing else of it. */
export function showPastChapter({
	chapter: { title },
	number,
	passages,
	ending,
	summary,
}: PastChapter) {
	return {
		number,
		title,
		outcome: ending.ending,
		summary,
		/** As in the current Chapter. */
		pastTurns: passages,
		/** Text of the Ending. */
		ending: ending.text,
	};
}

/** Whether a Chapter can follow the one of this status, which ended like this. */
export function canContinue(
	status: Found["status"],
	ending: Chapter["events"][number]["ending"],
) {
	return status === "completed" && ending !== "death";
}

/** The Character as this Adventure has changed it. */
function showHero(hero: Hero, character: Character, isDead: boolean) {
	const showItems = (place: HeroItem["place"]) =>
		hero.items
			.filter((item) => item.kind !== "bag")
			.filter((item) => item.place === place)
			.map(({ place: _, chapter: __, drunk: ___, ...item }) => ({
				...item,
				isEquipped: item.id === hero.weapon || item.id === hero.armour,
			}));
	const bag = findBag(hero);
	return {
		/** 0 once dead, even if the wound that killed was only told in the story. */
		hitPoints: isDead ? 0 : hero.hitPoints,
		maxHitPoints: character.sheet.hitPoints,
		...rate(hero, character),
		/** The spells and what they are worth, or null for a class without magic. */
		magic: showMagic(hero, character),
		/** How many Items `carried` can have. */
		capacity: countCapacity(hero),
		/** What makes room for more than the usual, if anything. It takes no place. */
		bag: bag && {
			id: bag.id,
			name: bag.name,
			description: bag.description,
			capacity: bag.capacity,
		},
		carried: showItems("carried"),
		/** Within reach until the next Turn is played, and then lost. */
		nearby: showItems("nearby"),
		/** The potions drunk outside a fight, with their dice. */
		drunk: hero.items.flatMap(({ id, name, drunk }) =>
			drunk ? [{ id, name, ...drunk }] : [],
		),
	};
}

function showMagic(hero: Hero, character: Character) {
	const magic = rateMagic(hero, character);
	return (
		magic && {
			...magic,
			/** The number to give with the next spell cast outside a fight. */
			nextCast: (hero.spentSlots ?? 0) + 1,
			/** Those cast outside a fight since the hero last rested, with their dice. */
			casts: hero.casts ?? [],
		}
	);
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

export function nextNumber(lastTurn: { number: number } | undefined) {
	return (lastTurn?.number ?? 0) + 1;
}
