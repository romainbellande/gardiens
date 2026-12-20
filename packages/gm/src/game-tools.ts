import {
	ABILITIES,
	type Ability,
	abilityModifier,
	attackRoll,
	CLASSES,
	DAMAGE_TYPES,
	halfDamage,
	ITEMS,
	items,
	MONSTERS,
	maxHitPoints,
	milestoneLevelUp,
	monsters,
	proficiencyBonus,
	RANGE_BANDS,
	type Rng,
	type RollMode,
	rollD20,
	rollDamage,
	rollDice,
	rollDie,
	SKILLS,
	type SkillId,
	savingThrow,
	skillCheck,
	spellDice,
	spells,
} from "@gardiens/rules";
import { z } from "zod";

import {
	addMark,
	applyDamage,
	applyHealing,
	attackMode,
	cannotAct,
	combineModes,
	type DeathSaveOutcome,
	type Downed,
	deathSave,
	failsSave,
	hasMark,
	isDead,
	isDying,
	type Reach,
	stabilize,
	startTurn,
	type Target,
} from "./combat";
import {
	bandBetween,
	bandKey,
	type CharacterState,
	CONDITIONS,
	type CreatureState,
	IDLE_COMBAT,
	spellSlots,
	ToolError,
} from "./state";
import { defineTool, type Phase, type ToolContext } from "./tools";

const ROLL: Phase[] = ["resolve"];
const id = z.string().min(1).max(64);
const mode = z.enum(["normal", "advantage", "disadvantage"]).default("normal");
const dc = z.number().int().min(5).max(30);

function target(ctx: ToolContext, targetId: string): Target {
	const c = ctx.state.characters.find((x) => x.id === targetId);
	if (c) return { kind: "character", c };
	const m = ctx.state.creatures.find((x) => x.id === targetId);
	if (m) return { kind: "creature", c: m };
	throw new ToolError(
		`Unknown target '${targetId}'. Characters: ${ctx.state.characters.map((x) => x.id).join(", ") || "none"}; creatures: ${ctx.state.creatures.map((x) => x.id).join(", ") || "none"}`,
	);
}

function character(ctx: ToolContext, characterId: string): CharacterState {
	const found = target(ctx, characterId);
	if (found.kind !== "character")
		throw new ToolError(`'${characterId}' is a creature, not a Character`);
	return found.c;
}

/** The dead cannot be targeted; a dying Character can (each hit is a failed death save). */
function assertTargetable(t: Target) {
	if (isDead(t)) throw new ToolError(`${t.c.id} is dead`);
}

/** Where a hit left its target, for a tool result. */
const struck = (t: Target, downed: Downed) => ({
	target: t.c.id,
	targetHp: t.c.hp,
	...(downed ? { targetDown: downed } : {}),
});

function creatureSave(
	c: CreatureState,
	ability: Ability,
	dc: number,
	opts: { mode: RollMode; rng: Rng },
) {
	const m = monsters.get(c.statBlock);
	const modifier =
		m?.saves?.[ability] ?? abilityModifier(m?.abilities[ability] ?? 10);
	const roll = rollD20(opts.mode, opts.rng);
	const total = roll.natural + modifier;
	return { roll, modifier, total, success: total >= dc };
}

/**
 * One saving throw. Paralyzed, stunned, petrified and unconscious creatures fail Strength and
 * Dexterity saves; a Dodging creature has advantage on Dexterity saves.
 */
function saveFor(
	ctx: ToolContext,
	t: Target,
	ability: Ability,
	dc: number,
	requested: RollMode,
) {
	const autoFail = failsSave(t.c, ability);
	const dodging =
		ability === "dex" && hasMark(ctx.state.combat, "dodging", t.c.id);
	const opts = {
		mode: combineModes([requested, dodging ? "advantage" : "normal"]),
		rng: ctx.rng,
	};
	const r =
		t.kind === "character"
			? savingThrow(t.c.stats, ability, dc, opts)
			: creatureSave(t.c, ability, dc, opts);
	return { ...r, success: !autoFail && !!r.success };
}

const damageTypes = z.enum(DAMAGE_TYPES);

type AttackArgs = {
	attackerId: string;
	targetId: string;
	attack?: string;
	mode: RollMode;
	/** The tool the roll is shown under. */
	tool?: string;
};

type AttackProfile = {
	toHit: number;
	dice: { count: number; sides: number; bonus: number; type: string };
	label: string;
	reach: Reach;
};

function characterAttack(c: CharacterState, attack?: string): AttackProfile {
	const own = c.items
		.map((i) => ITEMS.find((x) => x.id === i))
		.filter((i) => i?.kind === "weapon");
	const weapon = attack ? own.find((w) => w?.id === attack) : own[0];
	if (attack && attack !== "unarmed" && !weapon)
		throw new ToolError(`'${attack}' is not a weapon ${c.id} carries`);
	const armed = attack === "unarmed" ? undefined : weapon;
	const str = abilityModifier(c.stats.abilities.str);
	const dex = abilityModifier(c.stats.abilities.dex);
	const mod = !armed
		? str
		: armed.reach === "ranged"
			? dex
			: armed.properties.includes("finesse")
				? Math.max(str, dex)
				: str;
	return {
		toHit: mod + (armed ? proficiencyBonus(c.stats.level) : 0),
		dice: armed
			? { ...armed.damage, bonus: mod }
			: {
					count: 0,
					sides: 4,
					bonus: Math.max(1, 1 + str),
					type: "bludgeoning",
				},
		label: armed?.id ?? "unarmed",
		reach: armed?.reach ?? "melee",
	};
}

function creatureAttack(c: CreatureState, attack?: string): AttackProfile {
	const m = MONSTERS.find((x) => x.id === c.statBlock);
	const atk = attack ? m?.attacks.find((x) => x.id === attack) : m?.attacks[0];
	if (!atk)
		throw new ToolError(
			`Unknown attack '${attack}'. ${c.statBlock} attacks: ${m?.attacks.map((x) => x.id).join(", ")}`,
		);
	return {
		toHit: atk.toHit,
		dice: {
			count: atk.damage.count,
			sides: atk.damage.sides,
			bonus: atk.damage.bonus ?? 0,
			type: atk.damage.type,
		},
		label: atk.id,
		reach: atk.reach,
	};
}

function resolveAttack(ctx: ToolContext, a: AttackArgs) {
	if (a.attackerId === a.targetId)
		throw new ToolError("A creature cannot attack itself");
	const attacker = target(ctx, a.attackerId);
	const victim = target(ctx, a.targetId);
	if (attacker.c.hp <= 0)
		throw new ToolError(`${attacker.c.id} is down and cannot attack`);
	if (cannotAct(attacker.c))
		throw new ToolError(
			`${attacker.c.id} is ${attacker.c.conditions.join(", ")} and cannot attack`,
		);
	assertTargetable(victim);
	const p =
		attacker.kind === "character"
			? characterAttack(attacker.c, a.attack)
			: creatureAttack(attacker.c, a.attack);
	const { mode, autoCrit } = attackMode(
		ctx.state,
		attacker,
		victim,
		p.reach,
		a.mode,
	);
	const r = attackRoll(p.toHit, victim.c.ac, { mode, rng: ctx.rng });
	const crit = r.hit && (r.crit || autoCrit);
	let damage = 0;
	let damageRolls: number[] = [];
	let downed: Downed;
	if (r.hit) {
		const d = rollDamage(p.dice, crit, ctx.rng);
		damage = d.total;
		damageRolls = d.rolls;
		downed = applyDamage(victim, damage, crit);
	}
	ctx.rolls.push({
		tool: a.tool ?? "request_attack",
		actor: attacker.c.id,
		label: p.label,
		rolls: [...r.roll.rolls, ...damageRolls],
		total: r.total,
		dc: victim.c.ac,
		success: r.hit,
		detail: r.hit ? `${damage} ${p.dice.type}` : undefined,
	});
	return {
		attacker: attacker.c.id,
		natural: r.roll.natural,
		mode,
		total: r.total,
		ac: victim.c.ac,
		hit: r.hit,
		crit,
		damage,
		damageType: p.dice.type,
		...struck(victim, downed),
	};
}

type CastArgs = {
	casterId: string;
	spellId: string;
	targetIds: string[];
	slotLevel?: number;
	mode: RollMode;
};

/**
 * Cast a curated SRD spell: the caster must have it prepared and a slot to spend; the server
 * rolls the spell attack, the saves and the dice, and applies damage and healing.
 */
function castSpell(ctx: ToolContext, a: CastArgs) {
	const caster = character(ctx, a.casterId);
	if (caster.hp <= 0) throw new ToolError(`${caster.id} is down`);
	if (cannotAct(caster))
		throw new ToolError(
			`${caster.id} is ${caster.conditions.join(", ")} and cannot cast`,
		);
	const spell = spells.get(a.spellId);
	if (!spell || !(caster.spells ?? []).includes(a.spellId))
		throw new ToolError(
			`${caster.id} has not prepared '${a.spellId}'. Prepared: ${(caster.spells ?? []).join(", ") || "none"}`,
		);
	const klass = CLASSES.find((k) => k.id === caster.classId);
	const ability = klass?.spellcastingAbility;
	if (!ability) throw new ToolError(`${caster.id} casts no spells`);
	const slot = spell.level === 0 ? 0 : (a.slotLevel ?? spell.level);
	if (slot !== 0) {
		if (slot < spell.level)
			throw new ToolError(
				`${spell.id} needs a level ${spell.level} slot or higher`,
			);
		const left = caster.slotsLeft?.[slot - 1] ?? 0;
		if (left <= 0)
			throw new ToolError(
				`${caster.id} has no level ${slot} spell slot left. Slots left: ${(caster.slotsLeft ?? []).join(", ") || "none"}`,
			);
	}
	const e = spell.effect;
	const targets = a.targetIds.map((t) => target(ctx, t));
	const single = e.kind !== "save" && e.kind !== "utility";
	if (single && targets.length !== 1)
		throw new ToolError(`${spell.id} takes exactly one target`);
	if (ctx.state.combat.active && spell.reach === "engaged")
		for (const t of targets) {
			const band = bandBetween(ctx.state, caster.id, t.c.id);
			if (band !== "engaged")
				throw new ToolError(
					`${spell.id} reaches only an engaged target; ${t.c.id} is ${band}`,
				);
		}
	if (slot !== 0 && caster.slotsLeft)
		caster.slotsLeft[slot - 1] = (caster.slotsLeft[slot - 1] ?? 1) - 1;

	const level = caster.stats.level;
	const casting = abilityModifier(caster.stats.abilities[ability]);
	const pb = proficiencyBonus(level);
	const effects: Record<string, unknown>[] = [];
	const self: Target = { kind: "character", c: caster };

	if (e.kind === "attack") {
		const victim = targets[0] as Target;
		assertTargetable(victim);
		const dice = spellDice(spell, level, slot || spell.level);
		for (let ray = 0; ray < (e.rays ?? 1); ray++) {
			if (isDead(victim)) break;
			const { mode, autoCrit } = attackMode(
				ctx.state,
				self,
				victim,
				spell.reach === "engaged" ? "melee" : "ranged",
				a.mode,
			);
			const r = attackRoll(pb + casting, victim.c.ac, {
				mode,
				rng: ctx.rng,
			});
			const crit = r.hit && (r.crit || autoCrit);
			const d = r.hit && dice ? rollDamage(dice, crit, ctx.rng) : undefined;
			const downed = d ? applyDamage(victim, d.total, crit) : undefined;
			ctx.rolls.push({
				tool: "cast_spell",
				actor: caster.id,
				label: spell.id,
				rolls: [...r.roll.rolls, ...(d?.rolls ?? [])],
				total: r.total,
				dc: victim.c.ac,
				success: r.hit,
				detail: d ? `${d.total} ${e.damage.type}` : undefined,
			});
			effects.push({
				hit: r.hit,
				crit,
				damage: d?.total ?? 0,
				...struck(victim, downed),
			});
		}
	} else if (e.kind === "save") {
		const dc = 8 + pb + casting;
		const dice = spellDice(spell, level, slot || spell.level);
		const rolled = dice ? rollDamage(dice, false, ctx.rng) : undefined;
		for (const t of targets) {
			assertTargetable(t);
			const r = saveFor(ctx, t, e.save, dc, "normal");
			const damage = !rolled
				? 0
				: r.success
					? e.halfOnSave
						? halfDamage(rolled.total)
						: 0
					: rolled.total;
			const downed = damage > 0 ? applyDamage(t, damage) : undefined;
			ctx.rolls.push({
				tool: "cast_spell",
				actor: t.c.id,
				label: `${spell.id} (${e.save})`,
				rolls: [...r.roll.rolls, ...(rolled?.rolls ?? [])],
				total: r.total,
				dc,
				success: r.success,
				detail: damage ? `${damage} ${e.damage?.type}` : undefined,
			});
			effects.push({ saved: r.success, damage, ...struck(t, downed) });
		}
	} else if (e.kind === "auto") {
		const victim = targets[0] as Target;
		assertTargetable(victim);
		const d = rollDamage(
			spellDice(spell, level, slot) ?? e.damage,
			false,
			ctx.rng,
		);
		const downed = applyDamage(victim, d.total);
		ctx.rolls.push({
			tool: "cast_spell",
			actor: caster.id,
			label: spell.id,
			rolls: d.rolls,
			total: d.total,
			detail: `${d.total} ${e.damage.type}`,
		});
		effects.push({ damage: d.total, ...struck(victim, downed) });
	} else if (e.kind === "heal") {
		const t = targets[0] as Target;
		const extra = slot - spell.level;
		const r = rollDice(
			{
				count: e.dice.count + (spell.upcast?.count ?? 0) * extra,
				sides: e.dice.sides,
				bonus: casting,
			},
			ctx.rng,
		);
		const total = Math.max(0, r.total);
		applyHealing(t, total);
		ctx.rolls.push({
			tool: "cast_spell",
			actor: caster.id,
			label: spell.id,
			rolls: r.rolls,
			total,
		});
		effects.push({ target: t.c.id, healing: total, targetHp: t.c.hp });
	} else if (e.kind === "stabilize") {
		const t = targets[0] as Target;
		if (t.kind !== "character") throw new ToolError(`${t.c.id} is not dying`);
		stabilize(t.c);
		effects.push({ target: t.c.id, stable: true });
	} else {
		// Utility spells change no number: the GM applies any condition with apply_condition.
		effects.push({ utility: true });
	}
	return {
		caster: caster.id,
		spell: spell.id,
		slotLevel: slot,
		slotsLeft: caster.slotsLeft ?? [],
		effects,
	};
}

const combatOrder = (ctx: ToolContext) => ctx.state.combat.order ?? [];

const findAny = (ctx: ToolContext, id: string) =>
	ctx.state.characters.find((x) => x.id === id) ??
	ctx.state.creatures.find((x) => x.id === id);

/** Whoever is not down; downed creatures lose their turn. */
const isUp = (ctx: ToolContext, id: string) => {
	const c = findAny(ctx, id);
	return !!c && c.hp > 0;
};

/** Up, or a Character who is dying and rolls a death saving throw on their turn. */
const hasTurn = (ctx: ToolContext, id: string) => {
	const c = ctx.state.characters.find((x) => x.id === id);
	return isUp(ctx, id) || (!!c && isDying(c));
};

/** Move the cursor to the next creature that has a turn, counting a new combat round on wrap. */
function advanceTurn(ctx: ToolContext) {
	const order = combatOrder(ctx);
	const combat = ctx.state.combat;
	for (let i = 0; i < order.length; i++) {
		const next = (combat.turn ?? 0) + 1;
		if (next >= order.length) {
			combat.turn = 0;
			combat.round += 1;
		} else combat.turn = next;
		if (hasTurn(ctx, order[combat.turn ?? 0] as string)) return;
	}
}

const initiativeOf = (ctx: ToolContext, id: string) => {
	const c = ctx.state.characters.find((x) => x.id === id);
	const dex = c
		? c.stats.abilities.dex
		: (monsters.get(
				ctx.state.creatures.find((x) => x.id === id)?.statBlock ?? "",
			)?.abilities.dex ?? 10);
	return rollD20("normal", ctx.rng).natural + abilityModifier(dex);
};

/** A melee attack the reacting creature can make: its first melee weapon or stat block attack. */
function meleeAttackOf(t: Target): string | undefined {
	if (t.kind === "character") {
		const weapon = t.c.items
			.map((i) => ITEMS.find((x) => x.id === i))
			.find((i) => i?.kind === "weapon" && i.reach === "melee");
		return weapon?.id ?? "unarmed";
	}
	return monsters.get(t.c.statBlock)?.attacks.find((x) => x.reach === "melee")
		?.id;
}

/**
 * Opportunity attack (SRD 5.2.1): `mover` leaves `reactor`'s reach. The reactor strikes once with
 * a melee attack if it is up, can act, still has its reaction, and the mover did not Disengage.
 */
function opportunityAttack(ctx: ToolContext, mover: Target, reactor: Target) {
	const combat = ctx.state.combat;
	if (
		reactor.c.hp <= 0 ||
		cannotAct(reactor.c) ||
		hasMark(combat, "reacted", reactor.c.id) ||
		hasMark(combat, "disengaged", mover.c.id)
	)
		return undefined;
	const attack = meleeAttackOf(reactor);
	if (!attack) return undefined;
	addMark(combat, "reacted", reactor.c.id);
	return resolveAttack(ctx, {
		attackerId: reactor.c.id,
		targetId: mover.c.id,
		attack,
		mode: "normal",
		tool: "opportunity_attack",
	});
}

/**
 * First aid (SRD 5.2.1): a Character who is up and can act makes a DC 10 Wisdom (Medicine) check
 * to stabilize a dying Character. In combat the two must be engaged.
 */
function firstAid(
	ctx: ToolContext,
	a: { helperId: string; targetId: string; mode: RollMode; tool: string },
) {
	const helper = character(ctx, a.helperId);
	const patient = character(ctx, a.targetId);
	if (helper.id === patient.id)
		throw new ToolError("A Character cannot give themselves first aid");
	if (helper.hp <= 0 || cannotAct(helper))
		throw new ToolError(`${helper.id} cannot give first aid`);
	if (!isDying(patient)) throw new ToolError(`${patient.id} is not dying`);
	const band = bandBetween(ctx.state, helper.id, patient.id);
	if (ctx.state.combat.active && band !== "engaged")
		throw new ToolError(
			`${patient.id} is ${band}: set_range_band engaged before first aid`,
		);
	const r = skillCheck(helper.stats, "medicine", 10, {
		mode: a.mode,
		rng: ctx.rng,
	});
	if (r.success) stabilize(patient);
	ctx.rolls.push({
		tool: a.tool,
		actor: helper.id,
		label: "medicine",
		rolls: r.roll.rolls,
		total: r.total,
		dc: 10,
		success: r.success,
		detail: r.success ? `${patient.id} stable` : undefined,
	});
	return {
		helper: helper.id,
		target: patient.id,
		natural: r.roll.natural,
		total: r.total,
		dc: 10,
		success: r.success,
		stable: !!patient.stable,
	};
}

/**
 * End of combat. While a Character is up, the dying wait for first aid, spare-the-dying or
 * healing; with nobody up to help, each dying Character rolls until stable or dead.
 */
function settleDying(ctx: ToolContext) {
	const settled: Record<string, DeathSaveOutcome> = {};
	if (ctx.state.characters.some((c) => c.hp > 0)) return settled;
	for (const c of ctx.state.characters) {
		while (isDying(c)) {
			const r = deathSave(c, ctx.rng);
			pushDeathSave(ctx, c, r);
			if (r.outcome !== "success" && r.outcome !== "failure")
				settled[c.id] = r.outcome;
		}
	}
	return settled;
}

function pushDeathSave(
	ctx: ToolContext,
	c: CharacterState,
	r: ReturnType<typeof deathSave>,
) {
	ctx.rolls.push({
		tool: "death_save",
		actor: c.id,
		label: "death-save",
		rolls: r.roll.rolls,
		total: r.roll.natural,
		dc: 10,
		success: r.roll.natural >= 10,
		detail: r.outcome,
	});
}

const TURN_ACTIONS = [
	"attack",
	"cast",
	"dodge",
	"disengage",
	"stabilize",
] as const;

export const gameTools = [
	defineTool({
		name: "request_check",
		description:
			"Roll an ability check for a Character. The server rolls the d20 and adds the Character's skill modifier. Use dc 10 easy, 15 medium, 20 hard.",
		phases: ROLL,
		schema: z.object({
			characterId: id,
			skill: z.enum(Object.keys(SKILLS) as [SkillId, ...SkillId[]]),
			dc,
			mode,
		}),
		run(ctx, a) {
			const c = character(ctx, a.characterId);
			const r = skillCheck(c.stats, a.skill, a.dc, {
				mode: a.mode,
				rng: ctx.rng,
			});
			ctx.rolls.push({
				tool: "request_check",
				actor: c.id,
				label: a.skill,
				rolls: r.roll.rolls,
				total: r.total,
				dc: a.dc,
				success: r.success,
			});
			return {
				natural: r.roll.natural,
				modifier: r.modifier,
				total: r.total,
				dc: a.dc,
				success: r.success,
			};
		},
	}),
	defineTool({
		name: "request_save",
		description:
			"Roll a saving throw for a Character or a creature. The server rolls and adds the save modifier.",
		phases: ROLL,
		schema: z.object({
			targetId: id,
			ability: z.enum(ABILITIES),
			dc,
			mode,
		}),
		run(ctx, a) {
			const t = target(ctx, a.targetId);
			const r = saveFor(ctx, t, a.ability, a.dc, a.mode);
			ctx.rolls.push({
				tool: "request_save",
				actor: t.c.id,
				label: a.ability,
				rolls: r.roll.rolls,
				total: r.total,
				dc: a.dc,
				success: r.success,
			});
			return {
				natural: r.roll.natural,
				modifier: r.modifier,
				total: r.total,
				dc: a.dc,
				success: r.success,
			};
		},
	}),
	defineTool({
		name: "request_attack",
		description:
			"Resolve one attack outside combat (in combat, attack with take_turn). The server rolls to hit against the target's AC and, on a hit, rolls damage and applies it. Characters attack with a weapon they carry (default: the first one, else unarmed); creatures use one of their stat block attacks.",
		phases: ROLL,
		schema: z.object({
			attackerId: id,
			targetId: id,
			attack: z.string().min(1).max(64).optional(),
			mode,
		}),
		run(ctx, a) {
			if (ctx.state.combat.active)
				throw new ToolError(
					"In combat, attack with take_turn on the attacker's turn",
				);
			return resolveAttack(ctx, a);
		},
	}),
	defineTool({
		name: "cast_spell",
		description:
			"Cast a prepared SRD spell outside combat (in combat, cast with take_turn). The server spends the slot, rolls the spell attack, saves and dice, and applies damage or healing. `targetIds` lists the targets (one for attack, healing and single-target spells). Utility spells change no number.",
		phases: ROLL,
		schema: z.object({
			casterId: id,
			spellId: z.string().min(1).max(64),
			targetIds: z.array(id).max(6).default([]),
			slotLevel: z.number().int().min(1).max(3).optional(),
			mode,
		}),
		run(ctx, a) {
			if (ctx.state.combat.active)
				throw new ToolError(
					"In combat, cast with take_turn on the caster's turn",
				);
			return castSpell(ctx, a);
		},
	}),
	defineTool({
		name: "roll_effect",
		description:
			"Roll damage or healing outside combat (a trap, a fall, a potion) from SRD dice, and apply it to the target. Refused in combat: every combat number comes from take_turn.",
		phases: ROLL,
		schema: z.object({
			targetId: id,
			effect: z.enum(["damage", "healing"]),
			count: z.number().int().min(1).max(10),
			sides: z.union([
				z.literal(4),
				z.literal(6),
				z.literal(8),
				z.literal(10),
				z.literal(12),
			]),
			bonus: z.number().int().min(-5).max(20).default(0),
			damageType: damageTypes.optional(),
		}),
		run(ctx, a) {
			if (ctx.state.combat.active)
				throw new ToolError(
					"In combat, damage and healing come from take_turn (attack or cast)",
				);
			const t = target(ctx, a.targetId);
			if (a.effect === "damage") assertTargetable(t);
			const r = rollDice(
				{ count: a.count, sides: a.sides, bonus: a.bonus },
				ctx.rng,
			);
			const total = Math.max(0, r.total);
			if (a.effect === "damage") applyDamage(t, total);
			else applyHealing(t, total);
			ctx.rolls.push({
				tool: "roll_effect",
				actor: t.c.id,
				label: a.effect,
				rolls: r.rolls,
				total,
			});
			return {
				total,
				rolls: r.rolls,
				targetHp: t.c.hp,
				...(isDead(t) ? { dead: true } : {}),
			};
		},
	}),
	defineTool({
		name: "apply_condition",
		description: "Apply an SRD condition to a Character or creature.",
		phases: ROLL,
		schema: z.object({ targetId: id, condition: z.enum(CONDITIONS) }),
		run(ctx, a) {
			const t = target(ctx, a.targetId);
			if (!t.c.conditions.includes(a.condition))
				t.c.conditions.push(a.condition);
			return { conditions: t.c.conditions };
		},
	}),
	defineTool({
		name: "remove_condition",
		description: "Remove an SRD condition from a Character or creature.",
		phases: ROLL,
		schema: z.object({ targetId: id, condition: z.enum(CONDITIONS) }),
		run(ctx, a) {
			const t = target(ctx, a.targetId);
			if (!t.c.conditions.includes(a.condition))
				throw new ToolError(`${t.c.id} does not have ${a.condition}`);
			t.c.conditions = t.c.conditions.filter((c) => c !== a.condition);
			return { conditions: t.c.conditions };
		},
	}),
	defineTool({
		name: "set_range_band",
		description:
			"Set how far two creatures are from each other: engaged, near or far. There is no grid and no feet. Melee attacks need the target engaged; unset pairs are near. In combat, `a` is the creature that moves and must be the one whose turn it is; leaving an engaged enemy provokes its opportunity attack, which the server resolves (unless `a` Disengaged).",
		phases: ROLL,
		schema: z.object({ a: id, b: id, band: z.enum(RANGE_BANDS) }),
		run(ctx, x) {
			if (x.a === x.b) throw new ToolError("Pick two different creatures");
			const mover = target(ctx, x.a);
			const other = target(ctx, x.b);
			const combat = ctx.state.combat;
			let opportunity: ReturnType<typeof opportunityAttack>;
			if (combat.active) {
				const current = combatOrder(ctx)[combat.turn ?? 0];
				if (x.a !== current)
					throw new ToolError(
						`Only the creature whose turn it is can move: it is ${current}'s turn, not ${x.a}'s`,
					);
				if (mover.c.hp <= 0 || cannotAct(mover.c))
					throw new ToolError(`${x.a} cannot move`);
				const from = bandBetween(ctx.state, x.a, x.b);
				if (from === "engaged" && x.band !== "engaged")
					opportunity = opportunityAttack(ctx, mover, other);
				// Dropped by the opportunity attack: the move does not happen.
				if (mover.c.hp <= 0)
					return { a: x.a, b: x.b, band: from, moved: false, opportunity };
			}
			ctx.state.bands[bandKey(x.a, x.b)] = x.band;
			return {
				a: x.a,
				b: x.b,
				band: x.band,
				...(opportunity ? { opportunity } : {}),
			};
		},
	}),
	defineTool({
		name: "spawn_creature",
		description:
			"Put an SRD creature into play. `statBlock` is an SRD id; `reskinName` is the French name the story gives it (reskins are allowed, stats stay SRD).",
		phases: ROLL,
		schema: z.object({
			statBlock: z.string().min(1).max(64),
			reskinName: z.string().min(1).max(80).optional(),
		}),
		run(ctx, a) {
			const m = monsters.get(a.statBlock);
			if (!m)
				throw new ToolError(
					`'${a.statBlock}' is not an SRD stat block. Available: ${MONSTERS.map((x) => x.id).join(", ")}`,
				);
			if (ctx.state.creatures.length >= 12)
				throw new ToolError("Too many creatures in play (12 maximum)");
			const n =
				ctx.state.creatures.filter((c) => c.statBlock === m.id).length + 1;
			const creature: CreatureState = {
				id: `${m.id}-${n}`,
				statBlock: m.id,
				name: a.reskinName ?? m.id,
				hp: m.hp,
				maxHp: m.hp,
				ac: m.ac,
				conditions: [],
			};
			ctx.state.creatures.push(creature);
			// A creature that joins a combat acts last in the current order.
			if (ctx.state.combat.active) ctx.state.combat.order?.push(creature.id);
			return creature;
		},
	}),
	defineTool({
		name: "take_turn",
		description:
			"Play the current creature's turn in combat and move the cursor to the next one. `creatureId` must be the creature whose turn it is (see start_combat or the game state). `action`: attack (needs `targetId`, optional `attack` and `mode`), cast (needs `spellId` and `targetIds`, optional `slotLevel`), dodge, disengage, or stabilize (first aid on an engaged dying Character, needs `targetId`). Omitted, it attacks when `targetId` is given and otherwise Dodges. A Character on the Default Action Dodges; a dying Character rolls a death saving throw (call with `creatureId` only). Out-of-order or invalid calls are refused and change nothing.",
		phases: ROLL,
		schema: z.object({
			creatureId: id,
			action: z.enum(TURN_ACTIONS).optional(),
			targetId: id.optional(),
			attack: z.string().min(1).max(64).optional(),
			spellId: z.string().min(1).max(64).optional(),
			targetIds: z.array(id).max(6).optional(),
			slotLevel: z.number().int().min(1).max(3).optional(),
			mode,
		}),
		run(ctx, a) {
			const combat = ctx.state.combat;
			if (!combat.active)
				throw new ToolError("There is no combat: call start_combat first");
			const order = combatOrder(ctx);
			const current = order[combat.turn ?? 0];
			if (!current)
				throw new ToolError(
					"This combat has no initiative order: end it and start it again",
				);
			if (a.creatureId !== current)
				throw new ToolError(
					`It is ${current}'s turn, not ${a.creatureId}'s. Initiative order: ${order.join(", ")}`,
				);
			const who = target(ctx, current);
			const chosen = a.action ?? (a.targetId ? "attack" : undefined);
			const done = (result: Record<string, unknown>) => {
				advanceTurn(ctx);
				return {
					turn: current,
					...result,
					round: combat.round,
					next: combatOrder(ctx)[combat.turn ?? 0],
				};
			};
			startTurn(combat, current);
			if (who.kind === "character" && isDying(who.c)) {
				if (chosen)
					throw new ToolError(
						`${current} is dying: call take_turn with only creatureId to roll the death saving throw`,
					);
				const r = deathSave(who.c, ctx.rng);
				pushDeathSave(ctx, who.c, r);
				return done({
					action: "death_save",
					natural: r.roll.natural,
					outcome: r.outcome,
					deathSaves: who.c.deathSaves ?? null,
				});
			}
			// Downed mid-turn: lose the turn instead of blocking the cursor.
			if (!isUp(ctx, current)) return done({ action: "skip" });
			if (cannotAct(who.c)) {
				if (chosen)
					throw new ToolError(
						`${current} is ${who.c.conditions.join(", ")} and loses the turn: call take_turn with only creatureId`,
					);
				return done({ action: "skip" });
			}
			const idle = who.kind === "character" && !!ctx.idleIds?.has(current);
			if (idle && chosen && chosen !== "dodge")
				throw new ToolError(
					`${current} took the Default Action this Round: they Dodge. Call take_turn with only creatureId`,
				);
			const action = chosen ?? "dodge";
			if (action === "attack") {
				if (!a.targetId) throw new ToolError("An attack needs a targetId");
				const outcome = resolveAttack(ctx, {
					attackerId: current,
					targetId: a.targetId,
					attack: a.attack,
					mode: a.mode,
					tool: "take_turn",
				});
				return done({ action, outcome });
			}
			if (action === "cast") {
				if (!a.spellId) throw new ToolError("Casting needs a spellId");
				const outcome = castSpell(ctx, {
					casterId: current,
					spellId: a.spellId,
					targetIds: a.targetIds ?? (a.targetId ? [a.targetId] : []),
					slotLevel: a.slotLevel,
					mode: a.mode,
				});
				return done({ action, outcome });
			}
			if (action === "stabilize") {
				if (!a.targetId) throw new ToolError("First aid needs a targetId");
				const outcome = firstAid(ctx, {
					helperId: current,
					targetId: a.targetId,
					mode: a.mode,
					tool: "take_turn",
				});
				return done({ action, outcome });
			}
			addMark(combat, action === "dodge" ? "dodging" : "disengaged", current);
			return done({ action });
		},
	}),
	defineTool({
		name: "first_aid",
		description:
			"Outside combat (in combat, use take_turn with action stabilize), a Character who is up tries to stabilize a dying Character: the server rolls a DC 10 Wisdom (Medicine) check.",
		phases: ROLL,
		schema: z.object({ helperId: id, targetId: id, mode }),
		run(ctx, a) {
			if (ctx.state.combat.active)
				throw new ToolError(
					"In combat, give first aid with take_turn (action stabilize) on the helper's turn",
				);
			return firstAid(ctx, { ...a, tool: "first_aid" });
		},
	}),
	defineTool({
		name: "start_combat",
		description:
			"Begin combat. The server rolls initiative for every Character and creature that is up and holds the turn cursor; use take_turn to play each creature's turn in order.",
		phases: ROLL,
		schema: z.object({}),
		run(ctx) {
			if (ctx.state.combat.active)
				throw new ToolError("Combat has already started");
			const ids = [...ctx.state.characters, ...ctx.state.creatures]
				.map((c) => c.id)
				.filter((i) => hasTurn(ctx, i));
			if (ids.length < 2)
				throw new ToolError("Combat needs at least two creatures that are up");
			const initiative = Object.fromEntries(
				ids.map((i) => [i, initiativeOf(ctx, i)]),
			);
			const order = [...ids].sort(
				(x, y) => (initiative[y] as number) - (initiative[x] as number),
			);
			ctx.state.combat = { active: true, round: 1, order, turn: 0 };
			return {
				...ctx.state.combat,
				initiative,
				current: order[0],
				note: "Every pair of creatures starts near: set_range_band engaged before a melee attack",
			};
		},
	}),
	defineTool({
		name: "end_combat",
		description:
			"End combat: clear the turn cursor, the initiative order and the Range Bands. Dying Characters stay dying until first_aid, spare-the-dying or healing; if no Character is up, each one rolls death saving throws until stable or dead.",
		phases: ROLL,
		schema: z.object({}),
		run(ctx) {
			if (!ctx.state.combat.active)
				throw new ToolError("There is no combat to end");
			ctx.state.combat = { ...IDLE_COMBAT, order: [] };
			ctx.state.bands = {};
			const deathSaves = settleDying(ctx);
			const dying = ctx.state.characters.filter(isDying).map((c) => c.id);
			return {
				...ctx.state.combat,
				...(Object.keys(deathSaves).length ? { deathSaves } : {}),
				...(dying.length ? { dying } : {}),
			};
		},
	}),
	defineTool({
		name: "grant_item",
		description: "Give a Character an SRD item by id.",
		phases: ROLL,
		schema: z.object({ characterId: id, itemId: z.string().min(1).max(64) }),
		run(ctx, a) {
			const c = character(ctx, a.characterId);
			if (!items.get(a.itemId))
				throw new ToolError(
					`'${a.itemId}' is not an SRD item. Available: ${ITEMS.map((x) => x.id).join(", ")}`,
				);
			if (c.items.length >= 40) throw new ToolError("Inventory is full");
			c.items.push(a.itemId);
			return { items: c.items };
		},
	}),
	defineTool({
		name: "remove_item",
		description: "Take an item away from a Character (used, lost or stolen).",
		phases: ROLL,
		schema: z.object({ characterId: id, itemId: z.string().min(1).max(64) }),
		run(ctx, a) {
			const c = character(ctx, a.characterId);
			const at = c.items.indexOf(a.itemId);
			if (at < 0) throw new ToolError(`${c.id} does not carry '${a.itemId}'`);
			c.items.splice(at, 1);
			return { items: c.items };
		},
	}),
	defineTool({
		name: "grant_currency",
		description: "Give a Character gold pieces (1 to 1000 per call).",
		phases: ROLL,
		schema: z.object({
			characterId: id,
			amount: z.number().int().min(1).max(1000),
		}),
		run(ctx, a) {
			const c = character(ctx, a.characterId);
			c.currency += a.amount;
			return { currency: c.currency };
		},
	}),
	defineTool({
		name: "grant_milestone",
		description:
			"The Party reaches a milestone: every Character gains one level (maximum level 5).",
		phases: ROLL,
		schema: z.object({}),
		run(ctx) {
			const next = (() => {
				try {
					return milestoneLevelUp(ctx.state.partyLevel);
				} catch (e) {
					throw new ToolError((e as Error).message);
				}
			})();
			ctx.state.partyLevel = next;
			ctx.state.milestones += 1;
			for (const c of ctx.state.characters) {
				if (c.dead) continue;
				c.stats.level = next;
				const max = maxHitPoints(c.hitDie, c.stats.abilities.con, next);
				if (c.hp > 0) c.hp += max - c.maxHp;
				c.maxHp = max;
				c.hitDiceLeft += 1;
				if (c.classId && c.slotsLeft) {
					const before = spellSlots(c.classId, next - 1);
					c.slotsLeft = spellSlots(c.classId, next).map(
						(n, i) => (c.slotsLeft?.[i] ?? 0) + n - (before[i] ?? 0),
					);
				}
			}
			return { partyLevel: next };
		},
	}),
	defineTool({
		name: "grant_heroic_inspiration",
		description: "Give a Character Heroic Inspiration.",
		phases: ROLL,
		schema: z.object({ characterId: id }),
		run(ctx, a) {
			const c = character(ctx, a.characterId);
			if (c.inspiration)
				throw new ToolError(`${c.id} already has Heroic Inspiration`);
			c.inspiration = true;
			return { inspiration: true };
		},
	}),
	defineTool({
		name: "rest",
		description:
			"The Party takes a short or long rest. Long: full hit points and hit dice back, conditions cleared. Short: each Character that is up spends one hit die to heal.",
		phases: ROLL,
		schema: z.object({ kind: z.enum(["short", "long"]) }),
		run(ctx, a) {
			if (ctx.state.combat.active)
				throw new ToolError("Nobody can rest during combat");
			const dying = ctx.state.characters.filter(isDying).map((c) => c.id);
			if (dying.length)
				throw new ToolError(
					`Still dying: ${dying.join(", ")}. Stabilize them first (first_aid, spare-the-dying or healing)`,
				);
			const healed: Record<string, number> = {};
			for (const c of ctx.state.characters) {
				if (c.dead) continue;
				if (a.kind === "long") {
					healed[c.id] = c.maxHp - c.hp;
					applyHealing({ kind: "character", c }, c.maxHp);
					c.hitDiceLeft = c.stats.level;
					c.conditions = [];
					if (c.classId) c.slotsLeft = spellSlots(c.classId, c.stats.level);
				} else if (c.hp > 0 && c.hitDiceLeft > 0 && c.hp < c.maxHp) {
					const before = c.hp;
					const roll = rollDie(c.hitDie, ctx.rng);
					c.hp = Math.min(
						c.maxHp,
						c.hp + Math.max(1, roll + abilityModifier(c.stats.abilities.con)),
					);
					c.hitDiceLeft -= 1;
					healed[c.id] = c.hp - before;
				}
			}
			return { healed };
		},
	}),
];
