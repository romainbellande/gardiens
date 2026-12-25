import { buttonVariants } from "@gardiens/ui/components/button";
import { createFileRoute, Link } from "@tanstack/react-router";

import { fetchLores } from "@/lib/lores";

export const Route = createFileRoute("/_auth/adventures/new/")({
	loader: fetchLores,
	head: () => ({ meta: [{ title: "Choisir un monde – Gardiens" }] }),
	component: LoreChoicePage,
});

function LoreChoicePage() {
	const lores = Route.useLoaderData();

	return (
		<div className="flex flex-col gap-10">
			<div className="flex flex-col gap-3">
				<h1 className="text-3xl font-medium">Choisissez un monde</h1>
				<p className="text-story max-w-measure font-serif">
					Votre personnage viendra de ce monde, et votre histoire s’y déroulera.
				</p>
			</div>
			<ul className="flex flex-col gap-6">
				{lores.map(({ slug, title, pitch }) => (
					<li
						key={slug}
						className="bg-card flex flex-col items-start gap-5 border p-5 sm:p-8"
					>
						<h2 className="text-2xl font-medium">{title}</h2>
						<p className="text-story max-w-measure font-serif">{pitch}</p>
						<Link
							to="/adventures/new/$lore"
							params={{ lore: slug }}
							className={buttonVariants()}
							aria-label={`Choisir ce monde : ${title}`}
						>
							Choisir ce monde
						</Link>
					</li>
				))}
			</ul>
		</div>
	);
}
