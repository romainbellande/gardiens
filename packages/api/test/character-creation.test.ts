import { expect, test } from "bun:test";

import type { Background, Class, Skill } from "../src/srd";
import { NEUTRAL_ANSWERS } from "./answers";
import { recordedDndMcp } from "./recorded-dnd-mcp";
import { setupApi } from "./setup";

const api = await setupApi();

const MONK = {
	key: "0".repeat(32),
	lore: "la-mine-chantante",
	race: "Orcs du puits",
	class: "srd-2024_monk" as Class,
	background: "srd-2024_soldier" as Background,
	answers: NEUTRAL_ANSWERS,
	classSkills: ["acrobatics", "stealth"] as Skill[],
	name: "Oudra",
	backstory: "La mine a pris son frère.\n\nElle l’entend encore chanter.",
};

const WIZARD = {
	...MONK,
	key: "1".repeat(32),
	lore: "le-phare-eteint",
	race: "Gens du port",
	class: "srd-2024_wizard" as Class,
	background: "srd-2024_sage" as Background,
	classSkills: ["investigation", "medicine"] as Skill[],
	name: "Maël",
};

test("a new Character is saved with its complete sheet", async () => {
	const player = await api.signIn();

	const created = await player.character.create(MONK);

	expect(created).toEqual({
		id: expect.any(String),
		lore: "la-mine-chantante",
		race: "Orcs du puits",
		class: "srd-2024_monk",
		background: "srd-2024_soldier",
		name: "Oudra",
		backstory: "La mine a pris son frère.\n\nElle l’entend encore chanter.",
		sheet: {
			abilities: {
				strength: { score: 14, modifier: 2 },
				dexterity: { score: 17, modifier: 3 },
				constitution: { score: 12, modifier: 1 },
				intelligence: { score: 10, modifier: 0 },
				wisdom: { score: 14, modifier: 2 },
				charisma: { score: 8, modifier: -1 },
			},
			hitPoints: 9,
			proficiencyBonus: 2,
			skills: ["acrobatics", "athletics", "intimidation", "stealth"],
		},
	});
	expect(await player.character.get({ id: created.id })).toEqual(created);
});

test("the sheet saved is the one previewed, whatever the client adds", async () => {
	const player = await api.signIn();
	const { name, backstory, ...picks } = MONK;
	const forged = { ...MONK, sheet: { hitPoints: 99 }, ranking: ["charisma"] };

	const { sheet } = await player.character.create(forged);

	expect(sheet).toEqual(await player.character.previewSheet(picks));
});

test.each([
	["no name", { name: undefined }],
	["an empty name", { name: "" }],
	["a blank name", { name: " \t" }],
	["a name that is too long", { name: "a".repeat(61) }],
	["no backstory", { backstory: undefined }],
	["a blank backstory", { backstory: " \n " }],
	["a backstory that is too long", { backstory: "é".repeat(4001) }],
	["a disallowed skill", { classSkills: ["acrobatics", "arcana"] }],
	["a race of another Lore", { race: "Gens du port" }],
	["a name nobody can see", { name: "\u200b\u3164" }],
	["a backstory nobody can read", { backstory: "\u0000\n\u200b" }],
])("a Character with %s is refused and not saved", async (_, change) => {
	const player = await api.signIn();

	await expect(
		player.character.create({ ...MONK, ...change } as typeof MONK),
	).rejects.toMatchObject({ code: "BAD_REQUEST" });
	expect(await player.character.list({ lore: MONK.lore })).toEqual([]);
});

test("a backstory can have 4,000 characters, and spaces around texts are dropped", async () => {
	const player = await api.signIn();
	const backstory = "é".repeat(4000);

	expect(
		await player.character.create({
			...MONK,
			name: "  Oudra ",
			backstory: `${backstory}\n\n`,
		}),
	).toMatchObject({ name: "Oudra", backstory });
});

test("control characters, which cannot be saved, are dropped from texts", async () => {
	const player = await api.signIn();

	expect(
		await player.character.create({
			...MONK,
			name: "Ou\u0000dra\r\nla\tGrise",
			backstory: "La mine\u0000 a pris\u001b :\r\n\tson frère.",
		}),
	).toMatchObject({
		name: "Oudra la Grise",
		backstory: "La mine a pris :\n\tson frère.",
	});
	// These also hold invisible characters, which matter.
	expect(
		await player.character.create({ ...WIZARD, name: "👩‍🌾 نامه‌ای" }),
	).toMatchObject({ name: "👩‍🌾 نامه‌ای" });
});

test("asking again after a lost reply gives the Character already saved", async () => {
	let isDown = false;
	const { signIn } = await setupApi({
		dndMcp: async (tool, args) => {
			if (isDown) throw new Error("Connection closed");
			return recordedDndMcp(tool, args);
		},
	});
	const player = await signIn();
	const someoneElse = await signIn();

	const [first, atOnce] = await Promise.all([
		player.character.create(MONK),
		player.character.create(MONK),
	]);
	isDown = true;
	const later = await player.character.create(MONK);
	isDown = false;
	const others = await someoneElse.character.create(MONK);

	expect(atOnce).toEqual(first);
	expect(later).toEqual(first);
	expect(await player.character.list({ lore: MONK.lore })).toHaveLength(1);
	expect(others.id).not.toBe(first.id);
	expect(await someoneElse.character.list({ lore: MONK.lore })).toHaveLength(1);
});

test("a Character needs a key that can be saved", async () => {
	const player = await api.signIn();

	for (const key of [undefined, "", "\u0000".repeat(32)]) {
		await expect(
			player.character.create({ ...MONK, key } as typeof MONK),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	}
});

test("without the rules service nothing is saved, and the Player can try again", async () => {
	let isDown = true;
	const player = await (
		await setupApi({
			dndMcp: async (tool, args) => {
				if (isDown) throw new Error("Connection closed");
				return recordedDndMcp(tool, args);
			},
		})
	).signIn();

	await expect(player.character.create(MONK)).rejects.toMatchObject({
		code: "SERVICE_UNAVAILABLE",
	});
	expect(await player.character.list({ lore: MONK.lore })).toEqual([]);

	isDown = false;
	await player.character.create(MONK);
	expect(await player.character.list({ lore: MONK.lore })).toHaveLength(1);
});

test("a Player sees all their Characters of the chosen Lore, and no others", async () => {
	const player = await api.signIn();
	const someoneElse = await api.signIn();
	const first = await player.character.create(MONK);
	const second = await player.character.create({
		...MONK,
		key: "2".repeat(32),
		name: "Brann",
	});
	const elsewhere = await player.character.create(WIZARD);
	await someoneElse.character.create(MONK);

	const inTheMine = await player.character.list({ lore: MONK.lore });
	const atTheLighthouse = await player.character.list({ lore: WIZARD.lore });

	expect(inTheMine).toEqual([
		{
			id: second.id,
			name: "Brann",
			lore: MONK.lore,
			race: MONK.race,
			class: MONK.class,
			background: MONK.background,
		},
		expect.objectContaining({ id: first.id, name: "Oudra" }),
	]);
	expect(atTheLighthouse.map(({ id }) => id)).toEqual([elsewhere.id]);
	await expect(
		player.character.list({ lore: "nulle-part" }),
	).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("another Player's Character is not found, like one that does not exist", async () => {
	const player = await api.signIn();
	const { id } = await (await api.signIn()).character.create(MONK);

	await expect(player.character.get({ id })).rejects.toMatchObject({
		code: "NOT_FOUND",
	});
	for (const unknown of ["inconnu", crypto.randomUUID(), "a\u0000"]) {
		await expect(player.character.get({ id: unknown })).rejects.toMatchObject({
			code: "NOT_FOUND",
		});
	}
});

test("Characters need a session", async () => {
	const { character } = api.visitor;

	for (const call of [
		() => character.storyQuestions(),
		() => character.skillChoice(MONK),
		() => character.create(MONK),
		() => character.list({ lore: MONK.lore }),
		() => character.get({ id: "inconnu" }),
	]) {
		await expect(call()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	}
});
