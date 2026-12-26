import {
	type Chapter,
	type DIFFICULTIES,
	FIGHT_RESULTS,
	type OUTCOMES,
} from "./chapter";
import type { Character } from "./character";
import { countCapacity, type Hero, listCarried } from "./hero";
import type { BAG_CAPACITIES } from "./item";
import { trainedArmours } from "./srd-gear";

type Difficulty = (typeof DIFFICULTIES)[number];
type Outcome = (typeof OUTCOMES)[number];

/** Where a plain Choice leads, or one result of a Skill Test or of a fight. */
type Exit = {
	to: string;
	/** Ids of the Items it brings. */
	loot?: string[];
};

/**
 * For a Choice that needs a story Item of an earlier Chapter, whichever the model picks
 * among those that the hero carries.
 */
export const EARLIER = "earlier";

type Choice<Needs> = {
	/** Id of the story Item without which the hero does not see it, or `EARLIER`. */
	needs?: Needs;
} & (Exit | { difficulty: Difficulty; success: Exit; failure: Exit });

type Fight = Record<(typeof FIGHT_RESULTS)[number], Exit>;

/**
 * In the frame of a next Chapter, some purposes depend on whether an earlier victory has
 * settled the main conflict of the Lore.
 */
type NextPurpose = string | { open: string; settled: string };

/** What an Event is for, in any Lore, and then what it offers or ends on. */
type Step<Purpose = string, Needs = string[]> = { purpose: Purpose } & (
	| { choices: Choice<Needs>[] }
	| { fight: Fight }
	| { ending: Outcome }
);

/**
 * An object to find. What a weapon, an armour, a potion or a bag does is known: only a
 * story Item needs a purpose.
 */
type Slot<Purpose = string> =
	| { kind: "weapon" | "armour" | "potion" }
	| { kind: "bag"; capacity: (typeof BAG_CAPACITIES)[number] }
	| { kind: "story"; purpose: Purpose };

/**
 * The Items of a Chapter by id, then every Event and link: the start first, each
 * Event after those that lead to it. Without the links, the model spends its whole
 * reply looking for a graph that follows the rules.
 *
 * To keep in every frame:
 * - A success never leads where a plain Choice of the same Event leads, or there
 *   would be no reason to take the risk. A failure may: its consequence says what
 *   it cost.
 * - A Choice that needs an Item makes up for the search: it leads where only a success
 *   does, or risks less. It comes on top of three others.
 * - A Choice for an `EARLIER` Item, in a next Chapter only, makes sense with any object.
 *   A hero without one never knows of it, and the frame does not count on it.
 * - There is one bag at most.
 * - The truth comes out in the "victory" Endings only, and these follow from a
 *   Skill Test only.
 * - There are two to four fights. After a defeat that the hero survives, no path meets
 *   another: 1 hit point is not enough for one.
 * - No purpose tells how the hero came: several ways can lead to its Event. Only the
 *   last Ending, which every reader of a next Chapter has read, is known everywhere.
 * - No purpose gives, breaks or takes an object that is not an Item, or wounds the hero.
 * - Loot is on ways that no path takes one after the other, or it would be found twice.
 *   Those to a death bring none.
 * - No other frame has the same Events: their ids tell which one a Chapter is made from.
 */
export type Frame<Purpose = string, Needs = string> = {
	items: Record<string, Slot<Purpose>>;
	events: Record<string, Step<Purpose, Needs>>;
};

export type NextFrame = Frame<NextPurpose>;

/** A frame to fill in. Each Choice that needs an Item has the ids to pick one from. */
export type FittedFrame = Frame<string, string[]>;

/**
 * The frame as this story needs it, without what this hero cannot use. A potion takes
 * the place of an armour for a class that wears none, and of a bag no larger than the one
 * they have. Without a story Item of an earlier Chapter, the Choice for one goes.
 */
export function fitFrame(
	frame: NextFrame,
	{ class: key }: Character,
	hero: Hero,
	isSettled: boolean,
): FittedFrame {
	const word = (purpose: NextPurpose) =>
		typeof purpose === "string"
			? purpose
			: purpose[isSettled ? "settled" : "open"];
	const wearsArmour = trainedArmours(key).length > 0;
	const capacity = countCapacity(hero);
	const fitSlot = (slot: Slot<NextPurpose>): Slot => {
		if (slot.kind === "story") return { ...slot, purpose: word(slot.purpose) };
		const isUseless =
			(slot.kind === "armour" && !wearsArmour) ||
			(slot.kind === "bag" && slot.capacity <= capacity);
		return isUseless ? { kind: "potion" } : slot;
	};
	const earlier = listCarried(hero)
		.filter(({ kind }) => kind === "story")
		.map(({ id }) => id);
	const fitChoice = ({ needs, ...choice }: Choice<string>) => {
		if (!needs) return [choice];
		if (needs !== EARLIER) return [{ ...choice, needs: [needs] }];
		return earlier.length > 0 ? [{ ...choice, needs: earlier }] : [];
	};
	const fitStep = (step: Step<NextPurpose, string>): Step => {
		const purpose = word(step.purpose);
		return "choices" in step
			? { purpose, choices: step.choices.flatMap(fitChoice) }
			: { ...step, purpose };
	};
	return {
		items: mapValues(frame.items, fitSlot),
		events: mapValues(frame.events, fitStep),
	};
}

function mapValues<From, To>(
	record: Record<string, From>,
	change: (value: From) => To,
): Record<string, To> {
	return Object.fromEntries(
		Object.entries(record).map(([key, value]) => [key, change(value)]),
	);
}

/** Whether the model filled in this frame to write the Chapter. */
export function isMadeFrom({ events }: Chapter, frame: NextFrame) {
	const list = (ids: string[]) => ids.sort().join();
	return list(events.map(({ id }) => id)) === list(Object.keys(frame.events));
}

/**
 * The "items" of a Chapter as the JSON to fill in. They come before the Events, whose
 * texts name them. "purpose" is a note, as in the Events.
 */
export function showItems({ items }: FittedFrame): string {
	return Object.entries(items)
		.map(([id, slot]) => {
			const fields = [
				`"id": "${id}"`,
				`"kind": "${slot.kind}"`,
				...("purpose" in slot
					? [`"purpose": ${JSON.stringify(slot.purpose)}`]
					: []),
				...(slot.kind === "weapon" || slot.kind === "armour"
					? [`"key": "..."`]
					: []),
				...(slot.kind === "bag" ? [`"capacity": ${slot.capacity}`] : []),
				`"name": "..."`,
				`"description": "..."`,
			];
			return `    { ${fields.join(", ")} }`;
		})
		.join(",\n");
}

/**
 * The "events" of a Chapter as the JSON to fill in. Given the links alone, the
 * model forgets Choices and fields, or changes where they lead.
 *
 * "purpose", "from", "where" and "hint" only help the model, and `readChapter`
 * drops them. Each comes before the text it is for, because the model writes in
 * that order: a Choice written before its destination led somewhere else.
 *
 * Nothing goes deeper than the results of a Skill Test. In deeper objects, the
 * model loses count of the braces and can then write blanks until it is cut off.
 */
export function showEvents(frame: FittedFrame): string {
	const waysIn = findWaysIn(frame);
	return Object.entries(frame.events)
		.map(([id, step]) => {
			const lines = [
				`"id": "${id}"`,
				`"purpose": ${JSON.stringify(step.purpose)}`,
				`"from": ${JSON.stringify(waysIn.get(id) ?? [])}`,
				`"ending": ${"ending" in step ? `"${step.ending}"` : null}`,
				`"text": "..."`,
				showWaysOut(frame, step),
			];
			return `    {\n      ${lines.join(",\n      ")}\n    }`;
		})
		.join(",\n");
}

function showWaysOut(frame: FittedFrame, step: Step) {
	if ("ending" in step) return `"choices": []`;
	if ("fight" in step) return showFight(frame, step.fight);
	const choices = step.choices.map((choice) => showChoice(frame, choice));
	return `"choices": [\n${choices.join(",\n")}\n      ]`;
}

function showChoice(frame: FittedFrame, choice: Choice<string[]>) {
	const { needs } = choice;
	const isTest = "difficulty" in choice;
	const next = isTest ? frame.events[choice.success.to] : undefined;
	const isOnTruth = next && "ending" in next && next.ending === "victory";
	const hints = [
		...(needs
			? [
					`uses ${describeNeeds(frame, needs)}, which its sentence names and the hero keeps`,
				]
			: []),
		// Where the model gives the answer to the mystery away.
		...(isOnTruth
			? [
					needs
						? "neither the Choice nor its success gives the answer to the mystery"
						: "acts on a clue. Neither the Choice nor its success says what the clue proves, or anything false about it",
				]
			: []),
	];
	const notes = [
		...(needs ? [`"needs": "${needs.join(" | ")}", `] : []),
		...(hints.length > 0 ? [`"hint": "${hints.join(", and ")}", `] : []),
	].join("");
	if (!isTest) {
		return `        { ${notes}"to": "${choice.to}", "where": "...", "text": "...", ${showResult(choice)} }`;
	}
	const { difficulty, success, failure } = choice;
	return `        { "skill": "...", "difficulty": ${difficulty}, ${notes}"text": "...",
          "success": { "to": "${success.to}", "where": "...", ${showResult(success)} },
          "failure": { "to": "${failure.to}", "where": "...", ${showResult(failure)} } }`;
}

function describeNeeds({ items }: FittedFrame, needs: string[]) {
	const [id = "", ...others] = needs;
	if (others.length > 0) {
		return "one Item of an earlier Chapter, the one that says most to the people here";
	}
	return id in items
		? `the Item ${id}`
		: `the Item ${id} of an earlier Chapter`;
}

function showFight(frame: FittedFrame, fight: Fight) {
	const next = frame.events[fight.defeat.to];
	const isDeath = next && "ending" in next && next.ending === "death";
	const hints = {
		victory: "",
		defeat: `"hint": "the hero falls${isDeath ? " and dies" : ", and comes to there, alive"}", `,
		flight: "",
	};
	const results = FIGHT_RESULTS.map(
		(result) =>
			`        "${result}": { "to": "${fight[result].to}", ${hints[result]}"where": "...", ${showResult(fight[result])} }`,
	);
	return `"fight": {\n        "enemy": "...",\n${results.join(",\n")}\n      }`;
}

/**
 * The loot comes just before the text that shows it. It is there even when empty: the
 * model otherwise forgets it on the other results too, once it has written a few without.
 */
function showResult({ loot = [] }: Exit) {
	return `"loot": ${JSON.stringify(loot)}, "consequence": "..."`;
}

const FIGHT_WAYS = {
	victory: "the hero wins",
	defeat: "the hero falls",
	flight: "the hero flees",
};

/** For each Event, every Choice and result that leads to it, in words. */
function findWaysIn(frame: FittedFrame) {
	const waysIn = new Map<string, string[]>();
	const add = ({ to }: Exit, way: string) =>
		waysIn.set(to, [...(waysIn.get(to) ?? []), way]);
	for (const [id, step] of Object.entries(frame.events)) {
		if ("ending" in step) continue;
		if ("fight" in step) {
			for (const result of FIGHT_RESULTS) {
				add(step.fight[result], `${id}, ${FIGHT_WAYS[result]}`);
			}
			continue;
		}
		for (const [index, choice] of step.choices.entries()) {
			const name = `${id}, Choice ${index + 1}`;
			if ("to" in choice) add(choice, name);
			else {
				add(choice.success, `${name} succeeds`);
				add(choice.failure, `${name} fails`);
			}
		}
	}
	return waysIn;
}
