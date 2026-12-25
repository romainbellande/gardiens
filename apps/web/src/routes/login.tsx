import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import z from "zod";

import SignInForm from "@/components/sign-in-form";
import { fetchPlayer, hasSessionExpired, markSignedIn } from "@/lib/session";

const searchSchema = z.object({
	// Where to go after signing in. A path of this app only, never another site.
	redirect: z
		.string()
		.regex(/^\/(?![/\\])/)
		.optional()
		.catch(undefined),
});

export const Route = createFileRoute("/login")({
	validateSearch: searchSchema,
	beforeLoad: async ({ search }) => {
		// With the server down, show the form: signing in reports the problem.
		const player = await fetchPlayer().catch(() => undefined);
		if (player) throw redirect({ href: search.redirect ?? "/" });
		return { sessionExpired: player === null && hasSessionExpired() };
	},
	head: () => ({ meta: [{ title: "Connexion – Gardiens" }] }),
	component: LoginPage,
});

function LoginPage() {
	const router = useRouter();
	const { queryClient, sessionExpired } = Route.useRouteContext();
	const search = Route.useSearch();

	return (
		<div className="mx-auto flex w-full max-w-sm flex-col gap-8">
			<div className="flex flex-col gap-3">
				<h1 className="text-3xl font-medium">Connexion</h1>
				<p className="text-story font-serif">
					{sessionExpired
						? "Votre session a expiré. Reconnectez-vous pour continuer."
						: "Retrouvez votre histoire à la page où vous l’avez laissée."}
				</p>
			</div>
			<SignInForm
				onSignedIn={() => {
					markSignedIn();
					// Drops what a previous Player may have loaded in this tab.
					queryClient.clear();
					router.clearCache();
					router.history.replace(search.redirect ?? "/");
				}}
			/>
		</div>
	);
}
