import { createFileRoute } from "@tanstack/react-router";

import { Gamebook, NoCampaign } from "@/components/character/gamebook";

export const Route = createFileRoute("/_auth/characters/new")({
	validateSearch: (search: Record<string, unknown>) => ({
		campaignId: typeof search.campaignId === "string" ? search.campaignId : "",
	}),
	component: NewCharacter,
});

function NewCharacter() {
	const { campaignId } = Route.useSearch();
	if (!campaignId) return <NoCampaign />;
	return <Gamebook campaignId={campaignId} />;
}
