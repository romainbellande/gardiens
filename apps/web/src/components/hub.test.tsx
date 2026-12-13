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

mock.module("@/utils/trpc", () => ({
	trpc: {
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

test("the menu marks Mondes current and Campagnes bientôt, not actionable", async () => {
	const q = renderHub();
	await q.findByRole("heading", { name: "Mes Mondes" });
	const nav = q.getByRole("navigation", { name: "Menu principal" });
	expect(nav.closest("[data-slot=frame]")?.getAttribute("data-variant")).toBe(
		"ornate",
	);
	expect(
		q.getByText("Mondes", { selector: "[aria-current=page]" }),
	).toBeTruthy();
	const campagnes = q.getByText("Campagnes", { exact: false });
	expect(campagnes.getAttribute("aria-disabled")).toBe("true");
	expect(campagnes.textContent).toContain("bientôt");
	expect(nav.querySelector("a, button")).toBeNull();
	expect(q.queryByText(/privateData/)).toBeNull();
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
