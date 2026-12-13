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
	type SkillId,
	SPELLS,
	STANDARD_ARRAY,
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
import { Label } from "@gardiens/ui/components/label";
import { TooltipProvider } from "@gardiens/ui/components/tooltip";
import { useState } from "react";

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
			<div className="space-y-6">
				<Card>
					<CardHeader>
						<CardTitle>
							{profile.name || "Sans nom"} : {klass ? fr("class", classId) : ""}{" "}
							{fr("species", build.speciesId)},{" "}
							{fr("background", build.backgroundId)}
						</CardTitle>
					</CardHeader>
					<CardContent className="space-y-3">
						{locked && (
							<p role="status">
								La Campagne a commencé : seules les réactions et les sorts
								préparés se modifient.
							</p>
						)}
						{props.validated && <p role="status">Personnage validé.</p>}
						{errors.length > 0 && (
							<ul className="text-red-500" role="alert">
								{errors.map((e) => (
									<li key={e}>{e}</li>
								))}
							</ul>
						)}
						<h3 className="font-medium">À compléter</h3>
						{missing.length === 0 ? (
							<p>Rien : le personnage peut être validé.</p>
						) : (
							<ul className="list-disc pl-5">
								{missing.map((m) => (
									<li key={m}>{m}</li>
								))}
							</ul>
						)}
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Caractéristiques</CardTitle>
					</CardHeader>
					<CardContent className="space-y-4">
						<div className="flex gap-4">
							<Label className="gap-2">
								<input
									type="radio"
									name="method"
									disabled={locked}
									checked={build.method === "standard-array"}
									onChange={() => patch({ method: "standard-array" })}
								/>
								<Term id="standardArray">Tableau standard</Term>
							</Label>
							<Label className="gap-2">
								<input
									type="radio"
									name="method"
									disabled={locked}
									checked={build.method === "point-buy"}
									onChange={() => patch({ method: "point-buy" })}
								/>
								<Term id="pointBuy">Achat de points</Term>
							</Label>
						</div>
						{build.method === "point-buy" && (
							<p role="status">
								Points dépensés : {cost ?? "?"} / {POINT_BUY_BUDGET}
							</p>
						)}
						<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
							{ABILITIES.map((a: Ability) => (
								<div key={a} className="space-y-1">
									<Label htmlFor={`score-${a}`}>{fr("ability", a)}</Label>
									{build.method === "standard-array" ? (
										<select
											id={`score-${a}`}
											disabled={locked}
											className="w-full border bg-transparent p-1"
											value={build.scores[a]}
											onChange={(e) =>
												patch({
													scores: {
														...build.scores,
														[a]: Number(e.target.value),
													},
												})
											}
										>
											{STANDARD_ARRAY.map((v) => (
												<option key={v} value={v}>
													{v}
												</option>
											))}
										</select>
									) : (
										<input
											id={`score-${a}`}
											type="number"
											min={8}
											max={15}
											disabled={locked}
											className="w-full border bg-transparent p-1"
											value={build.scores[a]}
											onChange={(e) =>
												patch({
													scores: {
														...build.scores,
														[a]: Number(e.target.value),
													},
												})
											}
										/>
									)}
									{sheet && (
										<p>
											Total {sheet.abilities[a]} (
											<Term id="modifier">{signed(sheet.modifiers[a])}</Term>)
										</p>
									)}
								</div>
							))}
						</div>
						<p>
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
					</CardContent>
				</Card>

				{sheet && (
					<Card>
						<CardHeader>
							<CardTitle>Statistiques</CardTitle>
						</CardHeader>
						<CardContent className="space-y-2">
							<p>
								<Term id="hp">PV</Term> {sheet.hp} · <Term id="ac">CA</Term>{" "}
								{sheet.ac} · <Term id="hitDie">Dé de vie</Term> d{sheet.hitDie}{" "}
								· <Term id="proficiency">Maîtrise</Term>{" "}
								{signed(sheet.proficiencyBonus)}
							</p>
							<p>
								<Term id="save">Sauvegardes</Term> :{" "}
								{ABILITIES.map(
									(a) => `${fr("ability", a)} ${signed(sheet.saves[a])}`,
								).join(", ")}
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
						</CardContent>
					</Card>
				)}

				<Card>
					<CardHeader>
						<CardTitle>
							<Term id="skill">Compétences</Term>
						</CardTitle>
					</CardHeader>
					<CardContent className="space-y-2">
						{klass && (
							<p>
								Choisissez {klass.skillChoices.count} compétences de classe.
							</p>
						)}
						<div className="grid grid-cols-2 gap-2">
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
									{sheet && ` ${signed(sheet.skills[s])}`}
								</Label>
							))}
						</div>
					</CardContent>
				</Card>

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

				<Card>
					<CardHeader>
						<CardTitle>Histoire</CardTitle>
					</CardHeader>
					<CardContent>
						<ProfileFields
							profile={profile}
							onChange={setProfile}
							disabled={locked}
						/>
					</CardContent>
				</Card>

				<div className="flex gap-3">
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
			className="border bg-transparent p-1"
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
