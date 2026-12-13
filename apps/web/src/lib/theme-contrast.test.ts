import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

// WCAG 2.2 AA on the flat theme colours (texture ignored, darkest parchment
// edge included). Reads the hex tokens straight from globals.css.
const css = readFileSync(
	new URL("../../../../packages/ui/src/styles/globals.css", import.meta.url),
	"utf8",
);

function block(selector: string): string {
	const start = css.indexOf(`${selector} {`);
	return css.slice(start, css.indexOf("\n}", start));
}

function tokens(selector: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [, name, value] of block(selector).matchAll(
		/--([\w-]+):\s*(#[0-9a-f]{6}|var\(--[\w-]+\))\s*;/gi,
	)) {
		out[name as string] = value as string;
	}
	return out;
}

function resolve(map: Record<string, string>): Record<string, string> {
	const out: Record<string, string> = {};
	for (const [name, value] of Object.entries(map)) {
		let v = value;
		while (v.startsWith("var(")) v = map[v.slice(6, -1)] as string;
		out[name] = v;
	}
	return out;
}

const rootRaw = tokens(":root");
const root = resolve(rootRaw);
const parchment = resolve({ ...rootRaw, ...tokens(".parchment") });

function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5]
		.map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
		.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return (
		0.2126 * (r as number) + 0.7152 * (g as number) + 0.0722 * (b as number)
	);
}

function ratio(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return ((hi as number) + 0.05) / ((lo as number) + 0.05);
}

/** Flattens `fg` drawn at `alpha` over `bg` into one hex colour. */
function blend(fg: string, bg: string, alpha: number): string {
	const channel = (hex: string, i: number) =>
		Number.parseInt(hex.slice(i, i + 2), 16);
	return `#${[1, 3, 5]
		.map((i) =>
			Math.round(alpha * channel(fg, i) + (1 - alpha) * channel(bg, i))
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;
}

const PARCH_DARKEST = root["parch-edge"] as string;
const PARCH_FLAT = root["parch-flat"] as string;
// The selected Choice tints parchment with a share of oxblood (globals.css).
const choiceRule = css.slice(css.indexOf('.choice[aria-pressed="true"] {'));
const choiceTint = choiceRule
	.slice(0, choiceRule.indexOf("}"))
	.match(
		/background:\s*color-mix\(in srgb, var\(--oxblood\) ([\d.]+)%, transparent\)/,
	);
const CHOICE_SELECTED = blend(
	root.oxblood as string,
	PARCH_DARKEST,
	Number(choiceTint?.[1]) / 100,
);

test("the selected Choice tint is read from globals.css", () => {
	expect(choiceTint).not.toBeNull();
});

const pairs: [string, string, string, number][] = [
	["text on leather", root.foreground as string, root.leather as string, 4.5],
	["text on night", root.foreground as string, root.night as string, 4.5],
	[
		"muted on popover",
		root["muted-foreground"] as string,
		root["leather-2"] as string,
		4.5,
	],
	["gold on night", root["gold-hi"] as string, root.night as string, 4.5],
	[
		"button text on gold",
		root["primary-foreground"] as string,
		root.gold as string,
		4.5,
	],
	["error on leather", root.destructive as string, root.leather as string, 4.5],
	["input border on leather", root.input as string, root.leather as string, 3],
	["focus ring on leather", root.ring as string, root.leather as string, 3],
	["ink on parchment", parchment.ink as string, PARCH_FLAT, 4.5],
	["ink on darkest parchment", parchment.ink as string, PARCH_DARKEST, 4.5],
	[
		"muted ink on darkest parchment",
		parchment["muted-foreground"] as string,
		PARCH_DARKEST,
		4.5,
	],
	[
		"oxblood on darkest parchment",
		parchment.oxblood as string,
		PARCH_DARKEST,
		4.5,
	],
	[
		"parchment button text",
		parchment["primary-foreground"] as string,
		parchment.primary as string,
		4.5,
	],
	["parchment error", parchment.destructive as string, PARCH_DARKEST, 4.5],
	["parchment input border", parchment.input as string, PARCH_DARKEST, 3],
	[
		"ink on parchment quote",
		parchment.ink as string,
		root["parch-quote"] as string,
		4.5,
	],
	[
		"ink on parchment hover bg",
		parchment.ink as string,
		parchment.secondary as string,
		4.5,
	],
	[
		"oxblood on parchment hover bg",
		parchment.oxblood as string,
		parchment.accent as string,
		4.5,
	],
	[
		"success on popover",
		root.success as string,
		root["leather-2"] as string,
		4.5,
	],
	[
		"gold-deep border on gold",
		root["gold-deep"] as string,
		root.gold as string,
		1.5,
	],
	["parchment focus ring", parchment.ring as string, PARCH_DARKEST, 3],
	["ink on selected Choice", parchment.ink as string, CHOICE_SELECTED, 4.5],
	[
		"muted ink on selected Choice",
		parchment["muted-foreground"] as string,
		CHOICE_SELECTED,
		4.5,
	],
	["selected Choice marker", parchment.oxblood as string, CHOICE_SELECTED, 3],
	[
		"selected Choice numeral",
		root["parch-quote"] as string,
		root.oxblood as string,
		4.5,
	],
];

for (const [name, fg, bg, min] of pairs) {
	test(`contrast: ${name} >= ${min}:1`, () => {
		expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min);
	});
}
