import type { AppRouter } from "@gardiens/api/routers/index";
import { TRPCClientError } from "@trpc/client";
import type { inferRouterOutputs } from "@trpc/server";

import { queryClient, trpc } from "@/utils/trpc";

export type Adventure = inferRouterOutputs<AppRouter>["adventure"]["get"];
export type Chapter = NonNullable<Adventure["chapter"]>;
export type Turn = Chapter["pastTurns"][number];
export type Hero = Adventure["hero"];
/** The spells of a hero whose class has some. */
export type Magic = NonNullable<Hero["magic"]>;
export type Item = Hero["carried"][number];
/** As the story brings it: a bag too, which is never carried among the others. */
export type FoundItem = Turn["loot"][number];

export function hasNoRoom({ carried, capacity }: Hero) {
	return carried.length >= capacity;
}

// Long enough for a page to use what its loader has just fetched.
const staleTime = 1000;
const meta = { showsItsError: true };

/** The Player's Adventures, asked for again as long as a Chapter is being written. */
export const adventuresQuery = () => ({
	...trpc.adventure.list.queryOptions(undefined, {
		refetchInterval: ({ state }) =>
			state.data?.some(({ status }) => status === "generating") && 5000,
	}),
	staleTime,
	meta,
});

/** One Adventure, asked for again as long as its Chapter is being written. */
export const adventureQuery = (id: string) => ({
	...trpc.adventure.get.queryOptions(
		{ id },
		{
			refetchInterval: ({ state }) =>
				state.data?.status === "generating" && 2000,
		},
	),
	staleTime,
	meta,
});

/** A Chapter that others followed, in full. Nothing changes it any more. */
export const pastChapterQuery = (id: string, number: number) => ({
	...trpc.adventure.rereadChapter.queryOptions({ id, number }),
	staleTime: Number.POSITIVE_INFINITY,
	meta,
});

/** Shows an Adventure as the server gave it after a change. */
export async function keepAdventure(changed: Adventure) {
	const { queryKey } = adventureQuery(changed.id);
	await queryClient.cancelQueries({ queryKey });
	queryClient.setQueryData(queryKey, changed);
}

/** Sends the changes to an Adventure one by one, so that the last answer is the newest. */
export const changesOf = (id: string) => ({ id: `adventure-${id}` });

/** One of the Player's Adventures, or null when they have no such Adventure. */
export async function fetchAdventure(id: string): Promise<Adventure | null> {
	try {
		return await queryClient.query({
			...trpc.adventure.get.queryOptions({ id }),
			staleTime,
			meta,
		});
	} catch (error) {
		if (error instanceof TRPCClientError && error.data?.code === "NOT_FOUND")
			return null;
		throw error;
	}
}

export function fetchAdventures() {
	return queryClient.query({
		...trpc.adventure.list.queryOptions(),
		staleTime,
		meta,
	});
}

/** Why the server did not start writing a Chapter, and what to do about it. */
export function explainRefusal(code: string, whatFailed: string) {
	switch (code) {
		case "TOO_MANY_REQUESTS":
			return "Plusieurs de vos chapitres s’écrivent déjà. Attendez que l’un d’eux soit prêt, puis réessayez.";
		// The Lore was removed. An Adventure outlives it, but without new Chapters.
		case "NOT_FOUND":
			return `${whatFailed} Ce monde n’existe plus : aucun chapitre ne peut plus y être écrit.`;
		default:
			return `${whatFailed} Réessayez dans un instant.`;
	}
}
