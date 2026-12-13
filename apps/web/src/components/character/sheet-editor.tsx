import {
	ABILITIES,
	type Ability,
	type CharacterBuild,
	type CharacterProfile,
	CLASSES,
	deriveSheet,
	FEAT_LABELS_FR,
	missingForValidation,
	POINT_BUY_BUDGET,
	pointBuyCost,
	REACTION_PREFERENCES,
	SKILLS,
	type SkillId,
	SPELLS,
	STARTING_PACKS,
	validateBuild,
} from "@gardiens/rules";
import { Button } from "@gardiens/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@gardiens/ui/components/card";
import { Checkbox } from "@gardiens/ui/components/checkbox";
import { Frame, Parchment } from "@gardiens/ui/components/frame";
import { Label } from "@gardiens/ui/components/label";
import { TooltipProvider } from "@gardiens/ui/components/tooltip";
import { cn } from "@gardiens/ui/lib/utils";
import { type ReactNode, useState } from "react";

import { fr, REACTION_LABELS } from "@/lib/character-text";

import { ProfileFields } from "./profile-fields";
import { Term } from "./term";

type Props = {
	initialBuild: CharacterBuild;
	initialProfile: CharacterProfile;
	/** After Campaign start only reactions and prepared spells change. */
	locked: boolean;
	validated: boolean;
	saving: boolean;
	onSave: (build: CharacterBuild, profile: CharacterProfile) => void;
	onValidate: () => void;
};

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

function toggle<T>(list: readonly T[], item: T): T[] {
	return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export function SheetEditor(props: Props) {
	const [build, setBuild] = useState(props.initialBuild);
	const [profile, setProfile] = useState(props.initialProfile);
	const { locked } = props;
	const classId = build.classIds[0] ?? "";
	const klass = CLASSES.find((c) => c.id === classId);
	const errors = validateBuild(build);
	const sheet = errors.length === 0 ? deriveSheet(build) : null;
	const missing = missingForValidation(build, profile);
	const patch = (p: Partial<CharacterBuild>) => setBuild({ ...build, ...p });
	const cost = (() => {
		try {
			return pointBuyCost(build.scores);
		} catch {
			return null;
		}
	})();
	const spells = SPELLS.filter((s) => s.classes.some((c) => c === classId));
	const dirty =
		JSON.stringify([build, profile]) !==
		JSON.stringify([props.initialBuild, props.initialProfile]);

	return (
		<TooltipProvider>
			<div className="screen-enter space-y-6">
				<Frame
					variant="ornate"
					className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8"
				>
					<div className="min-w-0">
						<p className="font-display text-muted-foreground text-xs tracking-[0.2em] uppercase">
							Fiche de personnage
						</p>
						<h1 className="gilt mt-1 text-2xl break-words sm:text-3xl">
							{profile.name || "Sans nom"}
						</h1>
						<p className="text-muted-foreground mt-1">
							{[
								klass ? fr("class", classId) : null,
								fr("species", build.speciesId),
								fr("background", build.backgroundId),
								"Niveau 1",
							]
								.filter(Boolean)
								.join(" · ")}
						</p>
					</div>
					<span
						className={cn(
							"font-display inline-flex items-center gap-1.5 rounded-sm border border-current px-2.5 py-1.5 text-xs tracking-[0.14em] uppercase",
							props.validated ? "text-success" : "text-gold-hi",
						)}
						data-testid="sheet-state"
					>
						<span aria-hidden="true">{props.validated ? "✓" : "◆"}</span>
						{props.validated ? "Validé" : "Brouillon"}
					</span>
				</Frame>

				<Frame className="space-y-3 p-4">
					{locked && (
						<p role="status">
							La Campagne a commencé : seules les réactions et les sorts
							préparés se modifient.
						</p>
					)}
					{props.validated && <p role="status">Personnage validé.</p>}
					{errors.length > 0 && (
						<ul className="text-destructive" role="alert">
							{errors.map((e) => (
								<li key={e}>{e}</li>
							))}
						</ul>
					)}
					<h2 className="text-sm tracking-[0.16em] uppercase">À compléter</h2>
					{missing.length === 0 ? (
						<p>Rien à compléter : le personnage peut être validé.</p>
					) : (
						<ul className="list-disc pl-5">
							{missing.map((m) => (
								<li key={m}>{m}</li>
							))}
						</ul>
					)}
				</Frame>

				<div className="grid gap-6 lg:grid-cols-[11rem_1fr_1fr] lg:items-start">
					<section aria-labelledby="abilities-title" className="space-y-3">
						<h2 className="sr-only" id="abilities-title">
							Caractéristiques
						</h2>
						<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-1">
							{ABILITIES.map((a: Ability) => (
								<Medallion
									key={a}
									ability={a}
									score={build.scores[a]}
									total={sheet?.abilities[a]}
									modifier={sheet?.modifiers[a]}
									disabled={locked}
									canIncrease={canRaise(build.scores, a)}
									onChange={(v) =>
										patch({ scores: { ...build.scores, [a]: v } })
									}
								/>
							))}
						</div>
						<p className="text-center text-sm" role="status">
							<Term id="pointBuy">Achat de points</Term> :{" "}
							<b className="text-gold-hi">{cost ?? "?"}</b> / {POINT_BUY_BUDGET}{" "}
							points dépensés
						</p>
						<p className="text-sm">
							Historique : +2 en{" "}
							<AbilitySelect
								value={build.backgroundBonus.plus2}
								disabled={locked}
								onChange={(plus2) =>
									patch({
										backgroundBonus: { ...build.backgroundBonus, plus2 },
									})
								}
							/>
							, +1 en{" "}
							<AbilitySelect
								value={build.backgroundBonus.plus1}
								disabled={locked}
								onChange={(plus1) =>
									patch({
										backgroundBonus: { ...build.backgroundBonus, plus1 },
									})
								}
							/>
						</p>
					</section>

					<div className="min-w-0 space-y-6">
						{sheet && (
							<>
								<div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
									<StatTile label={<Term id="ac">CA</Term>} value={sheet.ac} />
									<StatTile label={<Term id="hp">PV</Term>} value={sheet.hp} />
									<StatTile
										label="Initiative"
										value={signed(sheet.modifiers.dex)}
									/>
									<StatTile
										label={<Term id="proficiency">Maîtrise</Term>}
										value={signed(sheet.proficiencyBonus)}
									/>
								</div>
								<Frame className="space-y-2 p-4">
									<h2 className="text-gold text-sm tracking-[0.16em] uppercase">
										<Term id="save">Jets de sauvegarde</Term>
									</h2>
									<ul className="m-0 grid list-none gap-0.5 p-0">
										{ABILITIES.map((a) => (
											<ProficiencyRow
												key={a}
												label={fr("ability", a)}
												value={sheet.saves[a]}
												proficient={klass?.savingThrows.some((x) => x === a)}
											/>
										))}
									</ul>
								</Frame>
								<Frame className="space-y-2 p-4">
									<h2 className="text-gold text-sm tracking-[0.16em] uppercase">
										<Term id="skill">Compétences</Term>
									</h2>
									<ul className="m-0 grid list-none gap-0.5 p-0">
										{(Object.keys(SKILLS) as SkillId[]).map((s) => (
											<ProficiencyRow
												key={s}
												label={fr("skill", s)}
												value={sheet.skills[s]}
												proficient={sheet.skillProficiencies.includes(s)}
											/>
										))}
									</ul>
								</Frame>
								<Frame className="space-y-2 p-4">
									<p>
										<Term id="hitDie">Dé de vie</Term> d{sheet.hitDie}
									</p>
									<p>
										<Term id="feat">Dons d'origine</Term> :{" "}
										{sheet.feats.map((f) => FEAT_LABELS_FR[f] ?? f).join(", ")}
									</p>
									{sheet.spellcasting && (
										<p>
											<Term id="spellDc">DD des sorts</Term>{" "}
											{sheet.spellcasting.saveDc} · attaque{" "}
											{signed(sheet.spellcasting.attack)}
										</p>
									)}
								</Frame>
							</>
						)}
						<Card>
							<CardHeader>
								<CardTitle>Choix de compétences</CardTitle>
							</CardHeader>
							<CardContent className="space-y-2">
								{klass && (
									<p>
										Choisissez {klass.skillChoices.count} compétences de classe.
									</p>
								)}
								<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
									{(klass?.skillChoices.from ?? []).map((s) => (
										<Label key={s} className="gap-2">
											<Checkbox
												checked={build.skills.includes(s)}
												disabled={
													locked ||
													sheet?.skillProficiencies.slice(0, 2).includes(s)
												}
												onCheckedChange={() =>
													patch({ skills: toggle<SkillId>(build.skills, s) })
												}
											/>
											{fr("skill", s)}
										</Label>
									))}
								</div>
							</CardContent>
						</Card>
					</div>

					<div className="min-w-0 space-y-6">
						<Parchment className="space-y-4 p-5 sm:p-6">
							<h2 className="text-base tracking-[0.12em] uppercase">
								Histoire
							</h2>
							<ProfileFields
								profile={profile}
								onChange={setProfile}
								disabled={locked}
							/>
						</Parchment>
					</div>
				</div>

				<Card>
					<CardHeader>
						<CardTitle>
							<Term id="pack">Paquetage de départ</Term>
						</CardTitle>
					</CardHeader>
					<CardContent className="space-y-2">
						{STARTING_PACKS.filter((p) => p.classId === classId).map((p) => (
							<Label key={p.id} className="gap-2">
								<input
									type="radio"
									name="pack"
									disabled={locked}
									checked={build.packId === p.id}
									onChange={() => patch({ packId: p.id })}
								/>
								{p.items.map((i) => fr("item", i)).join(", ")}
							</Label>
						))}
					</CardContent>
				</Card>

				{spells.length > 0 && (
					<Card>
						<CardHeader>
							<CardTitle>Sorts</CardTitle>
						</CardHeader>
						<CardContent className="space-y-3">
							<div>
								<h3 className="font-medium">
									<Term id="cantrip">Tours de magie</Term>
								</h3>
								<SpellList
									spells={spells.filter((s) => s.level === 0)}
									chosen={build.cantrips}
									disabled={locked}
									onToggle={(id) =>
										patch({ cantrips: toggle(build.cantrips, id) })
									}
								/>
							</div>
							<div>
								<h3 className="font-medium">
									<Term id="prepared">Sorts préparés</Term>
								</h3>
								<SpellList
									spells={spells.filter((s) => s.level === 1)}
									chosen={build.prepared}
									onToggle={(id) =>
										patch({ prepared: toggle(build.prepared, id) })
									}
								/>
							</div>
						</CardContent>
					</Card>
				)}

				<Card>
					<CardHeader>
						<CardTitle>
							<Term id="reaction">Réactions</Term> habituelles
						</CardTitle>
					</CardHeader>
					<CardContent className="space-y-2">
						{REACTION_PREFERENCES.map((r) => (
							<Label key={r} className="gap-2">
								<Checkbox
									checked={build.reactions.includes(r)}
									onCheckedChange={() =>
										patch({ reactions: toggle(build.reactions, r) })
									}
								/>
								{REACTION_LABELS[r]}
							</Label>
						))}
					</CardContent>
				</Card>

				<div className="flex flex-wrap justify-end gap-3">
					<Button
						disabled={props.saving || errors.length > 0 || !dirty}
						onClick={() => props.onSave(build, profile)}
					>
						Enregistrer
					</Button>
					{!locked && (
						<Button
							variant="outline"
							disabled={
								props.saving || dirty || missing.length > 0 || props.validated
							}
							onClick={props.onValidate}
						>
							Valider le personnage
						</Button>
					)}
				</div>
			</div>
		</TooltipProvider>
	);
}

function AbilitySelect(props: {
	value: Ability;
	disabled: boolean;
	onChange: (a: Ability) => void;
}) {
	return (
		<select
			aria-label="Caractéristique"
			className="border-input rounded-sm border bg-transparent p-1"
			disabled={props.disabled}
			value={props.value}
			onChange={(e) => props.onChange(e.target.value as Ability)}
		>
			{ABILITIES.map((a) => (
				<option key={a} value={a}>
					{fr("ability", a)}
				</option>
			))}
		</select>
	);
}

function SpellList(props: {
	spells: readonly { id: string }[];
	chosen: readonly string[];
	disabled?: boolean;
	onToggle: (id: string) => void;
}) {
	return (
		<div className="grid grid-cols-2 gap-2">
			{props.spells.map((s) => (
				<Label key={s.id} className="gap-2">
					<Checkbox
						checked={props.chosen.includes(s.id)}
						disabled={props.disabled}
						onCheckedChange={() => props.onToggle(s.id)}
					/>
					{fr("spell", s.id)}
				</Label>
			))}
		</div>
	);
}

function canRaise(scores: CharacterBuild["scores"], a: Ability): boolean {
	if (scores[a] >= 15) return false;
	try {
		return pointBuyCost({ ...scores, [a]: scores[a] + 1 }) <= POINT_BUY_BUDGET;
	} catch {
		return false;
	}
}

function Medallion(props: {
	ability: Ability;
	score: number;
	total?: number;
	modifier?: number;
	disabled: boolean;
	canIncrease: boolean;
	onChange: (v: number) => void;
}) {
	const { ability: a, score } = props;
	const name = fr("ability", a);
	const step =
		"inline-flex size-9 items-center justify-center rounded-full border border-gold-dim text-gold-hi hover:border-gold disabled:opacity-50";
	return (
		<Frame className="px-2 py-3 text-center">
			<Label
				htmlFor={`score-${a}`}
				className="font-display text-muted-foreground justify-center text-xs tracking-[0.12em] uppercase"
			>
				{name}
			</Label>
			<p className="font-display text-gold-hi text-3xl leading-tight font-bold">
				{props.modifier === undefined ? "–" : signed(props.modifier)}
			</p>
			<div className="mt-1 flex items-center justify-center gap-1.5">
				<button
					type="button"
					aria-label={`Baisser ${name}`}
					className={step}
					disabled={props.disabled || score <= 8}
					onClick={() => props.onChange(score - 1)}
				>
					<span aria-hidden="true">−</span>
				</button>
				<input
					id={`score-${a}`}
					type="number"
					min={8}
					max={15}
					disabled={props.disabled}
					className="border-input w-10 [appearance:textfield] rounded-sm border bg-transparent py-1 text-center [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
					value={score}
					onChange={(e) => props.onChange(Number(e.target.value))}
				/>
				<button
					type="button"
					aria-label={`Monter ${name}`}
					className={step}
					disabled={props.disabled || !props.canIncrease}
					onClick={() => props.onChange(score + 1)}
				>
					<span aria-hidden="true">+</span>
				</button>
			</div>
			{props.total !== undefined && (
				<p className="text-muted-foreground mt-1 text-sm">
					Total {props.total}
				</p>
			)}
		</Frame>
	);
}

function StatTile(props: { label: ReactNode; value: ReactNode }) {
	return (
		<Frame className="flex flex-col-reverse px-2 py-3 text-center">
			<span className="font-display text-muted-foreground text-xs tracking-[0.16em] uppercase">
				{props.label}
			</span>{" "}
			<span className="font-display text-gold-hi text-2xl leading-tight font-bold">
				{props.value}
			</span>
		</Frame>
	);
}

/** Proficiency is a filled vs hollow diamond plus text, never colour alone. */
function ProficiencyRow(props: {
	label: string;
	value: number;
	proficient?: boolean;
}) {
	return (
		<li className="border-gold-dim/30 flex items-center gap-2.5 border-b py-1.5">
			<span
				aria-hidden="true"
				className={cn(
					"size-2.5 shrink-0 rotate-45 border",
					props.proficient
						? "border-gold-hi bg-gold"
						: "border-gold-dim bg-transparent",
				)}
			/>
			<span>
				{props.label}
				<span className="sr-only">
					{props.proficient ? " (maîtrise)" : " (sans maîtrise)"}
				</span>
			</span>
			<span className="text-gold-hi ml-auto font-bold tabular-nums">
				{signed(props.value)}
			</span>
		</li>
	);
}
