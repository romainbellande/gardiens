/** For a button that must not act again and again while Enter is held down. */
export function ignoreHeldEnter(event: React.KeyboardEvent) {
	if (event.repeat && event.key === "Enter") event.preventDefault();
}
