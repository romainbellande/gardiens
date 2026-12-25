import type { Character } from "@gardiens/api/character";
import { newCreationKey } from "@gardiens/api/creation-key";
import { Button } from "@gardiens/ui/components/button";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useState } from "react";

import { CharacterSheet } from "@/components/character-sheet";
import { describeCharacter, fetchCharacter } from "@/lib/characters";
import { fetchLores } from "@/lib/lores";
import { trpc } from "@/utils/trpc";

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
			<Start character={character} />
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

function Start({ character }: { character: Character }) {
	const navigate = Route.useNavigate();
	// The same for every click, so that they all start the same Adventure.
	const [key] = useState(newCreationKey);
	const start = useMutation(
		trpc.adventure.create.mutationOptions({
			onSuccess: ({ id }) =>
				navigate({ to: "/adventures/$adventure", params: { adventure: id } }),
		}),
	);

	return (
		<section className="bg-card flex flex-col items-start gap-5 border p-5 sm:p-8">
			<h2 className="text-2xl font-medium">L’aventure peut commencer</h2>
			<p className="text-story max-w-measure font-serif">
				Le premier chapitre sera écrit pour ce personnage, à partir de son
				peuple, de sa classe et de son passé. Il lui faut une à deux minutes.
			</p>
			{start.isError && (
				<p role="alert" className="text-destructive max-w-measure">
					{start.error.data
						? "Votre aventure n’a pas pu commencer. Réessayez dans un instant."
						: "Le serveur n’a pas répondu, et votre aventure a peut-être déjà commencé. Vérifiez votre connexion, puis réessayez : elle ne commencera pas deux fois."}
				</p>
			)}
			<Button
				size="lg"
				onClick={() => start.mutate({ key, character: character.id })}
				// Still disabled once started, until the next page shows.
				disabled={start.isPending || start.isSuccess}
				focusableWhenDisabled
			>
				{start.isPending || start.isSuccess
					? "Préparation…"
					: "Commencer l’aventure"}
			</Button>
		</section>
	);
}
