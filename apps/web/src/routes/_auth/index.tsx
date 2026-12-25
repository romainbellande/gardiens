import { buttonVariants } from "@gardiens/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@gardiens/ui/components/empty";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_auth/")({
	head: () => ({ meta: [{ title: "Vos aventures – Gardiens" }] }),
	component: HomePage,
});

function HomePage() {
	return (
		<div className="flex flex-col gap-8">
			<h1 className="text-3xl font-medium">Vos aventures</h1>
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>
						<h2>Aucune aventure pour l’instant</h2>
					</EmptyTitle>
					<EmptyDescription>
						La première page reste à écrire. Vos aventures apparaîtront ici dès
						que vous en aurez commencé une.
					</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Link to="/adventures/new" className={buttonVariants()}>
						Commencer une aventure
					</Link>
				</EmptyContent>
			</Empty>
		</div>
	);
}
