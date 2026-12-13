import { expect, test } from "bun:test";

import { editorColors as c } from "./codemirror-theme";

// WCAG 2.2 AA on the flat editor colours.
function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5]
		.map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
		.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return (
		0.2126 * (r as number) + 0.7152 * (g as number) + 0.0722 * (b as number)
	);
}
const ratio = (a: string, b: string) => {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return ((hi as number) + 0.05) / ((lo as number) + 0.05);
};

const textOnBackground = [
	"text",
	"frontmatterKey",
	"heading",
	"strong",
	"emphasis",
	"link",
	"code",
	"quote",
	"meta",
	"string",
] as const;

for (const name of textOnBackground) {
	test(`editor ${name} on background >= 4.5:1`, () => {
		expect(ratio(c[name], c.background)).toBeGreaterThanOrEqual(4.5);
	});
	test(`editor ${name} on active line >= 4.5:1`, () => {
		expect(ratio(c[name], c.activeLine)).toBeGreaterThanOrEqual(4.5);
	});
	test(`editor ${name} on selection >= 4.5:1`, () => {
		expect(ratio(c[name], c.selection)).toBeGreaterThanOrEqual(4.5);
	});
}
test("editor gutter text >= 4.5:1", () => {
	expect(ratio(c.gutterText, c.gutterBackground)).toBeGreaterThanOrEqual(4.5);
});
test("editor cursor >= 3:1", () => {
	expect(ratio(c.cursor, c.background)).toBeGreaterThanOrEqual(3);
	expect(ratio(c.cursor, c.selection)).toBeGreaterThanOrEqual(3);
});
