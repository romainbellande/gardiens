import { z } from "zod";

import { type Hero, listCarried } from "./hero";
import { type Item, itemSchema } from "./item";
import type { Lore } from "./lores";
import type { Roll } from "./skill-test";
import { SKILL_KEYS } from "./srd";
import { CREATURE_KEYS } from "./srd-gear";
import { cleanText, typeset } from "./text";

export const DIFFICULTIES = [5, 10, 15, 20] as const;
export const OUTCOMES = ["victory", "death", "other"] as const;
/** How a fight can end. */
export const FIGHT_RESULTS = ["victory", "defeat", "flight"] as const;

const id = z.string().min(1);
const text = z.string().min(1);

const exitSchema = z.object({
	/** Id of the next Event. */
	to: id,
	/**
	 * What happens at once because of the Choice, or of the result of its test or of a
	 * fight, and brings the hero to the next Event. That one only describes what is true for
	 * everyone who arrives, because several exits can lead to it.
	 */
	consequence: text,
	/** Ids of the Items it brings, which its consequence shows. */
	loot: z.array(id).default([]),
});

export type Exit = z.infer<typeof exitSchema>;

const choiceBase = z.object({
	text,
	/**
	 * Id of a story Item, of this Chapter or carried since an earlier one. The Choice
	 * is a secret for a hero who does not carry it.
	 */
	needs: id.nullable().default(null),
});

/** Plain, or a Skill Test. */
const choiceSchema = z.union([
	choiceBase.extend(exitSchema.shape),
	choiceBase.extend({
		skill: z.enum(SKILL_KEYS),
		difficulty: z.literal(DIFFICULTIES),
		success: exitSchema,
		failure: exitSchema,
	}),
]);

/** A fight against one enemy, which leads on by its result. */
const fightSchema = z.object({
	victory: exitSchema,
	defeat: exitSchema,
	flight: exitSchema,
});

/**
 * An enemy of the Lore, copied so that an Adventure outlives what the Lore says of it.
 * The creature gives it its numbers.
 */
const enemySchema = z.object({
	name: text,
	description: text,
	creature: z.enum(CREATURE_KEYS),
});

export type Enemy = z.infer<typeof enemySchema>;

/** An Ending, a Combat Event, or a situation with Choices. */
const eventSchema = z.object({
	id,
	text,
	/** What an Ending brings. Null for any other Event. */
	ending: z.enum(OUTCOMES).nullable(),
});

export const draftSchema = z.object({
	title: text,
	/** Every Item that can be found in the Chapter. */
	items: z.array(itemSchema).default([]),
	/** Id of the first Event. */
	start: id,
	events: z.array(
		eventSchema.extend({
			choices: z.array(choiceSchema),
			/** With the name of an enemy of the Lore. */
			fight: fightSchema.extend({ enemy: text }).nullable().default(null),
		}),
	),
});

/** A Chapter that follows every rule, as the model wrote it. */
export type ChapterDraft = z.infer<typeof draftSchema>;

/**
 * A Chapter as it is stored, secrets included: only the Event a Player has
 * reached may leave the server, without its id and without what its Choices hold
 * beyond their id, text, skill and the name of the Item they need, and without the
 * Choices whose Item the hero lacks. Of a fight, only the enemy may. The consequence
 * that did happen may follow, with its loot, once the Choice is played or the fight has
 * ended.
 *
 * What has a default is missing from the Chapters stored before it existed.
 */
export const chapterSchema = draftSchema.extend({
	events: z.array(
		eventSchema.extend({
			choices: z.array(z.intersection(z.object({ id }), choiceSchema)),
			fight: fightSchema
				.extend({ enemy: enemySchema })
				.nullable()
				.default(null),
		}),
	),
});

export type Chapter = z.infer<typeof chapterSchema>;

/**
 * Gives every Choice and Item a random id, and sorts the Choices by it. Models tend to
 * write the best Choice first or the risky one last, and to number Events in the
 * order of the Choices that lead to them. The enemies come from the Lore that the
 * Chapter was written for.
 */
export function sealChapter(
	draft: ChapterDraft,
	{ enemies }: Pick<Lore, "enemies">,
): Chapter {
	const itemIds = new Map(
		draft.items.map(({ id }) => [id, crypto.randomUUID() as string]),
	);
	const sealItem = (id: string) => {
		const sealed = itemIds.get(id);
		if (!sealed) throw new Error(`The Chapter has no Item "${id}"`);
		return sealed;
	};
	const sealExit = <E extends Exit>(exit: E) => ({
		...exit,
		loot: exit.loot.map(sealItem),
	});
	const sealEnemy = (name: string) => {
		const enemy = findEnemy(enemies, name);
		if (!enemy) throw new Error(`The Lore has no enemy "${name}"`);
		return enemy;
	};
	return {
		...draft,
		items: draft.items.map((item) => ({ ...item, id: sealItem(item.id) })),
		events: draft.events.map((event) => ({
			...event,
			choices: event.choices
				.map((choice) => ({
					...("to" in choice
						? sealExit(choice)
						: {
								...choice,
								success: sealExit(choice.success),
								failure: sealExit(choice.failure),
							}),
					id: crypto.randomUUID(),
					// An Item that the hero carried already keeps the id it has.
					needs: choice.needs && (itemIds.get(choice.needs) ?? choice.needs),
				}))
				.sort((a, b) => (a.id < b.id ? -1 : 1)),
			fight: event.fight && {
				enemy: sealEnemy(event.fight.enemy),
				victory: sealExit(event.fight.victory),
				defeat: sealExit(event.fight.defeat),
				flight: sealExit(event.fight.flight),
			},
		})),
	};
}

/** The enemy of a Lore that the model named, whose punctuation was corrected. */
export function findEnemy(enemies: Lore["enemies"], name: string) {
	return enemies.find((enemy) => typeset(cleanText(enemy.name)) === name);
}

export function findEvent({ events }: Chapter, id: string | null) {
	const event = events.find((candidate) => candidate.id === id);
	if (!event) throw new Error(`The Chapter has no Event "${id}"`);
	return event;
}

/** The Items that an exit brings, in order. */
export function findLoot({ items }: Chapter, { loot }: Exit): Item[] {
	return loot.map((id) => {
		const item = items.find((candidate) => candidate.id === id);
		if (!item) throw new Error(`The Chapter has no Item "${id}"`);
		return item;
	});
}

/**
 * The Choices this hero can make, each with the Item it needs, if any. Nobody may
 * learn that there are others.
 */
export function listOpenChoices(
	{ choices }: Chapter["events"][number],
	hero: Hero,
) {
	const carried = listCarried(hero);
	return choices.flatMap((choice) => {
		const item = carried.find(({ id }) => id === choice.needs) ?? null;
		return choice.needs && !item ? [] : [{ choice, item }];
	});
}

/** What a Choice did, and the Event it led to. The roll is that of its test, if any. */
export function followChoice(
	choice: Chapter["events"][number]["choices"][number],
	roll: Roll | null,
) {
	if ("to" in choice) return choice;
	return roll?.isSuccess ? choice.success : choice.failure;
}
