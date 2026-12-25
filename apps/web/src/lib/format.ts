/** "+3", "+0" or "−1", with a real minus sign. */
export function formatModifier(modifier: number) {
	return modifier < 0 ? `−${-modifier}` : `+${modifier}`;
}
