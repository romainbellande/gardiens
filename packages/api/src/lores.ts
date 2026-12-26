import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { YAML } from "bun";
import { z } from "zod";

import { findBodyProblems } from "./lore-body";
import { SPECIES_KEYS } from "./srd";
import { CREATURE_KEYS } from "./srd-gear";

const text = (maxLength: number) => z.string().trim().min(1).max(maxLength);

/** Refuses two entries of a list with the same name. `what` they are, for the message. */
const refuseSameName =
	(what: string) => (entries: { name: string }[], ctx: z.RefinementCtx) => {
		for (const [index, { name }] of entries.entries()) {
			if (entries.findIndex((entry) => entry.name === name) < index) {
				ctx.addIssue({
					code: "custom",
					path: [index, "name"],
					message: `"${name}" is already the name of another ${what}`,
				});
			}
		}
	};

const namedSchema = z.array(z.object({ name: z.string() }));
/** Even when something else is wrong with the list, to name every problem at once. */
const onceNamed = {
	when: ({ value }: { value: unknown }) => namedSchema.safeParse(value).success,
};

const frontmatterSchema = z.strictObject({
	title: text(80),
	pitch: text(400),
	races: z
		.array(
			z.strictObject({
				/** Identifies the race within its Lore. */
				name: text(60),
				description: text(300),
				species: z.enum(SPECIES_KEYS),
			}),
		)
		.min(1)
		.superRefine(refuseSameName("race"), onceNamed),
	/** Whom the hero may have to fight. Never sent as part of the Lore. */
	enemies: z
		.array(
			z.strictObject({
				/** Identifies the enemy within its Lore. */
				name: text(60),
				description: text(300),
				/** Gives the enemy its numbers. */
				creature: z.enum(CREATURE_KEYS),
			}),
		)
		.min(2)
		.superRefine(refuseSameName("enemy"), onceNamed),
});

export type Lore = z.infer<typeof frontmatterSchema> & {
	slug: string;
	/** The world itself, secrets included. For the story model, never for a client. */
	body: string;
};

/** The Lores of one folder, by slug. */
export type Lores = ReadonlyMap<string, Lore>;

/**
 * Reads and checks every `*.md` file of a folder. The format is described in
 * docs/lores.md.
 *
 * Throws one error that names each invalid file and everything wrong with it.
 */
export function loadLores(folder: string): Lores {
	const lores = new Map<string, Lore>();
	const problems: string[] = [];

	for (const file of listLoreFiles(folder)) {
		const result = parseLore(file, readFileSync(join(folder, file), "utf8"));
		if (Array.isArray(result)) {
			problems.push(`${file}:`, ...result.map((problem) => `  - ${problem}`));
		} else {
			lores.set(result.slug, result);
		}
	}

	if (problems.length > 0) {
		throw new Error(`Invalid Lore in ${folder}\n${problems.join("\n")}`);
	}
	if (lores.size === 0) throw new Error(`No Lore (*.md) in ${folder}`);
	return lores;
}

function listLoreFiles(folder: string) {
	try {
		return readdirSync(folder)
			.filter((file) => file.endsWith(".md"))
			.sort();
	} catch (cause) {
		throw new Error(`Cannot read the Lore folder ${folder}`, { cause });
	}
}

/** The Lore, or the list of its problems. */
function parseLore(file: string, source: string): Lore | string[] {
	const slug = basename(file, ".md");
	const problems: string[] = [];
	if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
		problems.push(
			"the file name must be lower-case letters, digits and hyphens, because it is used in addresses",
		);
	}

	// Editors disagree on line endings and on how to encode accents.
	const normalized = source
		.replace(/^\uFEFF/, "")
		.replaceAll("\r\n", "\n")
		.normalize("NFC");
	const parts = /^---\n([\s\S]*?)\n---(?:\n([\s\S]*))?$/.exec(normalized);
	if (!parts) {
		return [
			...problems,
			'must start with a frontmatter between two "---" lines',
		];
	}
	const [, frontmatter = "", body = ""] = parts;

	const fields = parseFrontmatter(frontmatter);
	if (Array.isArray(fields)) problems.push(...fields);
	problems.push(...findBodyProblems(body));

	if (Array.isArray(fields) || problems.length > 0) return problems;
	return { slug, ...fields, body: body.trim() };
}

function parseFrontmatter(source: string) {
	let data: unknown;
	try {
		data = YAML.parse(source);
	} catch (error) {
		return [`the frontmatter is not valid YAML: ${(error as Error).message}`];
	}
	const result = frontmatterSchema.safeParse(data);
	if (result.success) return result.data;
	return result.error.issues.map(
		({ path, message }) => `frontmatter ${path.join(".")}: ${message}`,
	);
}
