import { afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
	BACKGROUND_KEYS,
	CLASS_KEYS,
	type Class,
	SPECIES_KEYS,
} from "../src/srd";
import { CREATURE_KEYS } from "../src/srd-gear";
import { NEUTRAL_ANSWERS } from "./answers";
import { newKey, type Player } from "./play";

/**
 * A folder with one Lore, `tous-les-peuples`, that has one race per species and one
 * enemy per creature, named after them: "elf" is an elf, and "wolf" a wolf. Deleted
 * when the tests of the file are done.
 */
export async function createLoreOfEveryRace(): Promise<string> {
	const folder = mkdtempSync(join(tmpdir(), "gardiens-lores-"));
	afterAll(() => rmSync(folder, { recursive: true }));
	const smallLore = await Bun.file(
		new URL("./fixtures/lores/le-phare-eteint.md", import.meta.url),
	).text();
	const races = SPECIES_KEYS.map(
		(species) =>
			`  - name: ${species.slice("srd-2024_".length)}\n    description: Un peuple.\n    species: ${species}\n`,
	);
	const enemies = CREATURE_KEYS.map(
		(creature) =>
			`  - name: ${creature.slice("srd-2024_".length)}\n    description: Un ennemi.\n    creature: ${creature}\n`,
	);
	await Bun.write(
		join(folder, "tous-les-peuples.md"),
		smallLore.replace(
			/races:\n[\s\S]*?(?=---\n)/,
			`races:\n${races.join("")}enemies:\n${enemies.join("")}`,
		),
	);
	return folder;
}

/** A Character of this class in that Lore, with the build recorded for the class. */
export async function createCharacterOf(player: Player, key: Class) {
	const index = CLASS_KEYS.indexOf(key);
	const background = pick(BACKGROUND_KEYS, index);
	const { count, options } = await player.character.skillChoice({
		class: key,
		background,
	});
	return player.character.create({
		key: newKey(),
		lore: "tous-les-peuples",
		race: pick(SPECIES_KEYS, index).slice("srd-2024_".length),
		class: key,
		background,
		answers: NEUTRAL_ANSWERS,
		classSkills: options.slice(0, count),
		name: "Oudra",
		backstory: "La mine a pris son frère.",
	});
}

/** As the recorder does. */
function pick<T>(items: readonly T[], index: number) {
	return items[index % items.length] as T;
}
