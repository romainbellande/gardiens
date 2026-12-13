import { expect, test } from "bun:test";

import {
	clock,
	hpRatio,
	parseBlocks,
	parseInline,
	readyLabel,
	secondsLeft,
} from "./play-ui";

test("the clock reads minutes and seconds and stops at zero", () => {
	expect(clock(119.2)).toBe("2:00");
	expect(clock(59)).toBe("0:59");
	expect(clock(-4)).toBe("0:00");
});

test("the countdown follows the server clock, not the browser's", () => {
	// Server says it is 1000 and the deadline is 31000; the browser fetched 5 s ago.
	expect(secondsLeft(31_000, 1_000, 100, 5_100)).toBe(25);
	expect(secondsLeft(31_000, 1_000, 100, 99_000)).toBe(0);
});

test("the ready label agrees with the Character's pronoun", () => {
	expect(readyLabel("elle")).toBe("Je suis prête");
	expect(readyLabel("il")).toBe("Je suis prêt");
	expect(readyLabel(null)).toBe("Je suis prêt·e");
});

test("inline Markdown keeps Entry links and drops every other target", () => {
	expect(
		parseInline(
			"Voir **Aldric** et *Mara* chez [le forgeron](/journal/npcs/aldric.md#x) [ici](https://evil.io).",
		),
	).toEqual([
		{ type: "text", text: "Voir " },
		{ type: "strong", text: "Aldric" },
		{ type: "text", text: " et " },
		{ type: "em", text: "Mara" },
		{ type: "text", text: " chez " },
		{ type: "link", text: "le forgeron", path: "journal/npcs/aldric.md" },
		{ type: "text", text: " " },
		{ type: "text", text: "ici" },
		{ type: "text", text: "." },
	]);
});

test("blocks are headings, lists and paragraphs", () => {
	expect(parseBlocks("# Titre\n\nUne ligne\nsuite.\n\n- a\n- b")).toEqual([
		{ type: "heading", text: "Titre" },
		{ type: "paragraph", text: "Une ligne suite." },
		{ type: "list", items: ["a", "b"] },
	]);
});

test("the HP bar stays inside its frame", () => {
	expect(hpRatio(5, 10)).toBe(0.5);
	expect(hpRatio(-3, 10)).toBe(0);
	expect(hpRatio(12, 10)).toBe(1);
	expect(hpRatio(1, 0)).toBe(0);
});
