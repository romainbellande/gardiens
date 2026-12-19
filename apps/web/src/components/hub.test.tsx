import { afterEach, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";

const created: unknown[] = [];
const campaigns = [
	{ id: "c1", name: "Campagne QA", status: "playing" },
	{ id: "c2", name: "Brouillon", status: "lobby" },
];

mock.module("@/utils/trpc", () => ({
	// Mocks share one module across test files: keep the real export names.
	trpcClient: {},
	trpc: {
		campaign: {
			list: {
				queryKey: () => ["campaign", "list"],
				queryOptions: () => ({
					queryKey: ["campaign", "list"],
					queryFn: async () => campaigns,
				}),
			},
		},
		world: {
			list: {
				queryKey: () => ["world", "list"],
				queryOptions: () => ({
					queryKey: ["world", "list"],
					queryFn: async () => [{ id: "w1", name: "Aerth" }],
				}),
			},
			create: {
				mutationOptions: (o: object) => ({
					...o,
					mutationFn: async (input: unknown) => {
						created.push(input);
						return { id: "w2" };
					},
				}),
			},
		},
	},
}));

const { Hub } = await import("./hub");

afterEach(() => {
	cleanup();
	created.length = 0;
});

function renderHub() {
	const router = createRouter({
		routeTree: createRootRoute({ component: Hub }),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	return render(
		<QueryClientProvider client={new QueryClient()}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
}

test("the menu marks Mondes current and Campagnes jumps to the list", async () => {
	const q = renderHub();
	await q.findByRole("heading", { name: "Mes Mondes" });
	const nav = q.getByRole("navigation", { name: "Menu principal" });
	expect(nav.closest("[data-slot=frame]")?.getAttribute("data-variant")).toBe(
		"ornate",
	);
	expect(
		q.getByText("Mondes", { selector: "[aria-current=page]" }),
	).toBeTruthy();
	const campagnes = q.getByRole("link", { name: "Campagnes" });
	expect(campagnes.getAttribute("href")).toBe("#mes-campagnes");
	expect(q.queryByText(/privateData/)).toBeNull();
});

test("a started Campaign links to its play screen, a lobby one does not", async () => {
	const q = renderHub();
	const play = await q.findByRole("link", { name: "Jouer Campagne QA" });
	expect(play.getAttribute("href")).toBe("/campaigns/c1/play");
	expect(q.queryByRole("link", { name: "Jouer Brouillon" })).toBeNull();
	expect(q.getByText("pas encore commencée")).toBeTruthy();
});

test("a World row opens its workspace", async () => {
	const q = renderHub();
	const open = await q.findByRole("link", { name: "Ouvrir Aerth" });
	expect(open.getAttribute("href")).toBe("/worlds/w1");
});

test("the form creates a World", async () => {
	const q = renderHub();
	await q.findByRole("link", { name: "Ouvrir Aerth" });
	fireEvent.change(q.getByLabelText("Nom du nouveau Monde"), {
		target: { value: "Nouveau" },
	});
	fireEvent.click(q.getByRole("button", { name: "+ Nouveau Monde" }));
	await waitFor(() => expect(created).toEqual([{ name: "Nouveau" }]));
});
