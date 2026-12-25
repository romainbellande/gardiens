import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { adventureQuery, type Chapter } from "@/lib/adventures";
import { queryClient, trpc } from "@/utils/trpc";
import { ChoiceForm } from "./choice-form";
import { Ending } from "./ending";
import { SkillTestResult } from "./skill-test-result";
import { StoryText } from "./story-text";

/** What the last Turn gave, then the Event it led to and what to do there. */
export function Play({
	adventure: id,
	chapter: { turn, lastTurn, event },
}: {
	/** Id of the Adventure. */
	adventure: string;
	chapter: Chapter;
}) {
	const { queryKey } = adventureQuery(id);
	const play = useMutation(
		trpc.adventure.playTurn.mutationOptions({
			onSuccess: async (played) => {
				await queryClient.cancelQueries({ queryKey });
				queryClient.setQueryData(queryKey, played);
			},
			// The Turn may have been played all the same, or another one elsewhere. Only
			// the second is worth a wait: the Player has to see where they are.
			onError: async (error) => {
				const refreshed = queryClient.invalidateQueries({ queryKey });
				if (error.data?.code === "CONFLICT") await refreshed;
			},
		}),
	);
	const hasMovedOn = play.isError && play.variables.turn !== turn;

	// A new Event is a new page: read it from its top.
	const heading = useRef<HTMLHeadingElement>(null);
	const lastSeen = useRef(turn);
	useEffect(() => {
		if (lastSeen.current === turn) return;
		lastSeen.current = turn;
		heading.current?.focus({ preventScroll: true });
		heading.current?.scrollIntoView();
	}, [turn]);

	return (
		<section className="flex flex-col gap-8">
			<div className="flex flex-col gap-3">
				<h2
					ref={heading}
					tabIndex={-1}
					className="scroll-mt-6 text-2xl font-medium outline-none"
				>
					{event.ending ? "Dénouement" : `Passage ${turn}`}
				</h2>
				{hasMovedOn && play.error?.data?.code === "CONFLICT" && (
					<p role="alert" className="max-w-measure font-medium">
						Votre histoire avait déjà avancé, peut-être dans un autre onglet.
						Voici où elle en est.
					</p>
				)}
				{lastTurn && (
					<p className="text-muted-foreground max-w-measure text-base/relaxed wrap-anywhere">
						Votre choix :{" "}
						<span className="font-serif italic">{lastTurn.choice}</span>
					</p>
				)}
			</div>
			{lastTurn?.roll && <SkillTestResult roll={lastTurn.roll} />}
			{event.ending ? (
				<Ending text={event.text} outcome={event.ending} />
			) : (
				<>
					<StoryText text={event.text} />
					<ChoiceForm
						key={turn}
						choices={event.choices}
						onConfirm={(choice) => play.mutate({ id, turn, choice })}
						isPending={play.isPending}
						error={
							play.isError && !hasMovedOn
								? play.error.data
									? "Votre choix n’a pas pu être enregistré. Réessayez dans un instant."
									: "Le serveur n’a pas répondu, et votre choix a peut-être été enregistré. Vérifiez votre connexion, puis confirmez-le à nouveau : il ne comptera qu’une fois."
								: undefined
						}
					/>
				</>
			)}
		</section>
	);
}
