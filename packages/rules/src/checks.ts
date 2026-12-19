import { type Ability, type AbilityScores, abilityModifier } from "./abilities";
import type { Damage, Monster, MonsterAttack, SkillId, Spell } from "./data";
import { SKILLS } from "./data";
import {
	type D20Roll,
	type Rng,
	type RollMode,
	rollD20,
	rollDice,
	secureRng,
} from "./dice";
import { assertLevel, proficiencyBonus } from "./progression";

/** The stats a roll is computed from. Dice are never passed in. */
export interface CharacterStats {
	level: number;
	abilities: AbilityScores;
	saveProficiencies: readonly Ability[];
	skillProficiencies: readonly SkillId[];
	expertise?: readonly SkillId[];
}

export interface CheckResult {
	roll: D20Roll;
	modifier: number;
	total: number;
	dc?: number;
	success?: boolean;
}

function finishCheck(
	roll: D20Roll,
	modifier: number,
	dc?: number,
): CheckResult {
	const total = roll.natural + modifier;
	return {
		roll,
		modifier,
		total,
		...(dc === undefined ? {} : { dc, success: total >= dc }),
	};
}

export function saveModifier(c: CharacterStats, ability: Ability): number {
	return (
		abilityModifier(c.abilities[ability]) +
		(c.saveProficiencies.includes(ability) ? proficiencyBonus(c.level) : 0)
	);
}

export function skillModifier(c: CharacterStats, skill: SkillId): number {
	const pb = proficiencyBonus(c.level);
	const bonus = c.expertise?.includes(skill)
		? pb * 2
		: c.skillProficiencies.includes(skill)
			? pb
			: 0;
	return abilityModifier(c.abilities[SKILLS[skill]]) + bonus;
}

export interface RollOptions {
	mode?: RollMode;
	rng?: Rng;
}

export function savingThrow(
	c: CharacterStats,
	ability: Ability,
	dc?: number,
	o: RollOptions = {},
): CheckResult {
	return finishCheck(rollD20(o.mode, o.rng), saveModifier(c, ability), dc);
}

export function skillCheck(
	c: CharacterStats,
	skill: SkillId,
	dc?: number,
	o: RollOptions = {},
): CheckResult {
	return finishCheck(rollD20(o.mode, o.rng), skillModifier(c, skill), dc);
}

export interface AttackResult extends CheckResult {
	crit: boolean;
	fumble: boolean;
	hit: boolean;
}

/** A natural 20 always hits and crits; a natural 1 always misses. */
export function attackRoll(
	attackModifier: number,
	targetAc: number,
	o: RollOptions = {},
): AttackResult {
	const roll = rollD20(o.mode, o.rng);
	const total = roll.natural + attackModifier;
	const crit = roll.natural === 20;
	const fumble = roll.natural === 1;
	return {
		roll,
		modifier: attackModifier,
		total,
		dc: targetAc,
		crit,
		fumble,
		hit: crit || (!fumble && total >= targetAc),
		success: crit || (!fumble && total >= targetAc),
	};
}

/** Attack modifier for a weapon or spell: ability modifier + proficiency. */
export function attackModifier(
	c: CharacterStats,
	ability: Ability,
	proficient = true,
): number {
	return (
		abilityModifier(c.abilities[ability]) +
		(proficient ? proficiencyBonus(c.level) : 0)
	);
}

export function spellSaveDc(c: CharacterStats, ability: Ability): number {
	return 8 + attackModifier(c, ability);
}

export interface DamageResult {
	rolls: number[];
	total: number;
}

/** Critical hits double the dice, not the flat bonus. */
export function rollDamage(
	damage: Pick<Damage, "count" | "sides" | "bonus">,
	crit = false,
	rng: Rng = secureRng,
): DamageResult {
	const r = rollDice(
		{
			count: damage.count * (crit ? 2 : 1),
			sides: damage.sides,
			bonus: damage.bonus,
		},
		rng,
	);
	return { rolls: r.rolls, total: Math.max(0, r.total) };
}

/** Cantrip damage dice scale at character levels 5, 11, 17. */
export function cantripDice(base: number, level: number): number {
	assertLevel(level);
	return level >= 5 ? base + 1 : base;
}

/** A damaging spell's dice at a caster level and slot level: cantrip scaling and upcasting applied. */
export function spellDice(
	spell: Spell,
	casterLevel: number,
	slotLevel: number = spell.level,
): Pick<Damage, "count" | "sides" | "bonus"> | undefined {
	const e = spell.effect;
	if (!("damage" in e) || !e.damage) return undefined;
	if (slotLevel < spell.level) throw new Error("Slot level below spell level");
	const extra = spell.level === 0 ? 0 : slotLevel - spell.level;
	let { count, bonus = 0 } = e.damage;
	if (spell.level === 0) count = cantripDice(count, casterLevel);
	if (spell.upcast && extra > 0) {
		count += spell.upcast.count * extra;
		bonus += (spell.upcast.bonus ?? 0) * extra;
	}
	return { count, sides: e.damage.sides, bonus };
}

export function spellDamage(
	spell: Spell,
	casterLevel: number,
	slotLevel: number = spell.level,
	rng: Rng = secureRng,
): DamageResult | undefined {
	const dice = spellDice(spell, casterLevel, slotLevel);
	return dice && rollDamage(dice, false, rng);
}

export function spellHealing(
	spell: Spell,
	casterModifier: number,
	slotLevel: number = spell.level,
	rng: Rng = secureRng,
): number | undefined {
	const e = spell.effect;
	if (e.kind !== "heal") return undefined;
	if (slotLevel < spell.level) throw new Error("Slot level below spell level");
	const extra = slotLevel - spell.level;
	const count = e.dice.count + (spell.upcast?.count ?? 0) * extra;
	return rollDice({ count, sides: e.dice.sides, bonus: casterModifier }, rng)
		.total;
}

/** Damage after a successful save on a half-damage effect. */
export function halfDamage(total: number): number {
	return Math.floor(total / 2);
}

export function hitPointsAtLevel1(hitDie: number, conScore: number): number {
	return hitDie + abilityModifier(conScore);
}

/** Fixed (average) hit points gained per level after the first. */
export function hitPointsPerLevel(hitDie: number, conScore: number): number {
	return Math.floor(hitDie / 2) + 1 + abilityModifier(conScore);
}

export function maxHitPoints(
	hitDie: number,
	conScore: number,
	level: number,
): number {
	assertLevel(level);
	return (
		hitPointsAtLevel1(hitDie, conScore) +
		(level - 1) * hitPointsPerLevel(hitDie, conScore)
	);
}

/** Armor Class from armor/shield items; unarmored is 10 + Dex. */
export function armorClass(
	dexScore: number,
	armor?: { baseAc: number; dexCap: number | null },
	shield = false,
): number {
	const dex = abilityModifier(dexScore);
	const base = armor
		? armor.baseAc +
			(armor.dexCap === null
				? dex
				: armor.dexCap === 0
					? 0
					: Math.min(dex, armor.dexCap))
		: 10 + dex;
	return base + (shield ? 2 : 0);
}

/**
 * Monsters roll server-side too. The attack bonus comes from the stat block,
 * so callers never hand-feed `toHit`.
 */
export interface MonsterAttackResult {
	attack: AttackResult;
	/** Present on a hit only; crits double the dice. */
	damage?: DamageResult;
}

export function monsterAttack(
	monster: Monster,
	attackId: string,
	targetAc: number,
	o: RollOptions = {},
): MonsterAttackResult {
	const atk: MonsterAttack | undefined = monster.attacks.find(
		(a) => a.id === attackId,
	);
	if (!atk) throw new Error(`Unknown attack: ${attackId}`);
	const attack = attackRoll(atk.toHit, targetAc, o);
	return {
		attack,
		...(attack.hit
			? { damage: rollDamage(atk.damage, attack.crit, o.rng) }
			: {}),
	};
}

/** Rolled hit points (HP dice), as opposed to the fixed average `hp`. */
export function monsterHp(monster: Monster, rng: Rng = secureRng): number {
	const { count, sides, bonus } = monster.hpDice;
	return Math.max(1, rollDice({ count, sides, bonus }, rng).total);
}

/** Monster saving throw: stat-block save bonus, else the ability modifier. */
export function monsterSave(
	monster: Monster,
	ability: Ability,
	dc?: number,
	o: RollOptions = {},
): CheckResult {
	return finishCheck(
		rollD20(o.mode, o.rng),
		monster.saves?.[ability] ?? abilityModifier(monster.abilities[ability]),
		dc,
	);
}
