import {
	ABILITIES,
	type Ability,
	type AbilityScores,
	abilityModifier,
	fromPointBuy,
	fromStandardArray,
} from "./abilities";
import {
	armorClass,
	maxHitPoints,
	saveModifier,
	skillModifier,
} from "./checks";
import {
	type Armor,
	BACKGROUNDS,
	CLASSES,
	ITEMS,
	SKILLS,
	type SkillId,
	SPECIES,
	SPELLS,
} from "./data";
import type { SpellcasterClassId } from "./progression";
import {
	assertNoMulticlass,
	proficiencyBonus,
	spellcastingAt,
} from "./progression";

/**
 * Character creation rules: starting packs, recommended picks, validation and
 * the derived sheet. Pure functions so the server owns every computed value.
 * Characters are created at level 1; replacement at the Party's level is #26.
 */

export const PRONOUNS = ["il", "elle"] as const;
export type Pronoun = (typeof PRONOUNS)[number];

export type AbilityMethod = "standard-array" | "point-buy";

export interface CharacterBuild {
	backgroundId: string;
	/** An array so multiclass attempts are representable, and rejected. */
	classIds: string[];
	speciesId: string;
	method: AbilityMethod;
	/** Scores before the background increases. */
	scores: AbilityScores;
	backgroundBonus: { plus2: Ability; plus1: Ability };
	/** Class skill choices, on top of the background's two skills. */
	skills: SkillId[];
	packId: string;
	cantrips: string[];
	prepared: string[];
	/** Standing reaction preferences (ids from REACTION_PREFERENCES). */
	reactions: string[];
}

export interface CharacterProfile {
	name: string;
	pronoun: Pronoun | null;
	appearance: string;
	personality: string;
	origins: string;
	motive: string;
	/** Read only by the Game Master, never by other Players. */
	secret: string | null;
	gmMayAddTies: boolean;
}

export const PROFILE_LIMITS = { name: 60, text: 600, secret: 1000 } as const;

// ---- Starting packs (no gold option) --------------------------------------

export interface StartingPack {
	id: string;
	classId: string;
	items: readonly string[];
}
export const STARTING_PACKS: readonly StartingPack[] = [
	{
		id: "fighter-a",
		classId: "fighter",
		items: ["chain-mail", "longsword", "shield", "handaxe", "rope"],
	},
	{
		id: "fighter-b",
		classId: "fighter",
		items: ["studded-leather-armor", "shortsword", "longbow", "rope"],
	},
	{
		id: "rogue-a",
		classId: "rogue",
		items: ["leather-armor", "rapier", "shortbow", "dagger", "thieves-tools"],
	},
	{
		id: "rogue-b",
		classId: "rogue",
		items: ["leather-armor", "shortsword", "dagger", "thieves-tools", "rope"],
	},
	{
		id: "cleric-a",
		classId: "cleric",
		items: ["chain-shirt", "shield", "mace", "holy-symbol", "healers-kit"],
	},
	{
		id: "cleric-b",
		classId: "cleric",
		items: ["scale-mail", "shield", "spear", "holy-symbol", "torch"],
	},
	{
		id: "wizard-a",
		classId: "wizard",
		items: ["quarterstaff", "arcane-focus", "potion-of-healing", "torch"],
	},
	{
		id: "wizard-b",
		classId: "wizard",
		items: ["dagger", "arcane-focus", "rope", "torch"],
	},
];

// ---- Feats and reactions --------------------------------------------------

export const FEAT_LABELS_FR: Record<string, string> = {
	"magic-initiate-cleric": "Initié à la magie (Clerc)",
	"magic-initiate-wizard": "Initié à la magie (Magicien)",
	alert: "Alerte",
	"savage-attacker": "Attaquant sauvage",
	tough: "Robuste",
};
/** A Human picks one extra Origin feat; the form pre-fills Tough. */
export const HUMAN_EXTRA_FEAT = "tough";

export const REACTION_PREFERENCES = [
	"opportunity-attack",
	"shield",
	"counterspell",
] as const;

// ---- Recommended picks ----------------------------------------------------

/** Ability priority per class: main ability first. */
const PRIORITY: Record<string, readonly Ability[]> = {
	fighter: ["str", "con", "dex", "wis", "int", "cha"],
	rogue: ["dex", "con", "int", "wis", "cha", "str"],
	cleric: ["wis", "con", "str", "cha", "dex", "int"],
	wizard: ["int", "con", "dex", "wis", "cha", "str"],
};

const DEFAULT_SPELLS: Record<
	SpellcasterClassId,
	{ cantrips: string[]; prepared: string[] }
> = {
	cleric: {
		cantrips: ["sacred-flame", "guidance", "light"],
		prepared: ["bless", "cure-wounds", "healing-word", "guiding-bolt"],
	},
	wizard: {
		cantrips: ["fire-bolt", "mage-hand", "light"],
		prepared: ["magic-missile", "shield", "sleep", "mage-armor"],
	},
};

const isCaster = (id: string): id is SpellcasterClassId =>
	id === "cleric" || id === "wizard";

function lookup<T extends { id: string }>(list: readonly T[], id: string) {
	return list.find((e) => e.id === id);
}

/** Everything pre-filled from the class and background, ready to edit. */
export function recommendedBuild(
	classId: string,
	backgroundId: string,
	speciesId: string,
): CharacterBuild {
	const klass = lookup(CLASSES, classId);
	const background = lookup(BACKGROUNDS, backgroundId);
	if (!klass || !background) throw new Error("Unknown class or background");
	const order = PRIORITY[classId] ?? ABILITIES;
	const array = [15, 14, 13, 12, 10, 8];
	const scores = {} as AbilityScores;
	order.forEach((a, i) => {
		scores[a] = array[i] as number;
	});
	const options = order.filter((a) => background.abilityOptions.includes(a));
	const plus2 = options[0] as Ability;
	const plus1 = options[1] as Ability;
	const bgSkills = background.skills as readonly SkillId[];
	const skills = klass.skillChoices.from
		.filter((s) => !bgSkills.includes(s))
		.slice(0, klass.skillChoices.count);
	const spells = isCaster(classId)
		? DEFAULT_SPELLS[classId]
		: { cantrips: [], prepared: [] };
	return {
		backgroundId,
		classIds: [classId],
		speciesId,
		method: "standard-array",
		scores,
		backgroundBonus: { plus2, plus1 },
		skills,
		packId: `${classId}-a`,
		cantrips: [...spells.cantrips],
		prepared: [...spells.prepared],
		reactions: ["opportunity-attack"],
	};
}

export const EMPTY_PROFILE: CharacterProfile = {
	name: "",
	pronoun: null,
	appearance: "",
	personality: "",
	origins: "",
	motive: "",
	secret: null,
	gmMayAddTies: true,
};

export interface ReadyMadeCharacter {
	id: string;
	suggestedName: string;
	pronoun: Pronoun;
	build: CharacterBuild;
}
/** One fully filled Character per class, adopted in one step then edited. */
export const READY_MADE: readonly ReadyMadeCharacter[] = [
	{
		id: "ready-fighter",
		suggestedName: "Brann",
		pronoun: "il",
		build: recommendedBuild("fighter", "soldier", "dwarf"),
	},
	{
		id: "ready-rogue",
		suggestedName: "Pip",
		pronoun: "elle",
		build: recommendedBuild("rogue", "criminal", "halfling"),
	},
	{
		id: "ready-cleric",
		suggestedName: "Sœur Aelis",
		pronoun: "elle",
		build: recommendedBuild("cleric", "acolyte", "human"),
	},
	{
		id: "ready-wizard",
		suggestedName: "Lorien",
		pronoun: "il",
		build: recommendedBuild("wizard", "sage", "elf"),
	},
];

// ---- Validation -----------------------------------------------------------

const unique = (xs: readonly string[]) => new Set(xs).size === xs.length;

/** Prepared-spell rule shared with the post-start edit. */
export function validatePrepared(
	classId: string,
	cantrips: readonly string[],
	prepared: readonly string[],
): string[] {
	const errors: string[] = [];
	if (!isCaster(classId)) {
		if (cantrips.length || prepared.length)
			errors.push("This class has no spellcasting");
		return errors;
	}
	const progress = spellcastingAt(classId, 1);
	const top = progress.slots.length;
	const check = (ids: readonly string[], level: (l: number) => boolean) => {
		for (const id of ids) {
			const spell = lookup(SPELLS, id);
			if (!spell || !spell.classes.includes(classId) || !level(spell.level))
				errors.push(`Spell ${id} is not available to a level-1 ${classId}`);
		}
	};
	if (!unique(cantrips) || !unique(prepared))
		errors.push("Spells must not repeat");
	check(cantrips, (l) => l === 0);
	check(prepared, (l) => l >= 1 && l <= top);
	if (cantrips.length > progress.cantrips)
		errors.push(`At most ${progress.cantrips} cantrips`);
	if (prepared.length > progress.prepared)
		errors.push(`At most ${progress.prepared} prepared spells`);
	return errors;
}

/** Hard errors: an invalid build is rejected, never stored. */
export function validateBuild(build: CharacterBuild): string[] {
	const errors: string[] = [];
	try {
		assertNoMulticlass(build.classIds);
	} catch (e) {
		return [(e as Error).message];
	}
	const classId = build.classIds[0] as string;
	const klass = lookup(CLASSES, classId);
	const background = lookup(BACKGROUNDS, build.backgroundId);
	if (!klass) errors.push(`Unknown class ${classId}`);
	if (!background) errors.push(`Unknown background ${build.backgroundId}`);
	if (!lookup(SPECIES, build.speciesId))
		errors.push(`Unknown species ${build.speciesId}`);
	try {
		if (build.method === "standard-array") fromStandardArray(build.scores);
		else fromPointBuy(build.scores);
	} catch (e) {
		errors.push((e as Error).message);
	}
	if (!klass || !background) return errors;

	const { plus2, plus1 } = build.backgroundBonus;
	if (
		plus2 === plus1 ||
		!background.abilityOptions.includes(plus2) ||
		!background.abilityOptions.includes(plus1)
	)
		errors.push("Background increases: +2 and +1 on two of its abilities");

	const bgSkills = background.skills as readonly SkillId[];
	for (const s of build.skills) {
		if (!klass.skillChoices.from.includes(s) || bgSkills.includes(s))
			errors.push(`Skill ${s} cannot be chosen`);
	}
	if (!unique(build.skills)) errors.push("Skills must not repeat");
	if (build.skills.length > klass.skillChoices.count)
		errors.push(`At most ${klass.skillChoices.count} class skills`);

	const pack = lookup(STARTING_PACKS, build.packId);
	if (!pack || pack.classId !== classId)
		errors.push(`Starting pack ${build.packId} is not a ${classId} pack`);

	errors.push(...validatePrepared(classId, build.cantrips, build.prepared));
	for (const r of build.reactions)
		if (!(REACTION_PREFERENCES as readonly string[]).includes(r))
			errors.push(`Unknown reaction ${r}`);
	return errors;
}

/** What is still missing before a Character can be validated. */
export function missingForValidation(
	build: CharacterBuild,
	profile: CharacterProfile,
): string[] {
	const missing: string[] = [];
	const klass = lookup(CLASSES, build.classIds[0] ?? "");
	if (klass && build.skills.length < klass.skillChoices.count)
		missing.push(`skills: choose ${klass.skillChoices.count} class skills`);
	const classId = build.classIds[0] ?? "";
	if (isCaster(classId)) {
		const p = spellcastingAt(classId, 1);
		if (build.cantrips.length < p.cantrips) missing.push("cantrips");
		if (build.prepared.length < p.prepared) missing.push("prepared spells");
	}
	if (!profile.name.trim()) missing.push("name");
	if (!profile.pronoun) missing.push("pronoun");
	for (const k of ["appearance", "personality", "origins", "motive"] as const)
		if (!profile[k].trim()) missing.push(k);
	return missing;
}

// ---- Derived sheet --------------------------------------------------------

export interface Sheet {
	level: 1;
	hitDie: number;
	proficiencyBonus: number;
	abilities: AbilityScores;
	modifiers: AbilityScores;
	saves: Record<Ability, number>;
	skills: Record<SkillId, number>;
	skillProficiencies: SkillId[];
	hp: number;
	ac: number;
	items: string[];
	feats: string[];
	spellcasting?: { ability: Ability; saveDc: number; attack: number };
}

/** Throws if the build is invalid: call validateBuild first. */
export function deriveSheet(build: CharacterBuild): Sheet {
	const errors = validateBuild(build);
	if (errors.length) throw new Error(errors.join("; "));
	const klass = lookup(CLASSES, build.classIds[0] as string) as NonNullable<
		ReturnType<typeof lookup<(typeof CLASSES)[number]>>
	>;
	const background = lookup(BACKGROUNDS, build.backgroundId) as NonNullable<
		ReturnType<typeof lookup<(typeof BACKGROUNDS)[number]>>
	>;
	const abilities = { ...build.scores };
	abilities[build.backgroundBonus.plus2] += 2;
	abilities[build.backgroundBonus.plus1] += 1;
	for (const a of ABILITIES) abilities[a] = Math.min(20, abilities[a]);

	const skillProficiencies = [
		...(background.skills as readonly SkillId[]),
		...build.skills,
	];
	const stats = {
		level: 1,
		abilities,
		saveProficiencies: klass.savingThrows,
		skillProficiencies,
	};
	const pack = lookup(STARTING_PACKS, build.packId) as StartingPack;
	const worn = pack.items
		.map((id) => lookup(ITEMS, id))
		.filter((i): i is Armor => i?.kind === "armor");
	const body = worn.find((i) => i.category !== "shield");
	const shield = worn.some((i) => i.category === "shield");
	const pb = proficiencyBonus(1);
	const modifiers = {} as AbilityScores;
	const saves = {} as Record<Ability, number>;
	for (const a of ABILITIES) {
		modifiers[a] = abilityModifier(abilities[a]);
		saves[a] = saveModifier(stats, a);
	}
	const skills = {} as Record<SkillId, number>;
	for (const s of Object.keys(SKILLS) as SkillId[])
		skills[s] = skillModifier(stats, s);
	const casting = klass.spellcastingAbility;
	return {
		level: 1,
		hitDie: klass.hitDie,
		proficiencyBonus: pb,
		abilities,
		modifiers,
		saves,
		skills,
		skillProficiencies,
		hp: maxHitPoints(klass.hitDie, abilities.con, 1),
		ac: armorClass(abilities.dex, body, shield),
		items: [...pack.items],
		feats: [
			background.feat,
			...(build.speciesId === "human" ? [HUMAN_EXTRA_FEAT] : []),
		],
		...(casting
			? {
					spellcasting: {
						ability: casting,
						saveDc: 8 + pb + modifiers[casting],
						attack: pb + modifiers[casting],
					},
				}
			: {}),
	};
}

/** The Character as other Players may see it: the secret never leaves. */
export function publicProfile<T extends { secret: string | null }>(
	profile: T,
): Omit<T, "secret"> {
	const { secret: _secret, ...rest } = profile;
	return rest;
}
