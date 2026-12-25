import { createFileRoute, Link, notFound } from "@tanstack/react-router";

import { fetchLores } from "@/lib/lores";

export const Route = createFileRoute("/_auth/adventures/new/$lore")({
	loader: async ({ params }) => {
		const lores = await fetchLores();
		const lore = lores.find(({ slug }) => slug === params.lore);
		if (!lore) throw notFound();
		return lore;
	},
	head: ({ loaderData }) => ({
		meta: [{ title: `${loaderData?.title ?? "Page introuvable"} – Gardiens` }],
	}),
	component: LorePage,
});

function LorePage() {
	const { title, pitch, races } = Route.useLoaderData();

	return (
		<div className="flex flex-col gap-10">
			<div className="flex flex-col items-start gap-4">
				<Link
					to="/adventures/new"
					className="text-primary focus-visible:ring-ring py-1 underline underline-offset-4 outline-none focus-visible:ring-2"
				>
					Changer de monde
				</Link>
				<h1 className="text-3xl font-medium">{title}</h1>
				<p className="text-story max-w-measure font-serif">{pitch}</p>
			</div>
			<section className="flex flex-col gap-5">
				<h2 className="text-2xl font-medium">Les peuples de ce monde</h2>
				<dl className="flex flex-col divide-y border-y">
					{races.map(({ name, description }) => (
						<div key={name} className="flex flex-col gap-1 py-4">
							<dt className="font-heading text-lg font-medium">{name}</dt>
							<dd className="max-w-measure text-muted-foreground text-base/relaxed">
								{description}
							</dd>
						</div>
					))}
				</dl>
			</section>
		</div>
	);
}
