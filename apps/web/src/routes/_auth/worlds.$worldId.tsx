import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";

import { DesktopOnlyNotice } from "@/components/lore/desktop-only";
import { Workspace } from "@/components/lore/workspace";
import { trpc } from "@/utils/trpc";

export const Route = createFileRoute("/_auth/worlds/$worldId")({
	component: WorldWorkspace,
	staticData: { compactShell: true },
});

const DESKTOP = "(min-width: 1024px)";
const subscribe = (cb: () => void) => {
	const mq = window.matchMedia(DESKTOP);
	mq.addEventListener("change", cb);
	return () => mq.removeEventListener("change", cb);
};
const useIsDesktop = () =>
	useSyncExternalStore(
		subscribe,
		() => window.matchMedia(DESKTOP).matches,
		() => true,
	);

function WorldWorkspace() {
	const isDesktop = useIsDesktop();
	const { worldId } = Route.useParams();
	const { session } = Route.useRouteContext();
	const worlds = useQuery(trpc.world.list.queryOptions());
	const world = worlds.data?.find((w) => w.id === worldId);
	const me = session.data?.user;

	if (!isDesktop) return <DesktopOnlyNotice />;
	if (worlds.isLoading) return <p className="p-4">Chargement…</p>;
	if (!world || !me) return <p className="p-4">Monde introuvable.</p>;
	return <Workspace worldId={worldId} worldName={world.name} meId={me.id} />;
}
