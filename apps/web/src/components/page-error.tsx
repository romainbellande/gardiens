import { Button, buttonVariants } from "@gardiens/ui/components/button";
import { Link, useRouter } from "@tanstack/react-router";

export function PageError() {
	const router = useRouter();

	return (
		<div role="alert" className="flex flex-col items-start gap-6">
			<h1 className="text-3xl font-medium">La page n’a pas pu s’afficher</h1>
			<p className="text-story max-w-measure font-serif">
				Le serveur ne répond pas ou a rencontré un problème. Vérifiez votre
				connexion, puis réessayez.
			</p>
			<Button onClick={() => router.invalidate()}>Réessayer</Button>
		</div>
	);
}

export function NotFoundPage() {
	return (
		<div className="flex flex-col items-start gap-6">
			<h1 className="text-3xl font-medium">Cette page n’existe pas</h1>
			<p className="text-story max-w-measure font-serif">
				Le lien est peut-être erroné, ou la page a été déplacée.
			</p>
			<Link to="/" className={buttonVariants()}>
				Revenir à vos aventures
			</Link>
		</div>
	);
}
