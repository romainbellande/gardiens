import { z } from "zod";

import { ARMOUR_KEYS, WEAPON_KEYS } from "./srd-gear";

const itemBase = z.object({
	id: z.string().min(1),
	name: z.string().min(1),
	description: z.string().min(1),
});

/** How many Items a hero can carry with a bag, by the size of it. */
export const BAG_CAPACITIES = [30, 40] as const;

/**
 * An object that a hero can carry. The key gives a weapon or an armour its numbers. A
 * bag makes room for the others. A story Item has no effect in the rules: some Choices
 * need it.
 */
export const itemSchema = z.discriminatedUnion("kind", [
	itemBase.extend({ kind: z.literal("weapon"), key: z.enum(WEAPON_KEYS) }),
	itemBase.extend({ kind: z.literal("armour"), key: z.enum(ARMOUR_KEYS) }),
	itemBase.extend({ kind: z.literal("potion") }),
	itemBase.extend({
		kind: z.literal("bag"),
		capacity: z.literal(BAG_CAPACITIES),
	}),
	itemBase.extend({ kind: z.literal("story") }),
]);

export type Item = z.infer<typeof itemSchema>;

export const ITEM_KINDS = [
	"weapon",
	"armour",
	"potion",
	"bag",
	"story",
] as const;
