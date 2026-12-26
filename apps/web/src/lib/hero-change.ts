import {
	type Adventure,
	adventureQuery,
	changesOf,
	keepAdventure,
} from "@/lib/adventures";
import { queryClient } from "@/utils/trpc";

/**
 * The options of a mutation that changes the hero apart from the Turns. `onOvertaken`
 * hears of the Turn that the story had reached elsewhere, if it is not `turn`.
 */
export function heroChange(
	id: string,
	turn: number,
	onOvertaken: (turn: number) => void,
) {
	const { queryKey } = adventureQuery(id);
	const lookForNewTurn = () => {
		const reached = queryClient.getQueryData(queryKey)?.chapter?.turn;
		if (reached && reached !== turn) onOvertaken(reached);
	};
	return {
		scope: changesOf(id),
		onSuccess: async (changed: Adventure) => {
			await keepAdventure(changed);
			lookForNewTurn();
		},
		// It may have been done all the same. Only a refusal is worth a wait: the Player
		// has to see why.
		onError: async (error: { data?: { code: string } | null }) => {
			const refreshed = queryClient.invalidateQueries({ queryKey });
			if (error.data?.code !== "CONFLICT") return;
			await refreshed;
			lookForNewTurn();
		},
	};
}
