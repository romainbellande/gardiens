import { useEffect, useState } from "react";

import { clock, secondsLeft } from "@/lib/play-ui";

import type { PlayState } from "./types";

const FULL_MS = { exploration: 120_000, combat: 60_000 } as const;

/** Re-render every 250 ms, so the dial and the clock follow the second. */
function useNow() {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const id = setInterval(() => setNow(Date.now()), 250);
		return () => clearInterval(id);
	}, []);
	return now;
}

/** The Round Timer dial with the Round number; « Sans minuteur » when the Host turned it off. */
export function RoundTimer({
	state,
	fetchedAt,
	compact = false,
}: {
	state: PlayState;
	fetchedAt: number;
	compact?: boolean;
}) {
	const now = useNow();
	const { timer } = state;
	const left =
		timer.deadline === null
			? null
			: secondsLeft(timer.deadline, timer.now, fetchedAt, now);
	const full = FULL_MS[timer.combat ? "combat" : "exploration"] / 1000;
	const ratio = left === null ? 1 : Math.min(1, left / full);
	const radius = 28;
	const circumference = 2 * Math.PI * radius;
	const urgent = left !== null && left <= 10;

	return (
		<div
			className={
				compact
					? "flex items-center gap-2"
					: "frame-restrained flex items-center gap-4 p-4"
			}
		>
			<svg
				aria-hidden="true"
				viewBox="0 0 64 64"
				className={compact ? "size-9" : "size-16"}
			>
				<circle
					cx="32"
					cy="32"
					r={radius}
					fill="none"
					stroke="var(--border)"
					strokeWidth="4"
				/>
				<circle
					cx="32"
					cy="32"
					r={radius}
					fill="none"
					stroke={urgent ? "var(--destructive)" : "var(--gold-hi)"}
					strokeWidth="4"
					strokeDasharray={circumference}
					strokeDashoffset={circumference * (1 - ratio)}
					transform="rotate(-90 32 32)"
				/>
			</svg>
			<div>
				<p className="eyebrow">Round {state.roundNumber}</p>
				{/* Not a live region: a ticking clock would be read out every second. */}
				<p
					className="font-display text-xl tabular-nums"
					data-testid="round-clock"
				>
					{left === null
						? state.phase === "open"
							? "Sans minuteur"
							: "—"
						: clock(left)}
				</p>
			</div>
		</div>
	);
}
