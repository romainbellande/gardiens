import { buttonVariants } from "@gardiens/ui/components/button";
import { cn } from "@gardiens/ui/lib/utils";
import { Link } from "@tanstack/react-router";

import type { Chapter } from "@/lib/adventures";
import { StoryText } from "./story-text";

type Outcome = NonNullable<Chapter["event"]["ending"]>;

const OUTCOMES: Record<Outcome, { label: string; className?: string }> = {
	victory: { label: "Victoire", className: "text-primary" },
	death: { label: "Mort", className: "text-destructive" },
	other: { label: "Fin" },
};

/** The last page of the story, and the way to another one. */
export function Ending({
	text,
	outcome,
	children,
}: {
	text: string;
	outcome: Outcome;
	/** What else to look at before leaving. */
	children: React.ReactNode;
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
			<div className="flex flex-col items-start gap-5">
				<p className="text-muted-foreground max-w-measure text-base/relaxed">
					Votre aventure est terminée. D’autres choix, ou d’autres jets de dé,
					auraient pu la mener ailleurs.
				</p>
				<div className="flex flex-wrap items-center gap-x-6 gap-y-3">
					<Link to="/adventures/new" className={buttonVariants({ size: "lg" })}>
						Commencer une nouvelle aventure
					</Link>
					<Link
						to="/"
						className="text-primary focus-visible:ring-ring py-1 underline underline-offset-4 outline-none focus-visible:ring-2"
					>
						Revenir à vos aventures
					</Link>
				</div>
			</div>
		</>
	);
}
