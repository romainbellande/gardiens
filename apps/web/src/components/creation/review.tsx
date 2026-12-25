import type { AppRouter } from "@gardiens/api/routers/index";
import { BACKGROUNDS, CLASSES, SKILLS } from "@gardiens/api/srd";
import { Button } from "@gardiens/ui/components/button";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { inferRouterInputs } from "@trpc/server";
import { useRef } from "react";

import { CharacterSheet, sortSkills } from "@/components/character-sheet";
import { RULES_QUERY, RulesAnswer } from "@/components/rules-answer";
import { formatList } from "@/lib/format";
import { trpc } from "@/utils/trpc";

type NewCharacter = inferRouterInputs<AppRouter>["character"]["create"];

/** Everything the Player chose, the sheet it gives, and the last word. */
export function Review({
	character,
	firstQuestion,
	onCreated,
}: {
	character: NewCharacter;
	/** Key of the first scene, where changing the answers starts. */
	firstQuestion: string;
	onCreated: (id: string) => void;
}) {
	const { key, name, backstory, ...picks } = character;
	const preview = useQuery({
		...trpc.character.previewSheet.queryOptions(picks),
		...RULES_QUERY,
	});
	// The button is disabled too late for two clicks in a row, which would create
	// two Characters.
	const isRequested = useRef(false);
	const creation = useMutation(
		trpc.character.create.mutationOptions({
			onSuccess: ({ id }) => onCreated(id),
			onError: () => {
				isRequested.current = false;
			},
		}),
	);

	const choices = [
		{ step: "race", label: "Peuple", value: picks.race },
		{ step: "class", label: "Classe", value: CLASSES[picks.class].label },
		{
			step: "background",
			label: "Historique",
			value: BACKGROUNDS[picks.background].label,
		},
		{
			step: firstQuestion,
			label: "Vos décisions",
			value: "Elles ont formé vos caractéristiques.",
		},
		{
			step: "skills",
			label: "Compétences de classe",
			value: formatList(
				sortSkills(picks.classSkills).map((skill) => SKILLS[skill].label),
			),
		},
		{ step: "identity", label: "Nom et passé", value: name },
	];

	return (
		<>
			<dl className="flex flex-col divide-y border-y">
				{choices.map(({ step, label, value }) => (
					<div key={label} className="grid grid-cols-[1fr_auto] gap-x-4 py-3">
						<dt className="text-muted-foreground">{label}</dt>
						<dd className="font-medium wrap-anywhere">{value}</dd>
						{step === "identity" && (
							<dd className="max-w-measure col-span-2 mt-2 font-serif text-base/relaxed wrap-anywhere whitespace-pre-line">
								{backstory.trim()}
							</dd>
						)}
						<dd className="col-start-2 row-span-2 row-start-1 self-center">
							<Link
								to="/adventures/new/$lore/character/$step"
								params={{ lore: picks.lore, step }}
								search={{ revise: step }}
								aria-label={`Modifier : ${label}`}
								className="text-primary focus-visible:ring-ring py-1 underline underline-offset-4 outline-none focus-visible:ring-2"
							>
								Modifier
							</Link>
						</dd>
					</div>
				))}
			</dl>
			<RulesAnswer
				query={preview}
				texts={{
					loading: "Calcul de votre fiche…",
					ready: "Votre fiche est prête.",
					failed: "Votre fiche n’a pas pu être calculée",
				}}
			>
				{(sheet, focusRef) => (
					<div className="flex flex-col gap-10">
						<CharacterSheet sheet={sheet} headingRef={focusRef} />
						<div className="flex flex-col items-start gap-4 border-t pt-8">
							<p className="text-story max-w-measure font-serif">
								Une fois créé, votre personnage ne change plus. Relisez bien.
							</p>
							{creation.isError && (
								<p role="alert" className="text-destructive max-w-measure">
									{explainFailure(creation.error.data?.code)}
								</p>
							)}
							<Button
								size="lg"
								onClick={() => {
									if (isRequested.current) return;
									isRequested.current = true;
									creation.mutate(character);
								}}
								// Still disabled once created, until the next page shows.
								disabled={creation.isPending || creation.isSuccess}
								focusableWhenDisabled
							>
								{creation.isPending || creation.isSuccess
									? "Création…"
									: "Créer ce personnage"}
							</Button>
						</div>
					</div>
				)}
			</RulesAnswer>
		</>
	);
}

/** The code is missing when no answer came, which leaves the outcome unknown. */
function explainFailure(code?: string) {
	switch (code) {
		case undefined:
			return "Le serveur n’a pas répondu, et votre personnage est peut-être déjà créé. Vérifiez votre connexion, puis réessayez : il ne sera pas créé deux fois.";
		case "SERVICE_UNAVAILABLE":
			return "Le service qui connaît les règles ne répond pas. Votre personnage n’est pas encore créé, mais vos choix sont conservés : réessayez dans un instant.";
		default:
			return "Votre personnage n’a pas pu être créé. Vos choix sont conservés : réessayez dans un instant.";
	}
}
