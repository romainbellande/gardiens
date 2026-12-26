/** "+3", "+0" or "−1", with a real minus sign. */
export function formatModifier(modifier: number) {
	return modifier < 0 ? `−${-modifier}` : `+${modifier}`;
}

/** "2d6", or "1d12 + 3" with what is added to the dice. */
export function formatDice(
	{ count, sides }: { count: number; sides: number },
	bonus = 0,
) {
	const dice = `${count}d${sides}`;
	if (bonus === 0) return dice;
	return bonus < 0 ? `${dice} − ${-bonus}` : `${dice} + ${bonus}`;
}

const numbers = new Intl.NumberFormat("fr-FR");

/** "4 000", with the space French puts between thousands. */
export function formatNumber(value: number) {
	return numbers.format(value);
}

/** "1 dégât" or "3 dégâts". French counts 0 as singular. */
export function formatCount(count: number, one: string, many: string) {
	return `${count} ${count > 1 ? many : one}`;
}

const lists = new Intl.ListFormat("fr-FR");

/** "Athlétisme, Discrétion et Survie" */
export function formatList(items: string[]) {
	return lists.format(items);
}

const dates = new Intl.DateTimeFormat("fr-FR", {
	dateStyle: "long",
	timeStyle: "short",
});

/** "25 décembre 2026 à 14:05", where the Player is */
export function formatDate(date: string) {
	return dates.format(new Date(date));
}
