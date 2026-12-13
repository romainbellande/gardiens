import { afterEach, expect, mock, test } from "bun:test";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render } from "@testing-library/react";

mock.module("@/lib/auth-client", () => ({
	authClient: {
		useSession: () => ({ data: null, isPending: false }),
		signOut: () => {},
	},
}));

const { default: Header } = await import("./header");

afterEach(cleanup);

test("header links to the legal page", async () => {
	const router = createRouter({
		routeTree: createRootRoute({ component: Header }),
		history: createMemoryHistory({ initialEntries: ["/"] }),
	});
	const { findByRole } = render(<RouterProvider router={router} />);

	const link = await findByRole("link", {
		name: "À propos / Mentions légales",
	});
	expect(link.getAttribute("href")).toBe("/legal");
});
