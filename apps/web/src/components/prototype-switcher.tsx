// PROTOTYPE — throwaway. Floating variant switcher for UI prototypes (← → keys cycle).
import { type ReactNode, useEffect } from "react";

export function PrototypeSwitcher({
	variants,
	current,
	onChange,
	extra,
}: {
	variants: { key: string; name: string }[];
	current: string;
	onChange: (key: string) => void;
	extra?: ReactNode;
}) {
	const i = Math.max(
		0,
		variants.findIndex((v) => v.key === current),
	);
	const go = (d: number) =>
		onChange(variants[(i + d + variants.length) % variants.length].key);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const t = e.target as HTMLElement;
			if (t.closest("input, textarea, select, [contenteditable]")) return;
			if (e.key === "ArrowLeft") go(-1);
			if (e.key === "ArrowRight") go(1);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	if (import.meta.env.PROD) return null;
	return (
		<div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-zinc-900 px-4 py-2 font-mono text-xs text-zinc-100 shadow-xl">
			<button
				type="button"
				onClick={() => go(-1)}
				className="px-1 hover:text-amber-400"
			>
				←
			</button>
			<span>
				{variants[i].key} ({variants[i].name})
			</span>
			<button
				type="button"
				onClick={() => go(1)}
				className="px-1 hover:text-amber-400"
			>
				→
			</button>
			{extra && (
				<span className="flex items-center gap-2 border-l border-zinc-700 pl-3">
					{extra}
				</span>
			)}
		</div>
	);
}
