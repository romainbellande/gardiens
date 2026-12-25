import { Button, buttonVariants } from "@gardiens/ui/components/button";
import { cn } from "@gardiens/ui/lib/utils";
import {
	createFileRoute,
	Link,
	notFound,
	redirect,
	useRouter,
} from "@tanstack/react-router";
import { useState } from "react";
import z from "zod";

import { IdentityForm } from "@/components/creation/identity-form";
import { PickForm, StoryForm } from "@/components/creation/pick-form";
import { Review } from "@/components/creation/review";
import { SkillsForm } from "@/components/creation/skills-form";
import { clearDraft, readDraft, updateDraft } from "@/lib/character-draft";
import {
	isDone,
	keepStart,
	listSteps,
	neighbourOf,
	returnToStart,
	SECTIONS,
	type Section,
	type Step,
} from "@/lib/character-steps";
import { fetchStoryQuestions } from "@/lib/characters";
import { fetchLores } from "@/lib/lores";

/** The story has one title and one text per scene, from the server. */
type PlainSection = Exclude<Section, "story">;

const TITLES: Record<PlainSection, string> = {
	race: "Choisissez votre peuple",
	class: "Choisissez votre classe",
	background: "Choisissez votre historique",
	skills: "Choisissez vos compétences",
	identity: "Qui êtes-vous ?",
	sheet: "Votre fiche",
};

const INTRODUCTIONS: Record<PlainSection, string> = {
	race: "Vous êtes de ce monde. Voici ceux qui l’habitent.",
	class:
		"Votre classe dit comment vous affrontez le danger : par la force, la ruse ou la magie.",
	background:
		"L’historique est la vie que vous meniez avant cette histoire. Vous en gardez des talents.",
	skills:
		"Quand vous tenterez quelque chose de risqué, vous réussirez plus souvent si vous avez la bonne compétence.",
	identity:
		"Un nom, et la vie qui a précédé la première page. L’histoire s’appuiera sur ce que vous écrivez ici.",
	sheet:
		"Voici ce que valent vos choix quand il faudra lancer le dé. Vous pouvez encore les modifier.",
};

export const Route = createFileRoute(
	"/_auth/adventures/new/$lore/character/$step",
)({
	validateSearch: z.object({
		/** The step the Player came to from the sheet, to change one thing. */
		revise: z.string().optional().catch(undefined),
	}),
	loaderDeps: ({ search: { revise } }) => ({ revise }),
	loader: async ({ params, context, deps }) => {
		const [lores, questions] = await Promise.all([
			fetchLores(),
			fetchStoryQuestions(),
		]);
		const lore = lores.find(({ slug }) => slug === params.lore);
		const steps = listSteps(questions);
		const step = steps.find(({ name }) => name === params.step);
		if (!lore || !step) throw notFound();

		// A step makes no sense before the ones it follows, as after a bookmark.
		const draft = readDraft(context.player.id, lore);
		const missing = steps
			.slice(0, steps.indexOf(step))
			.find((earlier) => !isDone(earlier, draft));
		if (missing) {
			throw redirect({
				to: "/adventures/new/$lore/character/$step",
				params: { lore: lore.slug, step: missing.name },
				search: deps,
				state: keepStart,
				replace: true,
			});
		}
		// Going back in the browser can lead here with nothing left to change. A new
		// class or background may leave only the skills to pick again.
		const isRevising = steps.every(
			(other) =>
				other === step ||
				other.section === "skills" ||
				other.section === "sheet" ||
				isDone(other, draft),
		);
		const revised = isRevising
			? steps.find(({ name }) => name === deps.revise)
			: undefined;
		return { lore, steps, step, draft, revised };
	},
	// The draft changes without the address changing.
	staleTime: 0,
	preloadStaleTime: 0,
	gcTime: 0,
	head: ({ loaderData }) => ({
		meta: [
			{
				title: `${loaderData ? titleOf(loaderData.step) : "Page introuvable"} – Gardiens`,
			},
		],
	}),
	component: CharacterPage,
});

function titleOf({ section, question }: Step) {
	return section === "story" ? question?.title : TITLES[section];
}

function CharacterPage() {
	const { lore, step } = Route.useLoaderData();
	const { section, question } = step;

	return (
		<div className="flex flex-col gap-8">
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
				<Progress />
				<h1 id="question" className="text-3xl font-medium">
					{titleOf(step)}
				</h1>
				{section === "story" && (
					<p className="text-muted-foreground max-w-measure text-base/relaxed">
						Une scène de votre passé. Ce que vous décidez façonne vos
						caractéristiques.
					</p>
				)}
				<p className="text-story max-w-measure font-serif">
					{section === "story" ? question?.scene : INTRODUCTIONS[section]}
				</p>
			</div>
			<StepBody key={step.name} />
		</div>
	);
}

function Progress() {
	const { steps, step } = Route.useLoaderData();
	const scenes = steps.filter(({ section }) => section === "story");

	return (
		<div className="flex flex-col gap-2">
			<p className="text-muted-foreground">
				Étape {SECTIONS.indexOf(step.section) + 1} sur {SECTIONS.length}
				{step.section === "story" &&
					`, scène ${scenes.indexOf(step) + 1} sur ${scenes.length}`}
			</p>
			<div aria-hidden className="bg-border h-1">
				<div
					className="bg-primary h-full"
					style={{
						width: `${((steps.indexOf(step) + 1) / steps.length) * 100}%`,
					}}
				/>
			</div>
		</div>
	);
}

function StepBody() {
	const { lore, steps, step, revised, ...loaded } = Route.useLoaderData();
	const { player } = Route.useRouteContext();
	const navigate = Route.useNavigate();
	const { history } = useRouter();
	// Where the buttons lead depends on what the Player picks on this very step.
	const [draft, setDraft] = useState(loaded.draft);

	const { race, class: characterClass, background, skills } = draft;
	const next = neighbourOf(step, steps, 1, draft, revised);
	const previous = neighbourOf(step, steps, -1, draft, revised);

	const wayBack = previous && (
		<Link
			from={Route.fullPath}
			to="."
			params={{ lore: lore.slug, step: previous.name }}
			search
			state={keepStart}
			className={cn(buttonVariants({ variant: "outline" }))}
		>
			Revenir
		</Link>
	);

	const form = {
		lore,
		wayBack,
		draft,
		save: (changes: Parameters<typeof updateDraft>[2]) =>
			setDraft(updateDraft(player.id, lore, changes)),
		onDone: () => {
			if (next)
				navigate({
					params: { lore: lore.slug, step: next.name },
					search: true,
					state: keepStart,
				});
		},
		actions: (
			<div className="flex flex-wrap gap-3">
				<Button type="submit">
					{next?.section === "sheet" ? "Voir votre fiche" : "Continuer"}
				</Button>
				{wayBack}
			</div>
		),
	};

	switch (step.section) {
		case "race":
		case "class":
		case "background":
			return <PickForm section={step.section} {...form} />;
		case "story":
			return step.question && <StoryForm question={step.question} {...form} />;
	}
	// The loader sends the Player back when one of them is missing.
	if (!race || !characterClass || !background) return null;
	const picks = { class: characterClass, background };
	switch (step.section) {
		case "skills":
			return <SkillsForm picks={picks} {...form} />;
		case "identity":
			return <IdentityForm {...form} />;
		case "sheet":
			return (
				<Review
					character={{
						...picks,
						key: draft.key,
						lore: lore.slug,
						race,
						answers: draft.answers ?? {},
						classSkills: skills?.picked ?? [],
						name: draft.name,
						backstory: draft.backstory,
					}}
					firstQuestion={
						steps.find(({ section }) => section === "story")?.name ?? ""
					}
					onCreated={async (character) => {
						await returnToStart(history);
						await navigate({
							to: "/adventures/new/$lore/with/$character",
							params: { lore: lore.slug, character },
							replace: true,
						});
						clearDraft(player.id, lore);
					}}
				/>
			);
	}
}
