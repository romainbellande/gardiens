import { queryClient, trpc } from "@/utils/trpc";

/** The worlds a Player can choose. They only change when the server restarts. */
export function fetchLores() {
	return queryClient.query({
		...trpc.lore.list.queryOptions(),
		staleTime: "static",
	});
}

export type Lore = Awaited<ReturnType<typeof fetchLores>>[number];
