import { afterEach, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render } from "@testing-library/react";

const calls: { create: unknown[]; adopt: unknown[] } = {
	create: [],
	adopt: [],
};

mock.module("@/utils/trpc", () => ({
	// Mocks share one module across test files: keep the real export names.
	trpcClient: {},
	trpc: {
		character: {
			create: {
				mutationOptions: (o: object) => ({
					...o,
					mutationFn: async (input: unknown) => {
						calls.create.push(input);
						return { id: "c1" };
					},
				}),
			},
			adoptReadyMade: {
				mutationOptions: (o: object) => ({
					...o,
					mutationFn: async (input: unknown) => {
						calls.adopt.push(input);
						return { id: "c2" };
					},
				}),
			},
		},
	},
}));

const { Gamebook, NoCampaign } = await import("./gamebook");

afterEach(() => {
	cleanup();
	calls.create = [];
	calls.adopt = [];
});

function renderGamebook(page = () => <Gamebook campaignId="camp-1" />) {
	const router = createRouter({
		routeTree: createRootRoute({ component: page }),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	return render(
		<QueryClientProvider client={new QueryClient()}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
}

const next = (q: ReturnType<typeof renderGamebook>) =>
	q.getByRole("button", { name: "Suivant" }) as HTMLButtonElement;

/** Picks the first Choice of the page and turns it. */
function pickFirstAndContinue(q: ReturnType<typeof renderGamebook>) {
	const [first] = q.getAllByRole("button", { pressed: false });
	fireEvent.click(first as HTMLElement);
	expect(first?.getAttribute("aria-pressed")).toBe("true");
	fireEvent.click(next(q));
}

test("the gamebook walks its five pages on parchment and creates the Character", async () => {
	const q = renderGamebook();
	await q.findByText("Page 1 sur 5");
	const parchment = q.container.querySelector("[data-slot=parchment]");
	expect(parchment?.getAttribute("data-variant")).toBe("ornate");
	// Gilded corners, decorative only: hidden from assistive tech.
	const corners = parchment?.querySelectorAll(
		":scope > [data-slot=frame-corner]",
	);
	expect(corners?.length).toBe(4);
	for (const c of corners ?? []) {
		expect(c.getAttribute("aria-hidden")).toBe("true");
	}
	expect(q.getByRole("heading", { level: 1 }).textContent).toBe(
		"Votre vie d'avant",
	);
	expect(q.queryByRole("button", { name: "Précédent" })).toBeNull();
	expect(next(q).disabled).toBe(true);

	pickFirstAndContinue(q);
	expect(q.getByText("Page 2 sur 5")).toBeTruthy();
	fireEvent.click(q.getByRole("button", { name: "Précédent" }));
	expect(q.getByText("Page 1 sur 5")).toBeTruthy();
	expect(q.getAllByRole("button", { pressed: true }).length).toBe(1);
	fireEvent.click(next(q));

	pickFirstAndContinue(q);
	pickFirstAndContinue(q);
	expect(q.getByText("Page 4 sur 5")).toBeTruthy();
	expect(next(q).disabled).toBe(true);
	fireEvent.change(q.getByLabelText("Nom"), { target: { value: "Ysolde" } });
	fireEvent.click(q.getAllByRole("radio")[0] as HTMLElement);
	fireEvent.click(next(q));

	expect(q.getByText("Page 5 sur 5")).toBeTruthy();
	fireEvent.click(q.getByRole("button", { name: "Voir ma fiche" }));
	await new Promise((r) => setTimeout(r, 0));
	expect(calls.create).toHaveLength(1);
	expect(calls.create[0]).toMatchObject({
		campaignId: "camp-1",
		profile: { name: "Ysolde" },
	});
});

test("« Je veux jouer tout de suite » opens the ready-made Characters on parchment", async () => {
	const q = renderGamebook();
	fireEvent.click(
		await q.findByRole("button", { name: "Je veux jouer tout de suite" }),
	);
	expect(q.getByRole("heading", { level: 1 }).textContent).toBe(
		"Je veux jouer tout de suite",
	);
	expect(q.container.querySelector("[data-slot=parchment]")).not.toBeNull();
	const play = q.getAllByRole("button", { name: "Jouer ce personnage" });
	expect((play[0] as HTMLButtonElement).disabled).toBe(true);
	fireEvent.change(q.getByLabelText("Nom du personnage"), {
		target: { value: "Bran" },
	});
	fireEvent.click(play[0] as HTMLElement);
	await new Promise((r) => setTimeout(r, 0));
	expect(calls.adopt[0]).toMatchObject({ campaignId: "camp-1", name: "Bran" });

	fireEvent.click(q.getByRole("button", { name: "Retour au récit" }));
	expect(q.getByText("Page 1 sur 5")).toBeTruthy();
});

test("the missing-Campaign message sits on the same parchment", async () => {
	const q = renderGamebook(NoCampaign);
	const heading = await q.findByRole("heading", { level: 1 });
	expect(heading.textContent).toBe("Aucune Campagne indiquée");
	expect(
		q
			.getByRole("link", { name: "Retour au tableau de bord" })
			.getAttribute("href"),
	).toBe("/dashboard");
	expect(
		q.container
			.querySelector("[data-slot=parchment]")
			?.getAttribute("data-variant"),
	).toBe("ornate");
});
