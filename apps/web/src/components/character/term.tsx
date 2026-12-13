import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@gardiens/ui/components/tooltip";
import type { ReactNode } from "react";

import { TERMS, type TermId } from "@/lib/character-text";

/** A rules term underlined on the sheet, defined in plain words on hover or focus. */
export function Term({ id, children }: { id: TermId; children: ReactNode }) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						type="button"
						className="cursor-help underline decoration-dotted underline-offset-4"
					/>
				}
			>
				{children}
			</TooltipTrigger>
			<TooltipContent>{TERMS[id]}</TooltipContent>
		</Tooltip>
	);
}
