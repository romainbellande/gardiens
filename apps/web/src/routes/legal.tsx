import { Parchment } from "@gardiens/ui/components/frame";
import { createFileRoute } from "@tanstack/react-router";

import {
	ADAPTATION_NOTE_FR,
	CC_BY_URL,
	LEGAL_INTRO_FR,
	SRD_ATTRIBUTION_PREFIX_EN,
	SRD_URL,
} from "@/lib/legal";

export const Route = createFileRoute("/legal")({
	component: LegalPage,
});

function LegalPage() {
	return (
		<main className="screen-enter mx-auto w-full max-w-3xl px-3 py-6 sm:px-4">
			<Parchment className="px-5 py-7 sm:px-10">
				<h1 className="text-2xl">À propos / Mentions légales</h1>
				<div aria-hidden="true" className="divider">
					<span>❦</span>
				</div>
				<div className="reading space-y-4 break-words">
					<p>{LEGAL_INTRO_FR}</p>
					<blockquote lang="en">
						{SRD_ATTRIBUTION_PREFIX_EN}
						<a href={SRD_URL} rel="noreferrer" target="_blank">
							{SRD_URL}
						</a>
						.
					</blockquote>
					<p>
						Licence :{" "}
						<a href={CC_BY_URL} rel="noreferrer" target="_blank">
							CC-BY-4.0
						</a>
					</p>
					<p>{ADAPTATION_NOTE_FR}</p>
				</div>
			</Parchment>
		</main>
	);
}
