import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	waitFor,
	within,
} from "@testing-library/react";

import { createTrpcMock } from "../../../test/trpc-mock";

const PATH = "npcs/aldric.md";
const content = "---\ntitle: Aldric\nsummary: ''\n---\nAldric est forgeron.\n";
const conflict = {
	id: "k1",
	type: "inheritance-conflict" as const,
	path: PATH,
	before: ["Aldric est forgeron."],
	world: ["Aldric est maître forgeron."],
	campaign: ["Aldric est mort."],
};
const calls: [string, unknown][] = [];
let open: (typeof conflict)[];

mock.module("@/utils/trpc", () =>
	createTrpcMock(
		{
			"campaign.forWorld": () => [
				{ id: "c1", name: "Les Gardiens", status: "active" },
			],
			"world.entries": () => [
				{ path: PATH, folder: "npcs", title: "Aldric", protected: false },
			],
			"world.locks": () => [],
			"world.entry": () => ({ path: PATH, content }),
			"world.inbound": () => [],
			"world.openEdit": () => ({ entry: { path: PATH, content } }),
			"scribe.thread": () => ({ turns: [], proposals: [] }),
			"promotion.waiting": () => ({
				count: open.length,
				items: open,
				byPath: open.length ? { [PATH]: open.length } : {},
			}),
			// The server settles the item; Take also opens the edit session under the lock.
			"promotion.resolveConflict": (input) => {
				const { action } = input as { action: "keep" | "take" };
				open = [];
				return {
					path: PATH,
					session:
						action === "take" ? { entry: { path: PATH, content } } : null,
				};
			},
		},
		calls,
	),
);

const { Workspace } = await import("./workspace");
const { TAB_ID } = await import("./lore-queries");

beforeEach(() => {
	open = [conflict];
});
afterEach(() => {
	cleanup();
	calls.length = 0;
});

const renderWorkspace = async () => {
	const q = render(
		<QueryClientProvider client={new QueryClient()}>
			<Workspace worldId="w1" worldName="Eldoria" meId="u1" />
		</QueryClientProvider>,
	);
	await q.findByRole("option", { name: /Les Gardiens/ });
	fireEvent.change(q.getByLabelText("Portée"), { target: { value: "c1" } });
	fireEvent.click(
		await q.findByRole("tab", { name: "En attente d'un Auteur (1)" }),
	);
	await q.findByRole("listitem");
	return q;
};

const resolved = () => calls.filter(([n]) => n === "promotion.resolveConflict");

test("Keep resolves the item from this tab, then the list and tab count refresh", async () => {
	const q = await renderWorkspace();
	fireEvent.click(
		q.getByRole("button", { name: "Garder le texte de la Campagne" }),
	);
	await waitFor(() =>
		expect(q.getByText("Rien n'attend un Auteur.")).toBeTruthy(),
	);
	expect(resolved()).toEqual([
		[
			"promotion.resolveConflict",
			{ campaignId: "c1", conflictId: "k1", action: "keep", sessionId: TAB_ID },
		],
	]);
	expect(
		q.getByRole("tab", { name: "En attente d'un Auteur (0)", selected: true }),
	).toBeTruthy();
	expect(calls.some(([n]) => n === "world.openEdit")).toBe(false);
});

test("Take opens the Entry in the editor under the lock", async () => {
	const q = await renderWorkspace();
	fireEvent.click(q.getByRole("button", { name: "Prendre le texte du Monde" }));
	expect(
		await q.findByRole("button", { name: "Terminer l'édition" }),
	).toBeTruthy();
	expect(q.getByRole("tab", { name: "Éditer", selected: true })).toBeTruthy();
	expect(
		within(q.getByRole("region", { name: "Éditeur" })).getByText(PATH),
	).toBeTruthy();
	expect(calls.filter(([n]) => n === "world.openEdit")).toEqual([
		[
			"world.openEdit",
			{ worldId: "w1", campaignId: "c1", path: PATH, sessionId: TAB_ID },
		],
	]);
});

test("opening an item's Entry leaves the list for the editor, read-only", async () => {
	const q = await renderWorkspace();
	fireEvent.click(
		within(q.getByRole("listitem")).getByRole("button", { name: PATH }),
	);
	expect(await q.findByRole("button", { name: "Modifier" })).toBeTruthy();
	expect(q.getByRole("tab", { name: "Éditer", selected: true })).toBeTruthy();
	expect(calls.some(([n]) => n === "world.openEdit")).toBe(false);
});
