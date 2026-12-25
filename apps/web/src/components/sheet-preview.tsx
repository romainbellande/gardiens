import type { AppRouter } from "@gardiens/api/routers/index";
import { ABILITIES, ABILITY_KEYS, SKILLS } from "@gardiens/api/srd";
import { Button } from "@gardiens/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

import { formatModifier } from "@/lib/format";
import { trpc } from "@/utils/trpc";

type Picks = inferRouterInputs<AppRouter>["character"]["previewSheet"];
type Sheet = inferRouterOutputs<AppRouter>["character"]["previewSheet"];

/** The sheet the server computes for these picks, or a way to ask again. */
export function SheetPreview({ picks }: { picks: Picks }) {
	const query = useQuery({
		...trpc.character.previewSheet.queryOptions(picks),
		staleTime: "static",
		// The Player decides when to try again, rather than wait for more timeouts.
		retry: false,
		meta: { showsItsError: true },
	});

	if (query.data) {
		return (
			<>
				<p role="status" className="sr-only">
					Votre fiche est prête.
				</p>
				<SheetDetails sheet={query.data} />
			</>
		);
	}

	// Kept on screen during the next try, which leaves the focus on the button.
	if (query.errorUpdateCount > 0) {
		return (
			<div className="bg-card flex flex-col items-start gap-5 border p-5 sm:p-8">
				<div role="alert" className="flex flex-col gap-3">
					{query.isFetching ? (
						<p className="text-story font-serif">Nouvel essai en cours…</p>
					) : (
						<>
							<h2 className="text-xl font-medium">
								Votre fiche n’a pas pu être calculée
							</h2>
							<p className="text-story max-w-measure font-serif">
								Le service qui connaît les règles ne répond pas pour le moment.
								Vos choix sont conservés : réessayez dans un instant.
							</p>
						</>
					)}
				</div>
				<Button
					onClick={() => query.refetch()}
					disabled={query.isFetching}
					focusableWhenDisabled
				>
					Réessayer
				</Button>
			</div>
		);
	}

	return (
		<p role="status" className="text-story font-serif">
			Calcul de votre fiche…
		</p>
	);
}

function SheetDetails({ sheet }: { sheet: Sheet }) {
	return (
		<div className="flex flex-col gap-8">
			<section className="flex flex-col gap-3">
				<h2 className="text-2xl font-medium">Caractéristiques</h2>
				<p className="max-w-measure text-muted-foreground text-base/relaxed">
					Le modificateur s’ajoute au dé, ou s’en retranche, quand vous tentez
					quelque chose de risqué.
				</p>
				<table className="w-full text-left tabular-nums">
					<thead>
						<tr className="text-muted-foreground border-b text-sm">
							<th scope="col" className="py-2 font-normal">
								Caractéristique
							</th>
							<th scope="col" className="py-2 text-right font-normal">
								Valeur
							</th>
							<th scope="col" className="py-2 pl-4 text-right font-normal">
								Modificateur
							</th>
						</tr>
					</thead>
					<tbody className="divide-y border-b">
						{ABILITY_KEYS.map((ability) => {
							const { score, modifier } = sheet.abilities[ability];
							return (
								<tr key={ability}>
									<th scope="row" className="py-2.5 font-medium">
										{ABILITIES[ability]}
									</th>
									<td className="py-2.5 text-right">{score}</td>
									<td className="py-2.5 pl-4 text-right font-medium">
										{formatModifier(modifier)}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</section>
			<dl className="grid gap-6 sm:grid-cols-3">
				<Detail label="Points de vie">{sheet.hitPoints}</Detail>
				<Detail label="Bonus de maîtrise">
					{formatModifier(sheet.proficiencyBonus)}
				</Detail>
				<Detail label="Compétences de l’historique">
					{sheet.backgroundSkills.map((skill) => SKILLS[skill]).join(", ")}
				</Detail>
			</dl>
		</div>
	);
}

function Detail({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex flex-col gap-1">
			<dt className="text-muted-foreground">{label}</dt>
			<dd className="font-heading text-xl font-medium">{children}</dd>
		</div>
	);
}
