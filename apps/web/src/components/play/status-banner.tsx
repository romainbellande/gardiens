import { Button } from "@gardiens/ui/components/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { trpc } from "@/utils/trpc";

import type { PlayState } from "./types";

/** After this long with nothing streamed, the wait gets an honest word. */
const SLOW_AFTER_MS = 5_000;

/**
 * What is going on when the Table is not simply open for Actions: resolving, stuck, paused, ended,
 * or open while the Game Master waits for an Author.
 */
export function StatusBanner({ state }: { state: PlayState }) {
	const queryClient = useQueryClient();
	const retry = useMutation(
		trpc.round.retry.mutationOptions({
			onSettled: () =>
				queryClient.invalidateQueries({
					queryKey: trpc.round.state.queryKey({ campaignId: state.campaignId }),
				}),
		}),
	);
	const waiting = state.phase === "resolving" && !state.streaming;
	const [slow, setSlow] = useState(false);
	useEffect(() => {
		setSlow(false);
		if (!waiting) return;
		const id = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
		return () => clearTimeout(id);
	}, [waiting]);

	switch (state.phase) {
		case "resolving":
			return waiting ? (
				<p role="status" className="p-2 text-sm italic">
					Le Maître du jeu réfléchit…
					{slow && " c'est plus long que d'habitude"}
				</p>
			) : null;
		case "stuck":
			return (
				<div role="alert" className="frame-restrained grid gap-2 p-3 text-sm">
					<p>Le Maître du jeu est bloqué. Vos Actions sont conservées.</p>
					<Button
						type="button"
						variant="outline"
						disabled={retry.isPending}
						onClick={() => retry.mutate({ campaignId: state.campaignId })}
					>
						Réessayer
					</Button>
				</div>
			);
		case "open":
			return state.awaitingAuthor ? (
				<p role="status" className="p-2 text-sm italic">
					Le Maître du jeu attend qu'un Auteur règle la Chronique du Round
					précédent. Vous pouvez préparer vos Actions.
				</p>
			) : null;
		case "paused":
			return (
				<p role="status" className="p-2 text-sm">
					La Campagne est en pause.
				</p>
			);
		case "ended":
			return (
				<p role="status" className="p-2 text-sm">
					La Campagne est terminée.
				</p>
			);
		case "lobby":
			return (
				<p role="status" className="p-2 text-sm">
					La Campagne n'a pas encore commencé.
				</p>
			);
		default:
			return null;
	}
}
