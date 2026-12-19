import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";

let starts = 0;

mock.module("./use-edit-session", () => ({
	useEditSession: () => ({
		editing: false,
		content: "",
		setContent: () => {},
		warnings: [],
		blocked: [],
		lost: false,
		stale: false,
		isLoading: false,
		busy: false,
		markChanged: () => {},
		refresh: async () => {},
		startEdit: () => {
			starts += 1;
		},
		stopEdit: () => {},
	}),
}));
mock.module("./code-editor", () => ({ CodeEditor: () => null }));
mock.module("./inspector", () => ({ Inspector: () => null }));

const { EditorPane } = await import("./editor-pane");

afterEach(() => {
	cleanup();
	starts = 0;
});

const pane = (resumeEdit: boolean) => (
	<EditorPane
		worldId="w"
		campaignId="c"
		path="places/forge.md"
		resumeEdit={resumeEdit}
		meId="u1"
		locks={[]}
		existing={new Set()}
		changeSignal={0}
		onMoved={() => {}}
	/>
);

test("opens in edit mode once when the Author already holds the lock", () => {
	const { rerender } = render(pane(true));
	rerender(pane(true));
	expect(starts).toBe(1);
});

test("otherwise opens read-only", () => {
	render(pane(false));
	expect(starts).toBe(0);
});
