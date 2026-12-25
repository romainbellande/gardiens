import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CallTool } from "../src/dnd-mcp";
import { type Background, type Class, SPECIES_KEYS } from "../src/srd";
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
	smallLore.replace(/races:\n[\s\S]*?(?=---)/, `races:\n${races.join("")}`),
);

const api = await setupApi({ loresFolder });

/** One of the recorded builds. */
const PICKS = {
	lore: "tous-les-peuples",
	race: "halfling",
	class: "srd-2024_fighter",
	background: "srd-2024_criminal",
} as const;

test("the sheet has abilities, hit points, proficiency bonus and background skills only", async () => {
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
		backgroundSkills: ["sleight-of-hand", "stealth"],
	});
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

	const sheet = await player.character.previewSheet({
		lore: PICKS.lore,
		race,
		class: key,
		background,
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

/** The recorded answer, with its text changed. */
const answerWith =
	(change: (text: string) => string): CallTool =>
	async (tool, args) => {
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
		"names an unknown skill",
		answerWith((text) => text.replace("and Stealth", "and Swimming")),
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
