import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

/** Flat colours of the editor, shared with the WCAG test (`codemirror-theme.test.ts`). */
export const editorColors = {
	background: "#231910",
	gutterBackground: "#120d09",
	text: "#ecdfc6",
	gutterText: "#b9a888",
	cursor: "#f0cf6e",
	selection: "#5a431f",
	activeLine: "#2e2116",
	frontmatterKey: "#e8c66c",
	heading: "#e8c66c",
	strong: "#f6e9cc",
	emphasis: "#dcbf8f",
	link: "#9fc0d8",
	code: "#e5a97a",
	quote: "#d2c3a3",
	meta: "#d2c3a3",
	string: "#9fc27a",
	gutterBorder: "#4a3a22",
} as const;

const c = editorColors;

const view = EditorView.theme(
	{
		"&": {
			color: c.text,
			backgroundColor: c.background,
			fontFamily: '"JetBrains Mono", ui-monospace, monospace',
		},
		".cm-content": { caretColor: c.cursor, padding: "0.5rem 0" },
		".cm-cursor, .cm-dropCursor": {
			borderLeftColor: c.cursor,
			borderLeftWidth: "2px",
		},
		"&.cm-focused": { outline: "2px solid var(--ring)", outlineOffset: "-2px" },
		"&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection":
			{ backgroundColor: c.selection },
		".cm-activeLine": { backgroundColor: c.activeLine },
		".cm-gutters": {
			backgroundColor: c.gutterBackground,
			color: c.gutterText,
			border: "none",
			borderRight: `1px solid ${c.gutterBorder}`,
		},
		".cm-activeLineGutter": { backgroundColor: c.activeLine },
	},
	{ dark: true },
);

const highlight = HighlightStyle.define([
	{ tag: t.heading, color: c.heading, fontWeight: "700" },
	{ tag: t.strong, color: c.strong, fontWeight: "700" },
	{ tag: t.emphasis, color: c.emphasis, fontStyle: "italic" },
	{ tag: [t.link, t.url], color: c.link },
	{ tag: t.monospace, color: c.code },
	{ tag: t.quote, color: c.quote, fontStyle: "italic" },
	{ tag: [t.processingInstruction, t.meta, t.contentSeparator], color: c.meta },
	{
		tag: [t.propertyName, t.definition(t.propertyName)],
		color: c.frontmatterKey,
	},
	{ tag: t.content, color: c.text },
	{ tag: t.string, color: c.string },
]);

/** Leather-and-gold CodeMirror theme: JetBrains Mono, gold frontmatter keys, warm syntax colours. */
export const gardiensTheme: Extension = [view, syntaxHighlighting(highlight)];
