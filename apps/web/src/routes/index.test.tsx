import { afterEach, expect, test } from "bun:test";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render } from "@testing-library/react";

import { Route } from "./index";

afterEach(cleanup);

test("home placeholder names the game and links to login and the legal page", async () => {
	const Page = Route.options.component as () => React.JSX.Element;
	const router = createRouter({
		routeTree: createRootRoute({ component: Page }),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	const { findByRole, container } = render(<RouterProvider router={router} />);

	expect((await findByRole("heading", { level: 1 })).textContent).toBe(
		"Gardiens",
	);
	const link = await findByRole("link", {
		name: "À propos / Mentions légales",
	});
	expect(link.getAttribute("href")).toBe("/legal");
	const login = await findByRole("link", { name: "Se connecter" });
	expect(login.getAttribute("href")).toBe("/login");
	expect(container.querySelector("pre")).toBeNull();
});
