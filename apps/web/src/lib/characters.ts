import type { Character } from "@gardiens/api/character";
import { BACKGROUNDS, CLASSES } from "@gardiens/api/srd";
import { TRPCClientError } from "@trpc/client";

import { queryClient, trpc } from "@/utils/trpc";

// These run in route loaders, whose error page says that they failed.
const meta = { showsItsError: true };

/** The Player's Characters for one Lore, the newest first. */
export function fetchCharacters(lore: string) {
	return queryClient.query({
		...trpc.character.list.queryOptions({ lore }),
		meta,
	});
}

/** One of the Player's Characters, or null when they have no such Character. */
export async function fetchCharacter(id: string) {
	try {
		return await queryClient.query({
			...trpc.character.get.queryOptions({ id }),
			// It never changes.
			staleTime: "static",
			meta,
		});
	} catch (error) {
		if (error instanceof TRPCClientError && error.data?.code === "NOT_FOUND")
			return null;
		throw error;
	}
}

/** The scenes of the creation. They only change when the server restarts. */
export function fetchStoryQuestions() {
	return queryClient.query({
		...trpc.character.storyQuestions.queryOptions(),
		staleTime: "static",
		meta,
	});
}

export type StoryQuestion = Awaited<
	ReturnType<typeof fetchStoryQuestions>
>[number];

/** "Orcs haleurs, Moine, Soldat" */
export function describeCharacter({
	race,
	class: characterClass,
	background,
}: Pick<Character, "race" | "class" | "background">) {
	return [
		race,
		CLASSES[characterClass].label,
		BACKGROUNDS[background].label,
	].join(", ");
}
