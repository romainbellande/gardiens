import { Link } from "@tanstack/react-router";

/** Shown instead of the Author workspace below 1024 px. */
export function DesktopOnlyNotice() {
	return (
		<div className="grid place-items-center p-6">
			<section
				aria-labelledby="desktop-only-title"
				className="frame-restrained max-w-md p-6 text-center"
			>
				<h2 id="desktop-only-title" className="text-gold-hi mb-2 text-xl">
					Poste de bureau requis
				</h2>
				<p className="mb-4">
					L'atelier de l'Auteur demande un écran d'au moins 1024 px de large.
				</p>
				<Link to="/dashboard" className="underline underline-offset-2">
					Retour au hub
				</Link>
			</section>
		</div>
	);
}
