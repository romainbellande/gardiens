import { createFileRoute } from "@tanstack/react-router";

import { Gamebook } from "@/components/character/gamebook";

export const Route = createFileRoute("/_auth/characters/new")({
	validateSearch: (search: Record<string, unknown>) => ({
		campaignId: typeof search.campaignId === "string" ? search.campaignId : "",
	}),
	component: NewCharacter,
});

function NewCharacter() {
	const { campaignId } = Route.useSearch();
	if (!campaignId) return <p className="p-6">Aucune Campagne indiquée.</p>;
	return <Gamebook campaignId={campaignId} />;
}
