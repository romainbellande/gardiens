import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/credits")({
	head: () => ({ meta: [{ title: "Crédits – Gardiens" }] }),
	component: CreditsPage,
});

const linkClass =
	"text-primary focus-visible:ring-ring break-words underline underline-offset-4 outline-none focus-visible:ring-2";

function CreditsPage() {
	return (
		<article className="max-w-measure flex flex-col gap-6">
			<h1 className="text-3xl font-medium">Crédits</h1>
			<div className="text-story flex flex-col gap-5 font-serif">
				<p>
					Les règles de Gardiens reposent sur un document publié sous licence
					libre, adapté pour ce jeu.
				</p>
				{/* Prescribed wording, copied from the legal page of the official French
				SRD 5.2.1. It allows no other attribution, so keep it word for word. */}
				<p>
					Cette œuvre inclut du matériel issu du System Reference Document 5.2.1
					(« SRD 5.2.1 ») de Wizards of the Coast LLC, disponible à l’adresse{" "}
					<a href="https://www.dndbeyond.com/srd" className={linkClass}>
						https://www.dndbeyond.com/srd
					</a>
					. Le SRD 5.2.1 est régi par la Licence Creative Commons Attribution
					4.0 International, disponible à l’adresse{" "}
					<a
						href="https://creativecommons.org/licenses/by/4.0/legalcode"
						className={linkClass}
					>
						https://creativecommons.org/licenses/by/4.0/legalcode
					</a>
					.
				</p>
			</div>
		</article>
	);
}
