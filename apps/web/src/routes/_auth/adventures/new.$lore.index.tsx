import { buttonVariants } from "@gardiens/ui/components/button";
import { cn } from "@gardiens/ui/lib/utils";
import {
	createFileRoute,
	Link,
	notFound,
	redirect,
} from "@tanstack/react-router";

import { describeCharacter, fetchCharacters } from "@/lib/characters";
import { fetchLores } from "@/lib/lores";

export const Route = createFileRoute("/_auth/adventures/new/$lore/")({
	loader: async ({ params }) => {
		const lore = (await fetchLores()).find(({ slug }) => slug === params.lore);
		if (!lore) throw notFound();
		const characters = await fetchCharacters(lore.slug);
		if (characters.length === 0) {
			throw redirect({
				to: "/adventures/new/$lore/character/$step",
				params: { ...params, step: "race" },
				replace: true,
			});
		}
		return { lore, characters };
	},
	// Without a flash of the list as it was before the last creation.
	staleTime: 0,
	preloadStaleTime: 0,
	gcTime: 0,
	head: () => ({ meta: [{ title: "Choisir un personnage – Gardiens" }] }),
	component: CharacterChoicePage,
});

function CharacterChoicePage() {
	const { lore, characters } = Route.useLoaderData();

	return (
		<div className="flex flex-col gap-10">
			<div className="flex flex-col gap-4">
				<div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
					<p className="font-heading font-medium">{lore.title}</p>
					<Link
						to="/adventures/new"
						className="text-primary focus-visible:ring-ring py-1 underline underline-offset-4 outline-none focus-visible:ring-2"
					>
						Changer de monde
					</Link>
				</div>
				<h1 className="text-3xl font-medium">Choisissez votre personnage</h1>
				<p className="text-story max-w-measure font-serif">
					Reprenez l’un des vôtres, ou donnez vie à quelqu’un d’autre.
				</p>
			</div>
			<ul className="flex flex-col gap-4">
				{characters.map((character) => (
					<li
						key={character.id}
						className="bg-card flex flex-col items-start gap-4 border p-5 sm:flex-row sm:items-center sm:justify-between"
					>
						<div className="flex flex-col gap-1">
							<h2 className="text-xl font-medium wrap-anywhere">
								{character.name}
							</h2>
							<p className="text-muted-foreground">
								{describeCharacter(character)}
							</p>
						</div>
						<Link
							to="/adventures/new/$lore/with/$character"
							params={{ lore: lore.slug, character: character.id }}
							className={buttonVariants()}
							aria-label={`Choisir ce personnage : ${character.name}`}
						>
							Choisir
						</Link>
					</li>
				))}
			</ul>
			<Link
				to="/adventures/new/$lore/character/$step"
				params={{ lore: lore.slug, step: "race" }}
				className={cn(buttonVariants({ variant: "outline" }), "self-start")}
			>
				Créer un autre personnage
			</Link>
		</div>
	);
}
