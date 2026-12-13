// PROTOTYPE — throwaway. Shared draft model for the three Character creation variants.
// Layout is per variant; only the draft and the derived numbers are shared, so switching
// variants keeps the Character you were building.
import { useState } from "react";

import {
	ABILITIES,
	type Ability,
	BACKGROUNDS,
	type BackgroundId,
	CLASSES,
	type ClassId,
	MOCK_CAMPAIGN,
	POINT_BUY_COST,
	REACTIONS,
	SPECIES,
	SPELLCASTING,
	SPELLS,
	type SpeciesId,
	STANDARD_ARRAY,
} from "./data";

export type Mode = "new" | "replacement";

export interface Draft {
	classId?: ClassId;
	speciesId?: SpeciesId;
	lineage?: string;
	humanFeat?: string;
	backgroundId?: BackgroundId;
	bgBonusMode: "2-1" | "1-1-1";
	bgPlus2?: Ability;
	bgPlus1?: Ability;
	scoreMethod: "array" | "pointbuy";
	base: Record<Ability, number | null>;
	skills: string[];
	equipment?: string;
	divineOrder?: "Protecteur" | "Thaumaturge";
	cantrips: string[];
	spells: string[];
	asi?: string; // level 4: "+2 FOR" style or a feat name
	reactions: Record<string, string>;
	name: string;
	pronouns: "il" | "elle" | "iel" | "";
	appearance: string;
	personality: string;
	origin: string;
	hook: string; // why they adventure / how a replacement joins
	arrival: string; // replacement only: preset arrival choice
	secret: string;
	gmFreedom: "libre" | "fidele";
	touched: Record<string, boolean>; // sections the Player confirmed (vs pre-filled)
}

export const emptyBase = (): Record<Ability, number | null> => ({
	for: null,
	dex: null,
	con: null,
	int: null,
	sag: null,
	cha: null,
});

export const emptyDraft = (): Draft => ({
	bgBonusMode: "2-1",
	scoreMethod: "array",
	base: emptyBase(),
	skills: [],
	cantrips: [],
	spells: [],
	reactions: {},
	name: "",
	pronouns: "",
	appearance: "",
	personality: "",
	origin: "",
	hook: "",
	arrival: "",
	secret: "",
	gmFreedom: "libre",
	touched: {},
});

export const mod = (score: number) => Math.floor((score - 10) / 2);
export const fmt = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

export function classOf(d: Draft) {
	return CLASSES.find((c) => c.id === d.classId);
}
export function backgroundOf(d: Draft) {
	return BACKGROUNDS.find((b) => b.id === d.backgroundId);
}
export function speciesOf(d: Draft) {
	return SPECIES.find((s) => s.id === d.speciesId);
}

/** Pre-fill everything a class implies with the recommended picks. */
export function applyRecommended(
	d: Draft,
	classId: ClassId,
	level: number,
): Draft {
	const cls = CLASSES.find((c) => c.id === classId)!;
	const bg = BACKGROUNDS.find((b) => b.id === cls.recommendedBackground)!;
	const plus2 =
		bg.abilities.find((a) => cls.primary.includes(a)) ?? bg.abilities[0];
	const plus1 =
		bg.abilities.find((a) => a !== plus2 && a === "con") ??
		bg.abilities.find((a) => a !== plus2)!;
	const sc = SPELLCASTING[classId];
	const lvl = Math.max(1, Math.min(5, level)) - 1;
	const pool = (lv: (l: number) => boolean) =>
		SPELLS.filter(
			(s) => s.classes.includes(classId as "clerc" | "magicien") && lv(s.level),
		);
	const cantrips = sc
		? pool((l) => l === 0)
				.sort(byRec)
				.slice(0, sc.cantrips[lvl])
				.map((s) => s.id)
		: [];
	const spellCount = sc ? (sc.book?.[lvl] ?? sc.prepared[lvl]) : 0;
	const spells = sc
		? pool((l) => l >= 1 && l <= sc.maxSpellLevel[lvl])
				.sort((a, b) => b.level - a.level || byRec(a, b))
				.slice(0, spellCount)
				.map((s) => s.id)
		: [];
	return {
		...d,
		classId,
		backgroundId: d.touched.origine ? d.backgroundId : bg.id,
		bgBonusMode: "2-1",
		bgPlus2: d.touched.origine ? d.bgPlus2 : plus2,
		bgPlus1: d.touched.origine ? d.bgPlus1 : plus1,
		scoreMethod: "array",
		base: { ...cls.recommendedArray },
		skills: cls.skillOptions
			.filter((s) => !bg.skills.includes(s))
			.slice(0, cls.skillsToPick),
		equipment: cls.equipment.find((e) => e.recommended)?.id,
		divineOrder: classId === "clerc" ? "Protecteur" : undefined,
		cantrips,
		spells,
		asi:
			level >= 4
				? `+2 ${ABILITIES.find((a) => a.id === cls.primary[0])!.short}`
				: undefined,
		reactions: {},
	};
}
const byRec = (a: { recommended?: boolean }, b: { recommended?: boolean }) =>
	Number(!!b.recommended) - Number(!!a.recommended);

export function finalScores(d: Draft): Record<Ability, number | null> {
	const out = { ...d.base };
	const bg = backgroundOf(d);
	for (const a of ABILITIES.map((x) => x.id)) {
		const base = d.base[a];
		if (base == null) continue;
		let v = base;
		if (bg) {
			if (d.bgBonusMode === "1-1-1" && bg.abilities.includes(a)) v += 1;
			if (d.bgBonusMode === "2-1") {
				if (d.bgPlus2 === a) v += 2;
				if (d.bgPlus1 === a) v += 1;
			}
		}
		const asi = d.asi?.match(/^\+2 (\w+)$/)?.[1];
		if (asi && ABILITIES.find((x) => x.short === asi)?.id === a) v += 2;
		out[a] = Math.min(20, v);
	}
	return out;
}

export function pointsSpent(d: Draft) {
	return Object.values(d.base).reduce<number>(
		(s, v) => s + (v == null ? 0 : (POINT_BUY_COST[v] ?? 0)),
		0,
	);
}

export function arrayLeft(d: Draft) {
	const left = [...STANDARD_ARRAY];
	for (const v of Object.values(d.base)) {
		const i = v == null ? -1 : left.indexOf(v);
		if (i >= 0) left.splice(i, 1);
	}
	return left;
}

export function derived(d: Draft, level: number) {
	const cls = classOf(d);
	const fs = finalScores(d);
	const m = (a: Ability) => mod(fs[a] ?? 10);
	const prof = level >= 5 ? 3 : 2;
	const hp = cls
		? cls.hitDie +
			m("con") +
			(level - 1) * (cls.hitDie / 2 + 1 + m("con")) +
			(d.speciesId === "nain" ? level : 0)
		: undefined;
	let ac = 10 + m("dex");
	if (cls?.id === "guerrier" && d.equipment === "A") ac = 16;
	if (cls?.id === "guerrier" && d.equipment === "B") ac = 12 + m("dex");
	if (cls?.id === "roublard" && d.equipment === "A") ac = 11 + m("dex");
	if (cls?.id === "clerc" && d.equipment === "A")
		ac = 13 + Math.min(2, m("dex")) + 2;
	const sc = cls ? SPELLCASTING[cls.id] : undefined;
	const lvl = level - 1;
	const spellAbility: Ability | undefined =
		cls?.id === "clerc" ? "sag" : cls?.id === "magicien" ? "int" : undefined;
	return {
		scores: fs,
		prof,
		hp,
		ac,
		initiative: m("dex") + (d.backgroundId === "criminel" ? prof : 0),
		spellDc: spellAbility ? 8 + prof + m(spellAbility) : undefined,
		cantripsNeeded: sc
			? sc.cantrips[lvl] + (d.divineOrder === "Thaumaturge" ? 1 : 0)
			: 0,
		spellsNeeded: sc ? (sc.book?.[lvl] ?? sc.prepared[lvl]) : 0,
		spellsLabel: sc?.book ? "sorts dans le grimoire" : "sorts préparés",
		maxSpellLevel: sc ? sc.maxSpellLevel[lvl] : 0,
		subclass: cls && level >= 3 ? cls.subclass : undefined,
		features: cls ? cls.features.filter((f) => f.level <= level) : [],
	};
}

export interface Section {
	id: string;
	label: string;
	missing: string[];
}

/** Every section of the form with what is still missing. Order = variant A's step order. */
export function sections(d: Draft, mode: Mode, level: number): Section[] {
	const cls = classOf(d);
	const der = derived(d, level);
	const out: Section[] = [];
	out.push({
		id: "classe",
		label: "Classe",
		missing: cls ? [] : ["choisir une classe"],
	});
	const origine: string[] = [];
	if (!d.speciesId) origine.push("espèce");
	const sp = speciesOf(d);
	if (sp?.lineage && !d.lineage) origine.push("lignée");
	if (d.speciesId === "humain" && !d.humanFeat)
		origine.push("don d'origine (Polyvalent)");
	if (!d.backgroundId) origine.push("historique");
	if (d.bgBonusMode === "2-1" && (!d.bgPlus2 || !d.bgPlus1))
		origine.push("répartir +2/+1");
	out.push({ id: "origine", label: "Origine", missing: origine });
	const caracs: string[] = [];
	if (Object.values(d.base).some((v) => v == null))
		caracs.push("attribuer les 6 valeurs");
	if (d.scoreMethod === "pointbuy" && pointsSpent(d) !== 27)
		caracs.push(`dépenser 27 points (${pointsSpent(d)})`);
	out.push({ id: "caracs", label: "Caractéristiques", missing: caracs });
	out.push({
		id: "competences",
		label: "Compétences",
		missing:
			cls && d.skills.length !== cls.skillsToPick
				? [`choisir ${cls.skillsToPick} compétences`]
				: [],
	});
	out.push({
		id: "equipement",
		label: "Équipement",
		missing: d.equipment ? [] : ["choisir un paquetage"],
	});
	if (cls?.casts) {
		const miss: string[] = [];
		if (d.cantrips.length !== der.cantripsNeeded)
			miss.push(`${der.cantripsNeeded} tours de magie (${d.cantrips.length})`);
		if (d.spells.length !== der.spellsNeeded)
			miss.push(`${der.spellsNeeded} ${der.spellsLabel} (${d.spells.length})`);
		out.push({ id: "sorts", label: "Sorts", missing: miss });
	}
	if (level >= 2) {
		out.push({
			id: "niveaux",
			label: `Niveaux 2–${level}`,
			missing: level >= 4 && !d.asi ? ["amélioration du niveau 4"] : [],
		});
	}
	out.push({ id: "reactions", label: "Réactions", missing: [] });
	const id: string[] = [];
	if (!d.name.trim()) id.push("nom");
	if (!d.pronouns) id.push("pronoms (accords du MJ)");
	if (mode === "replacement" && !d.arrival) id.push("arrivée dans le groupe");
	out.push({
		id: "histoire",
		label: mode === "replacement" ? "Histoire et arrivée" : "Histoire",
		missing: id,
	});
	return out;
}

export function activeReactions(d: Draft, level: number) {
	return REACTIONS.filter((r) =>
		r.when({ classId: d.classId, level, spells: d.spells }),
	);
}

/** What the server would hand the GM so it writes the Character's backstory Lore. */
export function gmBrief(d: Draft, mode: Mode, level: number) {
	const cls = classOf(d);
	const sp = speciesOf(d);
	const bg = backgroundOf(d);
	return {
		kind: mode === "replacement" ? "replacement_character" : "new_character",
		campaign: MOCK_CAMPAIGN.name,
		level,
		replaces: mode === "replacement" ? MOCK_CAMPAIGN.fallen.name : undefined,
		mechanics: [sp?.name, d.lineage, cls?.name, bg && `historique ${bg.name}`]
			.filter(Boolean)
			.join(", "),
		playerWrote: {
			name: d.name,
			pronouns: d.pronouns,
			appearance: d.appearance,
			personality: d.personality,
			origin: d.origin,
			hook: d.hook,
			arrival: mode === "replacement" ? d.arrival : undefined,
			secret_gm_only: d.secret || undefined,
		},
		gmMay:
			d.gmFreedom === "libre"
				? "add ties to existing Lore and NPCs, and hooks"
				: "stay with what the Player wrote",
	};
}

export function useDraft() {
	const [draft, setDraft] = useState<Draft>(emptyDraft);
	const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
	const touch = (id: string) =>
		setDraft((d) => ({ ...d, touched: { ...d.touched, [id]: true } }));
	return { draft, setDraft, patch, touch, reset: () => setDraft(emptyDraft()) };
}
