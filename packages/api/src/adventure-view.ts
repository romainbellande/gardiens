import {
	type Chapter,
	chapterSchema,
	findEvent,
	findLoot,
	followChoice,
	listOpenChoices,
} from "./chapter";
import { type Character, characterSchema } from "./character";
import type { Context } from "./context";
import { CAPACITY, type Hero, type HeroItem, rate, readHero } from "./hero";
import type { Found } from "./routers/adventure";
import { rollSchema } from "./skill-test";

/** An Adventure outlives its Lore, whose file someone may remove. */
export function describeLore(lores: Context["lores"], slug: string) {
	return { slug, title: lores.get(slug)?.title ?? slug };
}

/** An Adventure as its Player may see it now. */
export function showAdventure(lores: Context["lores"], found: Found) {
	const character = characterSchema.parse(found.character);
	const hero = readHero(found.hero, character);
	const chapter = showChapter(found, hero);
	const isDead = chapter?.event.ending === "death";
	return {
		id: found.id,
		status: found.statusNow,
		lore: describeLore(lores, found.lore),
		/** As created, whatever happened to the hero since. */
		character,
		hero: showHero(hero, character, isDead),
		chapter,
	};
}

/** The Character as this Adventure has changed it. */
function showHero(hero: Hero, character: Character, isDead: boolean) {
	const showItems = (place: HeroItem["place"]) =>
		hero.items
			.filter((item) => item.place === place)
			.map(({ place: _, chapter: __, ...item }) => ({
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
	};
}

/**
 * The part of a Chapter that may leave the server. Where the Choices lead and the
 * difficulty of the tests still to roll stay behind, and so does the id of the
 * Events, which the model chose and which can tell where in the story they stand.
 */
function showChapter(
	{ chapters: [stored], turns, currentEvent }: Found,
	hero: Hero,
) {
	if (!stored) return null;
	const chapter = chapterSchema.parse(stored.document);
	const event = findEvent(chapter, currentEvent);
	return {
		title: chapter.title,
		/** Number of the Turn to play next, from 1. */
		turn: nextNumber(turns.at(-1)),
		/** What led to the Event, from the first Turn of this Chapter to the last. */
		pastTurns: turns
			.filter((played) => played.chapter === stored.number)
			.map((played) => showTurn(chapter, played)),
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
		},
	};
}

/**
 * A Turn to reread. The Choices the Player did not take stay out of it, and so does
 * what another roll would have brought.
 */
function showTurn(chapter: Chapter, played: Found["turns"][number]) {
	const { text, choices } = findEvent(chapter, played.event);
	const choice = choices.find(({ id }) => id === played.choice);
	if (!choice) throw new Error("The Chapter lacks a Choice that was played");
	const roll = rollSchema.nullable().parse(played.roll);
	const exit = followChoice(choice, roll);
	return {
		number: played.number,
		/** Text of the Event. */
		event: text,
		/** Text of the Choice. */
		choice: choice.text,
		/** Null for a plain Choice. */
		roll,
		/** What happened then, on the way to the next Event. */
		consequence: exit.consequence,
		/** The Items it brought. `hero` tells which of them are carried or nearby now. */
		loot: findLoot(chapter, exit),
	};
}

export function nextNumber(lastTurn: { number: number } | undefined) {
	return (lastTurn?.number ?? 0) + 1;
}
