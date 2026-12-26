import { buttonVariants } from "@gardiens/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@gardiens/ui/components/empty";
import { cn } from "@gardiens/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { adventuresQuery, fetchAdventures } from "@/lib/adventures";
import { describeCharacter } from "@/lib/characters";
import { formatDate } from "@/lib/format";

export const Route = createFileRoute("/_auth/")({
	loader: fetchAdventures,
	// Without a flash of the list as it was before the last Adventure.
	staleTime: 0,
	preloadStaleTime: 0,
	gcTime: 0,
	head: () => ({ meta: [{ title: "Vos aventures – Gardiens" }] }),
	component: HomePage,
});

type ListedAdventure = Awaited<ReturnType<typeof fetchAdventures>>[number];

/** Where the story stands, and what the Player can do about it. */
function describeStatus({
	status,
	chapterNumber,
	canContinue,
}: ListedAdventure) {
	const next = `Le chapitre ${(chapterNumber ?? 0) + 1}`;
	switch (status) {
		case "generating":
			return { label: `${next} s’écrit…`, action: "Ouvrir" };
		case "generation_failed":
			return { label: `${next} n’a pas pu être écrit`, action: "Ouvrir" };
		case "in_progress":
			return { label: "En cours", action: "Reprendre" };
		case "completed":
			return canContinue
				? {
						label: "Chapitre terminé, l’histoire peut continuer",
						action: "Continuer",
					}
				: {
						label: "Aventure terminée : votre personnage est mort",
						action: "Relire",
					};
	}
}

function HomePage() {
	const loaded = Route.useLoaderData();
	const { data: adventures = loaded } = useQuery(adventuresQuery());

	if (adventures.length === 0) return <NoAdventure />;
	return (
		<div className="flex flex-col gap-8">
			<div className="flex flex-wrap items-center justify-between gap-4">
				<h1 className="text-3xl font-medium">Vos aventures</h1>
				<Link to="/adventures/new" className={buttonVariants()}>
					Commencer une aventure
				</Link>
			</div>
			<ul className="flex flex-col gap-4">
				{adventures.map((adventure) => (
					<AdventureCard key={adventure.id} adventure={adventure} />
				))}
			</ul>
		</div>
	);
}

function AdventureCard({ adventure }: { adventure: ListedAdventure }) {
	const { id, status, lore, title, chapterNumber, character, createdAt } =
		adventure;
	const { label, action } = describeStatus(adventure);
	const isOver = status === "completed" && !adventure.canContinue;

	return (
		<li className="bg-card flex flex-col items-start gap-4 border p-5 sm:flex-row sm:items-center sm:justify-between">
			<div className="flex min-w-0 flex-col gap-1">
				<h2 className="text-xl font-medium wrap-anywhere">
					{title ?? lore.title}
				</h2>
				{title && (
					<p className="font-heading wrap-anywhere">
						{lore.title}, chapitre {chapterNumber}
					</p>
				)}
				<p className="wrap-anywhere">
					{character.name}{" "}
					<span className="text-muted-foreground">
						({describeCharacter(character)})
					</span>
				</p>
				{/* Read again, whole, when the Chapter is ready. */}
				<p
					role="status"
					className={cn(
						"font-medium",
						status === "generation_failed" && "text-destructive",
						isOver && "text-muted-foreground",
					)}
				>
					<span className="sr-only">
						{title ?? lore.title}, {character.name} :{" "}
					</span>
					{label}
				</p>
				<p className="text-muted-foreground text-sm">
					Commencée le {formatDate(createdAt)}
				</p>
			</div>
			<Link
				to="/adventures/$adventure"
				params={{ adventure: id }}
				className={cn(
					buttonVariants({
						variant:
							status === "in_progress" || adventure.canContinue
								? "default"
								: "outline",
					}),
				)}
				aria-label={`${action} : ${title ?? lore.title}, avec ${character.name}`}
			>
				{action}
			</Link>
		</li>
	);
}

function NoAdventure() {
	return (
		<div className="flex flex-col gap-8">
			<h1 className="text-3xl font-medium">Vos aventures</h1>
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>
						<h2>Aucune aventure pour l’instant</h2>
					</EmptyTitle>
					<EmptyDescription>
						La première page reste à écrire. Vos aventures apparaîtront ici dès
						que vous en aurez commencé une.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Link to="/adventures/new" className={buttonVariants()}>
						Commencer une aventure
					</Link>
				</EmptyContent>
			</Empty>
		</div>
	);
}
