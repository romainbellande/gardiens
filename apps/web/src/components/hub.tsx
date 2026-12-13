import { Button, buttonVariants } from "@gardiens/ui/components/button";
import { Frame, Parchment } from "@gardiens/ui/components/frame";
import { Input } from "@gardiens/ui/components/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { trpc } from "@/utils/trpc";

/** Main-menu column: « Mondes » is the current page, « Campagnes » jumps to the Campaign list. */
function HubMenu() {
	return (
		<Frame variant="ornate" className="p-5 md:w-64 md:shrink-0">
			<nav aria-label="Menu principal">
				<p className="eyebrow mb-3">Menu</p>
				<ul className="grid gap-2">
					<li>
						<span
							aria-current="page"
							className="border-gold bg-secondary font-display flex min-h-11 items-center rounded-sm border px-3 tracking-wide"
						>
							Mondes
						</span>
					</li>
					<li>
						<a
							href="#mes-campagnes"
							className="border-border font-display hover:bg-secondary flex min-h-11 items-center rounded-sm border px-3 tracking-wide"
						>
							Campagnes
						</a>
					</li>
				</ul>
			</nav>
		</Frame>
	);
}

/** « Mes Mondes »: the World rows and the « Nouveau Monde » form. */
function WorldPanel() {
	const queryClient = useQueryClient();
	const [name, setName] = useState("");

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
		<Parchment variant="ornate" className="min-w-0 flex-1 px-5 py-6 sm:px-8">
			<section aria-labelledby="mes-mondes">
				<h1 id="mes-mondes" className="text-2xl leading-tight">
					Mes Mondes
				</h1>
				<div aria-hidden="true" className="divider">
					<span>❦</span>
				</div>
				<ul className="grid gap-2">
					{worlds.data?.map((w) => (
						<li
							key={w.id}
							className="frame-restrained flex flex-wrap items-center justify-between gap-3 px-4 py-2"
						>
							<span className="min-w-0 font-serif text-lg wrap-anywhere">
								{w.name}
							</span>
							<Link
								to="/worlds/$worldId"
								params={{ worldId: w.id }}
								aria-label={`Ouvrir ${w.name}`}
								className={buttonVariants({ variant: "outline" })}
							>
								Ouvrir
							</Link>
						</li>
					))}
				</ul>
				<form
					className="mt-5 flex flex-wrap gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						if (name.trim()) create.mutate({ name });
					}}
				>
					<Input
						className="min-w-0 flex-1 basis-48"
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
		</Parchment>
	);
}

/** « Mes Campagnes »: the Campaigns the caller plays in; a started one opens its play screen. */
function CampaignPanel() {
	const campaigns = useQuery(trpc.campaign.list.queryOptions());
	return (
		<Parchment variant="ornate" className="min-w-0 flex-1 px-5 py-6 sm:px-8">
			<section aria-labelledby="mes-campagnes">
				<h2 id="mes-campagnes" className="text-2xl leading-tight">
					Mes Campagnes
				</h2>
				<div aria-hidden="true" className="divider">
					<span>❦</span>
				</div>
				{campaigns.data?.length === 0 && (
					<p className="italic">Aucune Campagne pour l'instant.</p>
				)}
				<ul className="grid gap-2">
					{campaigns.data?.map((c) => (
						<li
							key={c.id}
							className="frame-restrained flex flex-wrap items-center justify-between gap-3 px-4 py-2"
						>
							<span className="min-w-0 font-serif text-lg wrap-anywhere">
								{c.name}
							</span>
							{c.status === "playing" ? (
								<Link
									to="/campaigns/$campaignId/play"
									params={{ campaignId: c.id }}
									aria-label={`Jouer ${c.name}`}
									className={buttonVariants({ variant: "outline" })}
								>
									Jouer
								</Link>
							) : (
								<span className="text-muted-foreground text-sm">
									pas encore commencée
								</span>
							)}
						</li>
					))}
				</ul>
			</section>
		</Parchment>
	);
}

/** The hub (`/dashboard`): menu column beside « Mes Mondes », stacked on phones. */
export function Hub() {
	return (
		<main className="screen-enter mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 md:flex-row md:items-start md:py-8">
			<HubMenu />
			<div className="flex min-w-0 flex-1 flex-col gap-6">
				<WorldPanel />
				<CampaignPanel />
			</div>
		</main>
	);
}
