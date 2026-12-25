import type { AppRouter } from "@gardiens/api/routers/index";
import { ABILITIES, ABILITY_KEYS, SKILLS } from "@gardiens/api/srd";
import { Button } from "@gardiens/ui/components/button";
import { cn } from "@gardiens/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { useEffect, useRef } from "react";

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

	const heading = useRef<HTMLHeadingElement>(null);
	const retried = useRef(false);
	const failed = !query.data && query.errorUpdateCount > 0;

	// The retry button disappears with its focus. A Player who moved on to
	// something else during the attempt stays there.
	useEffect(() => {
		if (
			query.data &&
			retried.current &&
			document.activeElement === document.body
		) {
			heading.current?.focus();
		}
	}, [query.data]);

	return (
		<div
			className={cn(
				failed && "bg-card flex flex-col items-start gap-5 border p-5 sm:p-8",
			)}
		>
			{/* One element for every state: screen readers announce what changes in
			    a live region, and often miss a region that arrives with its text. */}
			<div role="status">
				{query.data ? (
					<p className="sr-only">Votre fiche est prête.</p>
				) : !failed ? (
					<p className="text-story font-serif">Calcul de votre fiche…</p>
				) : query.isFetching ? (
					<p className="text-story font-serif">Nouvel essai en cours…</p>
				) : (
					<div className="flex flex-col gap-3">
						<h2 className="text-xl font-medium">
							Votre fiche n’a pas pu être calculée
						</h2>
						<p className="text-story max-w-measure font-serif">
							Le service qui connaît les règles ne répond pas pour le moment.
							Vos choix sont conservés : réessayez dans un instant.
						</p>
					</div>
				)}
			</div>
			{/* Stays during the next attempt, which leaves the focus on it. */}
			{failed && (
				<Button
					onClick={() => {
						retried.current = true;
						query.refetch();
					}}
					disabled={query.isFetching}
					focusableWhenDisabled
				>
					Réessayer
				</Button>
			)}
			{query.data && <SheetDetails sheet={query.data} headingRef={heading} />}
		</div>
	);
}

function SheetDetails({
	sheet,
	headingRef,
}: {
	sheet: Sheet;
	headingRef: React.Ref<HTMLHeadingElement>;
}) {
	return (
		<div className="flex flex-col gap-8">
			<section className="flex flex-col gap-3">
				<h2
					ref={headingRef}
					tabIndex={-1}
					className="text-2xl font-medium outline-none"
				>
					Caractéristiques
				</h2>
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
