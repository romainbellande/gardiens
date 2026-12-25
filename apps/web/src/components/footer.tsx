import { Link } from "@tanstack/react-router";

export default function Footer() {
	return (
		<footer className="border-t">
			<div className="mx-auto flex max-w-3xl px-4 py-4">
				<Link
					to="/credits"
					className="text-muted-foreground hover:text-foreground focus-visible:ring-ring py-1 underline underline-offset-4 outline-none focus-visible:ring-2"
				>
					Crédits
				</Link>
			</div>
		</footer>
	);
}
