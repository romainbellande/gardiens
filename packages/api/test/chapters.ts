type Exit = { to?: string; consequence?: string };

type Choice = {
	text?: string;
	/** Of a plain Choice. */
	to?: string;
	consequence?: string;
	/** Of a Skill Test. */
	skill?: string;
	difficulty?: number;
	success?: Exit;
	failure?: Exit;
};

type Event = {
	id: string;
	text?: string;
	ending?: string;
	choices?: Choice[];
};

/** What the story model is asked for. Fields are optional so that tests can break it. */
export type Reply = { title?: string; start?: string; events: Event[] };

/**
 * A valid Chapter of 12 Events, as small as the rules allow. Where no Player may
 * look before their Turn, a text says `SECRET` and then where it stands: "2a" for an
 * Event and its Choices, "2a-1" for what follows from the first of these, and
 * "1a-3-success" for what follows from a Skill Test.
 *
 *     1a → 2a, 2b, 2c → 3a, 3b, 3c → 4a, 4b, 4c → 5a, 5b
 */
export function validReply(): Reply {
	return {
		title: "La lanterne froide",
		start: "1a",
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
						success: { to: "2c", consequence: "SECRET 1a-3-success" },
						failure: { to: "2a", consequence: "SECRET 1a-3-failure" },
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
