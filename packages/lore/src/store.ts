import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";

import {
	LoreNotFoundError,
	LoreValidationError,
	type LoreWarning,
} from "./errors";
import {
	type Frontmatter,
	isProtected,
	parseEntry,
	serializeEntry,
	validateEntry,
} from "./frontmatter";
import { JOURNAL_FOLDER, KINDS, locateEntry, OVERVIEW_PATH } from "./kinds";

export type Author = { name: string; email: string };

export type EntrySummary = {
	path: string;
	/** First path segment: a kind folder, "journal" (any journal/<kind>/ entry) or "overview.md". */
	folder: string;
	title: string;
	summary: string;
	protected: boolean;
};

export type Entry = {
	path: string;
	frontmatter: Frontmatter;
	body: string;
	content: string;
};
export type WriteResult = { commitId: string; warnings: LoreWarning[] };

const WORLD_ID = /^[A-Za-z0-9_-]{1,64}$/;

const exists = (path: string): Promise<boolean> =>
	stat(path).then(
		() => true,
		() => false,
	);

/** Narrow parsed on-disk YAML (hand edits can break it) to the fields we rely on. */
function asFrontmatter(data: unknown): Frontmatter | undefined {
	const fm = data as Partial<Frontmatter> | null | undefined;
	return typeof fm?.title === "string" && typeof fm.summary === "string"
		? (fm as Frontmatter)
		: undefined;
}

/** One git repository per World under `root`, written only through this store. */
export class LoreStore {
	private readonly locks = new Map<string, Promise<unknown>>();

	constructor(private readonly root: string) {}

	private repoDir(worldId: string): string {
		if (!WORLD_ID.test(worldId))
			throw new LoreValidationError([
				{ field: "worldId", message: "invalid id" },
			]);
		return join(this.root, worldId);
	}

	private async git(
		dir: string,
		args: string[],
		env: Record<string, string> = {},
	): Promise<string> {
		const proc = Bun.spawn(["git", ...args], {
			cwd: dir,
			stdout: "pipe",
			stderr: "pipe",
			env: {
				PATH: process.env.PATH ?? "",
				HOME: dir,
				GIT_CONFIG_GLOBAL: "/dev/null",
				GIT_CONFIG_SYSTEM: "/dev/null",
				...env,
			},
		});
		const [out, err, code] = await Promise.all([
			new Response(proc.stdout).text(),
			new Response(proc.stderr).text(),
			proc.exited,
		]);
		if (code !== 0) throw new Error(`git ${args[0]} failed: ${err.trim()}`);
		return out.trim();
	}

	/**
	 * Serialize writes per World so concurrent saves never interleave git commands.
	 * `tail` is the queue's end (errors swallowed so one failure doesn't block the next);
	 * the map entry is dropped once the queue drains, so idle Worlds hold no memory.
	 */
	private locked<T>(worldId: string, fn: () => Promise<T>): Promise<T> {
		const run = (this.locks.get(worldId) ?? Promise.resolve()).then(fn, fn);
		const tail = run.catch(() => {});
		this.locks.set(worldId, tail);
		tail.then(
			() => this.locks.get(worldId) === tail && this.locks.delete(worldId),
		);
		return run;
	}

	private commit(
		dir: string,
		message: string,
		author: Author,
	): Promise<string> {
		return this.git(
			dir,
			[
				"commit",
				"-q",
				"--author",
				`${author.name} <${author.email}>`,
				"-m",
				message,
			],
			{
				GIT_COMMITTER_NAME: author.name,
				GIT_COMMITTER_EMAIL: author.email,
			},
		).then(() => this.git(dir, ["rev-parse", "HEAD"]));
	}

	/** Create the World's repository: kind folders, journal/<kind>/ and overview.md. Returns the initial commit id. */
	async createWorld(
		worldId: string,
		title: string,
		author: Author,
	): Promise<string> {
		const dir = this.repoDir(worldId);
		return this.locked(worldId, async () => {
			if (await exists(dir)) {
				throw new LoreValidationError([
					{ field: "worldId", message: "World already exists" },
				]);
			}
			const overview = validateEntry(OVERVIEW_PATH, { title, summary: "" }, "");
			try {
				await mkdir(dir, { recursive: true });
				await this.git(dir, ["init", "-q", "-b", "main"]);
				for (const kind of KINDS) {
					await Bun.write(join(dir, kind, ".gitkeep"), "");
					await Bun.write(join(dir, JOURNAL_FOLDER, kind, ".gitkeep"), "");
				}
				await Bun.write(
					join(dir, OVERVIEW_PATH),
					serializeEntry(overview.frontmatter, ""),
				);
				await this.git(dir, ["add", "-A"]);
				return await this.commit(dir, "lore: create World", author);
			} catch (error) {
				await rm(dir, { recursive: true, force: true }); // no orphaned half-created repo
				throw error;
			}
		});
	}

	async listEntries(worldId: string): Promise<EntrySummary[]> {
		const dir = this.repoDir(worldId);
		const files = await this.git(dir, ["ls-files", "*.md"]).catch(() => {
			throw new LoreNotFoundError("World");
		});
		const out: EntrySummary[] = [];
		for (const path of files.split("\n").filter(Boolean).sort()) {
			const loc = locateEntry(path);
			if (typeof loc === "string") continue;
			const { data } = parseEntry(await readFile(join(dir, path), "utf8"));
			const fm = asFrontmatter(data);
			if (!fm) continue; // malformed hand-edited file: skip rather than break the listing
			out.push({
				path,
				folder: path.split("/")[0] as string,
				title: fm.title,
				summary: fm.summary,
				protected: isProtected(fm, loc),
			});
		}
		return out;
	}

	async readEntry(worldId: string, path: string): Promise<Entry> {
		const dir = this.repoDir(worldId);
		const loc = locateEntry(path);
		if (typeof loc === "string")
			throw new LoreValidationError([{ field: "path", message: loc }]);
		const content = await readFile(join(dir, path), "utf8").catch(() => {
			throw new LoreNotFoundError(`Entry ${path}`);
		});
		const { data, body } = parseEntry(content);
		const frontmatter = asFrontmatter(data);
		if (!frontmatter)
			throw new LoreValidationError([
				{ field: "frontmatter", message: `${path} has invalid frontmatter` },
			]);
		return { path, frontmatter, body, content };
	}

	/** Validate, write and commit one Entry attributed to `author`. Returns the commit id (HEAD if nothing changed). */
	async writeEntry(
		worldId: string,
		path: string,
		input: { frontmatter: unknown; body: string },
		author: Author,
	): Promise<WriteResult> {
		const dir = this.repoDir(worldId);
		const { frontmatter, warnings } = validateEntry(
			path,
			input.frontmatter,
			input.body,
		);
		return this.locked(worldId, async () => {
			if (!(await exists(dir))) throw new LoreNotFoundError("World");
			const existed = await exists(join(dir, path));
			await mkdir(dirname(join(dir, path)), { recursive: true });
			await Bun.write(join(dir, path), serializeEntry(frontmatter, input.body));
			await this.git(dir, ["add", "--", path]);
			const dirty = await this.git(dir, ["status", "--porcelain", "--", path]);
			if (!dirty)
				return {
					commitId: await this.git(dir, ["rev-parse", "HEAD"]),
					warnings,
				};
			const verb = existed ? "update" : "create";
			const commitId = await this.commit(
				dir,
				`lore: ${verb} ${path}\n\nAuthored-by: ${author.name} <${author.email}>`,
				author,
			);
			return { commitId, warnings };
		});
	}
}
