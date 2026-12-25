import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_auth/adventures/new/$lore/")({
	beforeLoad: ({ params }) => {
		throw redirect({
			to: "/adventures/new/$lore/character/$step",
			params: { ...params, step: "race" },
			replace: true,
		});
	},
});
