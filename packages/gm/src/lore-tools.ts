import {
	type Entry,
	type EntrySummary,
	extractLinks,
	type Frontmatter,
	isProtected,
	locateEntry,
	serializeEntry,
} from "@gardiens/lore";
import { z } from "zod";
import { fold } from "./denylist";
import { entryExists } from "./lore-access";
import { ToolError } from "./state";
import { defineTool, type Phase, type ToolContext } from "./tools";

/** Where the Campaign Summary lives (issue #11). Campaign Lore only. */
export const SUMMARY_PATH = "campaign/so-far.md";

const READ: Phase[] = ["resolve", "chronicle"];
const WRITE: Phase[] = ["chronicle"];
const path = z.string().min(1).max(200);

const isEntryProtected = (e: Pick<Entry, "path" | "frontmatter">) => {
	const loc = locateEntry(e.path, "campaign");
	return typeof loc !== "string" && isProtected(e.frontmatter, loc);
};

/** One line of the Lore index: path, title, one-line summary, whether it is read-only to the GM. */
export function indexLine(e: EntrySummary): string {
	return `- ${e.path} | ${e.title} | ${e.summary || "(sans résumé)"}${e.protected ? " | PROTÉGÉ" : ""}`;
}

async function readWritable(ctx: ToolContext, p: string): Promise<Entry> {
	const entry = await ctx.lore.read(p);
	if (isEntryProtected(entry))
		throw new ToolError(
			`${p} is a Protected Lore Entry: it is read-only to the Game Master`,
		);
	return entry;
}

/** A GM write that names non-SRD content is rejected so the GM rewrites it (issue #9). */
export function assertSrd(ctx: ToolContext, text: string) {
	const hits = ctx.scan(text);
	if (hits.length > 0)
		throw new ToolError(
			`Non-SRD content (${hits.map((h) => h.term).join(", ")}): rewrite it without those names`,
		);
}

/** Writes one Lore Entry for the GM: SRD check, create or overwrite, and note it as touched. */
export const writeEntry = async (
	ctx: ToolContext,
	p: string,
	fm: Frontmatter,
	body: string,
	create: boolean,
) => {
	assertSrd(ctx, `${fm.title}\n${fm.summary}\n${body}`);
	const input = { frontmatter: fm, body };
	const result = create
		? await ctx.lore.create(p, input)
		: await ctx.lore.write(p, input);
	ctx.touched.add(p);
	return {
		path: p,
		warnings: result.warnings.map((w) => `${w.field}: ${w.message}`),
	};
};

const frontmatterShape = {
	title: z.string().trim().min(1).max(120),
	summary: z
		.string()
		.max(400)
		.describe("One line (about 160 characters) for the Lore index"),
	aliases: z.array(z.string().min(1).max(80)).max(10).optional(),
	tags: z.array(z.string().min(1).max(40)).max(10).optional(),
};

const compact = <T extends object>(o: T): T =>
	Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export const loreTools = [
	defineTool({
		name: "list_lore",
		description:
			"List Lore Entries (path, title, summary, protected) under a folder such as 'npcs' or 'journal'. Omit the folder for all of them.",
		phases: READ,
		schema: z.object({ folder: path.optional() }),
		async run(ctx, a) {
			const prefix = a.folder?.replace(/\/+$/, "");
			return (await ctx.lore.list())
				.filter(
					(e) =>
						!prefix || e.path.startsWith(`${prefix}/`) || e.path === prefix,
				)
				.map(indexLine);
		},
	}),
	defineTool({
		name: "read_lore",
		description: "Read one Lore Entry in full by its path.",
		phases: READ,
		schema: z.object({ path }),
		async run(ctx, a) {
			const e = await ctx.lore.read(a.path);
			return {
				path: e.path,
				protected: isEntryProtected(e),
				frontmatter: e.frontmatter,
				body: e.body,
			};
		},
	}),
	defineTool({
		name: "search_lore",
		description:
			"Search Lore by words in titles, aliases, tags and bodies (accent and case insensitive). Returns at most 10 Entries.",
		phases: READ,
		schema: z.object({ query: z.string().trim().min(2).max(80) }),
		async run(ctx, a) {
			const q = fold(a.query);
			const hits: string[] = [];
			for (const s of await ctx.lore.list()) {
				const e = await ctx.lore.read(s.path);
				const haystack = fold(
					[
						e.frontmatter.title,
						...(e.frontmatter.aliases ?? []),
						...(e.frontmatter.tags ?? []),
						e.body,
					].join("\n"),
				);
				if (haystack.includes(q)) hits.push(indexLine(s));
				if (hits.length >= 10) break;
			}
			return hits;
		},
	}),
	defineTool({
		name: "create_lore",
		description:
			"Create a new Lore Entry at a path inside a kind folder (world, places, npcs, factions, story, items, journal/<kind>, characters, campaign). Refuses an existing path: use edit_lore. A Journal entry may only link to other Journal entries.",
		phases: WRITE,
		schema: z.object({
			path,
			...frontmatterShape,
			stat_block: z.string().min(1).max(64).optional(),
			about: path
				.optional()
				.describe("Journal entries only: the Lore Entry this one covers"),
			body: z.string().max(20_000),
		}),
		async run(ctx, { path: p, body, ...fm }) {
			if (await entryExists(ctx.lore, p))
				throw new ToolError(`${p} already exists: use edit_lore`);
			return writeEntry(ctx, p, compact(fm), body, true);
		},
	}),
	defineTool({
		name: "edit_lore",
		description:
			"Edit an existing Lore Entry by exact find and replace in its body (the text must occur exactly once). Optionally update its title or summary. Cannot touch a Protected Lore Entry.",
		phases: WRITE,
		schema: z.object({
			path,
			find: z.string().min(1).max(5_000),
			replace: z.string().max(5_000),
			title: frontmatterShape.title.optional(),
			summary: frontmatterShape.summary.optional(),
		}),
		async run(ctx, a) {
			const e = await readWritable(ctx, a.path);
			const first = e.body.indexOf(a.find);
			if (first < 0)
				throw new ToolError("`find` does not occur in the Entry body");
			if (e.body.indexOf(a.find, first + 1) >= 0)
				throw new ToolError("`find` occurs more than once: quote more context");
			const body =
				e.body.slice(0, first) +
				a.replace +
				e.body.slice(first + a.find.length);
			return writeEntry(
				ctx,
				a.path,
				{
					...e.frontmatter,
					title: a.title ?? e.frontmatter.title,
					summary: a.summary ?? e.frontmatter.summary,
				},
				body,
				false,
			);
		},
	}),
	defineTool({
		name: "write_campaign_summary",
		description: `Rewrite the whole Campaign Summary (${SUMMARY_PATH}): the rolling account of the Campaign so far. Call it once per Chronicle.`,
		phases: WRITE,
		schema: z.object({ body: z.string().trim().min(1).max(12_000) }),
		async run(ctx, a) {
			const existing = await entryExists(ctx.lore, SUMMARY_PATH);
			return writeEntry(
				ctx,
				SUMMARY_PATH,
				{
					title: "Campagne jusqu'ici",
					summary: "Résumé courant de la Campagne",
				},
				a.body,
				!existing,
			);
		},
	}),
	defineTool({
		name: "delete_lore",
		description: "Not available: the Game Master never deletes Lore.",
		phases: WRITE,
		schema: z.object({ path }),
		async run(ctx, a) {
			const protectedNote = await ctx.lore
				.read(a.path)
				.then((e) =>
					isEntryProtected(e) ? " It is also a Protected Lore Entry." : "",
				)
				.catch(() => "");
			throw new ToolError(
				`The Game Master never deletes Entries. To retire ${a.path}, edit it to say so.${protectedNote}`,
			);
		},
	}),
	defineTool({
		name: "rename_lore",
		description: "Not available: the Game Master never renames Lore.",
		phases: WRITE,
		schema: z.object({ from: path, to: path }),
		async run(ctx, a) {
			const protectedNote = await ctx.lore
				.read(a.from)
				.then((e) =>
					isEntryProtected(e) ? " It is also a Protected Lore Entry." : "",
				)
				.catch(() => "");
			throw new ToolError(
				`The Game Master never renames Entries (it would break links, Inheritance and Promotion).${protectedNote}`,
			);
		},
	}),
];

/** Broken root-relative links in the Entries the GM wrote, to be fixed before the Chronicle commits. */
export async function brokenLinks(ctx: ToolContext): Promise<string[]> {
	const problems: string[] = [];
	for (const p of ctx.touched) {
		const e = await ctx.lore.read(p);
		for (const link of extractLinks(serializeEntry(e.frontmatter, e.body))) {
			if (!(await entryExists(ctx.lore, link)))
				problems.push(`${p} links to /${link}, which does not exist`);
		}
	}
	return problems;
}
