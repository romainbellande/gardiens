import { fold, indexLine, leaksSecret, ToolError } from "@gardiens/gm";
import {
	type Entry,
	extractLinks,
	isProtected,
	JOURNAL_FOLDER,
	LoreLockedError,
	LoreNotFoundError,
	type LoreTurn,
	LoreValidationError,
	locateEntry,
	OVERVIEW_PATH,
	validateEntry,
} from "@gardiens/lore";
import { z } from "zod";

/** An Entry the Scribe suggests but does not write: a Journal seed or an Overview revision. */
export type ScribeProposal = {
	kind: "overview" | "journal";
	path: string;
	title: string;
	summary: string;
	body: string;
};

/** What one turn's tools share. */
export type ScribeContext = {
	turn: LoreTurn;
	/** Non-SRD terms found in a text: they warn the Author and never block the Scribe. */
	scan: (text: string) => { term: string }[];
	warnings: Set<string>;
	proposals: ScribeProposal[];
	/** Human-readable change lines for the turn summary. */
	changes: string[];
};

export type ScribeTool = {
	name: string;
	description: string;
	schema: z.ZodType;
	run(ctx: ScribeContext, args: never): unknown | Promise<unknown>;
};

const defineTool = <S extends z.ZodType>(tool: {
	name: string;
	description: string;
	schema: S;
	run(ctx: ScribeContext, args: z.infer<S>): unknown | Promise<unknown>;
}): ScribeTool => tool as ScribeTool;

const path = z.string().min(1).max(200);
const frontmatterShape = {
	title: z.string().trim().min(1).max(120),
	summary: z
		.string()
		.max(400)
		.describe("One line (about 160 characters) for the Lore index"),
};
const optionalMeta = {
	aliases: z.array(z.string().min(1).max(80)).max(10).optional(),
	tags: z.array(z.string().min(1).max(40)).max(10).optional(),
};

const compact = <T extends object>(o: T): T =>
	Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

const protectedEntry = (e: Pick<Entry, "path" | "frontmatter">) => {
	const loc = locateEntry(e.path);
	return typeof loc !== "string" && isProtected(e.frontmatter, loc);
};

const isJournal = (p: string) => p.startsWith(`${JOURNAL_FOLDER}/`);

/** Soft warnings of a write: the store's (links, length) plus the SRD denylist. Never blocking. */
function warn(
	ctx: ScribeContext,
	text: string,
	fromStore: { field: string; message: string }[],
) {
	const out = fromStore.map((w) => `${w.field}: ${w.message}`);
	for (const hit of ctx.scan(text))
		out.push(`denylist: contains '${hit.term}'`);
	for (const w of out) ctx.warnings.add(w);
	return out;
}

async function exists(ctx: ScribeContext, p: string): Promise<boolean> {
	return ctx.turn.read(p).then(
		() => true,
		(e) => {
			if (e instanceof LoreNotFoundError) return false;
			throw e;
		},
	);
}

/** Refuse what the Scribe may never write: Journal, Overview (own tools) and Protected Entries. */
async function assertWritable(ctx: ScribeContext, p: string) {
	if (p === OVERVIEW_PATH)
		throw new ToolError(
			"The World Overview is Protected: use write_overview while it is empty, otherwise propose_overview_revision",
		);
	if (isJournal(p))
		throw new ToolError(
			"The Scribe does not write the Journal: use suggest_journal_entry and let the Author decide",
		);
	if (await exists(ctx, p)) {
		const e = await ctx.turn.read(p);
		if (protectedEntry(e))
			throw new ToolError(
				`${p} is a Protected Lore Entry: it is read-only to the Scribe`,
			);
	}
}

async function put(
	ctx: ScribeContext,
	p: string,
	fm: Record<string, unknown>,
	body: string,
	create: boolean,
) {
	const { warnings } = await ctx.turn.write(
		p,
		{ frontmatter: fm, body },
		create,
	);
	const out = warn(
		ctx,
		`${String(fm.title)}\n${String(fm.summary)}\n${body}`,
		warnings,
	);
	ctx.changes.push(`${create ? "Créé" : "Modifié"} ${p} (${String(fm.title)})`);
	return { path: p, warnings: out };
}

const stub = (verb: string, why: string) =>
	defineTool({
		name: `${verb}_lore`,
		description: `Not available: the Scribe never ${verb}s Lore.`,
		schema: z.object({
			path: path.optional(),
			from: path.optional(),
			to: path.optional(),
		}),
		async run(_ctx, a) {
			const target = a.path ?? a.from ?? "an Entry";
			throw new ToolError(
				`The Scribe never ${verb}s Entries (${why}). Ask the Author to do it for ${target}.`,
			);
		},
	});

/** Text of a draft, to look for Protected content in it. */
const draftText = (a: { title: string; summary: string; body: string }) => [
	a.title,
	a.summary,
	a.body,
];

/** Protected Entries hold the secrets: a Journal draft must not repeat them. */
async function assertNoLeak(
	ctx: ScribeContext,
	a: { title: string; summary: string; body: string },
) {
	for (const s of await ctx.turn.list()) {
		if (!s.protected) continue;
		const e = await ctx.turn.read(s.path);
		for (const text of draftText(a))
			if (leaksSecret(text, e.body))
				throw new ToolError(
					`The draft repeats text of the Protected Entry ${s.path}: the Journal is common knowledge only, remove it`,
				);
	}
}

export const scribeTools: ScribeTool[] = [
	defineTool({
		name: "list_lore",
		description:
			"List Lore Entries (path, title, summary, protected) under a folder such as 'npcs'. Omit the folder for all of them.",
		schema: z.object({ folder: path.optional() }),
		async run(ctx, a) {
			const prefix = a.folder?.replace(/\/+$/, "");
			return (await ctx.turn.list())
				.filter(
					(e) =>
						!prefix || e.path.startsWith(`${prefix}/`) || e.path === prefix,
				)
				.map(indexLine);
		},
	}),
	defineTool({
		name: "read_lore",
		description:
			"Read one Lore Entry in full by its path. Protected Entries can be read.",
		schema: z.object({ path }),
		async run(ctx, a) {
			const e = await ctx.turn.read(a.path);
			return {
				path: e.path,
				protected: protectedEntry(e),
				frontmatter: e.frontmatter,
				body: e.body,
			};
		},
	}),
	defineTool({
		name: "search_lore",
		description:
			"Search Lore by words in titles, aliases, tags and bodies (accent and case insensitive). Returns at most 10 Entries.",
		schema: z.object({ query: z.string().trim().min(2).max(80) }),
		async run(ctx, a) {
			const q = fold(a.query);
			const hits: string[] = [];
			for (const s of await ctx.turn.list()) {
				const e = await ctx.turn.read(s.path);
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
			"Create a new Lore Entry at a path inside a kind folder (world, places, npcs, factions, story, items). Refuses an existing path: use edit_lore.",
		schema: z.object({
			path,
			...frontmatterShape,
			...optionalMeta,
			stat_block: z.string().min(1).max(64).optional(),
			body: z.string().max(20_000),
		}),
		async run(ctx, { path: p, body, ...fm }) {
			await assertWritable(ctx, p);
			if (await exists(ctx, p))
				throw new ToolError(`${p} already exists: use edit_lore`);
			return put(ctx, p, compact(fm), body, true);
		},
	}),
	defineTool({
		name: "edit_lore",
		description:
			"Edit an existing Lore Entry by exact find and replace in its body (the text must occur exactly once). Optionally update its title or summary. Cannot touch a Protected Lore Entry.",
		schema: z.object({
			path,
			find: z.string().min(1).max(5_000),
			replace: z.string().max(5_000),
			title: frontmatterShape.title.optional(),
			summary: frontmatterShape.summary.optional(),
		}),
		async run(ctx, a) {
			await assertWritable(ctx, a.path);
			const e = await ctx.turn.read(a.path);
			const first = e.body.indexOf(a.find);
			if (first < 0)
				throw new ToolError("`find` does not occur in the Entry body");
			if (e.body.indexOf(a.find, first + 1) >= 0)
				throw new ToolError("`find` occurs more than once: quote more context");
			const body =
				e.body.slice(0, first) +
				a.replace +
				e.body.slice(first + a.find.length);
			return put(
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
		name: "write_overview",
		description:
			"Write the World Overview (premise, tone, limits) from the interview. Only works while the Overview is still empty; afterwards use propose_overview_revision.",
		schema: z.object({
			...frontmatterShape,
			body: z.string().trim().min(1).max(12_000),
		}),
		async run(ctx, a) {
			const current = await ctx.turn.read(OVERVIEW_PATH);
			if (current.body.trim() !== "")
				throw new ToolError(
					"The Overview already has content: use propose_overview_revision, the Author applies it with a click",
				);
			return put(
				ctx,
				OVERVIEW_PATH,
				{ ...current.frontmatter, title: a.title, summary: a.summary },
				a.body,
				false,
			);
		},
	}),
	defineTool({
		name: "propose_overview_revision",
		description:
			"Propose a new version of the World Overview. Nothing is written: the Author reads it and applies it with a click. Give the whole new body.",
		schema: z.object({
			...frontmatterShape,
			body: z.string().trim().min(1).max(12_000),
		}),
		async run(ctx, a) {
			ctx.proposals.push({ kind: "overview", path: OVERVIEW_PATH, ...a });
			ctx.changes.push(
				"Révision de l'Aperçu proposée (à appliquer par l'Auteur)",
			);
			return { proposed: OVERVIEW_PATH, appliedBy: "the Author, with a click" };
		},
	}),
	defineTool({
		name: "suggest_journal_entry",
		description:
			"Suggest a seed Journal Entry at journal/<kind>/<slug>.md: common knowledge only, what an ordinary inhabitant knows. Nothing is written: the Author says yes or no. It links only to other Journal Entries and never repeats a Protected Entry.",
		schema: z.object({
			path,
			...frontmatterShape,
			body: z.string().trim().min(1).max(8_000),
		}),
		async run(ctx, a) {
			if (!isJournal(a.path))
				throw new ToolError(
					"A Journal path starts with journal/<kind>/, e.g. journal/places/le-gue.md",
				);
			validateEntry(a.path, { title: a.title, summary: a.summary }, a.body);
			const outside = extractLinks(a.body).find((l) => !isJournal(l));
			if (outside)
				throw new ToolError(
					`A Journal draft links only to Journal Entries, not to ${outside}`,
				);
			await assertNoLeak(ctx, a);
			ctx.proposals.push({ kind: "journal", ...a });
			ctx.changes.push(
				`Entrée de Journal suggérée : ${a.path} (à valider par l'Auteur)`,
			);
			warn(ctx, `${a.title}\n${a.summary}\n${a.body}`, []);
			return { suggested: a.path, writtenBy: "the Author's yes" };
		},
	}),
	stub("delete", "ask the Author"),
	stub("rename", "it would break links, Inheritance and Promotion"),
];

/** Lore problems a model can fix are tool errors; infrastructure failures propagate. */
export const isRecoverable = (error: unknown) =>
	error instanceof ToolError ||
	error instanceof LoreValidationError ||
	error instanceof LoreNotFoundError ||
	error instanceof LoreLockedError;
