import { CHAPTER_LIMITS, isOneOf, isWithin } from "./chapter-limits";
import { traceReach } from "./chapter-paths";
import { exitsOf, type LooseChapter, type LooseExit } from "./chapter-reply";
import type { Character } from "./character";
import { type Hero, listCarried } from "./hero";
import { ITEM_KINDS } from "./item";
import type { Class } from "./srd";
import { trainedArmours, trainedWeapons } from "./srd-gear";

type LooseItem = LooseChapter["items"][number];

/** A way out of an Event, and what to call it. */
type Way = { name: string; from: string; exit: LooseExit };

/** What is wrong with the Items of a Chapter, and with where they are found. */
export function findItemProblems(
	{ items, events }: LooseChapter,
	character: Character,
	hero: Hero,
	linksOf: (id: string) => string[],
): string[] {
	const { items: limit, loot: lootLimit } = CHAPTER_LIMITS;
	const problems: string[] = [];
	const carried = new Set(listCarried(hero).map(({ id }) => id));
	const known = new Set<string>();

	if (!isWithin(items.length, limit)) {
		problems.push(
			`The Chapter has ${items.length} Items. It needs ${limit.min} to ${limit.max}.`,
		);
	}
	for (const [index, item] of items.entries()) {
		const { id } = item;
		const name = id ? `Item "${id}"` : `The Item at position ${index + 1}`;
		if (!id) problems.push(`${name} has no id.`);
		else if (known.has(id)) {
			problems.push(`Several Items have the id "${id}".`);
		} else if (carried.has(id)) {
			problems.push(`${name} has the id of one that the hero carries already.`);
		}
		known.add(id);
		for (const problem of findOwnProblems(item, character.class)) {
			problems.push(`${name}: ${problem}`);
		}
	}

	const ways = events.flatMap((event) =>
		event.choices.flatMap((choice, index) =>
			exitsOf(choice).map(({ path, exit }): Way => {
				const result = path && `, ${path.slice(0, -1)}`;
				const name = `Event "${event.id}", Choice ${index + 1}${result}`;
				return { name, from: event.id, exit };
			}),
		),
	);
	for (const { name, exit } of ways) {
		if (exit.loot.length > lootLimit.max) {
			problems.push(
				`${name}: its "loot" has ${exit.loot.length} Items. It can have at most ${lootLimit.max}.`,
			);
		}
		for (const id of exit.loot) {
			if (!known.has(id)) {
				problems.push(`${name}: its "loot" has "${id}", which is not an Item.`);
			}
		}
	}

	const leadsTo = traceReach(linksOf);
	for (const id of known) {
		const finds = ways.flatMap((way) =>
			way.exit.loot.filter((found) => found === id).map(() => way),
		);
		if (id && finds.length === 0) {
			problems.push(
				`The Item "${id}" is never found. Put it in the "loot" of a Choice.`,
			);
		}
		const twice = findPair(
			finds,
			(first, then) => first === then || leadsTo(first.exit.to, then.from),
		);
		if (twice) {
			problems.push(
				`A path finds the Item "${id}" twice: ${twice[0].name}, then ${twice[1].name}.`,
			);
		}
	}

	const storyItems = new Set(
		[...items, ...listCarried(hero)]
			.filter(({ kind }) => kind === "story")
			.map(({ id }) => id),
	);
	for (const event of events) {
		for (const [index, { needs }] of event.choices.entries()) {
			if (!needs) continue;
			const name = `Event "${event.id}", Choice ${index + 1}`;
			if (!storyItems.has(needs)) {
				problems.push(
					`${name}: it "needs" "${needs}", which is not a story Item.`,
				);
			} else if (
				!carried.has(needs) &&
				!ways.some(
					({ exit }) => exit.loot.includes(needs) && leadsTo(exit.to, event.id),
				)
			) {
				problems.push(
					`${name}: it "needs" "${needs}", which no path to it can find.`,
				);
			}
		}
	}
	return problems;
}

function findOwnProblems(
	{ kind, key, name, description }: LooseItem,
	heroClass: Class,
): string[] {
	const problems: string[] = [];
	if (!isOneOf(ITEM_KINDS, kind)) {
		problems.push(
			`${JSON.stringify(kind)} is not a kind. Use one of: ${ITEM_KINDS.join(", ")}.`,
		);
	}
	if (kind === "weapon" || kind === "armour") {
		const usable =
			kind === "weapon" ? trainedWeapons(heroClass) : trainedArmours(heroClass);
		if (usable.length === 0) {
			problems.push(`this hero cannot use any ${kind}. Use another kind.`);
		} else if (!isOneOf(usable, key)) {
			problems.push(
				`${JSON.stringify(key)} is not ${kind === "weapon" ? "a weapon" : "an armour"} key that this hero can use. Use one of: ${usable.join(", ")}.`,
			);
		}
	}
	if (!name) problems.push("it has no name.");
	if (!description) problems.push("it has no description.");
	return problems;
}

/** Two elements of the list, at different positions, that go together in this order. */
function findPair<T>(list: T[], goTogether: (a: T, b: T) => boolean) {
	for (const [index, a] of list.entries()) {
		for (const b of list.toSpliced(index, 1)) {
			if (goTogether(a, b)) return [a, b] as const;
		}
	}
}
