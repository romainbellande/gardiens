type Exit = { to?: string; consequence?: string; loot?: string[] };

type Choice = {
	text?: string;
	/** Of a Choice that needs an Item. */
	needs?: string;
	/** Of a plain Choice. */
	to?: string;
	consequence?: string;
	loot?: string[];
	/** Of a Skill Test. */
	skill?: string;
	difficulty?: number;
	success?: Exit;
	failure?: Exit;
};

type Fight = {
	/** Name of an enemy of the Lore. */
	enemy?: string;
	victory?: Exit;
	defeat?: Exit;
	flight?: Exit;
};

type Event = {
	id: string;
	text?: string;
	ending?: string;
	choices?: Choice[];
	fight?: Fight;
};

type Item = {
	id: string;
	kind?: string;
	key?: string;
	/** Of a bag. */
	capacity?: number;
	name?: string;
	description?: string;
};

/** What the story model is asked for. Fields are optional so that tests can break it. */
export type Reply = {
	title?: string;
	start?: string;
	items?: Item[];
	events: Event[];
};

/**
 * A valid Chapter of 12 Events, as small as the rules allow. Where no Player may
 * look before their Turn, a text says `SECRET` and then where it stands: "2a" for an
 * Event and its Choices, "2a-1" for what follows from the first of these, and
 * "1a-3-success" for what follows from a Skill Test.
 *
 *     1a → 2a, 2b, 2c → 3a, 3b, 3c → 4a, 4b, 4c → 5a, 5b
 *
 * 3c is a fight against a wolf, an enemy that the Lores with Adventures in the tests
 * have. The Skill Test brings an Item either way, and the first Choice of 4b another. Their
 * names say `SECRET` and then the end of their id, which starts with "item-".
 */
export function validReply(): Reply {
	const reply: Reply = {
		title: "La lanterne froide",
		start: "1a",
		items: [
			{
				id: "item-key",
				kind: "story",
				name: "SECRET key",
				description: "Une clef verte de sel.",
			},
			{
				id: "item-potion",
				kind: "potion",
				name: "SECRET potion",
				description: "Un flacon tiède.",
			},
			{
				id: "item-club",
				kind: "weapon",
				key: "srd-2024_club",
				name: "SECRET club",
				description: "Un bout de rame.",
			},
		],
		events: [
			{
				id: "1a",
				text: "Le port est noir.\n\nUn passeur vous attend.",
				choices: [
					{
						text: "Vous suivez le passeur.",
						to: "2a",
						consequence: "SECRET 1a-1",
					},
					{
						text: "Vous longez la grève.",
						to: "2b",
						consequence: "SECRET 1a-2",
					},
					{
						text: "Vous montez sans bruit.",
						skill: "stealth",
						difficulty: 15,
						success: {
							to: "2c",
							consequence: "SECRET 1a-3-success",
							loot: ["item-key"],
						},
						failure: {
							to: "2a",
							consequence: "SECRET 1a-3-failure",
							loot: ["item-potion"],
						},
					},
				],
			},
			...step(["2a", "2b", "2c"], ["3a", "3b", "3c"]),
			...step(["3a", "3b", "3c"], ["4a", "4b", "4c"]),
			...step(["4a", "4b", "4c"], ["5a", "5b", "5a"]),
			{ id: "5a", text: "SECRET 5a", ending: "victory" },
			{ id: "5b", text: "SECRET 5b", ending: "death", choices: [] },
		],
	};
	choiceOf(reply, "4b", 1).loot = ["item-club"];
	putFight(reply, "3c", "wolf", { victory: "4a", defeat: "4b", flight: "4c" });
	return reply;
}

/** `validReply()` with an outcome that settles nothing in place of its victory. */
export function openReply() {
	const reply = validReply();
	eventOf(reply, "5a").ending = "other";
	return reply;
}

/** The reply with this word in place of `SECRET` in its texts, and as its title. */
export function labelled(label: string, reply = openReply()): Reply {
	return {
		...JSON.parse(JSON.stringify(reply).replaceAll("SECRET", label)),
		title: label,
	};
}

/** An Event of the reply, to change. */
export function eventOf(reply: Reply, id: string) {
	const found = reply.events.find((candidate) => candidate.id === id);
	if (!found) throw new Error(`No Event ${id}`);
	return found;
}

/** One of its Choices, to change. */
export function choiceOf(reply: Reply, id: string, position: number) {
	const found = eventOf(reply, id).choices?.[position - 1];
	if (!found) throw new Error(`No Choice ${position} in ${id}`);
	return found;
}

/**
 * Makes an Event of the reply a fight instead of a situation with Choices. A text says
 * `SECRET 3a-victory` for what follows from a victory in 3a.
 */
export function putFight(
	reply: Reply,
	id: string,
	enemy: string,
	{ victory, defeat, flight }: Record<"victory" | "defeat" | "flight", string>,
) {
	const event = eventOf(reply, id);
	delete event.choices;
	event.fight = {
		enemy,
		victory: { to: victory, consequence: `SECRET ${id}-victory` },
		defeat: { to: defeat, consequence: `SECRET ${id}-defeat` },
		flight: { to: flight, consequence: `SECRET ${id}-flight` },
	};
	return event.fight;
}

/** Events that each lead to all of the next ones. */
function step(ids: string[], next: string[]): Event[] {
	return ids.map((id) => ({
		id,
		text: `SECRET ${id}`,
		choices: next.map((to, index) => ({
			text: `SECRET ${id}, choix ${index + 1}`,
			to,
			consequence: `SECRET ${id}-${index + 1}`,
		})),
	}));
}
