import { describe, expect, test } from "bun:test";

import { EVAL_CASES, looksFrench, runEvalCase } from "./evals";

describe("eval set of canned Rounds", () => {
	for (const c of EVAL_CASES)
		test(c.name, async () => {
			const { failures } = await runEvalCase(c);
			expect(failures).toEqual([]);
		});

	test("the checks catch a bad GM: an English Narration fails", async () => {
		const bad = EVAL_CASES[0];
		if (!bad) throw new Error("no case");
		const { failures } = await runEvalCase({
			...bad,
			script: [
				{ text: "ok" },
				{
					text: "The door opens and the party walks into the cold and dark room with the torch.",
					calls: [{ name: "close_narration", args: { choices: [] } }],
				},
			],
		});
		expect(failures.length).toBeGreaterThan(0);
	});

	test("looksFrench tells French from English", () => {
		expect(
			looksFrench(
				"Le gobelin recule dans la brume et il siffle pour ses amis.",
			),
		).toBe(true);
		expect(
			looksFrench(
				"The goblin steps back into the mist and whistles for his friends.",
			),
		).toBe(false);
	});
});
