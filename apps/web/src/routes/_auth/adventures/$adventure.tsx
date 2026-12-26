import { Button } from "@gardiens/ui/components/button";
import { Skeleton } from "@gardiens/ui/components/skeleton";
import { cn } from "@gardiens/ui/lib/utils";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	notFound,
	useRouter,
} from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { PastChapters } from "@/components/play/past-chapters";
import { Play } from "@/components/play/play";
import { PanelNews } from "@/components/play/side-panel";
import { NewAdventure, NextChapter } from "@/components/play/way-on";
import {
	type Adventure,
	adventureQuery,
	explainRefusal,
	fetchAdventure,
} from "@/lib/adventures";
import { queryClient, trpc } from "@/utils/trpc";

export const Route = createFileRoute("/_auth/adventures/$adventure")({
	loader: async ({ params }) => {
		const adventure = await fetchAdventure(params.adventure);
		if (!adventure) throw notFound();
		return adventure;
	},
	// Always from the server: the story may have moved on in another tab.
	staleTime: 0,
	preloadStaleTime: 0,
	// And never from what the router kept: it would show the story as it was the
	// first time, until the server answers.
	gcTime: 0,
	head: ({ loaderData }) => ({
		meta: [
			{
				title: `${loaderData ? titleOf(loaderData) : "Page introuvable"} – Gardiens`,
			},
		],
	}),
	remountDeps: ({ params }) => params,
	component: AdventurePage,
});

/** That of the Chapter to play or to read again, or what became of the one to come. */
function titleOf({ status, chapter }: Adventure) {
	const next = `Le chapitre ${(chapter?.number ?? 0) + 1}`;
	if (status === "generating") return `${next} s’écrit`;
	if (status === "generation_failed" || !chapter)
		return `${next} n’a pas pu être écrit`;
	return chapter.title;
}

/**
 * The Adventure as the page shows it. Someone who waited for a next Chapter may be
 * reading the one that ended: that one stays until they open the new one.
 */
function useShownAdventure(latest: Adventure) {
	const [shown, setShown] = useState(latest);
	const [overtakenBy, setOvertakenBy] = useState<number>();
	const number = latest.chapter?.number;
	const isNext = !!shown.chapter && shown.chapter.number !== number;
	const isReady = isNext && shown.status === "generating";
	if (shown !== latest && !isReady) {
		setShown(latest);
		// Another tab asked for this Chapter: nobody waited for it here.
		if (isNext) setOvertakenBy(number);
	}
	return {
		adventure: isReady ? shown : latest,
		isReady,
		open: () => setShown(latest),
		wasOvertaken: overtakenBy === number,
	};
}

function AdventurePage() {
	const loaded = Route.useLoaderData();
	const {
		data: latest = loaded,
		isError,
		isPaused,
	} = useQuery(adventureQuery(loaded.id));
	const { adventure, isReady, open, wasOvertaken } = useShownAdventure(latest);
	const {
		id,
		lore,
		character,
		hero,
		chapter,
		pastChapters,
		status,
		canContinue,
	} = adventure;
	const number = chapter?.number;
	/** The Chapter shown has ended, and the page is about the next one. */
	const isClosed = status === "generating" || status === "generation_failed";
	const title = isReady
		? `Le chapitre ${latest.chapter?.number} est prêt`
		: titleOf(adventure);

	const news = isReady
		? `${title}. Fermez ce panneau pour le commencer.`
		: status === "generation_failed"
			? `${title}. Fermez ce panneau pour réessayer.`
			: undefined;

	// Only of a story that was over when the page opened: a death that happens on it is
	// for the dice to tell.
	const [isOver] = useState(status === "completed" && !canContinue);

	const heading = useHeadingFocus(status, number);

	// The title of the tab comes from the loader. Running the route again asks for
	// the session and puts the scroll back where it is now: so only when the title
	// changes, and once the focus has moved.
	const router = useRouter();
	const isOutdated = titleOf(latest) !== titleOf(loaded);
	useEffect(() => {
		if (!isOutdated) return;
		router.invalidate({ filter: ({ routeId }) => routeId === Route.id });
	}, [isOutdated, router]);

	const isWaiting = status === "generating" && !isReady;
	// At the top for who waits, and at the Ending for who reads until there.
	const openNext = isReady ? (
		<Button size="lg" onClick={open}>
			Commencer le chapitre {latest.chapter?.number}
		</Button>
	) : undefined;

	return (
		<PanelNews value={news}>
			<div className="flex flex-col gap-10">
				<div className="flex flex-col gap-4">
					<p className="font-heading font-medium">
						{lore.title}
						{chapter && !isClosed && `, chapitre ${number}`}
					</p>
					<h1
						ref={heading}
						tabIndex={-1}
						className="text-3xl font-medium wrap-anywhere outline-none"
					>
						{title}
					</h1>
					<p className="text-muted-foreground wrap-anywhere">
						Avec {character.name}
					</p>
					{isOver && (
						<p className="max-w-measure font-medium">
							Cette aventure est terminée : votre personnage est mort à la fin
							de ce chapitre. Vous pouvez tout relire.
						</p>
					)}
				</div>
				{/* One element for every state, or screen readers miss the change. */}
				<div role="status" className={isWaiting ? undefined : "sr-only"}>
					{isWaiting ? (
						<div className="text-story max-w-measure flex flex-col gap-4 font-serif">
							<p>
								{chapter
									? "La suite naît de votre dénouement, de votre personnage et de ce qu’il emporte."
									: "L’histoire naît de ce monde, de votre personnage et de son passé."}{" "}
								Il lui faut souvent une à deux minutes, et cinq au plus.
							</p>
							<p>
								Vous pouvez quitter cette page : votre aventure vous attendra
								parmi les autres.
								{chapter &&
									" Vous pouvez aussi relire plus bas ce que vous avez déjà vécu."}
							</p>
							{(isError || isPaused) && (
								<p>
									Le serveur ne répond plus, mais l’écriture continue peut-être.
									Cette page se mettra à jour dès qu’il répondra.
								</p>
							)}
						</div>
					) : (
						<p>{title}</p>
					)}
				</div>
				{status === "generating" && <Writing wayOn={openNext} />}
				{status === "generation_failed" && <Failure adventure={adventure} />}
				{pastChapters.length > 0 && (
					<PastChapters key={number} adventure={id} chapters={pastChapters} />
				)}
				{chapter && (
					<div
						className={
							isClosed
								? cn(
										"flex flex-col gap-10",
										// The reminder above has a line of its own.
										pastChapters.length === 0 && "border-t pt-10",
									)
								: undefined
						}
					>
						{isClosed && (
							<h2 className="text-2xl font-medium wrap-anywhere">
								Chapitre {number} : {chapter.title}
							</h2>
						)}
						<Play
							key={number}
							adventure={id}
							character={character}
							hero={hero}
							chapter={chapter}
							isClosed={isClosed}
							wasOvertaken={wasOvertaken}
							wayOn={
								isClosed ? (
									openNext
								) : canContinue ? (
									<NextChapter
										adventure={id}
										after={chapter.number}
										hero={hero}
									/>
								) : (
									<NewAdventure />
								)
							}
						/>
					</div>
				)}
			</div>
		</PanelNews>
	);
}

/**
 * Gives the ref of the heading, which gets the focus when the page changes under what
 * had it.
 */
function useHeadingFocus(status: Adventure["status"], number?: number) {
	const heading = useRef<HTMLHeadingElement>(null);
	const lastShown = useRef({ status, number });
	// Before this render changes the page.
	const focused = document.activeElement;
	useEffect(() => {
		const last = lastShown.current;
		if (last.status === status && last.number === number) return;
		lastShown.current = { status, number };
		const isNowhere = document.activeElement === document.body;
		if (last.number === undefined) {
			if (isNowhere) heading.current?.focus();
			return;
		}
		// Another Chapter is another page: read it from its top. While the same one stays,
		// someone may be reading it: move them only if their link or button has gone.
		const isLost = isNowhere && !focused?.isConnected;
		if (last.number !== number || isLost) heading.current?.focus();
	}, [status, number]);
	return heading;
}

/** Lines that appear on the page to come, then the way to it if it has to be opened. */
function Writing({ wayOn }: { wayOn?: React.ReactNode }) {
	return (
		<div className="flex flex-col items-start gap-10">
			{wayOn ?? (
				<div aria-hidden className="max-w-measure flex w-full flex-col gap-3">
					{["w-full", "w-11/12", "w-full", "w-4/5", "w-2/5"].map(
						(width, line) => (
							<Skeleton
								key={line}
								className={`bg-border h-4 motion-reduce:animate-none ${width}`}
								style={{ animationDelay: `${line * 200}ms` }}
							/>
						),
					)}
				</div>
			)}
			<BackHome />
		</div>
	);
}

function Failure({ adventure: { id, chapter } }: { adventure: Adventure }) {
	const { queryKey } = adventureQuery(id);
	const retry = useMutation(
		trpc.adventure.retry.mutationOptions({
			// Shows the wait, even if this attempt is about to fail as well.
			onSuccess: async () => {
				await queryClient.cancelQueries({ queryKey });
				queryClient.setQueryData(
					queryKey,
					(shown) => shown && { ...shown, status: "generating" as const },
				);
			},
			// The writing may have started all the same, here or in another tab.
			// Not awaited, or the error would only show after the last try.
			onError: () => {
				queryClient.invalidateQueries({ queryKey });
			},
		}),
	);

	return (
		<div className="flex flex-col items-start gap-6">
			<p className="text-story max-w-measure font-serif">
				Le conteur n’a pas répondu, ou son histoire n’était pas jouable.{" "}
				{chapter
					? "Vous n’avez rien perdu : votre personnage, ses affaires et votre histoire sont comme vous les avez laissés. Vous pouvez demander à nouveau ce chapitre."
					: "Votre aventure et votre personnage sont bien enregistrés : vous pouvez demander un nouveau chapitre."}
			</p>
			{retry.isError && (
				<p role="alert" className="text-destructive max-w-measure">
					{retry.error.data
						? explainRefusal(
								retry.error.data.code,
								"L’écriture n’a pas pu reprendre.",
							)
						: "Le serveur n’a pas répondu. Vérifiez votre connexion, puis réessayez."}
				</p>
			)}
			<div className="flex flex-wrap items-center gap-x-6 gap-y-3">
				<Button
					size="lg"
					onClick={() => retry.mutate({ id })}
					disabled={retry.isPending}
					focusableWhenDisabled
				>
					{retry.isPending ? "L’écriture reprend…" : "Réessayer"}
				</Button>
				<BackHome />
			</div>
		</div>
	);
}

function BackHome() {
	return (
		<Link
			to="/"
			className="text-primary focus-visible:ring-ring py-1 underline underline-offset-4 outline-none focus-visible:ring-2"
		>
			Revenir à vos aventures
		</Link>
	);
}
