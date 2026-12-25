import { Toaster } from "@gardiens/ui/components/sonner";
import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	useRouter,
} from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import Footer from "@/components/footer";
import Header from "@/components/header";
import { ThemeProvider } from "@/components/theme-provider";
import type { trpc } from "@/utils/trpc";

import "../index.css";

export interface RouterAppContext {
	trpc: typeof trpc;
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterAppContext>()({
	component: RootComponent,
	head: () => ({
		meta: [
			{ title: "Gardiens" },
			{
				name: "description",
				content:
					"Créez votre personnage et vivez une aventure écrite pour lui, choix après choix.",
			},
		],
	}),
});

function RootComponent() {
	const router = useRouter();
	const main = useRef<HTMLElement>(null);

	// Without a page load, assistive technology needs the focus moved to notice
	// that the screen changed.
	useEffect(
		() =>
			router.subscribe("onRendered", ({ fromLocation, pathChanged }) => {
				if (fromLocation && pathChanged)
					main.current?.focus({ preventScroll: true });
			}),
		[router],
	);

	return (
		<>
			<HeadContent />
			<ThemeProvider
				attribute="class"
				defaultTheme="system"
				disableTransitionOnChange
				storageKey="vite-ui-theme"
			>
				<div className="flex min-h-svh flex-col">
					<a
						href="#contenu"
						className="bg-background sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-3 focus:underline"
					>
						Aller au contenu
					</a>
					<Header />
					<main
						ref={main}
						id="contenu"
						tabIndex={-1}
						className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 outline-none sm:py-14"
					>
						<Outlet />
					</main>
					<Footer />
				</div>
				<Toaster containerAriaLabel="Notifications" />
			</ThemeProvider>
		</>
	);
}
