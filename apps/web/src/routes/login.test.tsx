import { afterEach, expect, mock, test } from "bun:test";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { cleanup, fireEvent, render } from "@testing-library/react";

let sessionData: unknown = null;
mock.module("@/lib/auth-client", () => ({
	authClient: {
		getSession: async () => ({ data: sessionData }),
		useSession: () => ({ data: null, isPending: false }),
		signIn: { email: async () => ({}) },
		signUp: { email: async () => ({}) },
	},
}));

const { Route: LoginRoute } = await import("./login");

afterEach(() => {
	cleanup();
	sessionData = null;
});

function mount(entry: string) {
	const root = createRootRoute();
	const login = createRoute({
		getParentRoute: () => root,
		path: "/login",
		validateSearch: LoginRoute.options.validateSearch,
		component: LoginRoute.options.component,
	});
	const router = createRouter({
		routeTree: root.addChildren([login]),
		history: createMemoryHistory({ initialEntries: [entry] }),
	});
	return { router, ...render(<RouterProvider router={router} />) };
}

test("login opens on sign-in and switches to sign-up", async () => {
	const { findByText, router } = mount("/login");

	fireEvent.click(await findByText("Pas de compte ? S'inscrire"));
	await findByText(/Déjà un compte/i);
	expect(router.state.location.search).toEqual({ mode: "signup" });
});

test("?mode=signup opens on sign-up", async () => {
	const { findByText } = mount("/login?mode=signup");
	await findByText(/Déjà un compte/i);
});

test("signed-in visitors are redirected to the dashboard", async () => {
	sessionData = { user: {} };
	const { redirectIfSignedIn } = await import("@/lib/redirect-if-signed-in");
	await expect(redirectIfSignedIn()).rejects.toMatchObject({
		options: { to: "/dashboard" },
	});
	sessionData = null;
	await expect(redirectIfSignedIn()).resolves.toBeUndefined();
});
