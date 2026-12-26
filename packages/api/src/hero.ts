import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { Character } from "./character";
import { type Dice, diceRollSchema, rollDice } from "./dice";
import { type Item, itemSchema } from "./item";
import {
	ARMOURS,
	type ArmourKey,
	CLASS_GEAR,
	DEXTERITY_LIMITS,
	HEALING_POTION,
	WEAPONS,
	type WeaponKey,
} from "./srd-gear";
import { SPELL_KEYS } from "./srd-spells";

/** How many Items a hero can carry without a bag, equipped ones included. */
const CAPACITY = 20;

/** How many potions a hero has at the start of each Chapter, if there is room. */
const POTIONS = 2;

/** What a Player can do with an Item, apart from their Turns. */
export const ACTIONS = [
	"put-down",
	"take",
	"equip",
	"take-off",
	"drink",
] as const;

export type Action = (typeof ACTIONS)[number];

/** What a potion or a spell gave back, as it is stored and as its Player sees it. */
export const healingSchema = z.object({
	healing: diceRollSchema,
	/** The hit points it gave back: less than the total when that was too much. */
	regained: z.int(),
});

const heroItemSchema = z.intersection(
	itemSchema,
	z.object({
		/** Number of the Chapter it came from. */
		chapter: z.int(),
		/**
		 * Nearby Items are within reach, but not carried. Those that are gone stay in the
		 * document, to tell a request that comes too late from a wrong one.
		 */
		place: z.enum(["carried", "nearby", "gone"]),
		/** For a potion drunk outside a fight. The Round has it otherwise. */
		drunk: healingSchema.optional(),
	}),
);

export type HeroItem = z.infer<typeof heroItemSchema>;

/** What an Adventure changes of its Character, as it is stored. */
const heroSchema = z.object({
	hitPoints: z.int(),
	items: z.array(heroItemSchema),
	/** Id of the weapon in hand, one of the Items carried. */
	weapon: z.string(),
	/** Id of the armour worn, if any. */
	armour: z.string().nullable(),
	/** How many spells were cast since the hero last rested. */
	spentSlots: z.int().optional(),
	/** Those of them cast outside a fight. The Rounds have the others. */
	casts: z
		.array(
			healingSchema.extend({
				/** From 1, among all those since the rest. */
				number: z.int(),
				spell: z.enum(SPELL_KEYS),
			}),
		)
		.optional(),
});

export type Hero = z.infer<typeof heroSchema>;

/** The hero of an Adventure, from what it stored: null for the starting state. */
export function readHero(document: unknown, character: Character): Hero {
	return document === null
		? startingHero(character)
		: heroSchema.parse(document);
}

/** Always the same for a Character, ids included, because it may not be stored yet. */
function startingHero({ class: key, sheet }: Character): Hero {
	const { weapon, armour } = CLASS_GEAR[key];
	const common = { chapter: 1, place: "carried" } as const;
	const items: HeroItem[] = [
		{
			...common,
			...weapon,
			id: "starting-weapon",
			kind: "weapon",
			name: WEAPONS[weapon.key].label,
		},
	];
	if (armour) {
		items.push({
			...common,
			...armour,
			id: "starting-armour",
			kind: "armour",
			name: ARMOURS[armour.key].label,
		});
	}
	for (let number = 1; number <= POTIONS; number++) {
		items.push({ ...common, ...createPotion(`starting-potion-${number}`) });
	}
	return {
		hitPoints: sheet.hitPoints,
		items,
		weapon: "starting-weapon",
		armour: armour && "starting-armour",
	};
}

function createPotion(id: string): Item {
	return {
		id,
		kind: "potion",
		name: HEALING_POTION.label,
		description:
			"Un flacon de liquide rouge, qui scintille quand on l’agite et referme les plaies.",
	};
}

/**
 * The hero at the start of this Chapter: rested, with all their spells to cast again,
 * without what they left within reach, and with potions again as far as there is room.
 */
export function prepareHero(
	hero: Hero,
	{ sheet }: Character,
	chapter: number,
): Hero {
	const rested = {
		...leaveNearbyItems(hero),
		hitPoints: sheet.hitPoints,
		spentSlots: 0,
		casts: [],
	};
	const potions = listCarried(rested).filter(({ kind }) => kind === "potion");
	const missing = Math.min(POTIONS - potions.length, countPlaces(rested));
	const added = Array.from({ length: Math.max(missing, 0) }, () =>
		createPotion(crypto.randomUUID()),
	);
	return addLoot(rested, added, chapter);
}

/** What the hero is worth in a fight, with what they have equipped. */
export function rate({ items, weapon, armour }: Hero, character: Character) {
	const held = items
		.filter((item) => item.kind === "weapon")
		.find(({ id }) => id === weapon);
	if (!held) throw new Error("The hero has no weapon in hand");
	const worn = items
		.filter((item) => item.kind === "armour")
		.find(({ id }) => id === armour);
	const modifier = attackModifier(held.key, character);
	return {
		armourClass: computeArmourClass(worn?.key, character),
		// Nobody has a weapon that their class is not trained in.
		attackBonus: modifier + character.sheet.proficiencyBonus,
		damage: WEAPONS[held.key].damage,
		damageBonus: modifier,
	};
}

/** That of the best ability the hero may attack with. */
function attackModifier(
	weapon: WeaponKey,
	{ class: key, sheet: { abilities } }: Character,
) {
	const { attackAbility } = CLASS_GEAR[key];
	return Math.max(
		abilities.strength.modifier,
		...(WEAPONS[weapon].isFinesse ? [abilities.dexterity.modifier] : []),
		...(attackAbility ? [abilities[attackAbility].modifier] : []),
	);
}

function computeArmourClass(
	worn: ArmourKey | undefined,
	{ class: key, sheet: { abilities } }: Character,
) {
	const dexterity = abilities.dexterity.modifier;
	if (worn) {
		const { armourClass, category } = ARMOURS[worn];
		const limit = DEXTERITY_LIMITS[category];
		return armourClass + (limit === null ? 0 : Math.min(dexterity, limit));
	}
	const { armourClass, ability } = CLASS_GEAR[key].unarmoured;
	return armourClass + dexterity + (ability ? abilities[ability].modifier : 0);
}

/**
 * The hero after this action, or the same when it was already done. Throws
 * BAD_REQUEST for what can never be done with the Item, and CONFLICT for what its
 * place, its use or the state of the hero does not allow now.
 */
export function handleItem(
	dice: Dice,
	hero: Hero,
	character: Character,
	action: Action,
	id: string,
): Hero {
	const item = findItem(hero, id);
	if (action === "drink" && item.drunk) return hero;
	if (item.place === "gone") throw conflict("This Item is gone");

	switch (action) {
		case "put-down":
			if (item.kind === "bag") {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "A bag cannot be put down",
				});
			}
			if (id === hero.weapon || id === hero.armour) {
				throw conflict("This Item is equipped");
			}
			return change(hero, item, { place: "nearby" });
		case "take":
			if (item.place === "nearby" && countPlaces(hero) <= 0) {
				throw conflict("The inventory is full");
			}
			return change(hero, item, { place: "carried" });
		case "equip":
			if (item.kind !== "weapon" && item.kind !== "armour") {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "This Item cannot be equipped",
				});
			}
			if (item.place !== "carried") {
				throw conflict("This Item is not carried");
			}
			return item.kind === "weapon"
				? { ...hero, weapon: id }
				: { ...hero, armour: id };
		case "take-off":
			if (item.kind !== "armour") {
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "This Item is not an armour",
				});
			}
			return id === hero.armour ? { ...hero, armour: null } : hero;
		case "drink": {
			const { hero: healed, potion } = drinkPotion(dice, hero, character, id);
			const { healing, regained } = potion;
			return change(healed, item, { drunk: { healing, regained } });
		}
	}
}

/**
 * The hero once they drank this potion, and what it did. Rolls nothing when it throws,
 * with the same codes as `handleItem`.
 */
export function drinkPotion(
	dice: Dice,
	hero: Hero,
	{ sheet }: Character,
	id: string,
) {
	const item = findItem(hero, id);
	if (item.kind !== "potion") {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "This Item cannot be drunk",
		});
	}
	if (item.place !== "carried") throw conflict("This Item is not carried");
	const missing = sheet.hitPoints - hero.hitPoints;
	if (missing <= 0) throw conflict("The hero is not wounded");

	const { healing: potion, healingBonus } = HEALING_POTION;
	const healing = rollDice(dice, potion, healingBonus);
	const regained = Math.min(missing, healing.total);
	return {
		hero: {
			...change(hero, item, { place: "gone" }),
			hitPoints: hero.hitPoints + regained,
		},
		potion: { id, name: item.name, healing, regained },
	};
}

function findItem({ items }: Hero, id: string) {
	const item = items.find((candidate) => candidate.id === id);
	if (!item) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "No such Item" });
	}
	return item;
}

function conflict(message: string) {
	return new TRPCError({ code: "CONFLICT", message });
}

function change(
	hero: Hero,
	{ id }: HeroItem,
	changes: Partial<Pick<HeroItem, "place" | "drunk">>,
): Hero {
	return {
		...hero,
		items: hero.items.map((item) =>
			item.id === id ? { ...item, ...changes } : item,
		),
	};
}

/** Everything the hero has with them, the bag included. */
export function listCarried({ items }: Hero) {
	return items.filter(({ place }) => place === "carried");
}

/** The only bag of the hero, or null. */
export function findBag(hero: Hero) {
	return listCarried(hero).find((item) => item.kind === "bag") ?? null;
}

/** How many Items the hero can carry. The bag takes no place itself. */
export function countCapacity(hero: Hero) {
	return findBag(hero)?.capacity ?? CAPACITY;
}

/** How many more Items the hero can carry. */
function countPlaces(hero: Hero) {
	const taken = listCarried(hero).filter(({ kind }) => kind !== "bag");
	return countCapacity(hero) - taken.length;
}

/**
 * The hero with what a Choice or a fight of this Chapter brought. A bag replaces the one
 * before it, which is gone. Then the others are carried, in order, as long as there is
 * room. The rest is nearby.
 */
export function addLoot(hero: Hero, loot: Item[], chapter: number): Hero {
	const bag = loot.find(({ kind }) => kind === "bag");
	const equipped = bag ? replaceBag(hero, bag, chapter) : hero;
	const places = countPlaces(equipped);
	const found = loot
		.filter((item) => item !== bag)
		.map((item, index): HeroItem => {
			return { ...item, chapter, place: index < places ? "carried" : "nearby" };
		});
	return { ...equipped, items: [...equipped.items, ...found] };
}

function replaceBag(hero: Hero, bag: Item, chapter: number): Hero {
	const old = findBag(hero);
	const { items } = old ? change(hero, old, { place: "gone" }) : hero;
	return { ...hero, items: [...items, { ...bag, chapter, place: "carried" }] };
}

/** The story moves on, and the hero loses what they left within reach. */
export function leaveNearbyItems(hero: Hero): Hero {
	return {
		...hero,
		items: hero.items.map((item) =>
			item.place === "nearby" ? { ...item, place: "gone" } : item,
		),
	};
}
