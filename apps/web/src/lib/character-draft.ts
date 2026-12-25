import {
	BACKSTORY_MAX_LENGTH,
	backstorySchema,
	NAME_MAX_LENGTH,
	nameSchema,
} from "@gardiens/api/character";
import { BACKGROUND_KEYS, CLASS_KEYS, SKILL_KEYS } from "@gardiens/api/srd";
import z from "zod";

import { formatNumber } from "./format";
import type { Lore } from "./lores";

const draftSchema = z.object({
	/** Tells the server that it already saved this very draft. */
	key: z.string().default(newKey).catch(newKey),
	race: z.string().optional().catch(undefined),
	class: z.enum(CLASS_KEYS).optional().catch(undefined),
	background: z.enum(BACKGROUND_KEYS).optional().catch(undefined),
	/** By the key of the story question. */
	answers: z.record(z.string(), z.string()).optional().catch(undefined),
	/** They depend on the class and background, which the Player can still change. */
	skills: z
		.object({
			class: z.enum(CLASS_KEYS),
			background: z.enum(BACKGROUND_KEYS),
			picked: z.array(z.enum(SKILL_KEYS)),
			/** How many are left to pick. */
			missing: z.number(),
		})
		.optional()
		.catch(undefined),
	name: z.string().default("").catch(""),
	backstory: z.string().default("").catch(""),
});

// Not `crypto.randomUUID`, which browsers only offer over HTTPS.
function newKey() {
	return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}

/** What the Player has picked and written so far for a Character of one Lore. */
export type CharacterDraft = z.infer<typeof draftSchema>;

// It lasts as long as the tab, so that a reload or a session that ends does not
// lose anything. The Player is part of the key because a tab can change hands.
const keyOf = (playerId: string, lore: Lore) =>
	`gardiens-character:${playerId}:${lore.slug}`;

export function readDraft(playerId: string, lore: Lore): CharacterDraft {
	const stored = sessionStorage.getItem(keyOf(playerId, lore));
	const draft = draftSchema.parse(stored ? JSON.parse(stored) : {});
	// The Lore may have changed since.
	if (!lore.races.some(({ name }) => name === draft.race)) delete draft.race;
	return draft;
}

export function updateDraft(
	playerId: string,
	lore: Lore,
	changes: Partial<Omit<CharacterDraft, "key">>,
): CharacterDraft {
	const before = readDraft(playerId, lore);
	const draft = { ...before, ...changes };
	// Once anything differs, it is another Character than the one last sent.
	if (JSON.stringify(draft) !== JSON.stringify(before)) draft.key = newKey();
	sessionStorage.setItem(keyOf(playerId, lore), JSON.stringify(draft));
	return draft;
}

export function clearDraft(playerId: string, lore: Lore) {
	sessionStorage.removeItem(keyOf(playerId, lore));
}

/** Whether the skills suit the class and background, and none is missing. */
export function hasSkills({
	skills,
	class: characterClass,
	background,
}: CharacterDraft) {
	return (
		skills?.missing === 0 &&
		skills.class === characterClass &&
		skills.background === background
	);
}

/** What is wrong with the name and backstory, if anything. */
export function checkIdentity({
	name,
	backstory,
}: Pick<CharacterDraft, "name" | "backstory">) {
	const errors: { name?: string; backstory?: string } = {};
	const nameIssue = nameSchema.safeParse(name).error?.issues[0];
	if (nameIssue) {
		errors.name =
			nameIssue.code === "too_big"
				? `Choisissez un nom de ${NAME_MAX_LENGTH} caractères au plus.`
				: "Donnez un nom à votre personnage.";
	}
	const backstoryIssue = backstorySchema.safeParse(backstory).error?.issues[0];
	if (backstoryIssue) {
		errors.backstory =
			backstoryIssue.code === "too_big"
				? `Raccourcissez ce texte : ${formatNumber(BACKSTORY_MAX_LENGTH)} caractères au plus.`
				: "Racontez son passé, même en une phrase.";
	}
	return errors;
}
