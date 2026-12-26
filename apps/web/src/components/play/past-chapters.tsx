import { Button } from "@gardiens/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";

import { type Adventure, pastChapterQuery } from "@/lib/adventures";
import { EndingText, OutcomeLabel } from "./ending";
import { PastTurns } from "./past-turns";
import { SidePanel } from "./side-panel";
import { StoryText } from "./story-text";

/**
 * The earlier Chapters in short, for who comes back after a while, and each of them to
 * read again in full. Closed at first: the page is about the current one.
 */
export function PastChapters({
	adventure: id,
	chapters,
}: {
	/** Id of the Adventure. */
	adventure: string;
	chapters: Adventure["pastChapters"];
}) {
	return (
		<details className="max-w-measure border-y">
			<summary className="focus-visible:ring-ring cursor-pointer py-3 text-lg font-medium outline-none focus-visible:ring-2">
				{chapters.length > 1
					? `Rappel des chapitres 1 à ${chapters.length}`
					: "Rappel du chapitre 1"}
			</summary>
			<div className="flex flex-col gap-12 pt-5 pb-8">
				{chapters.map(({ number, title, outcome, summary }) => (
					<section key={number} className="flex flex-col items-start gap-4">
						<div className="flex flex-col gap-1">
							<h2 className="text-2xl font-medium wrap-anywhere">
								Chapitre {number} : {title}
							</h2>
							{outcome && (
								<OutcomeLabel outcome={outcome} className="text-lg" />
							)}
						</div>
						{summary && <StoryText text={summary} />}
						<SidePanel
							action={`Relire le chapitre ${number}`}
							icon={BookOpen}
							title={`Chapitre ${number}`}
						>
							<PastChapter adventure={id} number={number} title={title} />
						</SidePanel>
					</section>
				))}
			</div>
		</details>
	);
}

/** An earlier Chapter, from its first passage to its Ending. */
function PastChapter({
	adventure,
	number,
	title,
}: {
	/** Id of the Adventure. */
	adventure: string;
	number: number;
	title: string;
}) {
	const { data, isError, isPaused, isFetching, refetch } = useQuery(
		pastChapterQuery(adventure, number),
	);
	const hasFailed = !data && (isError || isPaused);
	const isLoading = !data && !hasFailed;

	return (
		<div className="flex flex-col gap-10">
			<p className="font-heading text-3xl font-medium wrap-anywhere">{title}</p>
			{/* Always there, or screen readers miss the change. */}
			<p role="status" className={isLoading ? undefined : "sr-only"}>
				{isLoading && "Le chapitre se charge…"}
			</p>
			{data && (
				<>
					<PastTurns turns={data.pastTurns} />
					<section className="flex flex-col gap-8">
						<h2 className="text-2xl font-medium">Dénouement</h2>
						<EndingText text={data.ending} outcome={data.outcome} />
					</section>
				</>
			)}
			{hasFailed && (
				<div className="flex flex-col items-start gap-5">
					<p role="alert" className="text-destructive max-w-measure">
						Ce chapitre n’a pas pu être chargé. Vérifiez votre connexion, puis
						réessayez.
					</p>
					<Button
						onClick={() => refetch()}
						disabled={isFetching}
						focusableWhenDisabled
					>
						{isFetching ? "Un instant…" : "Réessayer"}
					</Button>
				</div>
			)}
		</div>
	);
}
