import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { trpc } from "@/utils/trpc";

export const Route = createFileRoute("/_auth/dashboard")({
	component: RouteComponent,
});

function RouteComponent() {
	const { session } = Route.useRouteContext();

	const privateData = useQuery(trpc.privateData.queryOptions());

	return (
		<div>
			<h1>Tableau de bord</h1>
			<p>Bienvenue {session.data?.user.name}</p>
			<p>API : {privateData.data?.message}</p>
		</div>
	);
}
