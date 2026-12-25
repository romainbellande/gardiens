import { Button } from "@gardiens/ui/components/button";
import { cn } from "@gardiens/ui/lib/utils";
import type { UseQueryResult } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";

/**
 * For queries shown with `RulesAnswer`. The Player decides when to try again,
 * rather than wait for more timeouts.
 */
export const RULES_QUERY = {
	staleTime: "static",
	retry: false,
	meta: { showsItsError: true },
} as const;

/** What the rules service answers, or a way to ask again. */
export function RulesAnswer<Data>({
	query,
	texts,
	children,
}: {
	query: UseQueryResult<Data, unknown>;
	texts: { loading: string; ready: string; failed: string };
	/** `focusRef` goes on the element where the answer starts. */
	children: (
		data: Data,
		focusRef: (element: HTMLElement | null) => void,
	) => React.ReactNode;
}) {
	const start = useRef<HTMLElement>(null);
	const focusRef = useCallback((element: HTMLElement | null) => {
		start.current = element;
	}, []);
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
			start.current?.focus();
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
					<p className="sr-only">{texts.ready}</p>
				) : !failed ? (
					<p className="text-story font-serif">{texts.loading}</p>
				) : query.isFetching ? (
					<p className="text-story font-serif">Nouvel essai en cours…</p>
				) : (
					<div className="flex flex-col gap-3">
						<h2 className="text-xl font-medium">{texts.failed}</h2>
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
			{query.data && children(query.data, focusRef)}
		</div>
	);
}
