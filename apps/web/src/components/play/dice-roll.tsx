import type { DiceRoll } from "@gardiens/api/dice";
import { cn } from "@gardiens/ui/lib/utils";

import { formatDice, formatList, formatModifier } from "@/lib/format";

/** How long dice roll together, in milliseconds. Each stops a little after the one before. */
export const ROLL_DURATION = 1600;
const FIRST_STOP = 1100;
const NEXT_STOP = 100;

/** The outline of each die seen from above, by its number of sides, in a 24 × 24 box. */
const OUTLINES: Record<number, string> = {
	4: "12,1 23.5,21.5 0.5,21.5",
	6: "2.5,2.5 21.5,2.5 21.5,21.5 2.5,21.5",
	8: "12,0.5 22.5,12 12,23.5 1.5,12",
	10: "12,0.5 23.5,14 12,23.5 0.5,14",
	12: "12,0.5 23.5,9 19,22.5 5,22.5 0.5,9",
	20: "12,0.5 22,6.2 22,17.8 12,23.5 2,17.8 2,6.2",
};

/** Dice of one kind, and how they add up. While they roll, only the dice can be seen. */
export function DiceRollResult({
	roll,
	isRolling,
	children,
}: {
	roll: DiceRoll;
	isRolling?: boolean;
	/** What follows the total: its unit, or what it had to reach. */
	children?: React.ReactNode;
}) {
	const { sides, values, bonus, total } = roll;

	return (
		<div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
			<span aria-hidden className="flex shrink-0 gap-1">
				{values.map((value, index) => (
					<FlatDie
						key={index}
						sides={sides}
						value={value}
						stopsAfter={isRolling ? FIRST_STOP + index * NEXT_STOP : undefined}
					/>
				))}
			</span>
			{/* It keeps its place while the dice roll, so that nothing moves. */}
			<p
				className={cn(
					"min-w-0 flex-1 basis-32 wrap-anywhere",
					isRolling && "invisible",
				)}
			>
				<span className="sr-only">{describeDice(roll)}</span>
				<span aria-hidden>
					{formatDice({ count: values.length, sides }, bonus)} ={" "}
					<span className="font-semibold">{total}</span>
				</span>
				{children}
			</p>
		</div>
	);
}

/** "2 dés à 6 faces : 4 et 3, +3, total 10", to be heard. */
export function describeDice({ sides, values, bonus, total }: DiceRoll) {
	const dice = values.length > 1 ? `${values.length} dés` : "Dé";
	const added = bonus === 0 ? "" : `, ${formatModifier(bonus)}`;
	return `${dice} à ${sides} faces : ${formatList(values.map(String))}${added}, total ${total}`;
}

/** Only a picture: assistive technology needs the number in words. */
function FlatDie({
	sides,
	value,
	stopsAfter,
}: {
	sides: number;
	value: number;
	/** In milliseconds. Without it, the die is at rest. */
	stopsAfter?: number;
}) {
	const isRolling = stopsAfter !== undefined;
	const style = isRolling
		? { animationDuration: `${stopsAfter}ms` }
		: undefined;

	return (
		<span className="relative grid size-7 shrink-0 place-items-center">
			<svg
				aria-hidden
				viewBox="0 0 24 24"
				className={cn(
					"fill-secondary stroke-muted-foreground absolute inset-0 overflow-visible",
					isRolling && "animate-die-roll",
				)}
				style={style}
			>
				<polygon points={OUTLINES[sides]} strokeLinejoin="round" />
			</svg>
			<span
				className={cn(
					"relative text-sm font-semibold",
					// Under the tip of the triangle.
					sides === 4 && "pt-1.5",
					isRolling && "animate-die-value",
				)}
				style={style}
			>
				{value}
			</span>
		</span>
	);
}
