import { SheetTrigger } from "@gardiens/ui/components/sheet";
import { TriangleAlert } from "lucide-react";

import { type Hero, hasNoRoom, type Turn } from "@/lib/adventures";
import { formatList } from "@/lib/format";
import type { PanelHandle } from "./side-panel";

type Loot = Turn["loot"];

/** The Items that the last Turn brought, and those of them still to be taken. */
export function FoundLoot({
	loot,
	hero,
	inventory,
}: {
	loot: Loot;
	hero: Hero;
	/** The panel to open to sort them. */
	inventory: PanelHandle;
}) {
	const left = describeLeft(loot, hero);

	return (
		<div className="bg-card max-w-measure flex flex-col items-start gap-4 border p-5">
			<h3 className="text-xl font-medium">Vous avez trouvé</h3>
			<ul className="flex flex-col gap-3">
				{loot.map(({ id, name, description }) => (
					<li key={id} className="wrap-anywhere">
						<p className="text-lg font-medium">{name}</p>
						<p className="text-muted-foreground font-serif">{description}</p>
					</li>
				))}
			</ul>
			{left && (
				<div className="flex gap-3">
					<TriangleAlert aria-hidden className="mt-1 size-5 shrink-0" />
					<p className="min-w-0 font-medium wrap-anywhere">
						{left} Ce que vous laissez ici sera perdu dès que l’histoire
						avancera.
					</p>
				</div>
			)}
			{/* Even with nothing left to take: it gets the focus back from the panel. */}
			<SheetTrigger
				handle={inventory}
				className="text-primary focus-visible:ring-ring cursor-pointer py-1 underline underline-offset-4 outline-none focus-visible:ring-2"
			>
				Ouvrir votre inventaire
			</SheetTrigger>
		</div>
	);
}

/** The Items found earlier in the story, in little room. */
export function PastLoot({ loot }: { loot: Loot }) {
	return (
		<p className="text-muted-foreground max-w-measure text-base/relaxed wrap-anywhere">
			Vous avez trouvé :{" "}
			<span className="text-foreground font-medium">{listNames(loot)}</span>
		</p>
	);
}

/** What was found and what is still to be taken, to be heard. */
export function describeLoot(loot: Loot, hero: Hero) {
	return `Vous avez trouvé : ${listNames(loot)}. ${describeLeft(loot, hero)}`;
}

/** Which of these Items lie near the hero: they did not fit, or were put down since. */
function describeLeft(loot: Loot, hero: Hero) {
	const left = loot.filter(({ id }) =>
		hero.nearby.some((item) => item.id === id),
	);
	if (left.length === 0) return "";
	const remains = `${listNames(left)} ${left.length > 1 ? "restent" : "reste"} près de vous.`;
	return hasNoRoom(hero) ? `Vous n’avez plus de place : ${remains}` : remains;
}

function listNames(loot: Loot) {
	return formatList(loot.map(({ name }) => name));
}
