import { Button } from "@gardiens/ui/components/button";
import { Input } from "@gardiens/ui/components/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { trpc } from "@/utils/trpc";

export const Route = createFileRoute("/_auth/dashboard")({
	component: RouteComponent,
});

function RouteComponent() {
	const { session } = Route.useRouteContext();
	const queryClient = useQueryClient();
	const [name, setName] = useState("");

	const privateData = useQuery(trpc.privateData.queryOptions());
	const worlds = useQuery(trpc.world.list.queryOptions());
	const create = useMutation(
		trpc.world.create.mutationOptions({
			onSuccess: () => {
				setName("");
				void queryClient.invalidateQueries({
					queryKey: trpc.world.list.queryKey(),
				});
			},
		}),
	);

	return (
		<div className="grid gap-4 p-4">
			<h1>Tableau de bord</h1>
			<p>Bienvenue {session.data?.user.name}</p>
			<p>API : {privateData.data?.message}</p>
			<section className="grid max-w-md gap-2">
				<h2 className="font-medium">Mes Mondes</h2>
				<ul>
					{worlds.data?.map((w) => (
						<li key={w.id}>
							<Link
								to="/worlds/$worldId"
								params={{ worldId: w.id }}
								className="underline"
							>
								{w.name}
							</Link>
						</li>
					))}
				</ul>
				<form
					className="flex gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						if (name.trim()) create.mutate({ name });
					}}
				>
					<Input
						value={name}
						onChange={(e) => setName(e.target.value)}
						placeholder="Nom du nouveau Monde"
						aria-label="Nom du nouveau Monde"
					/>
					<Button type="submit" disabled={create.isPending}>
						+ Nouveau Monde
					</Button>
				</form>
			</section>
		</div>
	);
}
