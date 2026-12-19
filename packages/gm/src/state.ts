import {
	type Ability,
	type CharacterBuild,
	type CharacterStats,
	CLASSES,
	deriveSheet,
	type RangeBand,
	type SkillId,
	SPELLCASTING,
	type SpellcasterClassId,
	spellcastingAt,
} from "@gardiens/rules";

/** SRD 5.2.1 conditions the GM may apply (exhaustion is left to a later slice). */
export const CONDITIONS = [
	"blinded",
	"charmed",
	"deafened",
	"frightened",
	"grappled",
	"incapacitated",
	"invisible",
	"paralyzed",
	"petrified",
	"poisoned",
	"prone",
	"restrained",
	"stunned",
	"unconscious",
] as const;
export type Condition = (typeof CONDITIONS)[number];

export type CharacterState = {
	id: string;
	name: string;
	stats: CharacterStats;
	hitDie: number;
	hitDiceLeft: number;
	hp: number;
	maxHp: number;
	ac: number;
	conditions: string[];
	items: string[];
	currency: number;
	inspiration: boolean;
	/** Class id, for spell slots. Missing on states stored before spells were tracked. */
	classId?: string;
	/** Cantrips and prepared spells, refreshed from the build every Round. */
	spells?: string[];
	/** Spell slots left by spell level: index 0 is level 1. */
	slotsLeft?: number[];
	/** Death saving throws while at 0 hit points (SRD 5.2.1). */
	deathSaves?: { successes: number; failures: number };
	/** At 0 hit points but no longer making death saving throws. */
	stable?: boolean;
	/** Real death: no healing brings the Character back in the SRD subset. */
	dead?: boolean;
};

export type CreatureState = {
	id: string;
	statBlock: string;
	name: string;
	hp: number;
	maxHp: number;
	ac: number;
	conditions: string[];
};

/**
 * The combat turn cursor. `order` is the initiative order (creature ids, highest first) and
 * `turn` indexes the creature whose turn is current. States stored before the cursor existed
 * have neither field, so default `order` to `[]` and `turn` to 0 when reading them.
 */
export type CombatState = {
	active: boolean;
	round: number;
	order?: string[];
	turn?: number;
	/** Creatures that took the Dodge action, until the start of their next turn. */
	dodging?: string[];
	/** Creatures that took the Disengage action, until the start of their next turn. */
	disengaged?: string[];
	/** Creatures that used their reaction since the start of their last turn. */
	reacted?: string[];
};

export const IDLE_COMBAT: CombatState = {
	active: false,
	round: 0,
	order: [],
	turn: 0,
};

/**
 * Game state: structured, server-owned numbers the GM changes only through tools. It is plain
 * JSON so one Round attempt can work on a copy and commit it atomically.
 */
export type GameState = {
	partyLevel: number;
	milestones: number;
	characters: CharacterState[];
	creatures: CreatureState[];
	combat: CombatState;
	/** "<id>|<id>" (sorted) to the Range Band between the two creatures. */
	bands: Record<string, RangeBand>;
};

export const emptyState = (partyLevel = 1): GameState => ({
	partyLevel,
	milestones: 0,
	characters: [],
	creatures: [],
	combat: { ...IDLE_COMBAT, order: [] },
	bands: {},
});

export const cloneState = (state: GameState): GameState =>
	structuredClone(state);

export const bandKey = (a: string, b: string) => [a, b].sort().join("|");

/** Two creatures with no Range Band set between them are near each other. */
export const DEFAULT_BAND: RangeBand = "near";

export const bandBetween = (state: GameState, a: string, b: string) =>
	a === b ? "engaged" : (state.bands[bandKey(a, b)] ?? DEFAULT_BAND);

/** A validated Character as the Round loop sees it (a `character` row's relevant columns). */
export type PartyCharacter = {
	id: string;
	name: string;
	build: CharacterBuild;
	level?: number;
	/** Shelved Characters are not played. */
	shelved?: boolean;
};

export function characterState(c: PartyCharacter): CharacterState {
	const sheet = deriveSheet(c.build);
	const klass = c.build.classIds[0] as string;
	return {
		id: c.id,
		name: c.name,
		stats: {
			level: sheet.level,
			abilities: sheet.abilities,
			saveProficiencies: saveProficienciesOf(klass),
			skillProficiencies: sheet.skillProficiencies as SkillId[],
		},
		hitDie: sheet.hitDie,
		hitDiceLeft: 1,
		hp: sheet.hp,
		maxHp: sheet.hp,
		ac: sheet.ac,
		conditions: [],
		items: sheet.items,
		currency: 0,
		inspiration: false,
		classId: klass,
		spells: spellsOf(c.build),
		slotsLeft: spellSlots(klass, sheet.level),
	};
}

const spellsOf = (build: CharacterBuild) => [
	...build.cantrips,
	...build.prepared,
];

/** Full spell slots for a class at a level: empty for a class that casts no spells. */
export function spellSlots(classId: string, level: number): number[] {
	return classId in SPELLCASTING
		? [...spellcastingAt(classId as SpellcasterClassId, level).slots]
		: [];
}

function saveProficienciesOf(classId: string): Ability[] {
	return [...(CLASSES.find((k) => k.id === classId)?.savingThrows ?? [])];
}

/** Bring a stored state in line with the Party: add new Characters, keep existing numbers. */
export function syncParty(
	state: GameState,
	party: PartyCharacter[],
): GameState {
	const next = cloneState(state);
	for (const c of party) {
		if (c.shelved) continue;
		const known = next.characters.find((x) => x.id === c.id);
		if (!known) {
			next.characters.push(characterState(c));
			continue;
		}
		// Prepared spells may change after the start; older states lack the spell fields.
		known.classId ??= c.build.classIds[0] as string;
		known.spells = spellsOf(c.build);
		known.slotsLeft ??= spellSlots(known.classId, known.stats.level);
	}
	return next;
}

export class ToolError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ToolError";
	}
}
