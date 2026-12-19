import type { AppRouter } from "@gardiens/api/routers/index";
import { Button } from "@gardiens/ui/components/button";
import type { inferRouterOutputs } from "@trpc/server";

/** One unresolved item, as `promotion.waiting` returns it. */
export type WaitingItem =
	inferRouterOutputs<AppRouter>["promotion"]["waiting"]["items"][number];

type Props = {
	items: WaitingItem[];
	/** An ended Campaign: items are shown but cannot be resolved. */
	readOnly: boolean;
	busy: boolean;
	onKeep: (id: string) => void;
	onTake: (id: string) => void;
	onOpen: (path: string) => void;
};

function ConflictText({ label, lines }: { label: string; lines: string[] }) {
	return (
		<div className="grid min-w-0 gap-1">
			<h4 className="text-muted-foreground text-xs">{label}</h4>
			<pre className="bg-muted overflow-x-auto p-2 text-xs whitespace-pre-wrap">
				{lines.length ? lines.join("\n") : <em>(supprimé)</em>}
			</pre>
		</div>
	);
}

/**
 * "Waiting for an Author": the Campaign's open Inheritance conflicts. Keep leaves the Campaign's
 * text; Take puts the World's text in place of the conflicting chunk.
 */
export function WaitingList({
	items,
	readOnly,
	busy,
	onKeep,
	onTake,
	onOpen,
}: Props) {
	return (
		<section
			className="grid min-h-0 content-start gap-3 overflow-y-auto p-4"
			aria-labelledby="waiting-heading"
		>
			<h2 id="waiting-heading" className="font-display text-lg">
				En attente d'un Auteur{" "}
				<span className="text-gold-hi">({items.length})</span>
			</h2>
			{readOnly && (
				<p role="status" className="text-muted-foreground text-sm">
					Campagne terminée : les éléments restent visibles mais ne peuvent plus
					être résolus.
				</p>
			)}
			{items.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					Rien n'attend un Auteur.
				</p>
			) : (
				<ul className="grid gap-3">
					{items.map((item) => (
						<li key={item.id} className="grid gap-2 border p-3 text-sm">
							<div className="flex items-center gap-2">
								<span className="font-medium">Conflit d'Héritage</span>
								<button
									type="button"
									className="truncate font-mono underline-offset-2 hover:underline"
									onClick={() => onOpen(item.path)}
								>
									{item.path}
								</button>
							</div>
							<div className="grid grid-cols-2 gap-2">
								<ConflictText
									label="Texte de la Campagne"
									lines={item.campaign}
								/>
								<ConflictText label="Texte du Monde" lines={item.world} />
							</div>
							<div className="flex flex-wrap gap-2">
								<Button
									size="sm"
									variant="outline"
									disabled={readOnly || busy}
									onClick={() => onKeep(item.id)}
								>
									Garder le texte de la Campagne
								</Button>
								<Button
									size="sm"
									disabled={readOnly || busy}
									onClick={() => onTake(item.id)}
								>
									Prendre le texte du Monde
								</Button>
							</div>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
