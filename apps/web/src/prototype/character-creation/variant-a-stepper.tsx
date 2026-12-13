// PROTOTYPE — throwaway. Variant A: classic stepper. Class first, every pick pre-filled
// from it, one section per step, a live sheet and a glossary panel on the right.
import { Button } from "@gardiens/ui/components/button";
import { cn } from "@gardiens/ui/lib/utils";
import { useState } from "react";

import { CLASSES, GLOSSARY } from "./data";
import {
	AbilityEditor,
	type Ctx,
	EquipmentEditor,
	LevelsEditor,
	MiniSheet,
	OriginEditor,
	ReactionsEditor,
	ReplacementBanner,
	SkillsEditor,
	SpellsEditor,
	StoryEditor,
	Term,
	TermProvider,
} from "./pieces";
import { applyRecommended, sections } from "./state";

export const name = "Étapes guidées";

export function VariantA(
	ctx: Ctx & { setDraft: (f: (d: Ctx["draft"]) => Ctx["draft"]) => void },
) {
	const { draft, mode, level, setDraft } = ctx;
	const secs = [
		...sections(draft, mode, level),
		{ id: "resume", label: "Récapitulatif", missing: [] as string[] },
	];
	const [step, setStep] = useState(0);
	const [term, setTerm] = useState<string | null>(null);
	const [done, setDone] = useState(false);
	const cur = secs[Math.min(step, secs.length - 1)];
	const blocking = secs.filter((s) => s.missing.length && s.id !== "resume");

	return (
		<TermProvider value={{ style: "panel", open: setTerm }}>
			<div className="mx-auto grid max-w-6xl gap-4 p-4 lg:grid-cols-[200px_1fr_280px]">
				<aside className="grid content-start gap-1">
					<div className="text-muted-foreground mb-2 text-xs uppercase">
						Création du Character
					</div>
					{secs.map((s, i) => (
						<button
							type="button"
							key={s.id}
							onClick={() => setStep(i)}
							className={cn(
								"flex items-center gap-2 px-2 py-1 text-left text-sm",
								i === step ? "bg-muted font-semibold" : "hover:bg-muted/50",
							)}
						>
							<span
								className={cn(
									"grid size-5 place-items-center rounded-full border text-[10px]",
									s.missing.length ? "" : "border-green-600 text-green-600",
								)}
							>
								{s.missing.length ? i + 1 : "✓"}
							</span>
							{s.label}
						</button>
					))}
				</aside>

				<main className="grid content-start gap-4">
					<ReplacementBanner mode={mode} level={level} />
					<h2 className="text-lg font-semibold">
						{step + 1}. {cur.label}
					</h2>
					{cur.missing.length > 0 && (
						<div className="text-xs text-amber-500">
							À faire : {cur.missing.join(", ")}
						</div>
					)}

					{cur.id === "classe" && (
						<div className="grid gap-2 sm:grid-cols-2">
							{CLASSES.map((c) => (
								<button
									type="button"
									key={c.id}
									onClick={() =>
										setDraft((d) => applyRecommended(d, c.id, level))
									}
									className={cn(
										"grid gap-1 border p-3 text-left",
										draft.classId === c.id
											? "border-primary bg-primary/10"
											: "hover:bg-muted",
									)}
								>
									<div className="font-semibold">{c.name}</div>
									<div className="text-sm">{c.pitch}</div>
									<div className="text-muted-foreground text-xs">
										{c.forNewcomers}
									</div>
									<div className="text-muted-foreground text-xs">
										<Term t="Dé de vie">d{c.hitDie}</Term> ·{" "}
										{c.casts ? "lance des sorts" : "pas de magie"}
									</div>
								</button>
							))}
							<div className="text-muted-foreground text-xs sm:col-span-2">
								Choisir une classe pré-remplit les étapes suivantes avec des
								choix conseillés (★). Vous pouvez tout changer.
							</div>
						</div>
					)}
					{cur.id === "origine" && <OriginEditor {...ctx} />}
					{cur.id === "caracs" && <AbilityEditor {...ctx} />}
					{cur.id === "competences" && <SkillsEditor {...ctx} />}
					{cur.id === "equipement" && <EquipmentEditor {...ctx} />}
					{cur.id === "sorts" && <SpellsEditor {...ctx} />}
					{cur.id === "niveaux" && <LevelsEditor {...ctx} />}
					{cur.id === "reactions" && <ReactionsEditor {...ctx} />}
					{cur.id === "histoire" && <StoryEditor {...ctx} />}
					{cur.id === "resume" && (
						<div className="grid gap-3 text-sm">
							{blocking.length ? (
								<div className="border border-amber-500/50 p-2 text-xs">
									Il reste :{" "}
									{blocking
										.map((s) => `${s.label} (${s.missing.join(", ")})`)
										.join(" · ")}
								</div>
							) : done ? (
								<div className="border border-green-600/50 p-3">
									<b>{draft.name}</b> est prêt
									{draft.pronouns === "elle" ? "e" : ""}. Le MJ écrit son
									histoire à partir de vos notes
									{mode === "replacement"
										? " et le fait entrer dans la prochaine Narration."
										: "."}
									<div className="text-muted-foreground mt-1 text-xs">
										(Voir « état (prototype) » pour le brief envoyé au MJ.)
									</div>
								</div>
							) : (
								<Button onClick={() => setDone(true)}>
									Créer le Character
								</Button>
							)}
							<MiniSheet draft={draft} level={level} />
						</div>
					)}

					<div className="flex justify-between border-t pt-3">
						<Button
							variant="outline"
							disabled={step === 0}
							onClick={() => setStep(step - 1)}
						>
							← Précédent
						</Button>
						<Button
							disabled={
								step >= secs.length - 1 ||
								(cur.id === "classe" && !draft.classId)
							}
							onClick={() => setStep(step + 1)}
						>
							Suivant →
						</Button>
					</div>
				</main>

				<aside className="grid content-start gap-4">
					<div className="border p-3">
						<MiniSheet draft={draft} level={level} />
					</div>
					<div className="border p-3 text-xs">
						<div className="mb-1 font-semibold">Lexique</div>
						{term ? (
							<>
								<div className="font-medium">{term}</div>
								<div className="text-muted-foreground">{GLOSSARY[term]}</div>
								<button
									type="button"
									className="mt-1 underline"
									onClick={() => setTerm(null)}
								>
									tous les termes
								</button>
							</>
						) : (
							<div className="text-muted-foreground">
								Cliquez sur un mot souligné en pointillés pour son explication.
							</div>
						)}
					</div>
				</aside>
			</div>
		</TermProvider>
	);
}
