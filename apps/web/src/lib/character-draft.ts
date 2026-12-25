import { BACKGROUND_KEYS, CLASS_KEYS } from "@gardiens/api/srd";
import z from "zod";

import type { fetchLores } from "./lores";

type Lore = Awaited<ReturnType<typeof fetchLores>>[number];

const draftSchema = z.object({
	race: z.string().optional().catch(undefined),
	class: z.enum(CLASS_KEYS).optional().catch(undefined),
	background: z.enum(BACKGROUND_KEYS).optional().catch(undefined),
});

/** What the Player has picked so far for a Character of one Lore. */
export type CharacterDraft = z.infer<typeof draftSchema>;

// It lasts as long as the tab, so that a reload or a session that ends does not
// lose anything. The Player is part of the key because a tab can change hands.
const keyOf = (playerId: string, lore: Lore) =>
	`gardiens-character:${playerId}:${lore.slug}`;

export function readDraft(playerId: string, lore: Lore): CharacterDraft {
	const stored = sessionStorage.getItem(keyOf(playerId, lore));
	if (!stored) return {};
	const draft = draftSchema.parse(JSON.parse(stored));
	// The Lore may have changed since.
	if (!lore.races.some(({ name }) => name === draft.race)) delete draft.race;
	return draft;
}

export function updateDraft(
	playerId: string,
	lore: Lore,
	changes: CharacterDraft,
) {
	const draft = { ...readDraft(playerId, lore), ...changes };
	sessionStorage.setItem(keyOf(playerId, lore), JSON.stringify(draft));
}
