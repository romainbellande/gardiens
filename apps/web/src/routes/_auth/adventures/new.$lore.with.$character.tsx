import { buttonVariants } from "@gardiens/ui/components/button";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";

import { CharacterSheet } from "@/components/character-sheet";
import { describeCharacter, fetchCharacter } from "@/lib/characters";
import { fetchLores } from "@/lib/lores";

/** The Lore and the Character are chosen: this is where an Adventure starts. */
export const Route = createFileRoute(
	"/_auth/adventures/new/$lore/with/$character",
)({
	loader: async ({ params }) => {
		const [lores, character] = await Promise.all([
			fetchLores(),
			fetchCharacter(params.character),
		]);
		const lore = lores.find(({ slug }) => slug === params.lore);
		if (!lore || character?.lore !== lore.slug) throw notFound();
		return { lore, character };
	},
	head: ({ loaderData }) => ({
		meta: [
			{
				title: `${loaderData?.character.name ?? "Page introuvable"} – Gardiens`,
			},
		],
	}),
	component: ChosenCharacterPage,
});

function ChosenCharacterPage() {
	const { lore, character } = Route.useLoaderData();

	return (
		<div className="flex flex-col gap-10">
			<div className="flex flex-col gap-4">
				<div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
					<p className="font-heading font-medium">{lore.title}</p>
					<Link
						to="/adventures/new/$lore"
						params={{ lore: lore.slug }}
						className="text-primary focus-visible:ring-ring py-1 underline underline-offset-4 outline-none focus-visible:ring-2"
					>
						Changer de personnage
					</Link>
				</div>
				<h1 className="text-3xl font-medium wrap-anywhere">{character.name}</h1>
				<p className="text-muted-foreground">{describeCharacter(character)}</p>
			</div>
			<section className="bg-card flex flex-col items-start gap-5 border p-5 sm:p-8">
				<h2 className="text-2xl font-medium">Votre personnage est prêt</h2>
				<p className="text-story max-w-measure font-serif">
					Son histoire ne peut pas encore commencer : les aventures ne sont pas
					ouvertes. Vous le retrouverez dans ce monde dès qu’elles le seront.
				</p>
				<Link to="/" className={buttonVariants()}>
					Revenir à vos aventures
				</Link>
			</section>
			<section className="flex flex-col gap-3">
				<h2 className="text-2xl font-medium">Son passé</h2>
				<p className="text-story max-w-measure font-serif wrap-anywhere whitespace-pre-line">
					{character.backstory}
				</p>
			</section>
			<CharacterSheet sheet={character.sheet} />
		</div>
	);
}
