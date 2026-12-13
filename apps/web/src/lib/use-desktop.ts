import { useSyncExternalStore } from "react";

const DESKTOP = "(min-width: 1024px)";

const subscribe = (cb: () => void) => {
	const mq = window.matchMedia(DESKTOP);
	mq.addEventListener("change", cb);
	return () => mq.removeEventListener("change", cb);
};

/** True from 1024 px up: the Table shows its three panes, below it folds into tabs. */
export const useIsDesktop = () =>
	useSyncExternalStore(
		subscribe,
		() => window.matchMedia(DESKTOP).matches,
		() => true,
	);
