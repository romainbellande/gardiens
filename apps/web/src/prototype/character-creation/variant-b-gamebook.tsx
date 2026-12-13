// PROTOTYPE — throwaway. Variant B: gamebook. Story first, one question per page, answers
// look like Choices in a Narration; mechanics are filled in behind the scenes and can be
// refined at the end. Rules terms are explained in the prose, not in a glossary.
import { Button } from "@gardiens/ui/components/button";
import { Input } from "@gardiens/ui/components/input";
import { Textarea } from "@gardiens/ui/components/textarea";
import { cn } from "@gardiens/ui/lib/utils";
import { type ReactNode, useState } from "react";

import { BACKGROUNDS, CLASSES, MOCK_CAMPAIGN, SPECIES } from "./data";
import {
	AbilityEditor,
	ARRIVALS,
	Chip,
	type Ctx,
	EquipmentEditor,
	LevelsEditor,
	MiniSheet,
	ReactionsEditor,
	ReplacementBanner,
	SkillsEditor,
	SpellsEditor,
	TermProvider,
} from "./pieces";
import {
	applyRecommended,
	backgroundOf,
	classOf,
	sections,
	speciesOf,
} from "./state";

export const name = "Livre-jeu";

const DANGER: Record<string, string> = {
	guerrier: "Je dégaine et je me place devant les autres.",
	roublard: "Je disparais dans l'ombre et je frappe là où ça fait mal.",
	clerc: "J'invoque ma foi pour protéger et soigner mes compagnons.",
	magicien: "Je murmure une formule apprise dans mon grimoire.",
};
const BEFORE: Record<string, string> = {
	acolyte: "Je servais dans un temple, entre prières et registres.",
	criminel: "Je vivais de larcins dans les ruelles.",
	sage: "J'étudiais de vieux livres dans une bibliothèque.",
	soldat: "Je portais l'uniforme d'une armée.",
};

function Page({
	title,
	children,
	footer,
}: {
	title: ReactNode;
	children: ReactNode;
	footer?: ReactNode;
}) {
	return (
		<div className="grid gap-5">
			<h2 className="font-serif text-2xl leading-snug">{title}</h2>
			{children}
			{footer}
		</div>
	);
}

function Choice({
	n,
	on,
	onClick,
	children,
	note,
}: {
	n: number;
	on?: boolean;
	onClick: () => void;
	children: ReactNode;
	note?: ReactNode;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			className={cn(
				"grid grid-cols-[2rem_1fr] gap-2 border p-3 text-left font-serif",
				on ? "border-primary bg-primary/10" : "hover:bg-muted",
			)}
		>
			<span className="text-muted-foreground text-lg">{n}.</span>
			<span>
				<span className="text-base">{children}</span>
				{note && (
					<span className="text-muted-foreground mt-1 block font-sans text-xs">
						{note}
					</span>
				)}
			</span>
		</button>
	);
}

export function VariantB(
	ctx: Ctx & { setDraft: (f: (d: Ctx["draft"]) => Ctx["draft"]) => void },
) {
	const { draft, patch, touch, mode, level, setDraft } = ctx;
	const [page, setPage] = useState(0);
	const [refine, setRefine] = useState<string | null>(null);
	const cls = classOf(draft);
	const bg = backgroundOf(draft);
	const sp = speciesOf(draft);
	const next = () => setPage((p) => p + 1);

	const pickClass = (id: (typeof CLASSES)[number]["id"]) =>
		setDraft((d) => {
			const r = applyRecommended(d, id, level);
			const b = backgroundOf(r)!;
			const c = classOf(r)!;
			const plus2 =
				b.abilities.find((a) => c.primary.includes(a)) ??
				b.abilities.find((a) => a === "con") ??
				b.abilities[0];
			return {
				...r,
				bgPlus2: plus2,
				bgPlus1:
					b.abilities.find((a) => a !== plus2 && a === "con") ??
					b.abilities.find((a) => a !== plus2),
			};
		});

	const pages: ReactNode[] = [
		<Page
			key="before"
			title={
				mode === "replacement"
					? `${MOCK_CAMPAIGN.fallen.name} est tombé. Une nouvelle silhouette approche du campement… Qui était-elle, avant ?`
					: "Avant que l'aventure ne vous trouve, quelle était votre vie ?"
			}
		>
			<div className="grid gap-2">
				{BACKGROUNDS.map((b, i) => (
					<Choice
						key={b.id}
						n={i + 1}
						on={draft.backgroundId === b.id}
						onClick={() => {
							touch("origine");
							patch({
								backgroundId: b.id,
								bgPlus2: b.abilities[0],
								bgPlus1: b.abilities[1],
							});
							next();
						}}
						note={`Historique ${b.name} : ${b.skills.join(" et ")}, don « ${b.feat} ».`}
					>
						{BEFORE[b.id]}
					</Choice>
				))}
			</div>
		</Page>,
		<Page
			key="danger"
			title="Une bête surgit des fourrés, crocs en avant. Que faites-vous ?"
		>
			<div className="grid gap-2">
				{CLASSES.map((c, i) => (
					<Choice
						key={c.id}
						n={i + 1}
						on={draft.classId === c.id}
						onClick={() => {
							pickClass(c.id);
							next();
						}}
						note={`${c.name}. ${c.forNewcomers}`}
					>
						{DANGER[c.id]}
					</Choice>
				))}
			</div>
		</Page>,
		<Page key="people" title="De quel peuple êtes-vous issu ?">
			<div className="grid gap-2 sm:grid-cols-3">
				{SPECIES.map((s) => (
					<button
						type="button"
						key={s.id}
						onClick={() =>
							patch({
								speciesId: s.id,
								lineage: undefined,
								humanFeat: s.id === "humain" ? "Robuste" : undefined,
							})
						}
						className={cn(
							"border p-2 text-left",
							draft.speciesId === s.id
								? "border-primary bg-primary/10"
								: "hover:bg-muted",
						)}
					>
						<div className="font-serif">{s.name}</div>
						<div className="text-muted-foreground text-[11px]">
							{s.traits.slice(0, 2).join(" · ")}
						</div>
					</button>
				))}
			</div>
			{sp?.lineage && (
				<div className="flex flex-wrap items-center gap-1 text-sm">
					<span className="font-serif">Votre lignée :</span>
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
				<div className="text-muted-foreground text-xs">
					Les humains gagnent un don de plus : « Robuste » (plus de points de
					vie) est choisi pour vous, modifiable à la fin.
				</div>
			)}
			<Button
				disabled={!draft.speciesId || (!!sp?.lineage && !draft.lineage)}
				onClick={next}
			>
				Continuer
			</Button>
		</Page>,
		<Page key="name" title="Comment vous appelle-t-on ?">
			<Input
				className="font-serif text-lg"
				value={draft.name}
				onChange={(e) => patch({ name: e.target.value })}
				placeholder="Votre nom"
			/>
			<div className="flex flex-wrap items-center gap-1 text-sm">
				<span className="font-serif">Le conteur dira :</span>
				{(["il", "elle", "iel"] as const).map((p) => (
					<Chip
						key={p}
						on={draft.pronouns === p}
						onClick={() => patch({ pronouns: p })}
					>
						{p === "il"
							? "« il est arrivé »"
							: p === "elle"
								? "« elle est arrivée »"
								: "« iel est arrivé·e »"}
					</Chip>
				))}
			</div>
			<Textarea
				rows={2}
				className="font-serif"
				placeholder="À quoi ressemblez-vous ? (facultatif)"
				value={draft.appearance}
				onChange={(e) => patch({ appearance: e.target.value })}
			/>
			<Button disabled={!draft.name || !draft.pronouns} onClick={next}>
				Continuer
			</Button>
		</Page>,
		<Page
			key="story"
			title={`${draft.name || "Vous"}, en quelques lignes : d'où venez-vous, et qu'est-ce qui vous pousse sur la route ?`}
		>
			<Textarea
				rows={5}
				className="font-serif"
				value={draft.origin}
				onChange={(e) => patch({ origin: e.target.value })}
				placeholder={bg ? `${bg.storySeed} …` : ""}
			/>
			<div className="text-muted-foreground text-xs">
				Le Maître du jeu tissera votre histoire à partir de ces lignes et la
				reliera au monde.
			</div>
			{mode === "replacement" && (
				<div className="grid gap-2">
					<div className="font-serif">
						Comment croisez-vous la route du groupe ?
					</div>
					{ARRIVALS.map((a, i) => (
						<Choice
							key={a}
							n={i + 1}
							on={draft.arrival === a}
							onClick={() => patch({ arrival: a })}
						>
							{a}
						</Choice>
					))}
				</div>
			)}
			<details className="text-sm">
				<summary className="cursor-pointer font-serif">
					Confier un secret au Maître du jeu…
				</summary>
				<Textarea
					rows={2}
					className="mt-2"
					value={draft.secret}
					onChange={(e) => patch({ secret: e.target.value })}
					placeholder="Personne d'autre ne le lira."
				/>
				<div className="mt-1 flex flex-wrap gap-1 text-xs">
					<Chip
						on={draft.gmFreedom === "libre"}
						onClick={() => patch({ gmFreedom: "libre" })}
					>
						Le MJ peut inventer des liens et des secrets
					</Chip>
					<Chip
						on={draft.gmFreedom === "fidele"}
						onClick={() => patch({ gmFreedom: "fidele" })}
					>
						Il s'en tient à ce que j'ai écrit
					</Chip>
				</div>
			</details>
			<Button
				disabled={mode === "replacement" && !draft.arrival}
				onClick={next}
			>
				Voir mon Character
			</Button>
		</Page>,
	];

	const missing = sections(draft, mode, level).filter((s) => s.missing.length);
	const REFINE: { id: string; label: string; el: ReactNode; show: boolean }[] =
		[
			{
				id: "caracs",
				label: "Caractéristiques",
				el: <AbilityEditor {...ctx} />,
				show: true,
			},
			{
				id: "competences",
				label: "Compétences",
				el: <SkillsEditor {...ctx} />,
				show: true,
			},
			{
				id: "equipement",
				label: "Équipement",
				el: <EquipmentEditor {...ctx} />,
				show: true,
			},
			{
				id: "sorts",
				label: "Sorts",
				el: <SpellsEditor {...ctx} />,
				show: !!cls?.casts,
			},
			{
				id: "niveaux",
				label: `Niveaux 2–${level}`,
				el: <LevelsEditor {...ctx} />,
				show: level >= 2,
			},
			{
				id: "reactions",
				label: "Réactions en combat",
				el: <ReactionsEditor {...ctx} />,
				show: true,
			},
		];

	return (
		<TermProvider value={{ style: "tooltip", open: () => {} }}>
			<div className="mx-auto grid max-w-2xl gap-6 p-6">
				<ReplacementBanner
					mode={mode}
					level={level}
					journal={page >= pages.length}
				/>
				<div className="flex gap-1">
					{[...pages, null].map((_, i) => (
						<button
							type="button"
							// biome-ignore lint/suspicious/noArrayIndexKey: prototype
							key={i}
							onClick={() => i <= page && setPage(i)}
							className={cn(
								"h-1 flex-1",
								i <= page ? "bg-primary" : "bg-muted",
							)}
						/>
					))}
				</div>
				{page < pages.length ? (
					<>
						{pages[page]}
						{page > 0 && (
							<button
								type="button"
								className="justify-self-start text-xs underline"
								onClick={() => setPage(page - 1)}
							>
								← revenir
							</button>
						)}
					</>
				) : (
					<Page
						title={`${draft.name || "Votre Character"} est prêt${draft.pronouns === "elle" ? "e" : draft.pronouns === "iel" ? "·e" : ""} à jouer.`}
					>
						<div className="border p-3">
							<MiniSheet draft={draft} level={level} />
						</div>
						<div className="text-muted-foreground text-sm">
							Tout le reste a été choisi pour vous selon votre style (
							{cls?.name}). Vous pouvez affiner maintenant, ou plus tard depuis
							votre fiche.
						</div>
						<div className="grid gap-1">
							{REFINE.filter((r) => r.show).map((r) => (
								<div key={r.id} className="border">
									<button
										type="button"
										className="flex w-full justify-between p-2 text-left text-sm"
										onClick={() => setRefine(refine === r.id ? null : r.id)}
									>
										<span>Affiner : {r.label}</span>
										<span className="text-muted-foreground text-xs">
											{draft.touched[r.id] ? "modifié" : "choix conseillé"}
										</span>
									</button>
									{refine === r.id && (
										<div className="border-t p-3">{r.el}</div>
									)}
								</div>
							))}
						</div>
						{missing.length > 0 && (
							<div className="text-xs text-amber-500">
								Il reste :{" "}
								{missing.map((s) => s.missing.join(", ")).join(" · ")}
							</div>
						)}
						<Button disabled={missing.length > 0}>
							{mode === "replacement"
								? "Rejoindre le groupe"
								: "Entrer dans la Campagne"}
						</Button>
						<button
							type="button"
							className="justify-self-start text-xs underline"
							onClick={() => setPage(page - 1)}
						>
							← revenir
						</button>
					</Page>
				)}
			</div>
		</TermProvider>
	);
}
