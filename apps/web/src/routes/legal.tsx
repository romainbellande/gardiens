import { createFileRoute } from "@tanstack/react-router";

import {
	ADAPTATION_NOTE_FR,
	CC_BY_URL,
	LEGAL_INTRO_FR,
	SRD_ATTRIBUTION_EN,
	SRD_URL,
} from "@/lib/legal";

export const Route = createFileRoute("/legal")({
	component: LegalPage,
});

function LegalPage() {
	return (
		<main className="container mx-auto max-w-3xl space-y-4 px-4 py-6">
			<h1 className="text-2xl font-bold">À propos / Mentions légales</h1>
			<p>{LEGAL_INTRO_FR}</p>
			<blockquote className="border-l-2 pl-4 italic">
				{SRD_ATTRIBUTION_EN.split(SRD_URL)[0]}
				<a
					className="underline"
					href={SRD_URL}
					rel="noreferrer"
					target="_blank"
				>
					{SRD_URL}
				</a>
				.
			</blockquote>
			<p>
				Licence :{" "}
				<a
					className="underline"
					href={CC_BY_URL}
					rel="noreferrer"
					target="_blank"
				>
					CC-BY-4.0
				</a>
			</p>
			<p>{ADAPTATION_NOTE_FR}</p>
		</main>
	);
}
