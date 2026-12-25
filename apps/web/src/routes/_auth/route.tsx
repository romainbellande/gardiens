import { createFileRoute, redirect } from "@tanstack/react-router";

import { fetchPlayer } from "@/lib/session";

/** Every page below this route needs a signed-in Player. */
export const Route = createFileRoute("/_auth")({
	beforeLoad: async ({ location }) => {
		const player = await fetchPlayer();
		if (!player) {
			throw redirect({
				to: "/login",
				search: location.href === "/" ? {} : { redirect: location.href },
			});
		}
		return { player };
	},
});
