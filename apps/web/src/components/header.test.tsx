import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render, within } from "@testing-library/react";

type Session = { user: { name: string; email: string } } | null;
let session: Session = null;

mock.module("@/lib/auth-client", () => ({
	authClient: {
		useSession: () => ({ data: session, isPending: false }),
		signOut: () => {},
	},
}));

const { default: Header } = await import("./header");

beforeEach(() => {
	session = null;
});
afterEach(cleanup);

function renderHeader(props: { compact?: boolean } = {}) {
	const router = createRouter({
		routeTree: createRootRoute({ component: () => <Header {...props} /> }),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	return render(<RouterProvider router={router} />);
}

test("logged in: emblem and wordmark link to the hub, legal link and user menu", async () => {
	session = { user: { name: "Élise", email: "elise@exemple.fr" } };
	const { findByRole, getByRole, queryByRole } = renderHeader();

	const home = await findByRole("link", { name: "GARDIENS" });
	expect(home.getAttribute("href")).toBe("/dashboard");
	expect(home.querySelector("svg")).not.toBeNull();

	const legal = getByRole("link", { name: "À propos / Mentions légales" });
	expect(legal.getAttribute("href")).toBe("/legal");

	expect(queryByRole("link", { name: "Accueil" })).toBeNull();
	expect(queryByRole("link", { name: "Tableau de bord" })).toBeNull();

	const trigger = getByRole("button", { name: /Élise/ });
	fireEvent.click(trigger);
	const menu = await findByRole("menu");
	expect(within(menu).getByText("elise@exemple.fr")).toBeTruthy();
	expect(
		within(menu).getByRole("menuitem", { name: "Déconnexion" }),
	).toBeTruthy();
});

test("logged out: the legal link stays reachable, no user menu", async () => {
	const { findByRole, queryByRole } = renderHeader();

	const legal = await findByRole("link", {
		name: "À propos / Mentions légales",
	});
	expect(legal.getAttribute("href")).toBe("/legal");
	expect(await findByRole("link", { name: "GARDIENS" })).toBeTruthy();
	expect(queryByRole("button")).toBeNull();
});

test("the compact variant is a shorter bar", async () => {
	const { findByRole } = renderHeader({ compact: true });
	const bar = await findByRole("banner");
	expect(bar.getAttribute("data-compact")).toBe("true");
});
