/** "+3", "+0" or "−1", with a real minus sign. */
export function formatModifier(modifier: number) {
	return modifier < 0 ? `−${-modifier}` : `+${modifier}`;
}

const numbers = new Intl.NumberFormat("fr-FR");

/** "4 000", with the space French puts between thousands. */
export function formatNumber(value: number) {
	return numbers.format(value);
}

const lists = new Intl.ListFormat("fr-FR");

/** "Athlétisme, Discrétion et Survie" */
export function formatList(items: string[]) {
	return lists.format(items);
}
