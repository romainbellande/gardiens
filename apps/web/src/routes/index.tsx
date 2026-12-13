import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
	component: HomeComponent,
});

// Temporary placeholder until the title screen lands.
function HomeComponent() {
	return (
		<main className="container mx-auto max-w-3xl space-y-4 px-4 py-6">
			<h1 className="text-2xl font-bold">Gardiens</h1>
			<p className="text-muted-foreground">
				Un jeu de rôle textuel mené par un Maître du Jeu.
			</p>
			<div className="flex flex-wrap gap-4">
				<Link to="/login" className="underline">
					Se connecter
				</Link>
				<Link to="/legal" className="underline">
					À propos / Mentions légales
				</Link>
			</div>
		</main>
	);
}
