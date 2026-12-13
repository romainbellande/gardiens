import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import {
	type CreationCharacter,
	createCharacterLore,
	leaksSecret,
	slugify,
} from "./character-creation";
import { createFixture, ScriptedModel, type ScriptedTurn } from "./testing";

let fx: Awaited<ReturnType<typeof createFixture>>;
beforeEach(async () => {
	fx = await createFixture();
});
afterEach(() => fx.cleanup());

const mira: CreationCharacter = {
	id: "char-1",
	name: "Mira Vasseur",
	pronoun: "elle",
	appearance: "Cheveux sombres, cicatrice à la joue",
	personality: "Prudente, ironique",
	origins: "Fille d'un passeur du Gué",
	motive: "Retrouver son frère",
	secret: "Elle a vendu son frère à la guilde des voleurs pour payer une dette",
	gmMayAddTies: true,
	sheet: "Roublarde halfeline, criminelle",
};

const backstory = (body: string) => ({
	name: "write_backstory",
	args: { title: "Mira Vasseur", summary: "Passeuse du Gué", body },
});
const journal = (body: string) => ({
	name: "write_journal_entry",
	args: { title: "Mira", summary: "Une passeuse prudente", body },
});

const run = (script: ScriptedTurn[], character = mira) => {
	const model = new ScriptedModel(script);
	return {
		model,
		result: createCharacterLore(
			{ model, lore: fx.lore },
			{ campaignName: "La Brume", character },
		),
	};
};

describe("createCharacterLore", () => {
	test("writes the GM-only backstory in characters/ and a public Journal entry in one commit", async () => {
		const start = await fx.lore.head();
		const { result } = run([
			{
				calls: [
					backstory("Mira a vendu son frère. Voir [Le Gué](/places/gue.md)."),
					journal("Une passeuse que l'on dit discrète."),
				],
			},
			{ text: "fini" },
		]);
		const r = await result;
		expect(r.backstoryPath).toBe("characters/mira-vasseur.md");
		expect(r.journalPath).toBe("journal/npcs/mira-vasseur.md");
		expect(r.loreCommit).not.toBe(start);
		const entry = await fx.lore.read(r.backstoryPath);
		expect(entry.body).toContain("vendu son frère");
		const pub = await fx.lore.read(r.journalPath);
		expect(pub.frontmatter.about).toBe("characters/mira-vasseur.md");
		expect(pub.body).not.toContain("vendu");
	});

	test("the prompt carries the secret to the GM, tagged as data", async () => {
		const { model, result } = run([
			{ calls: [backstory("x"), journal("y")] },
			{ text: "fini" },
		]);
		await result;
		const user = model.requests[0]?.messages[1];
		expect(user && "content" in user && user.content).toContain(
			"SECRET (GM-only",
		);
	});

	test("a Journal entry that repeats the secret is refused and rewritten", async () => {
		const { result } = run([
			{
				calls: [
					backstory("Passé trouble."),
					journal("Elle a vendu son frère à la guilde des voleurs, dit-on."),
				],
			},
			{ calls: [journal("Une passeuse que l'on dit discrète.")] },
			{ text: "fini" },
		]);
		const r = await result;
		expect(r.toolCalls.map((c) => c.rejected)).toEqual([false, true, false]);
		expect(r.toolCalls[1]?.output).toContain("secret");
		expect((await fx.lore.read(r.journalPath)).body).not.toContain("vendu");
	});

	test("with 'GM may add ties' off, neither Entry links to existing Lore", async () => {
		const { result, model } = run(
			[
				{
					calls: [
						backstory("Elle connaît [Aldric](/npcs/aldric.md)."),
						journal("Discrète."),
					],
				},
				{ calls: [backstory("Elle vient de loin.")] },
				{ text: "fini" },
			],
			{ ...mira, gmMayAddTies: false },
		);
		const r = await result;
		expect(r.toolCalls[0]?.rejected).toBe(true);
		expect(r.toolCalls[0]?.output).toContain("did not allow ties");
		expect((await fx.lore.read(r.backstoryPath)).body).toBe(
			"Elle vient de loin.\n".trimEnd(),
		);
		const user = model.requests[0]?.messages[1];
		expect(user && "content" in user && user.content).toContain(
			"did NOT allow",
		);
	});

	test("a failed attempt leaves no half-written Entries", async () => {
		const start = await fx.lore.head();
		const { result } = run([
			{ calls: [backstory("Passé.")] },
			{ fail: "down" },
			{ fail: "down" },
		]);
		await expect(result).rejects.toThrow("Character creation failed");
		expect(await fx.lore.head()).toBe(start);
	});

	test("a clashing name gets a numbered slug", async () => {
		await fx.lore.create("characters/mira-vasseur.md", {
			frontmatter: { title: "Autre", summary: "" },
			body: "x",
		});
		const { result } = run([
			{ calls: [backstory("a"), journal("b")] },
			{ text: "fini" },
		]);
		expect((await result).backstoryPath).toBe("characters/mira-vasseur-2.md");
	});
});

describe("helpers", () => {
	test("slugify folds accents and punctuation", () => {
		expect(slugify("Sœur Aélis d'Or")).toBe("soeur-aelis-d-or");
	});
	test("leaksSecret spots a verbatim run of words, not unrelated text", () => {
		expect(
			leaksSecret("Il a vendu son frère à la guilde", mira.secret as string),
		).toBe(true);
		expect(leaksSecret("Une passeuse discrète", mira.secret as string)).toBe(
			false,
		);
	});
});
