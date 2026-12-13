import {
	type Ability,
	type CharacterBuild,
	type CharacterStats,
	CLASSES,
	deriveSheet,
	type RangeBand,
	type SkillId,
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
	};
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
		if (c.shelved || next.characters.some((x) => x.id === c.id)) continue;
		next.characters.push(characterState(c));
	}
	return next;
}

export class ToolError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ToolError";
	}
}
