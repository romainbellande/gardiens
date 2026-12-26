import { SPELLS, type SpellKey } from "@gardiens/api/srd-spells";
import { Button } from "@gardiens/ui/components/button";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import type { Hero, Magic } from "@/lib/adventures";
import { ignoreHeldEnter } from "@/lib/held-key";
import { heroChange } from "@/lib/hero-change";
import { useRecentChange } from "@/lib/recent-change";
import { trpc } from "@/utils/trpc";
import { DiceRollResult, describeDice } from "./dice-roll";
import type { Lock } from "./inventory";
import { describeRegained } from "./round";
import { describeSlots, describeSpell, isHealing } from "./spell-effect";

/** The spells of the hero, and those that they can cast outside a fight. */
export function Spells({
	adventure: id,
	turn,
	hero,
	magic,
	lock,
	onOvertaken,
}: {
	/** Id of the Adventure. */
	adventure: string;
	/** The Turn to play next, as the page shows it. */
	turn: number;
	hero: Hero;
	magic: Magic;
	/** Why nothing can be cast here now, if so. */
	lock?: Lock;
	/** The story had moved on elsewhere, up to this Turn. */
	onOvertaken: (turn: number) => void;
}) {
	const casting = useMutation(
		trpc.adventure.castSpell.mutationOptions(heroChange(id, turn, onOvertaken)),
	);

	// The last spell takes the button that had the focus away.
	const slots = useRef<HTMLParagraphElement>(null);
	useEffect(() => {
		if (!casting.data && !casting.error) return;
		if (document.activeElement === document.body) slots.current?.focus();
	}, [casting.data, casting.error]);

	// A second press would cast the next spell.
	const hasJustChanged = useRecentChange(casting.data);
	function cast(spell: SpellKey) {
		if (casting.isPending || hasJustChanged()) return;
		casting.mutate({ id, spell, number: magic.nextCast });
	}

	const isWounded = hero.hitPoints < hero.maxHitPoints;
	const canCast = !lock && isWounded && magic.slotsLeft > 0;
	const last = casting.isSuccess
		? magic.casts.find(({ number }) => number === casting.variables.number)
		: undefined;

	return (
		<div className="flex flex-col gap-8">
			{/* Always there, or screen readers miss the change. */}
			<div role="status" className="sr-only">
				{last && (
					<p>
						Vous avez lancé : {SPELLS[last.spell].label}.{" "}
						{describeDice(last.healing)} {describeRegained(last)}. Vous en avez{" "}
						{hero.hitPoints} sur {hero.maxHitPoints}.
					</p>
				)}
			</div>
			{casting.isError && (
				<p role="alert" className="text-destructive">
					{explainFailure(casting.error.data?.code)}
				</p>
			)}
			{last && (
				<div className="flex flex-col gap-1 border-b pb-4">
					<p className="font-medium">
						Vous avez lancé : {SPELLS[last.spell].label}
					</p>
					<DiceRollResult roll={last.healing}>
						{" "}
						{describeRegained(last)}
					</DiceRollResult>
				</div>
			)}
			<div className="max-w-measure flex flex-col gap-2">
				{lock !== "death" && (
					<p ref={slots} tabIndex={-1} className="font-medium outline-none">
						{describeSlots(magic)}
					</p>
				)}
				<p className="tabular-nums">
					{hero.hitPoints} sur {hero.maxHitPoints} points de vie
				</p>
				{lock !== "death" && (
					<p className="text-muted-foreground">{explainUse(lock)}</p>
				)}
			</div>
			<ul className="divide-y border-y">
				{magic.spells.map((key) => {
					const { label, description } = SPELLS[key];
					return (
						<li key={key} className="flex flex-col gap-3 py-5">
							<div className="flex flex-col gap-1">
								<h2 className="text-lg font-medium">{label}</h2>
								<p className="tabular-nums">{describeSpell(key, magic)}.</p>
								<p className="text-muted-foreground max-w-measure font-serif">
									{description}
								</p>
							</div>
							{isHealing(key) && canCast && (
								<Button
									variant="outline"
									className="self-start"
									aria-label={`Lancer : ${label}`}
									disabled={casting.isPending}
									focusableWhenDisabled
									onClick={() => cast(key)}
									onKeyDown={ignoreHeldEnter}
								>
									Lancer
								</Button>
							)}
						</li>
					);
				})}
			</ul>
		</div>
	);
}

/** When the spells can be cast. */
function explainUse(lock?: Exclude<Lock, "death">) {
	switch (lock) {
		case "fight":
			return "En plein combat, choisissez votre sort au moment d’agir.";
		case "writing":
			return "Vous avez demandé le prochain chapitre : vous ne pouvez rien lancer avant qu’il commence.";
		default:
			return "Hors d’un combat, vous ne pouvez lancer qu’un sort qui soigne.";
	}
}

function explainFailure(code?: string) {
	switch (code) {
		case undefined:
			return "Le serveur n’a pas répondu. Vérifiez votre connexion, puis réessayez.";
		case "CONFLICT":
			return "Votre situation avait déjà changé, peut-être dans un autre onglet. La voici à jour.";
		default:
			return "Ce sort n’a pas pu être lancé. Réessayez dans un instant.";
	}
}
