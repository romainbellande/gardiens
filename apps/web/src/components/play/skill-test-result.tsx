import { ABILITIES, SKILLS } from "@gardiens/api/srd";

import type { Turn } from "@/lib/adventures";
import { formatModifier } from "@/lib/format";

/** The roll that decided a risky Choice, and how it adds up. */
export function SkillTestResult({ roll }: { roll: NonNullable<Turn["roll"]> }) {
	const { label, ability } = SKILLS[roll.skill];

	return (
		<div className="bg-card max-w-measure flex flex-col gap-4 border p-5">
			<h3 className="text-xl font-medium">
				{label} :{" "}
				<span className={roll.isSuccess ? "text-primary" : "text-destructive"}>
					{roll.isSuccess ? "épreuve réussie" : "épreuve ratée"}
				</span>
			</h3>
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
		<div className="flex items-baseline justify-between gap-4 py-2">
			<dt className={isStrong ? "font-medium" : "text-muted-foreground"}>
				{label}
			</dt>
			<dd className={isStrong ? "font-heading text-lg font-medium" : undefined}>
				{children}
			</dd>
		</div>
	);
}
