import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import ReactDOM from "react-dom/client";
import { toast } from "sonner";

import Loader from "./components/loader";
import { NotFoundPage, PageError } from "./components/page-error";
import { isUnauthorized } from "./lib/session";
import { routeTree } from "./routeTree.gen";
import { isRefused, queryClient, trpc } from "./utils/trpc";

const router = createRouter({
	routeTree,
	defaultPreload: "intent",
	scrollRestoration: true,
	defaultPendingComponent: Loader,
	defaultErrorComponent: PageError,
	defaultNotFoundComponent: NotFoundPage,
	context: { trpc, queryClient },
	Wrap: function WrapComponent({ children }: { children: React.ReactNode }) {
		return (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		);
	},
});

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}

queryClient.setDefaultOptions({
	queries: {
		retry: (failures, error) => !isRefused(error) && failures < 3,
	},
	// By default, what the Player asks for while offline waits without a word, then
	// is sent when the network is back. It has to fail at once instead, and say so.
	mutations: { networkMode: "always" },
});

// A session that ends while a page is open: running the route guards again sends
// the Player to the login page.
queryClient.getQueryCache().subscribe((event) => {
	if (event.type !== "updated" || event.action.type !== "error") return;
	if (isUnauthorized(event.action.error)) {
		router.invalidate();
		return;
	}
	if (event.query.meta?.showsItsError) return;
	toast.error("Le chargement a échoué.", {
		action: { label: "Réessayer", onClick: () => event.query.fetch() },
	});
});
queryClient.getMutationCache().subscribe((event) => {
	if (event.type !== "updated" || event.action.type !== "error") return;
	if (isUnauthorized(event.action.error)) router.invalidate();
});

const rootElement = document.getElementById("app");

if (!rootElement) {
	throw new Error("Root element not found");
}

if (!rootElement.innerHTML) {
	const root = ReactDOM.createRoot(rootElement);
	root.render(<RouterProvider router={router} />);
}
