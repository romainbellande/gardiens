import { ABILITIES, SKILLS } from "@gardiens/api/srd";
import { Button } from "@gardiens/ui/components/button";
import { cn } from "@gardiens/ui/lib/utils";
import { Check, X } from "lucide-react";
import { useEffect, useRef } from "react";

import type { Turn } from "@/lib/adventures";
import { formatModifier } from "@/lib/format";
import { Die } from "./die";

type Roll = NonNullable<Turn["roll"]>;

/** The roll that decided a risky Choice, how it adds up and what it gave. */
export function SkillTestResult({
	roll,
	isRolling,
	onSettled,
}: {
	roll: Roll;
	/** Rolls the die first, and keeps the rest for later. */
	isRolling: boolean;
	/** The die has stopped, or the Player did not wait for it. */
	onSettled: () => void;
}) {
	const { label, ability } = SKILLS[roll.skill];
	const Icon = roll.isSuccess ? Check : X;

	return (
		<div className="bg-card max-w-measure flex flex-col gap-4 overflow-hidden border p-5">
			<h2 className="text-xl font-medium">Épreuve : {label}</h2>
			<div className="grid items-center gap-x-8 gap-y-4 sm:grid-cols-[auto_1fr]">
				<div className="flex justify-center p-2">
					<Die value={roll.die} isRolling={isRolling} onSettled={onSettled} />
				</div>
				{/* The result keeps its place while the die rolls, so that nothing moves. */}
				<div className="grid *:[grid-area:1/1]">
					<div className={cn("flex flex-col gap-3", isRolling && "invisible")}>
						<dl className="divide-y tabular-nums">
							<Line label="Dé à vingt faces">{roll.die}</Line>
							<Line label={`Modificateur (${ABILITIES[ability]})`}>
								{formatModifier(roll.abilityModifier)}
							</Line>
							{roll.proficiencyBonus > 0 && (
								<Line label="Bonus de maîtrise">
									{formatModifier(roll.proficiencyBonus)}
								</Line>
							)}
							<Line label="Total" isStrong>
								{roll.total}
							</Line>
							<Line label="Difficulté à atteindre" isStrong>
								{roll.difficulty}
							</Line>
						</dl>
						<p
							className={cn(
								"font-heading flex items-center gap-2 text-2xl font-medium",
								roll.isSuccess ? "text-primary" : "text-destructive",
							)}
						>
							<Icon aria-hidden className="size-6 shrink-0" />
							{outcomeOf(roll)}
						</p>
					</div>
					{isRolling && <SkipButton onClick={onSettled} />}
				</div>
			</div>
		</div>
	);
}

/** The same in one sentence, to be heard. */
export function describeRoll(roll: Roll) {
	return `${SKILLS[roll.skill].label}, ${outcomeOf(roll).toLowerCase()} : le dé donne ${roll.die}, soit ${roll.total} au total pour une difficulté de ${roll.difficulty}.`;
}

function outcomeOf({ isSuccess }: Roll) {
	return isSuccess ? "Épreuve réussie" : "Épreuve ratée";
}

/** Takes the focus from the Choices it replaces: one key is enough to skip. */
function SkipButton({ onClick }: { onClick: () => void }) {
	const button = useRef<HTMLButtonElement>(null);
	useEffect(() => button.current?.focus({ preventScroll: true }), []);

	return (
		<Button
			ref={button}
			variant="outline"
			onClick={onClick}
			className="self-start justify-self-center sm:self-center"
		>
			Passer l’animation
		</Button>
	);
}

function Line({
	label,
	isStrong,
	children,
}: {
	label: string;
	isStrong?: boolean;
	children: React.ReactNode;
}) {
	return (
		<div className="flex items-baseline justify-between gap-4 py-1.5">
			<dt className={isStrong ? "font-medium" : "text-muted-foreground"}>
				{label}
			</dt>
			<dd className={isStrong ? "font-heading text-lg font-medium" : undefined}>
				{children}
			</dd>
		</div>
	);
}
