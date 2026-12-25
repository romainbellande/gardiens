import { SKILLS } from "@gardiens/api/srd";
import { Button } from "@gardiens/ui/components/button";
import { Skeleton } from "@gardiens/ui/components/skeleton";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	Link,
	notFound,
	useRouter,
} from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import {
	type Adventure,
	adventureQuery,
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
	head: ({ loaderData }) => ({
		meta: [
			{
				title: `${loaderData ? titleOf(loaderData) : "Page introuvable"} – Gardiens`,
			},
		],
	}),
	component: AdventurePage,
});

function titleOf({ status, chapter }: Adventure) {
	if (chapter) return chapter.title;
	return status === "generating"
		? "Votre chapitre s’écrit"
		: "Votre chapitre n’a pas pu être écrit";
}

function AdventurePage() {
	const loaded = Route.useLoaderData();
	const {
		data: adventure = loaded,
		isError,
		isPaused,
	} = useQuery(adventureQuery(loaded.id));
	const { lore, character, chapter, status } = adventure;
	const title = titleOf(adventure);

	// The title of the tab comes from the loader.
	const router = useRouter();
	const isOutdated = status !== loaded.status;
	useEffect(() => {
		if (!isOutdated) return;
		router.invalidate({ filter: ({ routeId }) => routeId === Route.id });
	}, [isOutdated, router]);

	// A new status removes the link or the button that may have had the focus.
	const heading = useRef<HTMLHeadingElement>(null);
	const lastStatus = useRef(status);
	useEffect(() => {
		if (lastStatus.current === status) return;
		lastStatus.current = status;
		if (document.activeElement === document.body) heading.current?.focus();
	}, [status]);

	return (
		<div className="flex flex-col gap-10">
			<div className="flex flex-col gap-4">
				<p className="font-heading font-medium">{lore.title}</p>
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
			</div>
			{/* One element for every state, or screen readers miss the change. */}
			<div
				role="status"
				className={status === "generating" ? undefined : "sr-only"}
			>
				{status === "generating" ? (
					<div className="text-story max-w-measure flex flex-col gap-4 font-serif">
						<p>
							L’histoire naît de ce monde, de votre personnage et de son passé.
							Il lui faut souvent une à deux minutes, et cinq au plus.
						</p>
						<p>
							Vous pouvez quitter cette page : votre aventure vous attendra
							parmi les autres.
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
			{status === "generating" && <Writing />}
			{status === "generation_failed" && <Failure adventure={adventure} />}
			{chapter && <CurrentEvent event={chapter.event} />}
		</div>
	);
}

/** Lines that appear on the page to come. */
function Writing() {
	return (
		<div className="flex flex-col items-start gap-10">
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
			<BackHome />
		</div>
	);
}

function Failure({ adventure: { id, character } }: { adventure: Adventure }) {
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
			<p className="text-story max-w-measure font-serif wrap-anywhere">
				Le conteur n’a pas répondu, ou son histoire n’était pas jouable. Votre
				aventure et {character.name} sont bien enregistrés : vous pouvez
				demander un nouveau chapitre.
			</p>
			{retry.isError && (
				<p role="alert" className="text-destructive max-w-measure">
					{retry.error.data
						? "L’écriture n’a pas pu reprendre. Réessayez dans un instant."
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

type Event = NonNullable<Adventure["chapter"]>["event"];

function CurrentEvent({ event: { text, choices } }: { event: Event }) {
	return (
		<>
			<div className="text-story max-w-measure flex flex-col gap-5 font-serif wrap-anywhere">
				{text.split(/\n{2,}/).map((paragraph, index) => (
					<p key={index} className="whitespace-pre-line">
						{paragraph}
					</p>
				))}
			</div>
			<section className="flex flex-col gap-5">
				<h2 className="text-2xl font-medium">Vos choix</h2>
				<ul className="flex flex-col gap-3">
					{choices.map(({ id, text, skill }) => (
						<li key={id} className="flex flex-col gap-1 border p-4">
							<p className="font-serif text-lg/relaxed wrap-anywhere">{text}</p>
							{skill && (
								<p className="text-muted-foreground">
									Risqué. Compétence mise à l’épreuve :{" "}
									<span className="text-foreground font-medium">
										{SKILLS[skill].label}
									</span>
								</p>
							)}
						</li>
					))}
				</ul>
				<p className="text-muted-foreground max-w-measure text-base/relaxed">
					Il n’est pas encore possible de choisir. Votre aventure est
					enregistrée : vous la reprendrez ici.
				</p>
			</section>
		</>
	);
}
