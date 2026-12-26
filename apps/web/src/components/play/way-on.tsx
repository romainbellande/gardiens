import { Button, buttonVariants } from "@gardiens/ui/components/button";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import {
	adventureQuery,
	changesOf,
	explainRefusal,
	type Hero,
	keepAdventure,
} from "@/lib/adventures";
import { queryClient, trpc } from "@/utils/trpc";
import { describeNearby, LeftBehind } from "./loot";

/** What to do at an Ending from which the story can go on. */
export function NextChapter({
	adventure: id,
	after,
	hero,
}: {
	/** Id of the Adventure. */
	adventure: string;
	/** Number of the Chapter that ended. */
	after: number;
	hero: Hero;
}) {
	const { queryKey } = adventureQuery(id);
	const start = useMutation(
		trpc.adventure.startNextChapter.mutationOptions({
			scope: changesOf(id),
			onSuccess: keepAdventure,
			// The writing may have started all the same, or the story gone on elsewhere.
			// Not awaited, or the error would only show after the last try.
			onError: () => {
				queryClient.invalidateQueries({ queryKey });
			},
		}),
	);

	return (
		<div className="flex flex-col items-start gap-5">
			<p className="text-muted-foreground max-w-measure text-base/relaxed">
				Votre histoire peut continuer. Le chapitre {after + 1} partira de ce
				dénouement, et votre personnage le commencera reposé et soigné. Il faut
				une à deux minutes pour l’écrire.
			</p>
			{hero.nearby.length > 0 && (
				<LeftBehind id="left-behind">
					{describeNearby(hero.nearby, hero)} Ce que vous laissez ici sera perdu
					si vous continuez.
				</LeftBehind>
			)}
			{start.isError && (
				<p role="alert" className="text-destructive max-w-measure">
					{start.error.data
						? explainRefusal(
								start.error.data.code,
								"Le prochain chapitre n’a pas pu être demandé.",
							)
						: "Le serveur n’a pas répondu, et l’écriture a peut-être déjà commencé. Vérifiez votre connexion, puis réessayez : elle ne commencera pas deux fois."}
				</p>
			)}
			<Actions>
				<Button
					size="lg"
					aria-describedby="left-behind"
					onClick={({ currentTarget }) => {
						// Safari does not do it. The page takes the focus to the wait, far
						// above, only if this button had it.
						currentTarget.focus();
						start.mutate({ id, after });
					}}
					disabled={start.isPending}
					focusableWhenDisabled
				>
					{start.isPending ? "Un instant…" : "Continuer l’histoire"}
				</Button>
			</Actions>
		</div>
	);
}

/** What to do at an Ending where the story stops. */
export function NewAdventure() {
	return (
		<div className="flex flex-col items-start gap-5">
			<p className="text-muted-foreground max-w-measure text-base/relaxed">
				Votre aventure est terminée. D’autres choix, ou d’autres jets de dé,
				auraient pu la mener ailleurs.
			</p>
			<Actions>
				<Link to="/adventures/new" className={buttonVariants({ size: "lg" })}>
					Commencer une nouvelle aventure
				</Link>
			</Actions>
		</div>
	);
}

function Actions({ children }: { children: React.ReactNode }) {
	return (
		<div className="flex flex-wrap items-center gap-x-6 gap-y-3">
			{children}
			<Link
				to="/"
				className="text-primary focus-visible:ring-ring py-1 underline underline-offset-4 outline-none focus-visible:ring-2"
			>
				Revenir à vos aventures
			</Link>
		</div>
	);
}
