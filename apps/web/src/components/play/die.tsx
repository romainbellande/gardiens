import { useEffect, useEffectEvent, useId, useState } from "react";

import { rollD20 } from "@/lib/d20";

const DURATION = 1600;

/**
 * A twenty-sided die that shows the number it is given, after a roll if asked for
 * one. Only a picture: assistive technology needs the number in words.
 */
export function Die({
	value,
	isRolling,
	onSettled,
}: {
	value: number;
	isRolling: boolean;
	/** The roll is over. */
	onSettled: () => void;
}) {
	const progress = useRoll(isRolling, onSettled);
	const { x, y, height, faces } = rollD20(value, progress);
	const shadow = useId();

	return (
		<svg
			aria-hidden
			viewBox="-1.12 -1.12 2.24 2.24"
			className="font-heading size-36 shrink-0 overflow-visible [--die-ink:var(--card)] [--die-lit:oklch(0.47_0.035_60)] [--die-shade:oklch(0.25_0.02_55)] dark:[--die-lit:oklch(0.93_0.025_85)] dark:[--die-shade:oklch(0.68_0.035_75)]"
		>
			<radialGradient id={shadow}>
				<stop offset="0.55" stopOpacity="0.38" />
				<stop offset="1" stopOpacity="0" />
			</radialGradient>
			<circle
				cx={x + 0.07 + height * 0.45}
				cy={y + 0.13 + height * 0.55}
				r={1.08 + height * 0.25}
				fill={`url(#${shadow})`}
				opacity={1 - height * 0.55}
			/>
			<g transform={`translate(${x} ${y}) scale(${1 + height * 0.3})`}>
				{faces.map(({ number, points, transform, light }) => (
					<g key={number}>
						<polygon
							points={points}
							fill={`color-mix(in oklab, var(--die-lit) ${Math.round(light * 100)}%, var(--die-shade))`}
							stroke="var(--die-ink)"
							strokeWidth="0.012"
							strokeLinejoin="round"
						/>
						<text
							transform={transform}
							textAnchor="middle"
							dy="0.35em"
							fontSize="0.4"
							fontWeight="600"
							fill="var(--die-ink)"
							// Upside down, one would pass for the other.
							textDecoration={
								number === 6 || number === 9 ? "underline" : undefined
							}
						>
							{number}
						</text>
					</g>
				))}
			</g>
		</svg>
	);
}

/** From 0 to 1 while the die rolls, and 1 the rest of the time. */
function useRoll(isRolling: boolean, onSettled: () => void) {
	const [progress, setProgress] = useState(0);
	const settle = useEffectEvent(onSettled);

	useEffect(() => {
		if (!isRolling) return;
		let start: number | undefined;
		let frame = requestAnimationFrame(function draw(now) {
			start ??= now;
			const next = Math.min((now - start) / DURATION, 1);
			setProgress(next);
			if (next < 1) frame = requestAnimationFrame(draw);
			else settle();
		});
		return () => cancelAnimationFrame(frame);
	}, [isRolling]);

	return isRolling ? progress : 1;
}
