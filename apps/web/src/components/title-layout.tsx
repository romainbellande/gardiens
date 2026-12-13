import { Link } from "@tanstack/react-router";

/**
 * Logged-out shell: night backdrop, centred content and a footer with the
 * legal link. Replaces the top bar on `/` and `/login`.
 */
export default function TitleLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<div className="title-backdrop flex min-h-svh flex-col">
			<main className="screen-enter flex flex-1 flex-col items-center justify-center px-4 py-8">
				{children}
			</main>
			<footer className="px-4 py-4 text-center">
				<Link
					to="/legal"
					className="text-muted-foreground hover:text-gold-hi rounded-sm text-sm no-underline hover:underline"
				>
					À propos / Mentions légales
				</Link>
			</footer>
		</div>
	);
}
