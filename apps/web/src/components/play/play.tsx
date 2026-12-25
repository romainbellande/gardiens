import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { adventureQuery, type Chapter } from "@/lib/adventures";
import { queryClient, trpc } from "@/utils/trpc";
import { ChoiceForm } from "./choice-form";
import { Ending } from "./ending";
import { describeRoll, SkillTestResult } from "./skill-test-result";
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
	const isElsewhere = hasMovedOn && play.error.data?.code === "CONFLICT";

	/** The Turn whose die is to be seen rolling, if it takes one. */
	const [animated, setAnimated] = useState<number>();
	const roll = lastTurn?.roll;
	// A Turn confirmed on this page, unlike the one it opened on.
	const isFresh =
		!!lastTurn && play.variables?.turn === lastTurn.number && !isElsewhere;
	const isRolling = !!roll && isFresh && animated === lastTurn.number;

	function confirm(choice: string) {
		setAnimated(prefersStillness() ? undefined : turn);
		play.mutate({ id, turn, choice });
	}

	// A Turn is a new page: read it from its top.
	const page = useRef<HTMLElement>(null);
	const lastSeen = useRef(turn);
	useEffect(() => {
		if (lastSeen.current === turn) return;
		lastSeen.current = turn;
		page.current?.scrollIntoView();
	}, [turn]);

	// The focus waits for the Event. On a short screen the result fills the page, so
	// scroll just enough to show that the story goes on, and keep the result in view.
	const heading = useRef<HTMLHeadingElement>(null);
	const lastReached = useRef(turn);
	useEffect(() => {
		if (isRolling || lastReached.current === turn) return;
		lastReached.current = turn;
		heading.current?.focus({ preventScroll: true });
		// The notice at the top says why the page changed: leave it there.
		if (isElsewhere) return;
		heading.current?.scrollIntoView({
			block: "nearest",
			behavior: prefersStillness() ? "instant" : "smooth",
		});
	}, [turn, isRolling, isElsewhere]);

	return (
		<section ref={page} className="flex scroll-mt-6 flex-col gap-8">
			{/* Always there, or screen readers miss the change. The key has them read a
			    result that is word for word the last one. */}
			<div role="status" className="sr-only">
				{roll && isFresh && !isRolling && (
					<p key={lastTurn.number}>{describeRoll(roll)}</p>
				)}
			</div>
			{isElsewhere && (
				<p role="alert" className="max-w-measure font-medium">
					Votre histoire avait déjà avancé, peut-être dans un autre onglet.
					Voici où elle en est.
				</p>
			)}
			{lastTurn && (
				<p className="text-muted-foreground max-w-measure text-base/relaxed wrap-anywhere">
					Votre choix :{" "}
					<span className="font-serif italic">{lastTurn.choice}</span>
				</p>
			)}
			{roll && (
				<SkillTestResult
					key={lastTurn.number}
					roll={roll}
					isRolling={isRolling}
					onSettled={() => setAnimated(undefined)}
				/>
			)}
			{!isRolling && (
				<>
					<h2
						ref={heading}
						tabIndex={-1}
						className="scroll-mt-6 scroll-mb-24 text-2xl font-medium outline-none"
					>
						{event.ending ? "Dénouement" : `Passage ${turn}`}
					</h2>
					{event.ending ? (
						<Ending text={event.text} outcome={event.ending} />
					) : (
						<>
							<StoryText text={event.text} />
							<ChoiceForm
								key={turn}
								choices={event.choices}
								onConfirm={confirm}
								isPending={play.isPending}
								error={
									play.isError && !hasMovedOn
										? play.error.data
											? "Votre choix n’a pas pu être enregistré. Réessayez dans un instant."
											: "Le serveur n’a pas répondu, et votre choix a peut-être été enregistré. Vérifiez votre connexion, puis confirmez-le à nouveau : il ne comptera qu’une fois."
										: undefined
								}
							/>
						</>
					)}
				</>
			)}
		</section>
	);
}

function prefersStillness() {
	return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
