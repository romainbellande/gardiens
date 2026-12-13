import { afterEach, expect, mock, test } from "bun:test";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render } from "@testing-library/react";

mock.module("@/lib/auth-client", () => ({
	authClient: { getSession: async () => ({ data: null }) },
}));

const { Route } = await import("./index");

afterEach(cleanup);

test("title screen shows wordmark, tagline, both buttons and the legal link", async () => {
	const Page = Route.options.component as () => React.JSX.Element;
	const router = createRouter({
		routeTree: createRootRoute({ component: Page }),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	const { findByRole, container } = render(<RouterProvider router={router} />);

	expect((await findByRole("heading", { level: 1 })).textContent).toBe(
		"GARDIENS",
	);
	const link = await findByRole("link", {
		name: "À propos / Mentions légales",
	});
	expect(link.getAttribute("href")).toBe("/legal");
	const login = await findByRole("link", { name: "Se connecter" });
	expect(login.getAttribute("href")).toBe("/login");
	const signup = await findByRole("link", { name: "Créer un compte" });
	expect(signup.getAttribute("href")).toBe("/login?mode=signup");
	expect(container.textContent).toContain(
		"Le récit s'écrit à plusieurs mains.",
	);
	expect(container.querySelector("pre")).toBeNull();
});
