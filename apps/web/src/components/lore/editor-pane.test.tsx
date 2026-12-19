import { afterEach, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, waitFor } from "@testing-library/react";

import { createTrpcMock } from "../../../test/trpc-mock";

const calls: [string, unknown][] = [];
const content = "---\ntitle: Aldric\nsummary: ''\n---\nAldric est forgeron.\n";
mock.module("@/utils/trpc", () =>
	createTrpcMock(
		{
			"world.entry": () => ({ path: "npcs/aldric.md", content }),
			"world.inbound": () => [],
			"world.openEdit": () => ({ entry: { path: "npcs/aldric.md", content } }),
			"scribe.thread": () => ({ turns: [], proposals: [] }),
		},
		calls,
	),
);

const { EditorPane } = await import("./editor-pane");
const { TAB_ID } = await import("./lore-queries");

afterEach(() => {
	cleanup();
	calls.length = 0;
});

const pane = (editRequest?: number) => (
	<EditorPane
		worldId="w1"
		campaignId="c1"
		path="npcs/aldric.md"
		meId="u1"
		locks={[]}
		existing={new Set(["npcs/aldric.md"])}
		changeSignal={0}
		editRequest={editRequest}
		onMoved={() => {}}
	/>
);

test("an edit request opens the editor on that Entry, once per request", async () => {
	const client = new QueryClient();
	const wrap = (n?: number) => (
		<QueryClientProvider client={client}>{pane(n)}</QueryClientProvider>
	);
	const q = render(wrap(1));
	expect(
		await q.findByRole("button", { name: "Terminer l'édition" }),
	).toBeTruthy();
	const opened = () => calls.filter(([n]) => n === "world.openEdit");
	expect(opened()).toEqual([
		[
			"world.openEdit",
			{
				worldId: "w1",
				campaignId: "c1",
				path: "npcs/aldric.md",
				sessionId: TAB_ID,
			},
		],
	]);
	q.rerender(wrap(1));
	expect(opened()).toHaveLength(1);
	q.rerender(wrap(2));
	await waitFor(() => expect(opened()).toHaveLength(2));
});

test("without an edit request the Entry opens read-only", async () => {
	const q = render(
		<QueryClientProvider client={new QueryClient()}>
			{pane()}
		</QueryClientProvider>,
	);
	expect(await q.findByRole("button", { name: "Modifier" })).toBeTruthy();
	await waitFor(() => expect(q.getByText(/Aldric est forgeron/)).toBeTruthy());
	expect(calls.some(([n]) => n === "world.openEdit")).toBe(false);
});
