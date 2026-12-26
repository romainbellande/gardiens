import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { setupApi } from "./setup";

const api = await setupApi();

const VALID_LORE = await Bun.file(
	new URL("./fixtures/lores/le-phare-eteint.md", import.meta.url),
).text();

const folders: string[] = [];
afterAll(() => {
	for (const folder of folders) rmSync(folder, { recursive: true });
});

function loresFolder(files: Record<string, string>) {
	const folder = mkdtempSync(join(tmpdir(), "gardiens-lores-"));
	folders.push(folder);
	for (const [name, content] of Object.entries(files)) {
		writeFileSync(join(folder, name), content);
	}
	return folder;
}

/** The message that stops the start when the Lore folder holds these files. */
async function startError(files: Record<string, string>) {
	const started = setupApi({ loresFolder: loresFolder(files) });
	return started.then(
		() => "it started",
		(error: Error) => error.message,
	);
}

/** The valid Lore with one change. Fails when there is nothing to change. */
function change(from: string | RegExp, to: string) {
	const changed = VALID_LORE.replace(from, to);
	if (changed === VALID_LORE) throw new Error(`Nothing to change: ${from}`);
	return changed;
}

test("a Player sees the title, pitch and races of each Lore, and neither its enemies nor its body", async () => {
	const player = await api.signIn();

	expect(await player.lore.list()).toEqual([
		{
			slug: "la-mine-chantante",
			title: "La Mine chantante",
			pitch: "Au fond de la mine, quelqu’un chante la nuit.",
			races: [
				{
					name: "Orcs du puits",
					description: "Vous dormez au son des pioches.",
					species: "srd-2024_orc",
				},
			],
		},
		{
			slug: "le-phare-eteint",
			title: "Le Phare éteint",
			pitch: "Un phare s’est éteint, et les navires ne rentrent plus.",
			races: [
				{
					name: "Gens du port",
					description: "Vous connaissez chaque marée.",
					species: "srd-2024_human",
				},
				{
					name: "Nains des falaises",
					description: "Vos aînés ont bâti le phare.",
					species: "srd-2024_dwarf",
				},
			],
		},
	]);
});

test("Lores need a session", async () => {
	await expect(api.visitor.lore.list()).rejects.toMatchObject({
		code: "UNAUTHORIZED",
	});
});

test("the Lores we ship are valid", async () => {
	const shipped = await setupApi({
		loresFolder: fileURLToPath(
			new URL("../../../apps/server/lores", import.meta.url),
		),
	});
	const player = await shipped.signIn();

	expect(await player.lore.list()).not.toBeEmpty();
});

test.each([
	["no frontmatter", /^---[\s\S]*?\n---\n/, "", "frontmatter"],
	["unreadable frontmatter", /^races:/m, "races: [", "frontmatter"],
	["no pitch", /^pitch:.*\n/m, "", "pitch"],
	["an empty title", /^title:.*/m, 'title: ""', "title"],
	["an unknown field", /^title:/m, "auteur: moi\ntitle:", "auteur"],
	["no race", /^races:[\s\S]*?(?=^enemies:)/m, "races: []\n", "races"],
	[
		"a species outside the SRD",
		"srd-2024_human",
		"srd-2024_vampire",
		"races.0",
	],
	["two races with one name", "Nains des falaises", "Gens du port", "races.1"],
	["no enemies", /^enemies:[\s\S]*?(?=^---)/m, "", "enemies"],
	["a single enemy", /^ {2}- name: Noyé[\s\S]*?(?=^---)/m, "", "enemies"],
	["two enemies with one name", "Noyé de la grève", "Naufrageur", "enemies.1"],
	[
		"a creature outside the table",
		"srd-2024_zombie",
		"srd-2024_lich",
		"enemies.1",
	],
	[
		"an enemy without a description",
		/ +description: CACHÉ, il cherche.*\n/,
		"",
		"enemies.1.description",
	],
	[
		"no villain",
		/### Antagoniste[\s\S]*?(?=### Enjeux)/,
		"",
		"### Antagoniste",
	],
	["no stakes", /### Enjeux[\s\S]*?(?=## Région)/, "", "### Enjeux"],
	[
		"an empty section",
		/(### Enjeux\n)[\s\S]*?(?=## Région)/,
		"$1\n",
		"### Enjeux",
	],
	["no region", /## Région[\s\S]*?(?=## Factions)/, "", "## Région"],
	[
		"three locations",
		/### Lieu : La grève[\s\S]*?(?=### Lieu)/,
		"",
		"### Lieu",
	],
	["a location without a name", "### Lieu : La grève", "### Lieu", "### Lieu"],
	[
		"a location without NPC",
		/#### PNJ : Le ramasseur[\s\S]*?(?=#### Dangers)/,
		"",
		"Lieu : La grève",
	],
	[
		"an NPC without a secret",
		"**Secret :** CACHÉ, il provoque les naufrages.",
		"",
		"Secret",
	],
	["an NPC with an empty goal", "**But :** s’enrichir.", "**But :**", "But"],
	[
		"a location without rewards",
		/#### Récompenses\n\nUne lampe-tempête\.\n/,
		"",
		"#### Récompenses",
	],
	[
		"one faction",
		/### Faction : Les Naufrageurs[\s\S]*?(?=## Règle)/,
		"",
		"### Faction",
	],
	[
		"a special rule without a limit",
		/### Limite[\s\S]*?(?=## Objets)/,
		"",
		"### Limite",
	],
	[
		"two key items",
		/### Objet : Le journal[\s\S]*?(?=## Passé)/,
		"",
		"### Objet",
	],
	[
		"a clue in an unknown location",
		"### Indice : La lanterne",
		"### Indice : La cave",
		"La cave",
	],
	[
		"clues in one location only",
		"### Indice : La lanterne",
		"### Indice : Le port",
		"### Indice",
	],
	[
		"a single clue",
		/### Indice : La lanterne[\s\S]*?(?=## Mystère)/,
		"",
		'needs at least 2 "### Indice"',
	],
	["no mystery", /## Mystère[\s\S]*/, "", "## Mystère"],
	["a misspelt heading", "## Mystère", "## Mistère", "## Mistère"],
	["a heading at the wrong level", "### Enjeux", "#### Enjeux", "#### Enjeux"],
])("the server does not start on a Lore with %s", async (_, from, to, part) => {
	const message = await startError({ "le-phare.md": change(from, to) });

	expect(message).toContain("le-phare.md");
	expect(message).toContain(part);
});

test("the message lists every problem of every file", async () => {
	const message = await startError({
		"le-bon.md": VALID_LORE,
		"sans-enjeux.md": change("### Enjeux", ""),
		"sans-tout.md": "# Un monde",
	});

	expect(message).not.toContain("le-bon.md");
	expect(message).toContain("sans-enjeux.md");
	expect(message).toContain("sans-tout.md");
});

test("the message lists every problem of the enemies", async () => {
	const message = await startError({
		"le-phare.md": change("Noyé de la grève", "Naufrageur").replace(
			"srd-2024_zombie",
			"srd-2024_lich",
		),
	});

	expect(message).toContain('"Naufrageur" is already the name');
	expect(message).toContain("enemies.1.creature");
});

test("a file name that cannot be an address stops the start", async () => {
	expect(await startError({ "Le Phare.md": VALID_LORE })).toContain(
		"Le Phare.md",
	);
});

test("a folder without Lores, or no folder, stops the start", async () => {
	expect(await startError({ "notes.txt": "rien" })).toContain(
		"gardiens-lores-",
	);
	await expect(setupApi({ loresFolder: "/nulle/part" })).rejects.toThrow(
		"/nulle/part",
	);
});

test("Windows line endings and French spacing are accepted", async () => {
	const lore = VALID_LORE.replaceAll(" :", "\u00a0:").replaceAll("\n", "\r\n");
	const started = await setupApi({
		loresFolder: loresFolder({ "le-phare.md": lore.normalize("NFD") }),
	});
	const player = await started.signIn();

	expect(await player.lore.list()).toMatchObject([{ slug: "le-phare" }]);
});
