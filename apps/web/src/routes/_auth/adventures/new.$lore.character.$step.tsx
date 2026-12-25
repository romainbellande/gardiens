import { BACKGROUNDS, CLASSES } from "@gardiens/api/srd";
import { Button, buttonVariants } from "@gardiens/ui/components/button";
import { cn } from "@gardiens/ui/lib/utils";
import {
	createFileRoute,
	Link,
	notFound,
	redirect,
} from "@tanstack/react-router";
import { useState } from "react";

import { type Option, OptionList } from "@/components/option-list";
import { SheetPreview } from "@/components/sheet-preview";
import {
	type CharacterDraft,
	readDraft,
	updateDraft,
} from "@/lib/character-draft";
import { fetchLores } from "@/lib/lores";

const STEPS = ["race", "class", "background", "sheet"] as const;
type Step = (typeof STEPS)[number];
/** The steps where the Player picks one option. */
type PickStep = Exclude<Step, "sheet">;

const TITLES: Record<Step, string> = {
	race: "Choisissez votre peuple",
	class: "Choisissez votre classe",
	background: "Choisissez votre historique",
	sheet: "Votre fiche",
};

const INTRODUCTIONS: Record<Step, string> = {
	race: "Vous êtes de ce monde. Voici ceux qui l’habitent.",
	class:
		"Votre classe dit comment vous affrontez le danger : par la force, la ruse ou la magie.",
	background:
		"L’historique est la vie que vous meniez avant cette histoire. Vous en gardez des talents.",
	sheet:
		"Voici ce que valent vos choix quand il faudra lancer le dé. Vous pouvez encore les modifier.",
};

const MISSING: Record<PickStep, string> = {
	race: "Choisissez un peuple pour continuer.",
	class: "Choisissez une classe pour continuer.",
	background: "Choisissez un historique pour continuer.",
};

export const Route = createFileRoute(
	"/_auth/adventures/new/$lore/character/$step",
)({
	loader: async ({ params, context }) => {
		const lores = await fetchLores();
		const lore = lores.find(({ slug }) => slug === params.lore);
		const step = STEPS.find((name) => name === params.step);
		if (!lore || !step) throw notFound();

		// A step makes no sense before the ones it follows, as after a bookmark.
		const draft = readDraft(context.player.id, lore);
		const missing = STEPS.slice(0, STEPS.indexOf(step)).find(
			(name) => name !== "sheet" && !draft[name],
		);
		if (missing) {
			throw redirect({
				to: "/adventures/new/$lore/character/$step",
				params: { lore: lore.slug, step: missing },
				replace: true,
			});
		}
		return { lore, step, draft };
	},
	// The draft changes without the address changing.
	staleTime: 0,
	preloadStaleTime: 0,
	gcTime: 0,
	head: ({ loaderData }) => ({
		meta: [
			{
				title: `${loaderData ? TITLES[loaderData.step] : "Page introuvable"} – Gardiens`,
			},
		],
	}),
	component: CharacterPage,
});

function CharacterPage() {
	const { lore, step, draft } = Route.useLoaderData();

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
				<Progress step={step} />
				<h1 id="question" className="text-3xl font-medium">
					{TITLES[step]}
				</h1>
				<p className="text-story max-w-measure font-serif">
					{INTRODUCTIONS[step]}
				</p>
			</div>
			{step === "sheet" ? (
				<SheetStep draft={draft} />
			) : (
				<PickForm key={step} step={step} />
			)}
		</div>
	);
}

function Progress({ step }: { step: Step }) {
	const position = STEPS.indexOf(step) + 1;

	return (
		<div className="flex flex-col gap-2">
			<p className="text-muted-foreground">
				Étape {position} sur {STEPS.length}
			</p>
			<div aria-hidden className="bg-border h-1">
				<div
					className="bg-primary h-full"
					style={{ width: `${(position / STEPS.length) * 100}%` }}
				/>
			</div>
		</div>
	);
}

function PickForm({ step }: { step: PickStep }) {
	const { lore, draft } = Route.useLoaderData();
	const { player } = Route.useRouteContext();
	const navigate = Route.useNavigate();
	const [value, setValue] = useState(draft[step]);
	const [error, setError] = useState<string>();

	const options: Option<string>[] = {
		race: () =>
			lore.races.map(({ name, description }) => ({
				value: name,
				label: name,
				description,
			})),
		class: () => toOptions(CLASSES),
		background: () => toOptions(BACKGROUNDS),
	}[step]();
	const position = STEPS.indexOf(step);
	const previous = STEPS[position - 1];
	const next = STEPS[position + 1] ?? "sheet";

	return (
		<form
			noValidate
			className="flex flex-col gap-8"
			onSubmit={(event) => {
				event.preventDefault();
				if (value) {
					navigate({ params: { lore: lore.slug, step: next } });
					return;
				}
				setError(MISSING[step]);
				event.currentTarget
					.querySelector<HTMLInputElement>("input[type=radio]")
					?.focus();
			}}
		>
			<OptionList
				name={step}
				labelledBy="question"
				options={options}
				value={value}
				error={error}
				onChange={(picked) => {
					setValue(picked);
					setError(undefined);
					updateDraft(player.id, lore, { [step]: picked });
				}}
			/>
			<div className="flex flex-wrap gap-3">
				<Button type="submit">
					{next === "sheet" ? "Voir votre fiche" : "Continuer"}
				</Button>
				{previous && (
					<Link
						from={Route.fullPath}
						to="."
						params={{ lore: lore.slug, step: previous }}
						className={cn(buttonVariants({ variant: "outline" }))}
					>
						Revenir
					</Link>
				)}
			</div>
		</form>
	);
}

function toOptions(
	table: Record<string, { label: string; description: string }>,
): Option<string>[] {
	return Object.entries(table).map(([value, texts]) => ({ value, ...texts }));
}

function SheetStep({ draft }: { draft: CharacterDraft }) {
	const { lore } = Route.useLoaderData();
	const { race, class: characterClass, background } = draft;
	// The loader sends the Player back when one of them is missing.
	if (!race || !characterClass || !background) return null;

	const picks = [
		{ step: "race", label: "Peuple", value: race },
		{ step: "class", label: "Classe", value: CLASSES[characterClass].label },
		{
			step: "background",
			label: "Historique",
			value: BACKGROUNDS[background].label,
		},
	];

	return (
		<>
			<dl className="flex flex-col divide-y border-y">
				{picks.map(({ step, label, value }) => (
					<div key={step} className="flex items-baseline gap-4 py-3">
						<dt className="text-muted-foreground w-20 shrink-0">{label}</dt>
						<dd className="flex flex-1 items-baseline justify-between gap-4">
							<span className="font-medium">{value}</span>
							<Link
								from={Route.fullPath}
								to="."
								params={{ lore: lore.slug, step }}
								aria-label={`Modifier : ${label}`}
								className="text-primary focus-visible:ring-ring py-1 underline underline-offset-4 outline-none focus-visible:ring-2"
							>
								Modifier
							</Link>
						</dd>
					</div>
				))}
			</dl>
			<SheetPreview
				picks={{ lore: lore.slug, race, class: characterClass, background }}
			/>
		</>
	);
}
