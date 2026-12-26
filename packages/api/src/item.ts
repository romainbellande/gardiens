import { z } from "zod";

import { ARMOUR_KEYS, WEAPON_KEYS } from "./srd-gear";

const itemBase = z.object({
	id: z.string().min(1),
	name: z.string().min(1),
	description: z.string().min(1),
});

/**
 * An object that a hero can carry. The key gives a weapon or an armour its numbers. A
 * story Item has no effect in the rules: some Choices need it.
 */
export const itemSchema = z.discriminatedUnion("kind", [
	itemBase.extend({ kind: z.literal("weapon"), key: z.enum(WEAPON_KEYS) }),
	itemBase.extend({ kind: z.literal("armour"), key: z.enum(ARMOUR_KEYS) }),
	itemBase.extend({ kind: z.literal("potion") }),
	itemBase.extend({ kind: z.literal("story") }),
]);

export type Item = z.infer<typeof itemSchema>;

export const ITEM_KINDS = ["weapon", "armour", "potion", "story"] as const;
