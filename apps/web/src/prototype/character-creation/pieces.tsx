// PROTOTYPE — throwaway. Section editors reused by the variants. Each variant owns its
// layout and flow; these are just the inputs inside a section.
import { Button } from "@gardiens/ui/components/button";
import { Input } from "@gardiens/ui/components/input";
import { Textarea } from "@gardiens/ui/components/textarea";
import { cn } from "@gardiens/ui/lib/utils";
import { createContext, type ReactNode, useContext, useState } from "react";

import {
	ABILITIES,
	type Ability,
	BACKGROUNDS,
	CLASSES,
	GLOSSARY,
	MOCK_CAMPAIGN,
	ORIGIN_FEATS,
	POINT_BUY_COST,
	SPECIES,
	SPELLS,
	STANDARD_ARRAY,
} from "./data";
import {
	activeReactions,
	arrayLeft,
	backgroundOf,
	classOf,
	type Draft,
	derived,
	emptyBase,
	fmt,
	gmBrief,
	type Mode,
	mod,
	pointsSpent,
	speciesOf,
} from "./state";

export interface Ctx {
	draft: Draft;
	patch: (p: Partial<Draft>) => void;
	touch: (id: string) => void;
	mode: Mode;
	level: number;
}

/* ---------- glossary terms: how French SRD terms are explained ---------- */

type TermStyle = "tooltip" | "panel" | "plain";
const TermCtx = createContext<{ style: TermStyle; open: (t: string) => void }>({
	style: "tooltip",
	open: () => {},
});
export const TermProvider = TermCtx.Provider;

export function Term({
	t,
	children,
}: {
	t: keyof typeof GLOSSARY | string;
	children?: ReactNode;
}) {
	const { style, open } = useContext(TermCtx);
	const def = GLOSSARY[t];
	if (!def || style === "plain") return <>{children ?? t}</>;
	if (style === "panel")
		return (
			<button
				type="button"
				onClick={() => open(t)}
				className="hover:text-primary underline decoration-dotted underline-offset-2"
			>
				{children ?? t}
			</button>
		);
	return (
		<span
			title={def}
			className="cursor-help underline decoration-dotted underline-offset-2"
		>
			{children ?? t}
		</span>
	);
}

/* ---------- small atoms ---------- */

export function Chip({
	on,
	onClick,
	children,
	rec,
	disabled,
}: {
	on?: boolean;
	onClick?: () => void;
	children: ReactNode;
	rec?: boolean;
	disabled?: boolean;
}) {
	return (
		<button
			type="button"
			disabled={disabled}
			onClick={onClick}
			className={cn(
				"border px-2 py-1 text-xs transition-colors disabled:opacity-40",
				on
					? "border-primary bg-primary text-primary-foreground"
					: "hover:bg-muted",
			)}
		>
			{children}
			{rec && !on && <span className="ml-1 text-amber-500">★</span>}
		</button>
	);
}

export function Field({
	label,
	hint,
	children,
}: {
	label: ReactNode;
	hint?: ReactNode;
	children: ReactNode;
}) {
	return (
		<label className="grid gap-1 text-sm">
			<span className="font-medium">{label}</span>
			{children}
			{hint && <span className="text-muted-foreground text-xs">{hint}</span>}
		</label>
	);
}

export function Prefilled({ on }: { on: boolean }) {
	if (!on) return null;
	return (
		<span className="ml-2 border border-amber-500/50 px-1 text-[10px] text-amber-500 uppercase">
			pré-rempli
		</span>
	);
}

/* ---------- section editors ---------- */

export function OriginEditor({ draft, patch, touch }: Ctx) {
	const sp = speciesOf(draft);
	const bg = backgroundOf(draft);
	const cls = classOf(draft);
	return (
		<div className="grid gap-4">
			<div>
				<div className="mb-1 text-sm font-medium">Espèce</div>
				<div className="flex flex-wrap gap-1">
					{SPECIES.map((s) => (
						<Chip
							key={s.id}
							on={draft.speciesId === s.id}
							onClick={() =>
								patch({
									speciesId: s.id,
									lineage: undefined,
									humanFeat: undefined,
								})
							}
						>
							{s.name}
						</Chip>
					))}
				</div>
				{sp && (
					<div className="text-muted-foreground mt-2 text-xs">
						Taille {sp.size} · Vitesse {sp.speed} · {sp.traits.join(" · ")}
					</div>
				)}
				{sp?.lineage && (
					<div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
						Lignée :
						{sp.lineage.map((l) => (
							<Chip
								key={l}
								on={draft.lineage === l}
								onClick={() => patch({ lineage: l })}
							>
								{l}
							</Chip>
						))}
					</div>
				)}
				{draft.speciesId === "humain" && (
					<div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
						<Term t="Don d'origine">Don d'origine</Term> (Polyvalent) :
						{ORIGIN_FEATS.map((f) => (
							<Chip
								key={f}
								on={draft.humanFeat === f}
								onClick={() => patch({ humanFeat: f })}
							>
								{f}
							</Chip>
						))}
					</div>
				)}
			</div>
			<div>
				<div className="mb-1 text-sm font-medium">
					<Term t="Historique">Historique</Term>
					<Prefilled on={!!bg && !draft.touched.origine} />
				</div>
				<div className="flex flex-wrap gap-1">
					{BACKGROUNDS.map((b) => (
						<Chip
							key={b.id}
							rec={cls?.recommendedBackground === b.id}
							on={draft.backgroundId === b.id}
							onClick={() => {
								touch("origine");
								patch({
									backgroundId: b.id,
									bgPlus2: b.abilities[0],
									bgPlus1: b.abilities[1],
								});
							}}
						>
							{b.name}
						</Chip>
					))}
				</div>
				{bg && (
					<div className="text-muted-foreground mt-2 grid gap-1 text-xs">
						<div>
							<Term t="Don d'origine">Don d'origine</Term> :{" "}
							<b className="text-foreground">{bg.feat}</b> — {bg.featText}
						</div>
						<div>
							Compétences : {bg.skills.join(", ")} · Outil : {bg.tool}
						</div>
						<div className="flex flex-wrap items-center gap-1">
							Bonus de caractéristiques (
							{bg.abilities
								.map((a) => ABILITIES.find((x) => x.id === a)!.short)
								.join(", ")}
							) :
							<Chip
								on={draft.bgBonusMode === "2-1"}
								onClick={() => patch({ bgBonusMode: "2-1" })}
							>
								+2 / +1
							</Chip>
							<Chip
								on={draft.bgBonusMode === "1-1-1"}
								onClick={() => patch({ bgBonusMode: "1-1-1" })}
							>
								+1 / +1 / +1
							</Chip>
						</div>
						{draft.bgBonusMode === "2-1" && (
							<div className="flex flex-wrap items-center gap-1">
								+2 :
								{bg.abilities.map((a) => (
									<Chip
										key={a}
										on={draft.bgPlus2 === a}
										onClick={() =>
											patch({
												bgPlus2: a,
												bgPlus1:
													draft.bgPlus1 === a ? undefined : draft.bgPlus1,
											})
										}
									>
										{ABILITIES.find((x) => x.id === a)!.short}
									</Chip>
								))}
								<span className="ml-2">+1 :</span>
								{bg.abilities.map((a) => (
									<Chip
										key={a}
										disabled={draft.bgPlus2 === a}
										on={draft.bgPlus1 === a}
										onClick={() => patch({ bgPlus1: a })}
									>
										{ABILITIES.find((x) => x.id === a)!.short}
									</Chip>
								))}
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}

export function AbilityEditor({ draft, patch, touch, level }: Ctx) {
	const cls = classOf(draft);
	const der = derived(draft, level);
	const left = arrayLeft(draft);
	const set = (a: Ability, v: number | null) => {
		touch("caracs");
		patch({ base: { ...draft.base, [a]: v } });
	};
	return (
		<div className="grid gap-3">
			<div className="flex flex-wrap items-center gap-1 text-xs">
				Méthode :
				<Chip
					on={draft.scoreMethod === "array"}
					onClick={() =>
						patch({
							scoreMethod: "array",
							base: cls ? { ...cls.recommendedArray } : emptyBase(),
						})
					}
				>
					Valeurs standard (15, 14, 13, 12, 10, 8)
				</Chip>
				<Chip
					on={draft.scoreMethod === "pointbuy"}
					onClick={() =>
						patch({
							scoreMethod: "pointbuy",
							base: { for: 8, dex: 8, con: 8, int: 8, sag: 8, cha: 8 },
						})
					}
				>
					Achat de points (27)
				</Chip>
				{cls && (
					<Button
						size="xs"
						variant="ghost"
						onClick={() =>
							patch({ scoreMethod: "array", base: { ...cls.recommendedArray } })
						}
					>
						↺ répartition conseillée pour {cls.name}
					</Button>
				)}
				<Prefilled on={!!cls && !draft.touched.caracs} />
			</div>
			{draft.scoreMethod === "pointbuy" && (
				<div className="text-xs">
					Points dépensés : {pointsSpent(draft)} / 27
				</div>
			)}
			<div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
				{ABILITIES.map((a) => {
					const base = draft.base[a.id];
					const fin = der.scores[a.id];
					const primary = cls?.primary.includes(a.id);
					return (
						<div
							key={a.id}
							className={cn("border p-2", primary && "border-amber-500/60")}
						>
							<div className="flex items-baseline justify-between">
								<span className="text-sm font-medium" title={a.help}>
									{a.name}
								</span>
								{primary && (
									<span className="text-[10px] text-amber-500">principale</span>
								)}
							</div>
							<div className="text-muted-foreground text-[11px]">{a.help}</div>
							<div className="mt-1 flex items-center gap-1">
								{draft.scoreMethod === "array" ? (
									<select
										className="bg-background border px-1 py-0.5 text-sm"
										value={base ?? ""}
										onChange={(e) =>
											set(a.id, e.target.value ? Number(e.target.value) : null)
										}
									>
										<option value="">—</option>
										{[...new Set([...(base != null ? [base] : []), ...left])]
											.sort((x, y) => y - x)
											.map((v) => (
												<option key={v} value={v}>
													{v}
												</option>
											))}
									</select>
								) : (
									<>
										<Button
											size="icon-xs"
											variant="outline"
											disabled={(base ?? 8) <= 8}
											onClick={() => set(a.id, (base ?? 8) - 1)}
										>
											−
										</Button>
										<span className="w-6 text-center text-sm">{base}</span>
										<Button
											size="icon-xs"
											variant="outline"
											disabled={
												(base ?? 8) >= 15 ||
												pointsSpent(draft) +
													(POINT_BUY_COST[(base ?? 8) + 1] -
														POINT_BUY_COST[base ?? 8]) >
													27
											}
											onClick={() => set(a.id, (base ?? 8) + 1)}
										>
											+
										</Button>
									</>
								)}
								{fin != null && (
									<span className="ml-auto text-sm">
										→ <b>{fin}</b>{" "}
										<span className="text-muted-foreground">
											({fmt(mod(fin))})
										</span>
									</span>
								)}
							</div>
						</div>
					);
				})}
			</div>
			<div className="text-muted-foreground text-xs">
				La valeur finale inclut le bonus de l'historique. Le{" "}
				<Term t="Modificateur">modificateur</Term> est ce qui s'ajoute au d20.
				{STANDARD_ARRAY.length === 0 && null}
			</div>
		</div>
	);
}

export function SkillsEditor({ draft, patch, touch }: Ctx) {
	const cls = classOf(draft);
	const bg = backgroundOf(draft);
	if (!cls)
		return (
			<div className="text-muted-foreground text-sm">
				Choisissez d'abord une classe.
			</div>
		);
	return (
		<div className="grid gap-2">
			<div className="text-muted-foreground text-xs">
				Votre historique donne déjà : {bg?.skills.join(", ") ?? "—"}.
				Choisissez-en {cls.skillsToPick} de classe.
				<Prefilled on={!draft.touched.competences} />
			</div>
			<div className="flex flex-wrap gap-1">
				{cls.skillOptions.map((s) => {
					const on = draft.skills.includes(s);
					const fromBg = bg?.skills.includes(s);
					return (
						<Chip
							key={s}
							on={on || fromBg}
							disabled={
								fromBg || (!on && draft.skills.length >= cls.skillsToPick)
							}
							onClick={() => {
								touch("competences");
								patch({
									skills: on
										? draft.skills.filter((x) => x !== s)
										: [...draft.skills, s],
								});
							}}
						>
							{s}
						</Chip>
					);
				})}
			</div>
		</div>
	);
}

export function EquipmentEditor({ draft, patch, touch }: Ctx) {
	const cls = classOf(draft);
	const bg = backgroundOf(draft);
	if (!cls)
		return (
			<div className="text-muted-foreground text-sm">
				Choisissez d'abord une classe.
			</div>
		);
	return (
		<div className="grid gap-2">
			{cls.equipment.map((e) => (
				<button
					type="button"
					key={e.id}
					onClick={() => {
						touch("equipement");
						patch({ equipment: e.id });
					}}
					className={cn(
						"border p-2 text-left text-sm",
						draft.equipment === e.id
							? "border-primary bg-primary/10"
							: "hover:bg-muted",
					)}
				>
					<b>{e.label}</b>{" "}
					{e.recommended && (
						<span className="text-xs text-amber-500">★ conseillé</span>
					)}
					<div className="text-muted-foreground text-xs">{e.items}</div>
				</button>
			))}
			{bg && (
				<div className="text-muted-foreground text-xs">
					+ de l'historique {bg.name} : {bg.equipment}
				</div>
			)}
			<div className="text-muted-foreground text-xs">
				Rien ne s'achète ici. L'or sert plus tard, en jeu.
			</div>
		</div>
	);
}

export function SpellsEditor({ draft, patch, touch, level }: Ctx) {
	const cls = classOf(draft);
	const der = derived(draft, level);
	if (!cls?.casts)
		return (
			<div className="text-muted-foreground text-sm">
				Cette classe ne lance pas de sorts.
			</div>
		);
	const id = cls.id as "clerc" | "magicien";
	const toggle = (key: "cantrips" | "spells", s: string, max: number) => {
		touch("sorts");
		const list = draft[key];
		patch({
			[key]: list.includes(s)
				? list.filter((x) => x !== s)
				: list.length < max
					? [...list, s]
					: list,
		});
	};
	return (
		<div className="grid gap-3">
			{cls.id === "clerc" && (
				<div className="flex flex-wrap items-center gap-1 text-xs">
					Ordre divin :
					<Chip
						on={draft.divineOrder === "Protecteur"}
						onClick={() => patch({ divineOrder: "Protecteur" })}
					>
						Protecteur (armure lourde)
					</Chip>
					<Chip
						on={draft.divineOrder === "Thaumaturge"}
						onClick={() => patch({ divineOrder: "Thaumaturge" })}
					>
						Thaumaturge (+1 tour de magie)
					</Chip>
				</div>
			)}
			<div>
				<div className="mb-1 text-sm font-medium">
					<Term t="Tour de magie">Tours de magie</Term> {draft.cantrips.length}/
					{der.cantripsNeeded}
					<Prefilled on={!draft.touched.sorts} />
				</div>
				<div className="flex flex-wrap gap-1">
					{SPELLS.filter((s) => s.level === 0 && s.classes.includes(id)).map(
						(s) => (
							<span key={s.id} title={s.text}>
								<Chip
									rec={s.recommended}
									on={draft.cantrips.includes(s.id)}
									onClick={() => toggle("cantrips", s.id, der.cantripsNeeded)}
								>
									{s.name}
								</Chip>
							</span>
						),
					)}
				</div>
			</div>
			<div>
				<div className="mb-1 text-sm font-medium">
					{der.spellsLabel === "sorts préparés" ? "Sorts préparés" : "Grimoire"}{" "}
					{draft.spells.length}/{der.spellsNeeded}
					<span className="text-muted-foreground ml-2 text-xs font-normal">
						jusqu'au niveau {der.maxSpellLevel} · DD des sorts {der.spellDc}
					</span>
				</div>
				{[1, 2, 3]
					.filter((l) => l <= der.maxSpellLevel)
					.map((l) => (
						<div key={l} className="mb-1 flex flex-wrap items-center gap-1">
							<span className="text-muted-foreground w-14 text-xs">
								niv. {l}
							</span>
							{SPELLS.filter(
								(s) => s.level === l && s.classes.includes(id),
							).map((s) => (
								<span key={s.id} title={s.text}>
									<Chip
										rec={s.recommended}
										on={draft.spells.includes(s.id)}
										onClick={() => toggle("spells", s.id, der.spellsNeeded)}
									>
										{s.name}
										{s.reaction && " ⚡"}
									</Chip>
								</span>
							))}
						</div>
					))}
				<div className="text-muted-foreground text-xs">
					⚡ = sort de <Term t="Réaction">réaction</Term> : réglez quand il se
					déclenche à l'étape Réactions.
				</div>
			</div>
		</div>
	);
}

export function LevelsEditor({ draft, patch, level }: Ctx) {
	const cls = classOf(draft);
	const der = derived(draft, level);
	if (!cls)
		return (
			<div className="text-muted-foreground text-sm">
				Choisissez d'abord une classe.
			</div>
		);
	return (
		<div className="grid gap-2 text-sm">
			<div className="text-muted-foreground text-xs">
				Le groupe est niveau {level}. Les{" "}
				<Term t="Points de vie">points de vie</Term> sont fixes (moyenne du{" "}
				<Term t="Dé de vie">dé de vie</Term>), le serveur les calcule :{" "}
				<b>{der.hp} PV</b>.
			</div>
			<ul className="grid gap-1">
				{cls.features
					.filter((f) => f.level >= 2 && f.level <= level)
					.map((f) => (
						<li key={f.name} className="border-l-2 pl-2">
							<b>
								Niv. {f.level} — {f.name}
							</b>{" "}
							<span className="text-muted-foreground">{f.text}</span>
						</li>
					))}
			</ul>
			{level >= 4 && (
				<div className="flex flex-wrap items-center gap-1 text-xs">
					Amélioration du niveau 4 :
					{ABILITIES.map((a) => (
						<Chip
							key={a.id}
							on={draft.asi === `+2 ${a.short}`}
							onClick={() => patch({ asi: `+2 ${a.short}` })}
						>
							+2 {a.short}
						</Chip>
					))}
					{["Vigilant", "Robuste", "Chanceux"].map((f) => (
						<Chip
							key={f}
							on={draft.asi === f}
							onClick={() => patch({ asi: f })}
						>
							Don : {f}
						</Chip>
					))}
				</div>
			)}
		</div>
	);
}

export function ReactionsEditor({ draft, patch, level }: Ctx) {
	const list = activeReactions(draft, level);
	return (
		<div className="grid gap-2">
			<div className="text-muted-foreground text-xs">
				En combat, la partie ne s'arrête jamais pour vous demander une{" "}
				<Term t="Réaction">réaction</Term> : elles se déclenchent selon ces
				préférences. Modifiables à tout moment depuis la fiche.
			</div>
			{list.map((r) => (
				<div key={r.id} className="grid gap-1 border p-2">
					<div className="text-sm">
						<b>
							{r.id === "opportunite" ? (
								<Term t="Attaque d'opportunité">{r.label}</Term>
							) : (
								r.label
							)}
						</b>{" "}
						<span className="text-muted-foreground text-xs">{r.help}</span>
					</div>
					<div className="flex flex-wrap gap-1">
						{r.options.map((o) => (
							<Chip
								key={o}
								on={(draft.reactions[r.id] ?? r.default) === o}
								onClick={() =>
									patch({ reactions: { ...draft.reactions, [r.id]: o } })
								}
							>
								{o}
								{o === r.default && " (défaut)"}
							</Chip>
						))}
					</div>
				</div>
			))}
		</div>
	);
}

export const ARRIVALS = [
	"Le MJ décide",
	"Rencontré sur la route du Prieuré",
	"Prisonnier libéré par le groupe",
	"Envoyé par Isaure, la fille du baron",
	"Lié à Aldo (frère, élève, ami…)",
];

export function StoryEditor({
	draft,
	patch,
	mode,
	compact,
}: Ctx & { compact?: boolean }) {
	return (
		<div className="grid gap-3">
			<div className="grid gap-3 sm:grid-cols-2">
				<Field label="Nom">
					<Input
						value={draft.name}
						onChange={(e) => patch({ name: e.target.value })}
						placeholder="ex. Garance"
					/>
				</Field>
				<Field
					label="Le MJ parle de vous au…"
					hint="Pour les accords en français dans la Narration."
				>
					<div className="flex gap-1">
						{(["il", "elle", "iel"] as const).map((p) => (
							<Chip
								key={p}
								on={draft.pronouns === p}
								onClick={() => patch({ pronouns: p })}
							>
								{p === "il"
									? "masculin (il)"
									: p === "elle"
										? "féminin (elle)"
										: "neutre (iel)"}
							</Chip>
						))}
					</div>
				</Field>
			</div>
			{!compact && (
				<>
					<Field
						label="Apparence"
						hint="Une ou deux phrases. Le MJ s'en sert pour vous décrire."
					>
						<Textarea
							rows={2}
							value={draft.appearance}
							onChange={(e) => patch({ appearance: e.target.value })}
						/>
					</Field>
					<Field
						label="Personnalité"
						hint="Un trait, un défaut, une chose à laquelle vous tenez."
					>
						<Textarea
							rows={2}
							value={draft.personality}
							onChange={(e) => patch({ personality: e.target.value })}
						/>
					</Field>
				</>
			)}
			<Field
				label="D'où venez-vous ?"
				hint="Quelques lignes suffisent : le MJ en tire votre histoire."
			>
				<Textarea
					rows={3}
					value={draft.origin}
					onChange={(e) => patch({ origin: e.target.value })}
				/>
			</Field>
			{mode === "replacement" ? (
				<div className="grid gap-1 text-sm">
					<span className="font-medium">
						Comment rejoignez-vous le groupe ?
					</span>
					<div className="flex flex-wrap gap-1">
						{ARRIVALS.map((a) => (
							<Chip
								key={a}
								on={draft.arrival === a}
								onClick={() => patch({ arrival: a })}
							>
								{a}
							</Chip>
						))}
					</div>
					<Textarea
						rows={2}
						placeholder="Précisez si vous voulez (facultatif)"
						value={draft.hook}
						onChange={(e) => patch({ hook: e.target.value })}
					/>
					<span className="text-muted-foreground text-xs">
						Le MJ vous fait entrer dans la prochaine Narration.
					</span>
				</div>
			) : (
				<Field label="Pourquoi partez-vous à l'aventure ?">
					<Textarea
						rows={2}
						value={draft.hook}
						onChange={(e) => patch({ hook: e.target.value })}
					/>
				</Field>
			)}
			<Field
				label="Un secret (facultatif)"
				hint="Seul le MJ le lit. Les autres Players ne le verront pas."
			>
				<Textarea
					rows={2}
					value={draft.secret}
					onChange={(e) => patch({ secret: e.target.value })}
				/>
			</Field>
			<div className="flex flex-wrap items-center gap-1 text-xs">
				Le MJ peut-il enrichir votre histoire ?
				<Chip
					on={draft.gmFreedom === "libre"}
					onClick={() => patch({ gmFreedom: "libre" })}
				>
					Oui : liens avec le monde, PNJ, accroches
				</Chip>
				<Chip
					on={draft.gmFreedom === "fidele"}
					onClick={() => patch({ gmFreedom: "fidele" })}
				>
					Non : seulement ce que j'ai écrit
				</Chip>
			</div>
		</div>
	);
}

/* ---------- replacement banner ---------- */

export function ReplacementBanner({
	mode,
	level,
	journal = true,
}: {
	mode: Mode;
	level: number;
	journal?: boolean;
}) {
	const [open, setOpen] = useState(false);
	if (mode !== "replacement") return null;
	return (
		<div className="border border-sky-500/40 bg-sky-500/5 p-2 text-xs">
			<b>Nouveau Character</b> pour <i>{MOCK_CAMPAIGN.name}</i>, après la mort
			d'{MOCK_CAMPAIGN.fallen.name} ({MOCK_CAMPAIGN.fallen.summary}). Vous
			arrivez au <b>niveau {level}</b>, celui du groupe :{" "}
			{MOCK_CAMPAIGN.party.map((p) => `${p.name} (${p.summary})`).join(", ")}.
			{journal && (
				<>
					{" "}
					<button
						type="button"
						className="underline"
						onClick={() => setOpen(!open)}
					>
						{open ? "Masquer" : "Ce que sait le groupe (Journal)"}
					</button>
					{open && (
						<ul className="mt-1 list-disc pl-4">
							{MOCK_CAMPAIGN.journalHighlights.map((j) => (
								<li key={j}>{j}</li>
							))}
						</ul>
					)}
				</>
			)}
		</div>
	);
}

/* ---------- compact sheet summary ---------- */

export function MiniSheet({ draft, level }: { draft: Draft; level: number }) {
	const cls = classOf(draft);
	const sp = speciesOf(draft);
	const bg = backgroundOf(draft);
	const der = derived(draft, level);
	return (
		<div className="grid gap-2 text-xs">
			<div className="text-sm font-semibold">{draft.name || "Sans nom"}</div>
			<div className="text-muted-foreground">
				{[
					sp?.name,
					draft.lineage,
					cls?.name,
					der.subclass,
					bg && `(${bg.name})`,
				]
					.filter(Boolean)
					.join(" · ") || "—"}{" "}
				· niv. {level}
			</div>
			<div className="grid grid-cols-3 gap-1">
				{ABILITIES.map((a) => {
					const v = der.scores[a.id];
					return (
						<div key={a.id} className="border p-1 text-center">
							<div className="text-muted-foreground text-[10px]">{a.short}</div>
							<div className="font-semibold">{v ?? "—"}</div>
							<div className="text-[10px]">{v != null ? fmt(mod(v)) : ""}</div>
						</div>
					);
				})}
			</div>
			<div className="flex justify-between border-t pt-1">
				<span>
					<Term t="Points de vie">PV</Term> {der.hp ?? "—"}
				</span>
				<span>
					<Term t="Classe d'armure">CA</Term> {cls ? der.ac : "—"}
				</span>
				<span>Init. {fmt(der.initiative)}</span>
				<span>
					<Term t="Bonus de maîtrise">Maîtrise</Term> {fmt(der.prof)}
				</span>
			</div>
		</div>
	);
}

/* ---------- state panel (prototype rule: surface the state) ---------- */

export function StatePanel({
	draft,
	mode,
	level,
}: {
	draft: Draft;
	mode: Mode;
	level: number;
}) {
	const [open, setOpen] = useState(false);
	const brief = gmBrief(draft, mode, level);
	return (
		<div className="fixed top-14 right-2 z-40 max-w-md text-xs">
			<button
				type="button"
				onClick={() => setOpen(!open)}
				className="ml-auto block bg-zinc-900 px-2 py-1 font-mono text-zinc-100 shadow"
			>
				{open ? "× état" : "état (prototype)"}
			</button>
			{open && (
				<div className="bg-background mt-1 max-h-[75vh] overflow-auto border p-2 font-mono shadow-lg">
					<div className="mb-1 font-sans font-semibold">
						Brief envoyé au MJ pour écrire la Lore du Character
					</div>
					<pre className="whitespace-pre-wrap">
						{JSON.stringify(brief, null, 2)}
					</pre>
					<div className="mt-2 mb-1 font-sans font-semibold">
						Brouillon (Postgres)
					</div>
					<pre className="whitespace-pre-wrap">
						{JSON.stringify(
							{ ...draft, derived: derived(draft, level) },
							null,
							2,
						)}
					</pre>
				</div>
			)}
		</div>
	);
}

export { CLASSES };
