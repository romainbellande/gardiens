import { cn } from "@gardiens/ui/lib/utils";

import type { Chapter } from "@/lib/adventures";
import { StoryText } from "./story-text";

type Outcome = NonNullable<Chapter["event"]["ending"]>;

const OUTCOMES: Record<Outcome, { label: string; className?: string }> = {
	victory: { label: "Victoire", className: "text-primary" },
	death: { label: "Mort", className: "text-destructive" },
	other: { label: "Fin du chapitre" },
};

/** The last page of a Chapter. */
export function EndingText({
	text,
	outcome,
}: {
	text: string;
	outcome: Outcome | null;
}) {
	return (
		<div className="flex flex-col gap-8 border-y py-10">
			{outcome && <OutcomeLabel outcome={outcome} className="text-5xl" />}
			<StoryText text={text} />
		</div>
	);
}

/** What a Chapter brought, in a word or two. */
export function OutcomeLabel({
	outcome,
	className,
}: {
	outcome: Outcome;
	className: string;
}) {
	const { label, className: colour } = OUTCOMES[outcome];
	return (
		<p
			className={cn(
				"font-heading font-medium wrap-anywhere",
				colour,
				className,
			)}
		>
			{label}
		</p>
	);
}
