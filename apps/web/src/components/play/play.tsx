import type { Character } from "@gardiens/api/character";
import type { RoundRequest } from "@gardiens/api/combat";
import { createSheetHandle } from "@gardiens/ui/components/sheet";
import { useMutation } from "@tanstack/react-query";
import { Backpack, BookOpen, Sparkles, UserRound } from "lucide-react";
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
import { EndingText } from "./ending";
import { Fight } from "./fight";
import { Inventory } from "./inventory";
import { describeLoot, FoundLoot } from "./loot";
import { PastTurns, TakenChoice } from "./past-turns";
import { describeRound, FoughtFight } from "./round";
import { SidePanel } from "./side-panel";
import { describeRoll, SkillTestResult } from "./skill-test-result";
import { Spells } from "./spells";
import { StoryText } from "./story-text";

type Page = { hero: Hero; chapter: Chapter };

/**
 * One Chapter: the last Choice or fight and what followed, then the Event it led to and
 * what to do there. Another Chapter needs another key, to start afresh.
 */
export function Play({
	adventure: id,
	character,
	isClosed,
	wasOvertaken,
	wayOn,
	...latest
}: Page & {
	/** Id of the Adventure. */
	adventure: string;
	character: Character;
	/** The next Chapter was asked for: this one is only there to read. */
	isClosed: boolean;
	/** The story had moved on elsewhere, up to this Chapter. */
	wasOvertaken: boolean;
	/** What to do at the Ending. */
	wayOn: React.ReactNode;
}) {
	const { turn } = latest.chapter;
	// Once there is nothing more to do in it, a Chapter opens as a book to read again,
	// from its first page. At an Ending that has a way on, the page is as it was left.
	const [isFinishedBook] = useState(
		isClosed || latest.chapter.event.ending === "death",
	);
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
	const hasFailedHere = play.isError && play.variables.turn === turn;
	/** The Turn to play next, if an Item or a spell showed that another tab played. */
	const [overtakenBy, setOvertakenBy] = useState(
		wasOvertaken ? turn : undefined,
	);
	const isElsewhere =
		overtakenBy === turn ||
		(play.isError && !hasFailedHere && play.error.data?.code === "CONFLICT") ||
		(play.isSuccess && play.variables.turn < turn - 1);
	// A Turn confirmed on this page, unlike the one it opened on.
	const isFresh = play.variables?.turn === turn - 1 && !isElsewhere;

	// What the last Turn was: a Round, of a fight that goes on or has just ended, or a
	// Choice.
	const isFightOn = !!latest.chapter.event.fight?.rounds.length;
	const passed = latest.chapter.pastTurns.at(-1);
	const playedFight = isFightOn ? latest.chapter.event.fight : passed?.fight;
	const playedRound = playedFight?.rounds.at(-1);
	const playedRoll = isFightOn ? null : passed?.roll;
	const playedLoot = isFightOn ? [] : (passed?.loot ?? []);

	/** The page on which the Player confirmed a Turn whose dice are to be seen rolling. */
	const [before, setBefore] = useState<Page>();
	const isRolling =
		isFresh &&
		before?.chapter.turn === turn - 1 &&
		!!(playedRound || playedRoll);
	const isTestRolling = isRolling && !playedRound;
	const isRoundRolling = isRolling && !!playedRound;
	// The hit points and the way the fight goes would tell what the dice are about to.
	const {
		hero,
		chapter: { turn: shownTurn, pastTurns, event },
	} = isRoundRolling ? before : latest;
	const lastTurn = pastTurns.at(-1);
	const roll = lastTurn?.roll;
	const loot = lastTurn?.loot ?? [];
	const hasFought = !!lastTurn?.fight;
	const passage = pastTurns.length + 1;

	const isDead = event.ending === "death";
	/** Why the Items cannot be handled now, nor a spell cast apart from a Round, if so. */
	const lock = isDead
		? "death"
		: isClosed
			? "writing"
			: event.fight?.rounds.length || isRoundRolling
				? "fight"
				: undefined;

	const settle = () => setBefore(undefined);
	function confirm(move: { choice: string } | { round: RoundRequest }) {
		setBefore(prefersStillness() ? undefined : latest);
		play.mutate({ id, turn, ...move });
	}

	// A passage is a new page: read it from its top.
	const page = useRef<HTMLElement>(null);
	const lastSeen = useRef(passage);
	useEffect(() => {
		if (lastSeen.current === passage) return;
		lastSeen.current = passage;
		page.current?.scrollIntoView();
	}, [passage]);

	// The focus waits for the end of the roll, then goes where the story goes on: to
	// the consequence. On a short screen the result fills the page, so scroll just
	// enough to show what follows, and keep as much of the result as fits.
	const consequence = useRef<HTMLDivElement>(null);
	const consequenceHeading = useRef<HTMLHeadingElement>(null);
	const lastReached = useRef(passage);
	useEffect(() => {
		if (isTestRolling || lastReached.current === passage) return;
		lastReached.current = passage;
		consequenceHeading.current?.focus({ preventScroll: true });
		// The notice at the top says why the page changed: leave it there.
		if (isElsewhere) return;
		// The last Round comes first there, and nobody has seen yet how it ended.
		if (hasFought) return;
		consequence.current?.scrollIntoView({
			block: "nearest",
			behavior: prefersStillness() ? "instant" : "smooth",
		});
	}, [passage, isTestRolling, isElsewhere, hasFought]);

	const [inventory] = useState(createSheetHandle);
	const panels = (
		// The key closes them when the story moves on.
		<div key={`panels-${shownTurn}`} className="flex flex-wrap gap-3">
			{pastTurns.length > 0 && !isFinishedBook && (
				<SidePanel
					action="Relire le chapitre"
					icon={BookOpen}
					title={`Chapitre ${latest.chapter.number}`}
				>
					<div className="flex flex-col gap-10">
						<p className="font-heading text-3xl font-medium wrap-anywhere">
							{latest.chapter.title}
						</p>
						<PastTurns turns={pastTurns} />
					</div>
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
					lock={lock}
					onOvertaken={setOvertakenBy}
				/>
			</SidePanel>
			{hero.magic && (
				<SidePanel action="Vos sorts" icon={Sparkles} title="Vos sorts">
					<Spells
						adventure={id}
						turn={turn}
						hero={hero}
						magic={hero.magic}
						lock={lock}
						onOvertaken={setOvertakenBy}
					/>
				</SidePanel>
			)}
		</div>
	);

	return (
		<section ref={page} className="flex scroll-mt-6 flex-col gap-8">
			{/* Always there, or screen readers miss the change. The key has them read a
			    result that is word for word the last one. */}
			<div role="status" className="sr-only">
				{isFresh && !isRolling && (
					<Fragment key={turn}>
						{playedRoll && <p>{describeRoll(playedRoll)}</p>}
						{playedFight && (
							<p>{describeRound(playedFight, hero.maxHitPoints)}</p>
						)}
						{/* As the Turn left the hero: sorting the Items is no news to tell here. */}
						{playedLoot.length > 0 && (
							<p>
								{describeLoot(playedLoot, play.data?.hero ?? hero, !isDead)}
							</p>
						)}
					</Fragment>
				)}
			</div>
			{/* A fight says it by itself, where the Player is looking. */}
			{isElsewhere && !isFightOn && (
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
							isRolling={isTestRolling}
							onSettled={settle}
						/>
					)}
					{lastTurn?.fight && (
						<FoughtFight fight={lastTurn.fight} isLastRoundOnly />
					)}
					{lastTurn && !isTestRolling && (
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
								<FoundLoot
									loot={loot}
									hero={hero}
									canTake={!lock}
									inventory={inventory}
								/>
							)}
						</div>
					)}
				</>
			)}
			{!isTestRolling && (
				<>
					<h2 className="text-2xl font-medium wrap-anywhere">
						{event.ending ? "Dénouement" : `Passage ${passage}`}
					</h2>
					{event.ending ? (
						<>
							<EndingText text={event.text} outcome={event.ending} />
							{panels}
							{wayOn}
						</>
					) : (
						<>
							<StoryText text={event.text} />
							{panels}
							{event.fight ? (
								<Fight
									key={passage}
									fight={event.fight}
									hero={hero}
									turn={shownTurn}
									rolling={isRoundRolling ? playedRound : null}
									onSettled={settle}
									onPlay={(round) => confirm({ round })}
									isPending={play.isPending}
									alert={
										isElsewhere && isFightOn
											? "Le combat avait déjà avancé, peut-être dans un autre onglet. Voici où il en est."
											: hasFailedHere
												? explainFailedRound(play.error.data?.code)
												: undefined
									}
								/>
							) : (
								<ChoiceForm
									key={passage}
									choices={event.choices}
									onConfirm={(choice) => confirm({ choice })}
									isPending={play.isPending}
									error={
										hasFailedHere
											? explainFailure(play.error.data?.code)
											: undefined
									}
								/>
							)}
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

function explainFailedRound(code?: string) {
	switch (code) {
		case undefined:
			return "Le serveur n’a pas répondu, et ce Round a peut-être été joué. Vérifiez votre connexion, puis recommencez : il ne comptera qu’une fois.";
		// The potion was drunk or put down, or a spell cast, in another tab.
		case "CONFLICT":
			return "Votre situation avait déjà changé, peut-être dans un autre onglet. La voici à jour : décidez à nouveau.";
		default:
			return "Ce Round n’a pas pu être joué. Réessayez dans un instant.";
	}
}

function prefersStillness() {
	return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
