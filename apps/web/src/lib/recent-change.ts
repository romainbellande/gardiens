import { useEffect, useRef } from "react";

/** The second press of a double click comes sooner than this, in milliseconds. */
const DELAY = 500;

/**
 * Tells whether `value` has only just changed. A press that comes so soon was meant
 * for what the page showed before, and must not play or use up anything more.
 */
export function useRecentChange(value: unknown) {
	const changedAt = useRef(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only its changes matter
	useEffect(() => {
		changedAt.current = performance.now();
	}, [value]);
	return () => performance.now() - changedAt.current < DELAY;
}
