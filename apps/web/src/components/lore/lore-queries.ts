import type { QueryClient } from "@tanstack/react-query";

import { trpc } from "@/utils/trpc";

/** One id per browser tab: the edit lock belongs to a user in a tab, so two tabs can't clobber each other. */
export const TAB_ID = crypto.randomUUID();

/**
 * Refetch everything a Lore commit or lock change can touch (the tree, locks, Entries, links,
 * and the items waiting for an Author that an Inheritance commit flags).
 */
export function invalidateLore(queryClient: QueryClient) {
	for (const key of [
		trpc.world.entries.queryKey(),
		trpc.world.locks.queryKey(),
		trpc.world.entry.queryKey(),
		trpc.world.inbound.queryKey(),
		trpc.promotion.waiting.queryKey(),
	])
		void queryClient.invalidateQueries({ queryKey: key });
}
