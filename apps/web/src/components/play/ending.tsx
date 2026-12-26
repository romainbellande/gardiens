import { cn } from "@gardiens/ui/lib/utils";

import type { Chapter } from "@/lib/adventures";
import { StoryText } from "./story-text";

type Outcome = NonNullable<Chapter["event"]["ending"]>;

const OUTCOMES: Record<Outcome, { label: string; className?: string }> = {
	victory: { label: "Victoire", className: "text-primary" },
	death: { label: "Mort", className: "text-destructive" },
	other: { label: "Fin du chapitre" },
};

/** The last page of a Chapter, and the way on. */
export function Ending({
	text,
	outcome,
	children,
	wayOn,
}: {
	text: string;
	outcome: Outcome;
	/** What else to look at before leaving. */
	children: React.ReactNode;
	/** The main thing to do then, if there is any. */
	wayOn: React.ReactNode;
}) {
	const { label, className } = OUTCOMES[outcome];

	return (
		<>
			<div className="flex flex-col gap-8 border-y py-10">
				<p className={cn("font-heading text-5xl font-medium", className)}>
					{label}
				</p>
				<StoryText text={text} />
			</div>
			{children}
			{wayOn}
		</>
	);
}
