import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { useEffect, useRef } from "react";

import { gardiensTheme } from "./codemirror-theme";

type Props = {
	value: string;
	readOnly: boolean;
	onChange?: (value: string) => void;
};

/** CodeMirror 6 markdown source editor (frontmatter block included). */
export function CodeEditor({ value, readOnly, onChange }: Props) {
	const host = useRef<HTMLDivElement>(null);
	const view = useRef<EditorView | null>(null);
	const latest = useRef({ value, onChange });
	latest.current = { value, onChange };

	// Recreated when the read-only state flips; the doc is kept in sync by the effect below.
	useEffect(() => {
		if (!host.current) return;
		const editor = new EditorView({
			parent: host.current,
			state: EditorState.create({
				doc: latest.current.value,
				extensions: [
					lineNumbers(),
					history(),
					keymap.of([...defaultKeymap, ...historyKeymap]),
					markdown(),
					gardiensTheme,
					EditorView.lineWrapping,
					EditorState.readOnly.of(readOnly),
					EditorView.editable.of(!readOnly),
					EditorView.updateListener.of((update) => {
						if (
							update.docChanged &&
							!update.transactions.some((t) => t.annotation(Transaction.remote))
						)
							latest.current.onChange?.(update.state.doc.toString());
					}),
				],
			}),
		});
		view.current = editor;
		return () => {
			editor.destroy();
			view.current = null;
		};
	}, [readOnly]);

	useEffect(() => {
		const editor = view.current;
		if (!editor || editor.state.doc.toString() === value) return;
		editor.dispatch({
			changes: { from: 0, to: editor.state.doc.length, insert: value },
			annotations: Transaction.remote.of(true),
		});
	}, [value]);

	return (
		<div
			ref={host}
			data-testid="source-editor"
			className="h-full overflow-auto font-mono text-sm [&_.cm-editor]:h-full"
		/>
	);
}
