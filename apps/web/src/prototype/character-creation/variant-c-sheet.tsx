// PROTOTYPE — throwaway. Variant C: sheet first. Start from a ready-to-play Character (or
// blank), land on the full sheet, edit any block in place; a checklist says what's left.
// Rules terms are explained by hover tooltips.
import { Button } from "@gardiens/ui/components/button";
import { Input } from "@gardiens/ui/components/input";
import { cn } from "@gardiens/ui/lib/utils";
import { type ReactNode, useState } from "react";

import {
	ABILITIES,
	type BackgroundId,
	type ClassId,
	SPELLS,
	type SpeciesId,
} from "./data";
import {
	AbilityEditor,
	CLASSES,
	type Ctx,
	EquipmentEditor,
	LevelsEditor,
	OriginEditor,
	ReactionsEditor,
	ReplacementBanner,
	SkillsEditor,
	SpellsEditor,
	StoryEditor,
	Term,
	TermProvider,
} from "./pieces";
import {
	activeReactions,
	applyRecommended,
	backgroundOf,
	classOf,
	derived,
	emptyDraft,
	fmt,
	mod,
	sections,
	speciesOf,
} from "./state";

export const name = "Fiche d'abord";

const PREGENS: {
	classId: ClassId;
	speciesId: SpeciesId;
	lineage?: string;
	backgroundId: BackgroundId;
	name: string;
	blurb: string;
}[] = [
	{
		classId: "guerrier",
		speciesId: "goliath",
		lineage: "Pierre",
		backgroundId: "soldat",
		name: "Torvald",
		blurb: "Ancien soldat, un mur sur le champ de bataille.",
	},
	{
		classId: "roublard",
		speciesId: "halfelin",
		backgroundId: "criminel",
		name: "Pippa",
		blurb: "Petite voleuse au grand cœur, rapide et discrète.",
	},
	{
		classId: "clerc",
		speciesId: "nain",
		backgroundId: "acolyte",
		name: "Hilda",
		blurb: "Prêtresse naine en armure, soigne et protège.",
	},
	{
		classId: "magicien",
		speciesId: "elfe",
		lineage: "Haut-elfe",
		backgroundId: "sage",
		name: "Elandor",
		blurb: "Érudit elfe, son grimoire est son arme.",
	},
];

function Block({
	title,
	editing,
	onEdit,
	missing,
	children,
	editor,
}: {
	title: ReactNode;
	editing: boolean;
	onEdit: () => void;
	missing?: string[];
	children: ReactNode;
	editor: ReactNode;
}) {
	return (
		<section
			className={cn("border p-3", missing?.length && "border-amber-500/60")}
		>
			<div className="mb-2 flex items-center justify-between">
				<h3 className="text-xs font-semibold tracking-wide uppercase">
					{title}
				</h3>
				<button type="button" className="text-xs underline" onClick={onEdit}>
					{editing ? "OK" : "Modifier"}
				</button>
			</div>
			{editing ? editor : children}
			{!editing && missing && missing.length > 0 && (
				<div className="mt-2 text-xs text-amber-500">{missing.join(", ")}</div>
			)}
		</section>
	);
}

export function VariantC(
	ctx: Ctx & { setDraft: (f: (d: Ctx["draft"]) => Ctx["draft"]) => void },
) {
	const { draft, patch, mode, level, setDraft } = ctx;
	const [editing, setEditing] = useState<string | null>(null);
	const [started, setStarted] = useState(!!draft.classId);
	const cls = classOf(draft);
	const bg = backgroundOf(draft);
	const sp = speciesOf(draft);
	const der = derived(draft, level);
	const secs = sections(draft, mode, level);
	const miss = (id: string) => secs.find((s) => s.id === id)?.missing;
	const ed = (id: string) => ({
		editing: editing === id,
		onEdit: () => setEditing(editing === id ? null : id),
		missing: miss(id),
	});

	if (!started)
		return (
			<div className="mx-auto grid max-w-4xl gap-4 p-6">
				<ReplacementBanner mode={mode} level={level} />
				<h2 className="text-xl font-semibold">
					Partir d'un Character prêt à jouer
				</h2>
				<div className="grid gap-2 sm:grid-cols-2">
					{PREGENS.map((p) => {
						const c = CLASSES.find((x) => x.id === p.classId)!;
						return (
							<button
								type="button"
								key={p.classId}
								className="hover:bg-muted grid gap-1 border p-3 text-left"
								onClick={() => {
									setDraft(() => ({
										...applyRecommended(
											{
												...emptyDraft(),
												speciesId: p.speciesId,
												lineage: p.lineage,
											},
											p.classId,
											level,
										),
										name: p.name,
									}));
									setStarted(true);
								}}
							>
								<div className="font-semibold">
									{p.name}{" "}
									<span className="text-muted-foreground font-normal">
										· {c.name}
									</span>
								</div>
								<div className="text-sm">{p.blurb}</div>
								<div className="text-muted-foreground text-xs">
									Prêt en un clic : tout est rempli, vous ajustez ensuite.
								</div>
							</button>
						);
					})}
				</div>
				<Button
					variant="outline"
					className="justify-self-start"
					onClick={() => setStarted(true)}
				>
					Partir d'une fiche vierge
				</Button>
			</div>
		);

	return (
		<TermProvider value={{ style: "tooltip", open: () => {} }}>
			<div className="mx-auto grid max-w-6xl gap-3 p-4">
				<ReplacementBanner mode={mode} level={level} />
				<header className="flex flex-wrap items-end gap-3 border-b pb-3">
					<Input
						className="max-w-xs text-lg font-semibold"
						value={draft.name}
						onChange={(e) => patch({ name: e.target.value })}
						placeholder="Nom du Character"
					/>
					<div className="text-muted-foreground text-sm">
						{[
							sp?.name,
							draft.lineage,
							cls?.name,
							der.subclass,
							bg && `historique ${bg.name}`,
						]
							.filter(Boolean)
							.join(" · ") || "Choisissez classe, espèce et historique"}{" "}
						· niveau {level}
					</div>
					<div className="ml-auto flex flex-wrap gap-1">
						{secs.map((s) => (
							<button
								type="button"
								key={s.id}
								onClick={() => setEditing(s.id)}
								className={cn(
									"border px-2 py-0.5 text-[11px]",
									s.missing.length
										? "border-amber-500/60 text-amber-500"
										: "border-green-600/50 text-green-600",
								)}
							>
								{s.missing.length ? "○" : "✓"} {s.label}
							</button>
						))}
					</div>
				</header>

				<div className="grid gap-3 lg:grid-cols-3">
					<div className="grid content-start gap-3">
						<Block
							title="Classe"
							{...ed("classe")}
							editor={
								<div className="grid gap-1">
									{CLASSES.map((c) => (
										<button
											type="button"
											key={c.id}
											className={cn(
												"border p-2 text-left text-sm",
												draft.classId === c.id
													? "border-primary"
													: "hover:bg-muted",
											)}
											onClick={() =>
												setDraft((d) => applyRecommended(d, c.id, level))
											}
										>
											<b>{c.name}</b>{" "}
											<span className="text-muted-foreground text-xs">
												{c.pitch}
											</span>
										</button>
									))}
									<div className="text-xs text-amber-500">
										Changer de classe remet les choix conseillés.
									</div>
								</div>
							}
						>
							<div className="text-sm">
								{cls ? `${cls.name} — ${cls.pitch}` : "—"}
							</div>
						</Block>
						<Block
							title="Origine"
							{...ed("origine")}
							editor={<OriginEditor {...ctx} />}
						>
							<div className="text-sm">
								{sp
									? `${sp.name}${draft.lineage ? ` (${draft.lineage})` : ""}`
									: "—"}
							</div>
							<div className="text-muted-foreground text-xs">
								{sp?.traits.join(" · ")}
							</div>
							{bg && (
								<div className="mt-1 text-xs">
									{bg.name} : <Term t="Don d'origine">{bg.feat}</Term>
									{draft.humanFeat && `, ${draft.humanFeat}`}
								</div>
							)}
						</Block>
						<Block
							title="Caractéristiques"
							{...ed("caracs")}
							editor={<AbilityEditor {...ctx} />}
						>
							<div className="grid grid-cols-3 gap-1">
								{ABILITIES.map((a) => {
									const v = der.scores[a.id];
									const save = cls?.saves.includes(a.id);
									return (
										<div
											key={a.id}
											className="border p-1 text-center"
											title={a.help}
										>
											<div className="text-muted-foreground text-[10px]">
												{a.name}
											</div>
											<div className="text-xl font-semibold">
												{v != null ? fmt(mod(v)) : "—"}
											</div>
											<div className="text-[10px]">{v ?? ""}</div>
											{save && (
												<div
													className="text-[9px] text-amber-500"
													title="Jet de sauvegarde maîtrisé"
												>
													sauv. ●
												</div>
											)}
										</div>
									);
								})}
							</div>
						</Block>
					</div>

					<div className="grid content-start gap-3">
						<section className="grid grid-cols-4 gap-1 border p-3 text-center">
							{[
								["Points de vie", "PV", der.hp ?? "—"],
								["Classe d'armure", "CA", cls ? der.ac : "—"],
								["", "Init.", fmt(der.initiative)],
								["Bonus de maîtrise", "Maîtrise", fmt(der.prof)],
							].map(([t, label, v]) => (
								<div key={label as string}>
									<div className="text-muted-foreground text-[10px]">
										{t ? <Term t={t as string}>{label}</Term> : label}
									</div>
									<div className="text-xl font-semibold">{v}</div>
								</div>
							))}
						</section>
						<Block
							title="Compétences"
							{...ed("competences")}
							editor={<SkillsEditor {...ctx} />}
						>
							<div className="text-xs">
								{[...(bg?.skills ?? []), ...draft.skills].join(", ") || "—"}
							</div>
						</Block>
						<Block
							title="Aptitudes"
							editing={editing === "niveaux"}
							onEdit={() =>
								setEditing(editing === "niveaux" ? null : "niveaux")
							}
							missing={miss("niveaux")}
							editor={<LevelsEditor {...ctx} />}
						>
							<ul className="grid gap-1 text-xs">
								{der.features.map((f) => (
									<li key={f.name}>
										<b>{f.name}</b>{" "}
										<span className="text-muted-foreground">{f.text}</span>
									</li>
								))}
								{draft.asi && (
									<li>
										<b>Niv. 4 :</b> {draft.asi}
									</li>
								)}
							</ul>
						</Block>
						<Block
							title={<Term t="Réaction">Réactions automatiques</Term>}
							{...ed("reactions")}
							editor={<ReactionsEditor {...ctx} />}
						>
							<ul className="text-xs">
								{activeReactions(draft, level).map((r) => (
									<li key={r.id}>
										{r.label} : <b>{draft.reactions[r.id] ?? r.default}</b>
									</li>
								))}
							</ul>
						</Block>
					</div>

					<div className="grid content-start gap-3">
						<Block
							title="Équipement"
							{...ed("equipement")}
							editor={<EquipmentEditor {...ctx} />}
						>
							<div className="text-xs">
								{cls?.equipment.find((e) => e.id === draft.equipment)?.items ??
									"—"}
							</div>
							{bg && (
								<div className="text-muted-foreground mt-1 text-xs">
									{bg.equipment}
								</div>
							)}
						</Block>
						{cls?.casts && (
							<Block
								title="Sorts"
								{...ed("sorts")}
								editor={<SpellsEditor {...ctx} />}
							>
								<div className="text-xs">
									<Term t="Tour de magie">Tours</Term> :{" "}
									{draft.cantrips
										.map((s) => SPELLS.find((x) => x.id === s)?.name)
										.join(", ")}
								</div>
								<div className="text-xs">
									{der.spellsLabel} :{" "}
									{draft.spells
										.map((s) => SPELLS.find((x) => x.id === s)?.name)
										.join(", ")}
								</div>
								<div className="text-muted-foreground text-xs">
									DD des sorts {der.spellDc}
								</div>
							</Block>
						)}
						<Block
							title={
								mode === "replacement" ? "Histoire et arrivée" : "Histoire"
							}
							{...ed("histoire")}
							editor={<StoryEditor {...ctx} />}
						>
							<div className="grid gap-1 text-xs">
								<div>Pronoms : {draft.pronouns || "—"}</div>
								<div className="text-muted-foreground line-clamp-3">
									{draft.origin ||
										"Quelques lignes sur vos origines : le MJ en fera votre histoire."}
								</div>
								{mode === "replacement" && (
									<div>Arrivée : {draft.arrival || "—"}</div>
								)}
								{draft.secret && <div>🔒 un secret pour le MJ</div>}
							</div>
						</Block>
					</div>
				</div>
				<div className="flex justify-end gap-2 border-t pt-3">
					<Button variant="outline" onClick={() => setStarted(false)}>
						← Autre point de départ
					</Button>
					<Button disabled={secs.some((s) => s.missing.length)}>
						{mode === "replacement"
							? "Rejoindre le groupe"
							: "Valider le Character"}
					</Button>
				</div>
			</div>
		</TermProvider>
	);
}
