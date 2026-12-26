import type { Action } from "@gardiens/api/hero";
import {
	ARMOURS,
	type ArmourKey,
	HEALING_POTION,
	WEAPONS,
	type WeaponKey,
} from "@gardiens/api/srd-gear";
import { Button } from "@gardiens/ui/components/button";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { HeroDetails } from "@/components/character-sheet";
import {
	adventureQuery,
	changesOf,
	type Hero,
	hasNoRoom,
	type Item,
	keepAdventure,
} from "@/lib/adventures";
import { formatDice, formatModifier } from "@/lib/format";
import { useRecentChange } from "@/lib/recent-change";
import { queryClient, trpc } from "@/utils/trpc";
import { DiceRollResult, describeDice } from "./dice-roll";
import { LeftBehind } from "./loot";
import { describeRegained } from "./round";

/** "writing" is from the request for the next Chapter to its start. */
export type Lock = "death" | "fight" | "writing";

const ACTIONS: Record<Action, { label: string; done: string }> = {
	"put-down": { label: "Poser", done: "Vous avez posé" },
	take: { label: "Prendre", done: "Vous avez pris" },
	equip: { label: "Équiper", done: "Vous avez équipé" },
	"take-off": { label: "Retirer", done: "Vous avez retiré" },
	drink: { label: "Boire", done: "Vous avez bu" },
};

/**
 * What the hero carries and what lies near them, to sort. It says by itself how each
 * action went, because nothing of the page underneath can be heard.
 */
export function Inventory({
	adventure: id,
	turn,
	hero,
	lock,
	onOvertaken,
}: {
	/** Id of the Adventure. */
	adventure: string;
	/** The Turn to play next, as the page shows it. */
	turn: number;
	hero: Hero;
	/** Why nothing can be done with the Items, if so. */
	lock?: Lock;
	/** The story had moved on elsewhere, up to this Turn. */
	onOvertaken: (turn: number) => void;
}) {
	const { queryKey } = adventureQuery(id);
	const lookForNewTurn = () => {
		const reached = queryClient.getQueryData(queryKey)?.chapter?.turn;
		if (reached && reached !== turn) onOvertaken(reached);
	};
	const handling = useMutation(
		trpc.adventure.handleItem.mutationOptions({
			scope: changesOf(id),
			onSuccess: async (changed) => {
				await keepAdventure(changed);
				lookForNewTurn();
			},
			// It may have been done all the same. Only a refusal is worth a wait: the
			// Player has to see why.
			onError: async (error) => {
				const refreshed = queryClient.invalidateQueries({ queryKey });
				if (error.data?.code !== "CONFLICT") return;
				await refreshed;
				lookForNewTurn();
			},
		}),
	);

	// Each action moves its Item, and may take the button that had the focus away.
	const carriedHeading = useRef<HTMLHeadingElement>(null);
	const nextItem = useRef<string>(undefined);
	useEffect(() => {
		if (!handling.data) return;
		const heading = nextItem.current
			? document.getElementById(headingIdOf(nextItem.current))
			: carriedHeading.current;
		heading?.focus();
	}, [handling.data]);

	// Items move up when one leaves: a second press would drink the next potion.
	const hasJustChanged = useRecentChange(handling.data);

	function handle(action: Action, item: Item, shown: Item[]) {
		if (hasJustChanged()) return;
		const index = shown.indexOf(item);
		const isLeaving = action !== "equip" && action !== "take-off";
		nextItem.current = isLeaving
			? (shown[index + 1] ?? shown[index - 1])?.id
			: item.id;
		handling.mutate({ id, item: item.id, action });
	}

	const carried = hero.carried.toSorted((a, b) => rankOf(a) - rankOf(b));
	const isFull = hasNoRoom(hero);
	const isWounded = hero.hitPoints < hero.maxHitPoints;
	const drunk =
		handling.isSuccess && handling.variables.action === "drink"
			? hero.drunk.find(({ id }) => id === handling.variables.item)
			: undefined;

	return (
		<div className="flex flex-col gap-10">
			{/* Always there, or screen readers miss the change. */}
			<div role="status" className="sr-only">
				{handling.data && (
					<p>
						{describeResult(
							handling.variables.action,
							handling.variables.item,
							handling.data.hero,
						)}
					</p>
				)}
			</div>
			{handling.isError && (
				// Under the title of the panel, however far down the Item is.
				<p
					role="alert"
					className="bg-popover text-destructive sticky top-16 z-10 -mx-4 -mt-8 border-b px-4 py-3 sm:-mx-8 sm:px-8"
				>
					{explainFailure(handling.error.data?.code)}
				</p>
			)}
			{drunk && (
				<div className="bg-popover sticky top-16 z-10 -mx-4 -mt-8 flex flex-col gap-1 border-b px-4 py-3 sm:-mx-8 sm:px-8">
					<p className="font-medium wrap-anywhere">
						{ACTIONS.drink.done} : {drunk.name}
					</p>
					<DiceRollResult roll={drunk.healing}>
						{" "}
						{describeRegained(drunk)}
					</DiceRollResult>
				</div>
			)}
			{lock === "fight" && (
				<p className="max-w-measure font-medium">
					En plein combat, vous ne pouvez que boire une potion, au moment
					d’agir.
				</p>
			)}
			{lock === "writing" && (
				<p className="max-w-measure font-medium">
					Vous avez demandé le prochain chapitre : vos affaires ne bougent plus
					avant qu’il commence.
				</p>
			)}
			<dl className="grid grid-cols-2 gap-6">
				<HeroDetails hero={hero} />
			</dl>
			<section className="flex flex-col gap-4">
				<div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
					<h2
						ref={carriedHeading}
						tabIndex={-1}
						className="focus-visible:ring-ring scroll-mt-20 text-2xl font-medium outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
					>
						Avec vous
					</h2>
					<p className="text-muted-foreground tabular-nums">
						{describePlaces(hero)}
					</p>
				</div>
				<ul className="divide-y border-y">
					{carried.map((item) => (
						<ItemRow
							key={item.id}
							item={item}
							actions={lock ? [] : actionsOn(item, isWounded)}
							isDisabled={handling.isPending}
							onAction={(action) => handle(action, item, carried)}
						/>
					))}
				</ul>
			</section>
			{hero.nearby.length > 0 && (
				<section className="flex flex-col gap-4">
					<h2 className="text-2xl font-medium">Près de vous</h2>
					{lock !== "death" && (
						<LeftBehind>
							Ce que vous laissez ici sera perdu dès que l’histoire avancera.
						</LeftBehind>
					)}
					{!lock && isFull && (
						<p className="max-w-measure">
							Vous n’avez plus de place. Posez un objet pour en prendre un
							autre.
						</p>
					)}
					<ul className="divide-y border-y">
						{hero.nearby.map((item) => (
							<ItemRow
								key={item.id}
								item={item}
								actions={lock || isFull ? [] : ["take"]}
								isDisabled={handling.isPending}
								onAction={(action) => handle(action, item, hero.nearby)}
							/>
						))}
					</ul>
				</section>
			)}
		</div>
	);
}

function ItemRow({
	item,
	actions,
	isDisabled,
	onAction,
}: {
	item: Item;
	actions: Action[];
	isDisabled: boolean;
	onAction: (action: Action) => void;
}) {
	const { id, kind, name, description, isEquipped } = item;

	return (
		<li className="flex flex-col gap-3 py-5">
			<div className="flex flex-col gap-1">
				<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
					<h3
						id={headingIdOf(id)}
						tabIndex={-1}
						className="focus-visible:ring-ring min-w-0 scroll-mt-40 scroll-mb-40 text-lg font-medium wrap-anywhere outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
					>
						{name}
					</h3>
					{isEquipped && (
						<p className="bg-secondary px-2 text-sm/relaxed font-medium">
							{kind === "weapon" ? "En main" : "Sur vous"}
						</p>
					)}
				</div>
				<p className="tabular-nums">{describeEffect(item)}</p>
				<p className="text-muted-foreground max-w-measure font-serif wrap-anywhere">
					{description}
				</p>
			</div>
			{actions.length > 0 && (
				<div className="flex flex-wrap gap-3">
					{actions.map((action) => (
						<Button
							key={action}
							variant="outline"
							aria-label={`${ACTIONS[action].label} : ${name}`}
							disabled={isDisabled}
							focusableWhenDisabled
							onClick={() => onAction(action)}
						>
							{ACTIONS[action].label}
						</Button>
					))}
				</div>
			)}
		</li>
	);
}

function headingIdOf(item: string) {
	return `item-${item}`;
}

/** The weapon in hand first, then the armour worn, then the rest as it came. */
function rankOf({ kind, isEquipped }: Item) {
	if (!isEquipped) return 2;
	return kind === "weapon" ? 0 : 1;
}

/** What can be done with an Item that the hero carries. */
function actionsOn({ kind, isEquipped }: Item, isWounded: boolean): Action[] {
	if (isEquipped) return kind === "armour" ? ["take-off"] : [];
	switch (kind) {
		case "weapon":
		case "armour":
			return ["equip", "put-down"];
		case "potion":
			return isWounded ? ["drink", "put-down"] : ["put-down"];
		case "story":
			return ["put-down"];
	}
}

/** What an Item is worth in the rules, to compare it with another. */
function describeEffect(item: Item) {
	switch (item.kind) {
		case "weapon":
			return describeWeapon(item.key);
		case "armour":
			return describeArmour(item.key);
		case "potion":
			return `Rend ${formatDice(HEALING_POTION.healing, HEALING_POTION.healingBonus)} points de vie si vous en avez perdu`;
		case "story":
			return "Peut rendre un choix possible";
	}
}

function describeWeapon(key: WeaponKey) {
	const { damage, isFinesse } = WEAPONS[key];
	const text = `Dégâts : ${formatDice(damage)}`;
	return isFinesse ? `${text}, avec la Force ou la Dextérité` : text;
}

function describeArmour(key: ArmourKey) {
	const { armourClass, category } = ARMOURS[key];
	const text = `Classe d’armure : ${armourClass}`;
	switch (category) {
		case "light":
			return `${text} + Dextérité`;
		case "medium":
			return `${text} + Dextérité, 2 au plus`;
		case "heavy":
			return text;
	}
}

function describePlaces({ carried: { length }, capacity }: Hero) {
	return `${length} ${length > 1 ? "places prises" : "place prise"} sur ${capacity}`;
}

/** What an action did, to be heard. */
function describeResult(action: Action, id: string, hero: Hero) {
	const drunk = hero.drunk.find((it) => it.id === id);
	if (action === "drink" && drunk) {
		return `${ACTIONS.drink.done} : ${drunk.name}. ${describeDice(drunk.healing)} ${describeRegained(drunk)}. Vous en avez ${hero.hitPoints} sur ${hero.maxHitPoints}.`;
	}
	const item = [...hero.carried, ...hero.nearby].find((it) => it.id === id);
	const done = `${ACTIONS[action].done} : ${item?.name}.`;
	if (action === "put-down" || action === "take")
		return `${done} ${describePlaces(hero)}.`;
	return item?.kind === "weapon"
		? `${done} Attaque : ${formatModifier(hero.attackBonus)}. Dégâts : ${formatDice(hero.damage, hero.damageBonus)}.`
		: `${done} Classe d’armure : ${hero.armourClass}.`;
}

function explainFailure(code?: string) {
	switch (code) {
		case undefined:
			return "Le serveur n’a pas répondu. Vérifiez votre connexion, puis réessayez.";
		case "CONFLICT":
			return "Vos affaires avaient déjà changé, peut-être dans un autre onglet. Les voici à jour.";
		default:
			return "Cela n’a pas pu être fait. Réessayez dans un instant.";
	}
}
