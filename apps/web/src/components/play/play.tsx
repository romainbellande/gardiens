import type { Character } from "@gardiens/api/character";
import { createSheetHandle } from "@gardiens/ui/components/sheet";
import { useMutation } from "@tanstack/react-query";
import { Backpack, BookOpen, UserRound } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";

import { Backstory, CharacterSheet } from "@/components/character-sheet";
import {
	adventureQuery,
	type Chapter,
	changesOf,
	type Hero,
	keepAdventure,
} from "@/lib/adventures";
import { describeCharacter } from "@/lib/characters";
import { queryClient, trpc } from "@/utils/trpc";
import { ChoiceForm } from "./choice-form";
import { Ending } from "./ending";
import { Inventory } from "./inventory";
import { describeLoot, FoundLoot } from "./loot";
import { PastTurns, TakenChoice } from "./past-turns";
import { SidePanel } from "./side-panel";
import { describeRoll, SkillTestResult } from "./skill-test-result";
import { StoryText } from "./story-text";

/** The last Choice and what followed, then the Event it led to and what to do there. */
export function Play({
	adventure: id,
	character,
	hero,
	chapter: { turn, pastTurns, event },
}: {
	/** Id of the Adventure. */
	adventure: string;
	character: Character;
	hero: Hero;
	chapter: Chapter;
}) {
	// A finished story opens as a book to read again, from its first page.
	const [isFinishedBook] = useState(event.ending !== null);
	const { queryKey } = adventureQuery(id);
	const play = useMutation(
		trpc.adventure.playTurn.mutationOptions({
			scope: changesOf(id),
			onSuccess: keepAdventure,
			// The Turn may have been played all the same, or another one elsewhere. Only
			// the second is worth a wait: the Player has to see where they are.
			onError: async (error) => {
				const refreshed = queryClient.invalidateQueries({ queryKey });
				if (error.data?.code === "CONFLICT") await refreshed;
			},
		}),
	);
	const hasMovedOn = play.isError && play.variables.turn !== turn;
	/** The Turn to play next, if handling an Item showed that another tab played. */
	const [overtakenBy, setOvertakenBy] = useState<number>();
	const isElsewhere =
		(hasMovedOn && play.error.data?.code === "CONFLICT") ||
		overtakenBy === turn;

	/** The Turn whose die is to be seen rolling, if it takes one. */
	const [animated, setAnimated] = useState<number>();
	const lastTurn = pastTurns.at(-1);
	const roll = lastTurn?.roll;
	const loot = lastTurn?.loot ?? [];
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

	// The focus waits for the end of the roll, then goes where the story goes on: to
	// the consequence. On a short screen the result fills the page, so scroll just
	// enough to show what follows, and keep as much of the result as fits.
	const consequence = useRef<HTMLDivElement>(null);
	const consequenceHeading = useRef<HTMLHeadingElement>(null);
	const lastReached = useRef(turn);
	useEffect(() => {
		if (isRolling || lastReached.current === turn) return;
		lastReached.current = turn;
		consequenceHeading.current?.focus({ preventScroll: true });
		// The notice at the top says why the page changed: leave it there.
		if (isElsewhere) return;
		consequence.current?.scrollIntoView({
			block: "nearest",
			behavior: prefersStillness() ? "instant" : "smooth",
		});
	}, [turn, isRolling, isElsewhere]);

	const [inventory] = useState(createSheetHandle);
	const panels = (
		// The key closes them when the story moves on.
		<div key={`panels-${turn}`} className="flex flex-wrap gap-3">
			{pastTurns.length > 0 && !isFinishedBook && (
				<SidePanel
					action="Relire l’histoire"
					icon={BookOpen}
					title="Votre histoire"
				>
					<PastTurns turns={pastTurns} />
				</SidePanel>
			)}
			<SidePanel action="Votre fiche" icon={UserRound} title="Votre fiche">
				<div className="flex flex-col gap-10">
					<div className="flex flex-col gap-2">
						<p className="font-heading text-3xl font-medium wrap-anywhere">
							{character.name}
						</p>
						<p className="text-muted-foreground wrap-anywhere">
							{describeCharacter(character)}
						</p>
					</div>
					<CharacterSheet sheet={character.sheet} hero={hero} />
					<Backstory text={character.backstory} />
				</div>
			</SidePanel>
			<SidePanel
				action="Votre inventaire"
				icon={Backpack}
				title="Votre inventaire"
				handle={inventory}
			>
				<Inventory
					adventure={id}
					turn={turn}
					hero={hero}
					isLocked={event.ending === "death"}
					onOvertaken={setOvertakenBy}
				/>
			</SidePanel>
		</div>
	);

	return (
		<section ref={page} className="flex scroll-mt-6 flex-col gap-8">
			{/* Always there, or screen readers miss the change. The key has them read a
			    result that is word for word the last one. */}
			<div role="status" className="sr-only">
				{isFresh && !isRolling && (
					<Fragment key={lastTurn.number}>
						{roll && <p>{describeRoll(roll)}</p>}
						{/* As the Turn left the hero: sorting the Items is no news to tell here. */}
						{loot.length > 0 && (
							<p>{describeLoot(loot, play.data?.hero ?? hero)}</p>
						)}
					</Fragment>
				)}
			</div>
			{isElsewhere && (
				<p role="alert" className="max-w-measure font-medium">
					Votre histoire avait déjà avancé, peut-être dans un autre onglet.
					Voici où elle en est.
				</p>
			)}
			{isFinishedBook ? (
				<div className="mb-6">
					<PastTurns turns={pastTurns} />
				</div>
			) : (
				<>
					{lastTurn?.choice && <TakenChoice text={lastTurn.choice} />}
					{roll && (
						<SkillTestResult
							key={lastTurn.number}
							roll={roll}
							isRolling={isRolling}
							onSettled={() => setAnimated(undefined)}
						/>
					)}
					{lastTurn && !isRolling && (
						// The space below shows the title of the Event, so that the Player sees
						// that the page goes on.
						<div
							ref={consequence}
							className="relative flex scroll-mt-6 scroll-mb-20 flex-col gap-8"
						>
							<h2
								ref={consequenceHeading}
								tabIndex={-1}
								className="sr-only outline-none"
							>
								Ce qui s’ensuit
							</h2>
							<StoryText text={lastTurn.consequence} />
							{loot.length > 0 && (
								<FoundLoot loot={loot} hero={hero} inventory={inventory} />
							)}
						</div>
					)}
				</>
			)}
			{!isRolling && (
				<>
					<h2 className="text-2xl font-medium">
						{event.ending ? "Dénouement" : `Passage ${turn}`}
					</h2>
					{event.ending ? (
						<Ending text={event.text} outcome={event.ending}>
							{panels}
						</Ending>
					) : (
						<>
							<StoryText text={event.text} />
							{panels}
							<ChoiceForm
								key={turn}
								choices={event.choices}
								onConfirm={confirm}
								isPending={play.isPending}
								error={
									play.isError && !hasMovedOn
										? explainFailure(play.error.data?.code)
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

function explainFailure(code?: string) {
	switch (code) {
		case undefined:
			return "Le serveur n’a pas répondu, et votre choix a peut-être été enregistré. Vérifiez votre connexion, puis confirmez-le à nouveau : il ne comptera qu’une fois.";
		// Its Item was put down in another tab.
		case "BAD_REQUEST":
			return "Ce choix n’est plus possible. Faites-en un autre.";
		default:
			return "Votre choix n’a pas pu être enregistré. Réessayez dans un instant.";
	}
}

function prefersStillness() {
	return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
