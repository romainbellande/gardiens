import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { Workspace } from "@/components/lore/workspace";
import { trpc } from "@/utils/trpc";

export const Route = createFileRoute("/_auth/worlds/$worldId")({
	component: WorldWorkspace,
});

function WorldWorkspace() {
	const { worldId } = Route.useParams();
	const { session } = Route.useRouteContext();
	const worlds = useQuery(trpc.world.list.queryOptions());
	const world = worlds.data?.find((w) => w.id === worldId);
	const me = session.data?.user;

	if (worlds.isLoading) return <p className="p-4">Chargement…</p>;
	if (!world || !me) return <p className="p-4">Monde introuvable.</p>;
	return <Workspace worldId={worldId} worldName={world.name} meId={me.id} />;
}
