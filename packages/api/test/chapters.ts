import type { Skill } from "../src/srd";

type Choice = {
	text?: string;
	to?: string;
	test?: {
		skill: string;
		difficulty: number;
		success: string;
		failure: string;
	};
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
 * A valid Chapter of 12 Events, as small as the rules allow. Its text always holds
 * the id of its Event, and `SECRET` where no Player may look before their Turn.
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
					{ text: "Vous suivez le passeur.", to: "2a" },
					{ text: "Vous longez la grève.", to: "2b" },
					{
						text: "Vous montez sans bruit.",
						test: test("stealth", 15, "2c", "2a"),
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

function test(
	skill: Skill,
	difficulty: number,
	success: string,
	failure: string,
) {
	return { skill, difficulty, success, failure };
}

/** Events that each lead to all of the next ones. */
function step(ids: string[], next: string[]): Event[] {
	return ids.map((id) => ({
		id,
		text: `SECRET ${id}`,
		choices: next.map((to, index) => ({
			text: `SECRET ${id}, choix ${index + 1}`,
			to,
		})),
	}));
}
