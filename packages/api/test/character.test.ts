import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CallTool } from "../src/dnd-mcp";
import {
	ABILITY_KEYS,
	type Ability,
	type Background,
	type Class,
	type Skill,
	SPECIES_KEYS,
} from "../src/srd";
import { NEUTRAL_ANSWERS, WISE_ANSWERS } from "./answers";
import { recordedDndMcp } from "./recorded-dnd-mcp";
import { setupApi } from "./setup";

/** A Lore with one race per species, named after it: "elf" is an elf. */
const loresFolder = mkdtempSync(join(tmpdir(), "gardiens-lores-"));
afterAll(() => rmSync(loresFolder, { recursive: true }));

const smallLore = await Bun.file(
	new URL("./fixtures/lores/le-phare-eteint.md", import.meta.url),
).text();
const races = SPECIES_KEYS.map(
	(species) =>
		`  - name: ${species.slice("srd-2024_".length)}\n    description: Un peuple.\n    species: ${species}\n`,
);
await Bun.write(
	join(loresFolder, "tous-les-peuples.md"),
	smallLore.replace(
		/races:\n[\s\S]*?(?=enemies:)/,
		`races:\n${races.join("")}`,
	),
);

const api = await setupApi({ loresFolder });

/** One of the recorded builds. */
const PICKS = {
	lore: "tous-les-peuples",
	race: "halfling",
	class: "srd-2024_fighter" as Class,
	background: "srd-2024_criminal" as Background,
	answers: NEUTRAL_ANSWERS,
	classSkills: ["perception", "survival"] as Skill[],
};

test("the sheet has abilities, hit points, proficiency bonus and every skill", async () => {
	const player = await api.signIn();

	expect(await player.character.previewSheet(PICKS)).toEqual({
		abilities: {
			strength: { score: 15, modifier: 2 },
			dexterity: { score: 16, modifier: 3 },
			constitution: { score: 14, modifier: 2 },
			intelligence: { score: 12, modifier: 1 },
			wisdom: { score: 10, modifier: 0 },
			charisma: { score: 8, modifier: -1 },
		},
		hitPoints: 12,
		proficiencyBonus: 2,
		skills: ["perception", "sleight-of-hand", "stealth", "survival"],
	});
});

test("the same answers give the same sheet, others give another one", async () => {
	const player = await api.signIn();
	const preview = (answers: typeof NEUTRAL_ANSWERS) =>
		player.character.previewSheet({ ...PICKS, answers });

	const neutral = await preview(NEUTRAL_ANSWERS);
	const wise = await preview(WISE_ANSWERS);

	expect(await preview({ ...NEUTRAL_ANSWERS })).toEqual(neutral);
	expect(wise.abilities).toEqual({
		// The key ability of a Fighter comes first, whatever the answers.
		strength: { score: 15, modifier: 2 },
		dexterity: { score: 11, modifier: 0 },
		constitution: { score: 14, modifier: 2 },
		intelligence: { score: 8, modifier: -1 },
		wisdom: { score: 14, modifier: 2 },
		charisma: { score: 13, modifier: 1 },
	});
});

test("the story questions do not say what the answers are worth", async () => {
	const player = await api.signIn();

	const questions = await player.character.storyQuestions();

	for (const question of questions) {
		expect(Object.keys(question)).toEqual(["key", "title", "scene", "answers"]);
		for (const answer of question.answers) {
			expect(Object.keys(answer)).toEqual(["key", "text"]);
		}
	}
});

test("every ability can come first, and varied answers give varied rankings", async () => {
	const rankings: Ability[][] = [];
	const player = await (
		await setupApi({
			loresFolder,
			dndMcp: async (tool, args) => {
				if (tool !== "generate_character_build")
					return recordedDndMcp(tool, args);
				rankings.push(args.preferred_ability_scores as Ability[]);
				// Any build will do.
				return recordedDndMcp(tool, {
					...args,
					preferred_ability_scores: ABILITY_KEYS,
				});
			},
		})
	).signIn();
	const questions = await player.character.storyQuestions();

	// Every possible set of answers.
	let everyAnswers: Record<string, string>[] = [{}];
	for (const { key, answers } of questions) {
		everyAnswers = everyAnswers.flatMap((given) =>
			answers.map((answer) => ({ ...given, [key]: answer.key })),
		);
	}
	for (const answers of everyAnswers) {
		await player.character.previewSheet({ ...PICKS, answers });
	}

	const firsts = Map.groupBy(rankings, ([first]) => first);
	expect(firsts.size).toBe(6);
	for (const { length } of firsts.values()) {
		const share = length / rankings.length;
		expect(share).toBeGreaterThan(0.1);
		expect(share).toBeLessThan(0.25);
	}
	// Out of the 720 orders of six abilities.
	expect(new Set(rankings.map(String)).size).toBeGreaterThan(600);
	// It asks for 4,096 sheets, which takes a few seconds.
}, 60_000);

test("every question needs one of its answers", async () => {
	const player = await api.signIn();
	const preview = (answers: Record<string, string>) =>
		player.character.previewSheet({ ...PICKS, answers });
	const { well, ...unfinished } = NEUTRAL_ANSWERS;

	await expect(preview(unfinished)).rejects.toMatchObject({
		code: "BAD_REQUEST",
	});
	await expect(
		preview({ ...unfinished, well: "strength" }),
	).rejects.toMatchObject({ code: "BAD_REQUEST" });
});

// The lists of the SRD, each without the skills of the background beside it.
test.each<[string, string, number, string]>([
	[
		"barbarian",
		"acolyte",
		2,
		"animal-handling athletics intimidation nature perception survival",
	],
	[
		"bard",
		"sage",
		3,
		"acrobatics animal-handling athletics deception insight intimidation investigation medicine nature perception performance persuasion religion sleight-of-hand stealth survival",
	],
	["cleric", "soldier", 2, "history insight medicine persuasion religion"],
	[
		"druid",
		"criminal",
		2,
		"animal-handling arcana insight medicine nature perception religion survival",
	],
	[
		"sorcerer",
		"criminal",
		2,
		"arcana deception insight intimidation persuasion religion",
	],
	[
		"fighter",
		"soldier",
		2,
		"acrobatics animal-handling history insight perception persuasion survival",
	],
	[
		"wizard",
		"criminal",
		2,
		"arcana history insight investigation medicine nature religion",
	],
	["monk", "criminal", 2, "acrobatics athletics history insight religion"],
	[
		"warlock",
		"soldier",
		2,
		"arcana deception history investigation nature religion",
	],
	["paladin", "acolyte", 2, "athletics intimidation medicine persuasion"],
	[
		"ranger",
		"sage",
		3,
		"animal-handling athletics insight investigation nature perception stealth survival",
	],
	[
		"rogue",
		"criminal",
		4,
		"acrobatics athletics deception insight intimidation investigation perception persuasion",
	],
])(
	"a %s, %s picks %i skills among %s",
	async (key, background, count, skills) => {
		const player = await api.signIn();

		const choice = await player.character.skillChoice({
			class: `srd-2024_${key}` as Class,
			background: `srd-2024_${background}` as Background,
		});

		expect(choice.count).toBe(count);
		expect(choice.options.toSorted()).toEqual(skills.split(" ") as Skill[]);
	},
);

test.each<[string, Skill[]]>([
	["too few skills", ["perception"]],
	["too many skills", ["perception", "survival", "athletics"]],
	["the same skill twice", ["perception", "perception"]],
	["a skill the class does not teach", ["perception", "arcana"]],
])("%s are refused", async (_, classSkills) => {
	const player = await api.signIn();

	await expect(
		player.character.previewSheet({ ...PICKS, classSkills }),
	).rejects.toMatchObject({ code: "BAD_REQUEST" });
});

test("a class skill the background already gives is refused", async () => {
	const player = await api.signIn();
	const thief = {
		...PICKS,
		race: "elf",
		class: "srd-2024_rogue" as Class,
		background: "srd-2024_soldier" as Background,
	};

	// The class teaches Athletics, and a Soldier already has it.
	await expect(
		player.character.previewSheet({
			...thief,
			classSkills: ["athletics", "deception", "insight", "stealth"],
		}),
	).rejects.toMatchObject({ code: "BAD_REQUEST" });
	const { skills } = await player.character.previewSheet({
		...thief,
		classSkills: ["acrobatics", "deception", "insight", "stealth"],
	});
	expect(skills).toEqual([
		"acrobatics",
		"athletics",
		"deception",
		"insight",
		"intimidation",
		"stealth",
	]);
});

// The rules of the SRD: the standard array in the neutral order, the key ability
// of the class first, then +2 and +1 from the background. Hit points are the die
// of the class and Constitution, with one more for a dwarf.
test.each<[Class, string, Background, number[], number]>(
	[
		["barbarian", "dragonborn", "acolyte", [15, 14, 13, 14, 11, 8], 13],
		["bard", "dwarf", "criminal", [14, 15, 13, 10, 8, 15], 10],
		["cleric", "elf", "sage", [14, 13, 13, 10, 17, 8], 9],
		["druid", "gnome", "soldier", [16, 14, 12, 10, 15, 8], 9],
		["sorcerer", "goliath", "acolyte", [14, 13, 12, 11, 8, 17], 7],
		["fighter", "halfling", "criminal", [15, 16, 14, 12, 10, 8], 12],
		["wizard", "human", "sage", [14, 13, 13, 17, 10, 8], 7],
		["monk", "orc", "soldier", [14, 17, 12, 10, 14, 8], 9],
		["warlock", "tiefling", "acolyte", [14, 13, 12, 11, 8, 17], 9],
		["paladin", "dragonborn", "criminal", [15, 15, 13, 10, 8, 14], 11],
		["ranger", "dwarf", "sage", [13, 15, 13, 10, 16, 8], 12],
		["rogue", "elf", "soldier", [15, 17, 13, 12, 10, 8], 9],
	].map(
		([name, race, background, scores, hitPoints]) =>
			[
				`srd-2024_${name}`,
				race,
				`srd-2024_${background}`,
				scores,
				hitPoints,
			] as [Class, string, Background, number[], number],
	),
)("a %s, %s, %s", async (key, race, background, scores, hitPoints) => {
	const player = await api.signIn();

	const { count, options } = await player.character.skillChoice({
		class: key,
		background,
	});
	const sheet = await player.character.previewSheet({
		...PICKS,
		race,
		class: key,
		background,
		classSkills: options.slice(0, count),
	});

	const { abilities } = sheet;
	expect([
		abilities.strength.score,
		abilities.dexterity.score,
		abilities.constitution.score,
		abilities.intelligence.score,
		abilities.wisdom.score,
		abilities.charisma.score,
	]).toEqual(scores);
	expect(sheet.hitPoints).toBe(hitPoints);
});

test("a race of another Lore is refused", async () => {
	const player = await (await setupApi()).signIn();

	await expect(
		player.character.previewSheet({
			...PICKS,
			lore: "le-phare-eteint",
			race: "Orcs du puits",
		}),
	).rejects.toMatchObject({ code: "BAD_REQUEST" });
});

test("an unknown Lore is not found", async () => {
	const player = await api.signIn();

	await expect(
		player.character.previewSheet({ ...PICKS, lore: "nulle-part" }),
	).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("a class or background outside the SRD is refused", async () => {
	const player = await api.signIn();
	const preview = (picks: object) =>
		player.character.previewSheet({ ...PICKS, ...picks });

	await expect(preview({ class: "fighter" })).rejects.toMatchObject({
		code: "BAD_REQUEST",
	});
	await expect(
		preview({ background: "srd-2014_acolyte" }),
	).rejects.toMatchObject({ code: "BAD_REQUEST" });
});

test("a sheet needs a session", async () => {
	await expect(api.visitor.character.previewSheet(PICKS)).rejects.toMatchObject(
		{ code: "UNAUTHORIZED" },
	);
});

/** The recorded answers, with the text of one tool's changed. */
const answerWith =
	(
		change: (text: string) => string,
		changedTool = "generate_character_build",
	): CallTool =>
	async (tool, args) => {
		if (tool !== changedTool) return recordedDndMcp(tool, args);
		const { content } = (await recordedDndMcp(tool, args)) as {
			content: [{ text: string }];
		};
		const text = change(content[0].text);
		if (text === content[0].text) throw new Error("Nothing was changed");
		return { content: [{ type: "text", text }] };
	};

test.each<[string, CallTool]>([
	["is not JSON", answerWith(() => 'Class "fighter" not found')],
	["is cut off", answerWith((text) => text.slice(0, 1000))],
	["has no content", async () => ({ content: [] })],
	["is nothing", async () => undefined],
	[
		"is an error",
		async () => ({
			isError: true,
			content: [{ type: "text", text: "Error: Open5e API timeout" }],
		}),
	],
	[
		"lacks an ability",
		answerWith((text) => text.replaceAll('"wisdom":', '"sagacity":')),
	],
	[
		"has text for a number",
		answerWith((text) => text.replace('"atLevel": 12', '"atLevel": "12"')),
	],
	[
		"is for another level",
		answerWith((text) => text.replace('"level": 1', '"level": 5')),
	],
	[
		"is for another species",
		answerWith((text) => text.replace("srd-2024_halfling", "srd-2024_elf")),
	],
	[
		"names an unknown skill in the background",
		answerWith(
			(text) => text.replace("and Stealth", "and Swimming"),
			"get_background_details",
		),
	],
	[
		"has no skill for the background",
		answerWith(
			(text) => text.replace('"skill_proficiency"', '"skill"'),
			"get_background_details",
		),
	],
	[
		"names an unknown skill in the class",
		answerWith(
			(text) => text.replace("Persuasion, ", "Persuation, "),
			"get_class_details",
		),
	],
	[
		"names a skill of the class twice",
		answerWith(
			(text) => text.replace("Persuasion, ", "Insight, "),
			"get_class_details",
		),
	],
	[
		"words the choice of skills in another way",
		answerWith(
			(text) => text.replace("Choose 2: Acr", "Two of: Acr"),
			"get_class_details",
		),
	],
	[
		"is for another class",
		answerWith(
			(text) =>
				text.replace('"key": "srd-2024_fighter"', '"key": "a5e_fighter"'),
			"get_class_details",
		),
	],
])("an answer that %s makes the rules unavailable", async (_, dndMcp) => {
	const player = await (await setupApi({ loresFolder, dndMcp })).signIn();

	await expect(player.character.previewSheet(PICKS)).rejects.toMatchObject({
		code: "SERVICE_UNAVAILABLE",
	});
});

test("the Player can try again once the rules service is back", async () => {
	let isDown = true;
	const started = await setupApi({
		loresFolder,
		dndMcp: async (tool, args) => {
			if (isDown) throw new Error("Connection closed");
			return recordedDndMcp(tool, args);
		},
	});
	const player = await started.signIn();

	await expect(player.character.previewSheet(PICKS)).rejects.toMatchObject({
		code: "SERVICE_UNAVAILABLE",
	});
	isDown = false;
	expect(await player.character.previewSheet(PICKS)).toMatchObject({
		hitPoints: 12,
	});
});
