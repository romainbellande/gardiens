import { SheetTrigger } from "@gardiens/ui/components/sheet";
import { TriangleAlert } from "lucide-react";

import { type FoundItem, type Hero, hasNoRoom } from "@/lib/adventures";
import { formatList } from "@/lib/format";
import { describeEffect } from "./item-effect";
import type { PanelHandle } from "./side-panel";

type NamedItem = { name: string };

/** The Items that the last Turn brought, and those of them still to be taken. */
export function FoundLoot({
	loot,
	hero,
	canTake,
	inventory,
}: {
	loot: FoundItem[];
	hero: Hero;
	/** Whether the hero can still take what they left. */
	canTake: boolean;
	/** The panel to open to sort them. */
	inventory: PanelHandle;
}) {
	const left = canTake && describeLeft(loot, hero);

	return (
		<div className="bg-card max-w-measure flex flex-col items-start gap-4 border p-5">
			<h3 className="text-xl font-medium">Vous avez trouvé</h3>
			<ul className="flex flex-col gap-3">
				{loot.map((item) => (
					<li key={item.id} className="wrap-anywhere">
						<p className="text-lg font-medium">{item.name}</p>
						<p className="tabular-nums">{describeEffect(item)}</p>
						<p className="text-muted-foreground font-serif">
							{item.description}
						</p>
					</li>
				))}
			</ul>
			{left && (
				<LeftBehind>
					{left} Ce que vous laissez ici sera perdu dès que l’histoire avancera.
				</LeftBehind>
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

/** A warning about the Items that the hero is about to lose. */
export function LeftBehind({
	id,
	children,
}: {
	id?: string;
	children: React.ReactNode;
}) {
	return (
		<div className="max-w-measure flex gap-3">
			<TriangleAlert aria-hidden className="mt-1 size-5 shrink-0" />
			<p id={id} className="min-w-0 font-medium wrap-anywhere">
				{children}
			</p>
		</div>
	);
}

/** The Items found earlier in the story, in little room. */
export function PastLoot({ loot }: { loot: FoundItem[] }) {
	return (
		<p className="text-muted-foreground max-w-measure text-base/relaxed wrap-anywhere">
			Vous avez trouvé :{" "}
			<span className="text-foreground font-medium">{listNames(loot)}</span>
		</p>
	);
}

/** What was found and what is still to be taken, to be heard. */
export function describeLoot(loot: FoundItem[], hero: Hero, canTake: boolean) {
	const bag = loot.find(({ kind }) => kind === "bag");
	const found = [
		`Vous avez trouvé : ${listNames(loot)}.`,
		bag && `${bag.name} : ${describeEffect(bag)}.`,
		canTake && describeLeft(loot, hero),
	];
	return found.filter(Boolean).join(" ");
}

/** Which of these Items lie near the hero: they did not fit, or were put down since. */
function describeLeft(loot: FoundItem[], hero: Hero) {
	const left = loot.filter(({ id }) =>
		hero.nearby.some((item) => item.id === id),
	);
	return left.length > 0 ? describeNearby(left, hero) : "";
}

/** Names Items that lie near the hero, and says so if there is no room for them. */
export function describeNearby(items: NamedItem[], hero: Hero) {
	const remains = `${listNames(items)} ${items.length > 1 ? "restent" : "reste"} près de vous.`;
	return hasNoRoom(hero) ? `Vous n’avez plus de place : ${remains}` : remains;
}

function listNames(items: NamedItem[]) {
	return formatList(items.map(({ name }) => name));
}
