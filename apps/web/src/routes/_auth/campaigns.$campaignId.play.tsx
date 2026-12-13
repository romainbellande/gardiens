import { createFileRoute } from "@tanstack/react-router";

import { PlayScreen } from "@/components/play/play-screen";

export const Route = createFileRoute("/_auth/campaigns/$campaignId/play")({
	component: Play,
	staticData: { compactShell: true },
});

function Play() {
	const { campaignId } = Route.useParams();
	return <PlayScreen campaignId={campaignId} />;
}
