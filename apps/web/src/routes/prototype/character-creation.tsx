// PROTOTYPE — throwaway (wayfinder ticket #15, "Character creation flow").
// Three variants of the guided Character creation form, switchable via ?variant=A|B|C.
// ?mode=replacement&level=3 shows a replacement Character joining mid-Campaign.
// No server, no persistence: the draft lives in memory and survives variant switches.
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { PrototypeSwitcher } from "@/components/prototype-switcher";
import { StatePanel } from "@/prototype/character-creation/pieces";
import { type Mode, useDraft } from "@/prototype/character-creation/state";
import {
	name as nameA,
	VariantA,
} from "@/prototype/character-creation/variant-a-stepper";
import {
	name as nameB,
	VariantB,
} from "@/prototype/character-creation/variant-b-gamebook";
import {
	name as nameC,
	VariantC,
} from "@/prototype/character-creation/variant-c-sheet";

type Search = { variant: "A" | "B" | "C"; mode: Mode; level: number };

export const Route = createFileRoute("/prototype/character-creation")({
	validateSearch: (s: Record<string, unknown>): Search => ({
		variant: s.variant === "B" || s.variant === "C" ? s.variant : "A",
		mode: s.mode === "replacement" ? "replacement" : "new",
		level: Math.min(5, Math.max(1, Number(s.level) || 1)),
	}),
	component: CharacterCreationPrototype,
});

const VARIANTS = [
	{ key: "A", name: nameA },
	{ key: "B", name: nameB },
	{ key: "C", name: nameC },
];

function CharacterCreationPrototype() {
	const { variant, mode, level: rawLevel } = Route.useSearch();
	const level = mode === "new" ? 1 : rawLevel;
	const navigate = useNavigate({ from: Route.fullPath });
	const { draft, patch, touch, setDraft, reset } = useDraft();
	const set = (p: Partial<Search>) =>
		navigate({ search: (s) => ({ ...s, ...p }), replace: true });
	const ctx = { draft, patch, touch, setDraft, mode, level };

	return (
		<div className="overflow-auto pb-20">
			{variant === "A" && <VariantA key={`A${mode}${level}`} {...ctx} />}
			{variant === "B" && <VariantB key={`B${mode}${level}`} {...ctx} />}
			{variant === "C" && <VariantC key={`C${mode}${level}`} {...ctx} />}
			<StatePanel draft={draft} mode={mode} level={level} />
			<PrototypeSwitcher
				variants={VARIANTS}
				current={variant}
				onChange={(v) => set({ variant: v as Search["variant"] })}
				extra={
					<>
						<select
							className="bg-zinc-800 px-1"
							value={mode}
							onChange={(e) =>
								set({
									mode: e.target.value as Mode,
									level: e.target.value === "new" ? 1 : 3,
								})
							}
						>
							<option value="new">nouvelle Campagne</option>
							<option value="replacement">remplaçant en cours</option>
						</select>
						{mode === "replacement" && (
							<select
								className="bg-zinc-800 px-1"
								value={level}
								onChange={(e) => set({ level: Number(e.target.value) })}
							>
								{[1, 2, 3, 4, 5].map((l) => (
									<option key={l} value={l}>
										groupe niv. {l}
									</option>
								))}
							</select>
						)}
						<button
							type="button"
							className="hover:text-amber-400"
							onClick={reset}
						>
							↺ vider
						</button>
					</>
				}
			/>
		</div>
	);
}
