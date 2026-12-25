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
						<Outcome roll={roll} className="text-2xl">
							{outcomeOf(roll)}
						</Outcome>
					</div>
					{isRolling && <SkipButton onClick={onSettled} />}
				</div>
			</div>
		</div>
	);
}

/** A roll from earlier in the story, in little room. */
export function PastRoll({ roll }: { roll: Roll }) {
	const { label, ability } = SKILLS[roll.skill];

	return (
		<div className="max-w-measure flex flex-col gap-2 border p-4">
			<Outcome roll={roll} className="text-lg">
				{outcomeOf(roll)} : {label}
			</Outcome>
			<dl className="flex flex-wrap gap-x-5 gap-y-1 tabular-nums">
				<Figure label="Dé">{roll.die}</Figure>
				<Figure label={ABILITIES[ability]}>
					{formatModifier(roll.abilityModifier)}
				</Figure>
				{roll.proficiencyBonus > 0 && (
					<Figure label="Maîtrise">
						{formatModifier(roll.proficiencyBonus)}
					</Figure>
				)}
				<Figure label="Total">{roll.total}</Figure>
				<Figure label="Difficulté">{roll.difficulty}</Figure>
			</dl>
		</div>
	);
}

/** The same in one sentence, to be heard. */
export function describeRoll(roll: Roll) {
	return `${SKILLS[roll.skill].label}, ${outcomeOf(roll).toLowerCase()} : le dé donne ${roll.die}, soit ${roll.total} au total pour une difficulté de ${roll.difficulty}.`;
}

function Outcome({
	roll: { isSuccess },
	className,
	children,
}: {
	roll: Roll;
	className: string;
	children: React.ReactNode;
}) {
	const Icon = isSuccess ? Check : X;

	return (
		<p
			className={cn(
				"font-heading flex items-center gap-2 font-medium",
				isSuccess ? "text-primary" : "text-destructive",
				className,
			)}
		>
			<Icon aria-hidden className="size-[1em] shrink-0" />
			<span>{children}</span>
		</p>
	);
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

function Figure({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex gap-1.5">
			<dt className="text-muted-foreground">{label}</dt>
			<dd className="font-medium">{children}</dd>
		</div>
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
