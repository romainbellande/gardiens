import {
	ABILITIES,
	type Ability,
	abilityModifier,
	attackRoll,
	DAMAGE_TYPES,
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
} from "@gardiens/rules";
import { z } from "zod";

import {
	bandKey,
	type CharacterState,
	CONDITIONS,
	type CreatureState,
	IDLE_COMBAT,
	ToolError,
} from "./state";
import { defineTool, type Phase, type ToolContext } from "./tools";

const ROLL: Phase[] = ["resolve"];
const id = z.string().min(1).max(64);
const mode = z.enum(["normal", "advantage", "disadvantage"]).default("normal");
const dc = z.number().int().min(5).max(30);

type Target =
	| { kind: "character"; c: CharacterState }
	| { kind: "creature"; c: CreatureState };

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

function hurt(t: Target, amount: number) {
	t.c.hp = Math.max(0, t.c.hp - amount);
	if (
		t.c.hp === 0 &&
		t.kind === "character" &&
		!t.c.conditions.includes("unconscious")
	)
		t.c.conditions.push("unconscious");
}

function heal(t: Target, amount: number) {
	t.c.hp = Math.min(t.c.maxHp, t.c.hp + amount);
	if (t.c.hp > 0)
		t.c.conditions = t.c.conditions.filter((x) => x !== "unconscious");
}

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

const damageTypes = z.enum(DAMAGE_TYPES);

type AttackArgs = {
	attackerId: string;
	targetId: string;
	attack?: string;
	mode: RollMode;
};

function resolveAttack(ctx: ToolContext, a: AttackArgs) {
	if (a.attackerId === a.targetId)
		throw new ToolError("A creature cannot attack itself");
	const attacker = target(ctx, a.attackerId);
	const victim = target(ctx, a.targetId);
	if (attacker.c.hp <= 0)
		throw new ToolError(`${attacker.c.id} is down and cannot attack`);
	let toHit: number;
	let dice: { count: number; sides: number; bonus: number; type: string };
	let label: string;
	if (attacker.kind === "character") {
		const own = attacker.c.items
			.map((i) => ITEMS.find((x) => x.id === i))
			.filter((i) => i?.kind === "weapon");
		const weapon = a.attack ? own.find((w) => w?.id === a.attack) : own[0];
		if (a.attack && !weapon)
			throw new ToolError(
				`'${a.attack}' is not a weapon ${attacker.c.id} carries`,
			);
		const abilities = attacker.c.stats.abilities;
		const str = abilityModifier(abilities.str);
		const dex = abilityModifier(abilities.dex);
		const mod = !weapon
			? str
			: weapon.reach === "ranged"
				? dex
				: weapon.properties.includes("finesse")
					? Math.max(str, dex)
					: str;
		toHit = mod + (weapon ? proficiencyBonus(attacker.c.stats.level) : 0);
		dice = weapon
			? { ...weapon.damage, bonus: mod }
			: {
					count: 0,
					sides: 4,
					bonus: Math.max(1, 1 + str),
					type: "bludgeoning",
				};
		label = weapon?.id ?? "unarmed";
	} else {
		const m = MONSTERS.find((x) => x.id === attacker.c.statBlock);
		const atk = a.attack
			? m?.attacks.find((x) => x.id === a.attack)
			: m?.attacks[0];
		if (!atk)
			throw new ToolError(
				`Unknown attack '${a.attack}'. ${attacker.c.statBlock} attacks: ${m?.attacks.map((x) => x.id).join(", ")}`,
			);
		toHit = atk.toHit;
		dice = {
			count: atk.damage.count,
			sides: atk.damage.sides,
			bonus: atk.damage.bonus ?? 0,
			type: atk.damage.type,
		};
		label = atk.id;
	}
	const r = attackRoll(toHit, victim.c.ac, { mode: a.mode, rng: ctx.rng });
	let damage = 0;
	let damageRolls: number[] = [];
	if (r.hit) {
		const d = rollDamage(dice, r.crit, ctx.rng);
		damage = d.total;
		damageRolls = d.rolls;
		hurt(victim, damage);
	}
	ctx.rolls.push({
		tool: "request_attack",
		actor: attacker.c.id,
		label,
		rolls: [...r.roll.rolls, ...damageRolls],
		total: r.total,
		dc: victim.c.ac,
		success: r.hit,
		detail: r.hit ? `${damage} ${dice.type}` : undefined,
	});
	return {
		natural: r.roll.natural,
		total: r.total,
		ac: victim.c.ac,
		hit: r.hit,
		crit: r.crit,
		damage,
		damageType: dice.type,
		targetHp: victim.c.hp,
	};
}

const combatOrder = (ctx: ToolContext) => ctx.state.combat.order ?? [];

/** Whoever is not down; downed creatures lose their turn. */
const isUp = (ctx: ToolContext, id: string) => {
	const c =
		ctx.state.characters.find((x) => x.id === id) ??
		ctx.state.creatures.find((x) => x.id === id);
	return !!c && c.hp > 0;
};

/** Move the cursor to the next creature that is up, counting a new combat round on wrap. */
function advanceTurn(ctx: ToolContext) {
	const order = combatOrder(ctx);
	const combat = ctx.state.combat;
	for (let i = 0; i < order.length; i++) {
		const next = (combat.turn ?? 0) + 1;
		if (next >= order.length) {
			combat.turn = 0;
			combat.round += 1;
		} else combat.turn = next;
		if (isUp(ctx, order[combat.turn ?? 0] as string)) return;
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
			const opts = { mode: a.mode, rng: ctx.rng };
			const r =
				t.kind === "character"
					? savingThrow(t.c.stats, a.ability, a.dc, opts)
					: creatureSave(t.c, a.ability, a.dc, opts);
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
			"Resolve one attack. The server rolls to hit against the target's AC and, on a hit, rolls damage and applies it. Characters attack with a weapon they carry (default: the first one, else unarmed); creatures use one of their stat block attacks.",
		phases: ROLL,
		schema: z.object({
			attackerId: id,
			targetId: id,
			attack: z.string().min(1).max(64).optional(),
			mode,
		}),
		run: (ctx, a) => resolveAttack(ctx, a),
	}),
	defineTool({
		name: "roll_effect",
		description:
			"Roll damage or healing outside combat (a trap, a fall, a potion) from SRD dice, and apply it to the target.",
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
			const t = target(ctx, a.targetId);
			const r = rollDice(
				{ count: a.count, sides: a.sides, bonus: a.bonus },
				ctx.rng,
			);
			const total = Math.max(0, r.total);
			if (a.effect === "damage") hurt(t, total);
			else heal(t, total);
			ctx.rolls.push({
				tool: "roll_effect",
				actor: t.c.id,
				label: a.effect,
				rolls: r.rolls,
				total,
			});
			return { total, rolls: r.rolls, targetHp: t.c.hp };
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
			"Set how far two creatures are from each other: engaged, near or far. There is no grid and no feet.",
		phases: ROLL,
		schema: z.object({ a: id, b: id, band: z.enum(RANGE_BANDS) }),
		run(ctx, x) {
			if (x.a === x.b) throw new ToolError("Pick two different creatures");
			target(ctx, x.a);
			target(ctx, x.b);
			ctx.state.bands[bandKey(x.a, x.b)] = x.band;
			return { a: x.a, b: x.b, band: x.band };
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
			"Play the current creature's turn in combat and move the cursor to the next one. `creatureId` must be the creature whose turn it is (see start_combat or the game state). Give `targetId` to attack (optionally `attack` and `mode`), or omit it to pass. Out-of-order or invalid calls are refused and change nothing.",
		phases: ROLL,
		schema: z.object({
			creatureId: id,
			targetId: id.optional(),
			attack: z.string().min(1).max(64).optional(),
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
			if (!isUp(ctx, current)) {
				// Downed mid-turn: lose the turn instead of blocking the cursor.
				advanceTurn(ctx);
				return {
					turn: current,
					action: "skip",
					round: combat.round,
					next: combatOrder(ctx)[combat.turn ?? 0],
				};
			}
			const outcome = a.targetId
				? resolveAttack(ctx, {
						attackerId: current,
						targetId: a.targetId,
						attack: a.attack,
						mode: a.mode,
					})
				: undefined;
			advanceTurn(ctx);
			return {
				turn: current,
				action: outcome ? "attack" : "pass",
				outcome,
				round: combat.round,
				next: combatOrder(ctx)[combat.turn ?? 0],
			};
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
				.filter((c) => c.hp > 0)
				.map((c) => c.id);
			if (ids.length < 2)
				throw new ToolError("Combat needs at least two creatures that are up");
			const initiative = Object.fromEntries(
				ids.map((i) => [i, initiativeOf(ctx, i)]),
			);
			const order = [...ids].sort(
				(x, y) => (initiative[y] as number) - (initiative[x] as number),
			);
			ctx.state.combat = { active: true, round: 1, order, turn: 0 };
			return { ...ctx.state.combat, initiative, current: order[0] };
		},
	}),
	defineTool({
		name: "end_combat",
		description:
			"End combat: clear the turn cursor, the initiative order and the Range Bands.",
		phases: ROLL,
		schema: z.object({}),
		run(ctx) {
			if (!ctx.state.combat.active)
				throw new ToolError("There is no combat to end");
			ctx.state.combat = { ...IDLE_COMBAT, order: [] };
			ctx.state.bands = {};
			return ctx.state.combat;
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
				c.stats.level = next;
				const max = maxHitPoints(c.hitDie, c.stats.abilities.con, next);
				c.hp += max - c.maxHp;
				c.maxHp = max;
				c.hitDiceLeft += 1;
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
			const healed: Record<string, number> = {};
			for (const c of ctx.state.characters) {
				if (a.kind === "long") {
					healed[c.id] = c.maxHp - c.hp;
					c.hp = c.maxHp;
					c.hitDiceLeft = c.stats.level;
					c.conditions = [];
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
