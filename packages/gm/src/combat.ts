import { type Rng, type RollMode, rollD20 } from "@gardiens/rules";

import {
	bandBetween,
	type CharacterState,
	type CombatState,
	type CreatureState,
	type GameState,
	ToolError,
} from "./state";

/**
 * SRD 5.2.1 combat mechanics the GM tools share: advantage from conditions and Dodge, Range Band
 * reach, damage at 0 hit points and death saving throws. Pure over the game state.
 */

export type Target =
	| { kind: "character"; c: CharacterState }
	| { kind: "creature"; c: CreatureState };

/** Conditions that stop a creature from taking actions or reactions. */
const INCAPACITATING = [
	"incapacitated",
	"paralyzed",
	"petrified",
	"stunned",
	"unconscious",
];

/** True when a condition stops the creature from taking actions or reactions. */
export const cannotAct = (c: { conditions: string[] }) =>
	c.conditions.some((x) => INCAPACITATING.includes(x));

/** Conditions that make a creature fail Strength and Dexterity saving throws. */
const FAILS_STR_DEX = ["paralyzed", "petrified", "stunned", "unconscious"];

/** True when the creature fails this saving throw outright because of a condition. */
export const failsSave = (c: { conditions: string[] }, ability: string) =>
	(ability === "str" || ability === "dex") &&
	c.conditions.some((x) => FAILS_STR_DEX.includes(x));

/** Real death: a Character marked dead, or a creature at 0 hit points. */
export const isDead = (t: Target) =>
	t.kind === "character" ? !!t.c.dead : t.c.hp === 0;

/** Advantage and disadvantage cancel out, however many of each apply. */
export function combineModes(modes: RollMode[]): RollMode {
	const adv = modes.includes("advantage");
	const dis = modes.includes("disadvantage");
	return adv === dis ? "normal" : adv ? "advantage" : "disadvantage";
}

/** Which combat set lists a creature: Dodge, Disengage or a spent reaction. */
type Marks = "dodging" | "disengaged" | "reacted";

/** True while combat runs and `id` carries the mark (Dodge, Disengage or a spent reaction). */
export const hasMark = (combat: CombatState, mark: Marks, id: string) =>
	combat.active && (combat[mark] ?? []).includes(id);

/** Give `id` the mark until the start of its next turn; marking twice is a no-op. */
export function addMark(combat: CombatState, mark: Marks, id: string) {
	const list = combat[mark] ?? [];
	if (!list.includes(id)) combat[mark] = [...list, id];
}

/** A creature's turn starts: its Dodge and Disengage end and its reaction comes back. */
export function startTurn(combat: CombatState, id: string) {
	for (const mark of ["dodging", "disengaged", "reacted"] as const)
		combat[mark] = (combat[mark] ?? []).filter((x) => x !== id);
}

const ATTACKER_DISADVANTAGE = [
	"blinded",
	"frightened",
	"poisoned",
	"prone",
	"restrained",
];
const TARGET_ADVANTAGE = [...FAILS_STR_DEX, "blinded", "restrained"];

export type Reach = "melee" | "ranged";

/**
 * The roll mode and auto-crit for one attack. In combat a melee attack needs the target engaged
 * (an illegal target is a ToolError), and a ranged attack against an engaged target has
 * disadvantage. Out of combat there are no Range Bands.
 */
export function attackMode(
	state: GameState,
	attacker: Target,
	victim: Target,
	reach: Reach,
	requested: RollMode,
): { mode: RollMode; autoCrit: boolean } {
	const inCombat = state.combat.active;
	const band = bandBetween(state, attacker.c.id, victim.c.id);
	if (inCombat && reach === "melee" && band !== "engaged")
		throw new ToolError(
			`${victim.c.id} is ${band}, out of reach of a melee attack from ${attacker.c.id}: set_range_band engaged first, or use a ranged attack`,
		);
	const modes: RollMode[] = [requested];
	if (inCombat && reach === "ranged" && band === "engaged")
		modes.push("disadvantage");
	const a = attacker.c.conditions;
	const v = victim.c.conditions;
	if (a.some((x) => ATTACKER_DISADVANTAGE.includes(x)))
		modes.push("disadvantage");
	if (a.includes("invisible")) modes.push("advantage");
	if (v.some((x) => TARGET_ADVANTAGE.includes(x))) modes.push("advantage");
	if (v.includes("invisible")) modes.push("disadvantage");
	if (v.includes("prone"))
		modes.push(band === "engaged" ? "advantage" : "disadvantage");
	if (hasMark(state.combat, "dodging", victim.c.id) && !cannotAct(victim.c))
		modes.push("disadvantage");
	const close = band === "engaged" || !inCombat;
	return {
		mode: combineModes(modes),
		autoCrit: close && (v.includes("paralyzed") || v.includes("unconscious")),
	};
}

/** A Character at 0 hit points who still makes death saving throws. */
export const isDying = (c: CharacterState) =>
	c.hp === 0 && !c.dead && !c.stable;

const addCondition = (c: { conditions: string[] }, condition: string) => {
	if (!c.conditions.includes(condition)) c.conditions.push(condition);
};

function die(c: CharacterState) {
	c.dead = true;
	c.stable = false;
	c.hp = 0;
	c.deathSaves = undefined;
	addCondition(c, "unconscious");
}

export type Downed = "down" | "dying" | "dead" | undefined;

/**
 * Apply damage under the SRD death rules. A creature dies at 0 hit points. A Character drops to 0
 * and falls unconscious, or dies outright when the damage left over reaches their hit point
 * maximum; damage while at 0 is one failed death save (two on a critical hit).
 */
export function applyDamage(t: Target, amount: number, crit = false): Downed {
	if (t.kind === "creature") {
		t.c.hp = Math.max(0, t.c.hp - amount);
		return t.c.hp === 0 ? "dead" : undefined;
	}
	const c = t.c;
	if (c.dead || amount <= 0) return undefined;
	if (c.hp > 0) {
		const left = c.hp - amount;
		if (left > 0) {
			c.hp = left;
			return undefined;
		}
		if (-left >= c.maxHp) {
			die(c);
			return "dead";
		}
		c.hp = 0;
		c.stable = false;
		c.deathSaves = { successes: 0, failures: 0 };
		addCondition(c, "unconscious");
		return "dying";
	}
	if (amount >= c.maxHp) {
		die(c);
		return "dead";
	}
	const saves = c.deathSaves ?? { successes: 0, failures: 0 };
	c.stable = false;
	c.deathSaves = { ...saves, failures: saves.failures + (crit ? 2 : 1) };
	if (c.deathSaves.failures >= 3) {
		die(c);
		return "dead";
	}
	return "dying";
}

/** Healing a Character back above 0 ends dying; the dead stay dead. */
export function applyHealing(t: Target, amount: number) {
	if (t.kind === "character" && t.c.dead)
		throw new ToolError(
			`${t.c.id} is dead: nothing in the SRD subset brings them back`,
		);
	if (t.kind === "creature" && t.c.hp === 0)
		throw new ToolError(`${t.c.id} is dead`);
	t.c.hp = Math.min(t.c.maxHp, t.c.hp + amount);
	if (t.c.hp > 0) {
		t.c.conditions = t.c.conditions.filter((x) => x !== "unconscious");
		if (t.kind === "character") {
			t.c.deathSaves = undefined;
			t.c.stable = undefined;
		}
	}
}

/** A dying Character stops rolling death saves: 0 hit points, still unconscious. */
export function stabilize(c: CharacterState) {
	if (!isDying(c)) throw new ToolError(`${c.id} is not dying`);
	c.stable = true;
	c.deathSaves = undefined;
}

export type DeathSaveOutcome = "success" | "failure" | "stable" | "dead" | "up";

/**
 * One death saving throw: 10 or more succeeds, a natural 1 counts as two failures, a natural 20
 * brings the Character back with 1 hit point. Three successes stabilize, three failures kill.
 */
export function deathSave(c: CharacterState, rng: Rng) {
	const roll = rollD20("normal", rng);
	const saves = c.deathSaves ?? { successes: 0, failures: 0 };
	let outcome: DeathSaveOutcome;
	if (roll.natural === 20) {
		applyHealing({ kind: "character", c }, 1);
		outcome = "up";
	} else if (roll.natural >= 10) {
		c.deathSaves = { ...saves, successes: saves.successes + 1 };
		outcome = c.deathSaves.successes >= 3 ? "stable" : "success";
		if (outcome === "stable") stabilize(c);
	} else {
		c.deathSaves = {
			...saves,
			failures: saves.failures + (roll.natural === 1 ? 2 : 1),
		};
		outcome = c.deathSaves.failures >= 3 ? "dead" : "failure";
		if (outcome === "dead") die(c);
	}
	return { roll, outcome };
}
