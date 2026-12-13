import { Toaster } from "@gardiens/ui/components/sonner";
import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	useMatches,
} from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import Header from "@/components/header";
import type { trpc } from "@/utils/trpc";

import "../index.css";

// `import.meta.env.DEV` is statically false in production builds, so the
// devtools chunks are never emitted there.
const Devtools = import.meta.env.DEV
	? lazy(async () => {
			const [{ TanStackRouterDevtools }, { ReactQueryDevtools }] =
				await Promise.all([
					import("@tanstack/react-router-devtools"),
					import("@tanstack/react-query-devtools"),
				]);
			return {
				default: () => (
					<>
						<TanStackRouterDevtools position="bottom-left" />
						<ReactQueryDevtools
							position="bottom"
							buttonPosition="bottom-right"
						/>
					</>
				),
			};
		})
	: null;

declare module "@tanstack/react-router" {
	interface StaticDataRouteOption {
		/** Render the compact-height top bar (Author workspace). */
		compactShell?: boolean;
		/** Logged-out screens: no top bar, they carry their own footer. */
		bareShell?: boolean;
	}
}

export interface RouterAppContext {
	trpc: typeof trpc;
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterAppContext>()({
	component: RootComponent,
	head: () => ({
		meta: [
			{
				title: "Gardiens",
			},
			{
				name: "description",
				content:
					"Gardiens, un jeu de rôle textuel où un Maître du Jeu mène vos Campagnes dans des Mondes que vous écrivez.",
			},
		],
		links: [
			{
				rel: "icon",
				href: "/favicon.ico",
			},
		],
	}),
});

function RootComponent() {
	const compactShell = useMatches({
		select: (matches) => matches.some((m) => m.staticData.compactShell),
	});
	const bareShell = useMatches({
		select: (matches) => matches.some((m) => m.staticData.bareShell),
	});
	return (
		<>
			<HeadContent />
			{/* minmax(0,1fr): an implicit auto column would grow to the header's
			    min-content (nowrap name and legal link) and overflow phones. */}
			{bareShell ? (
				<Outlet />
			) : (
				<div className="grid h-svh grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr]">
					<Header compact={compactShell} />
					<Outlet />
				</div>
			)}
			<Toaster richColors />
			{Devtools && (
				<Suspense>
					<Devtools />
				</Suspense>
			)}
		</>
	);
}
