import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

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
import {
	JOURNAL_FOLDER,
	KINDS,
	type LoreScope,
	locateEntry,
	OVERVIEW_PATH,
} from "./kinds";
import { extractLinks, rewriteLinks } from "./links";
import { fromLines, isConflict, merge3, oursWins, toLines } from "./merge";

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

/**
 * Text a partial revert left as it is because later work built on it. `whole` means the full
 * Entry was kept (it was created, deleted or recreated around the reverted commit); otherwise
 * `lines` are the kept lines, starting at line index `at` of the Entry after the revert.
 */
export type KeptHunk = {
	path: string;
	whole: boolean;
	at: number;
	lines: string[];
};

export type PartialRevert = {
	/** The new commit, or null when nothing was left to revert. */
	commitId: string | null;
	/** Entries the revert changed. */
	reverted: string[];
	kept: KeptHunk[];
};
export type StoreOptions = {
	/** Terms that raise a soft (never blocking) warning when found in an Entry. */
	denylist?: string[];
	/** "campaign" accepts the Campaign-only `campaign/` and `characters/` folders. Default "world". */
	scope?: LoreScope;
};

/** Where a Campaign repository records the World commit it last inherited. */
export const INHERITED_REF = "refs/gardiens/inherited";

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

	constructor(
		private readonly root: string,
		private readonly options: StoreOptions = {},
	) {}

	private get scope(): LoreScope {
		return this.options.scope ?? "world";
	}

	/** Soft warnings that never block a save: links to missing Entries, denylisted terms. */
	private async lint(dir: string, content: string): Promise<LoreWarning[]> {
		const warnings: LoreWarning[] = [];
		for (const link of extractLinks(content)) {
			if (!(await exists(join(dir, link))))
				warnings.push({ field: "links", message: `broken link: /${link}` });
		}
		const lower = content.toLowerCase();
		for (const term of this.options.denylist ?? []) {
			if (lower.includes(term.toLowerCase()))
				warnings.push({ field: "denylist", message: `contains '${term}'` });
		}
		return warnings;
	}

	private async trackedEntries(dir: string): Promise<string[]> {
		const files = await this.git(dir, ["ls-files", "*.md"]);
		return files
			.split("\n")
			.filter((f) => f && typeof locateEntry(f, this.scope) !== "string");
	}

	/** Parse a full Entry source (frontmatter block included) and validate it. @internal shared with LoreSync */
	parseSource(path: string, content: string) {
		let parsed: ReturnType<typeof parseEntry>;
		try {
			parsed = parseEntry(content);
		} catch (error) {
			throw new LoreValidationError([
				{
					field: "frontmatter",
					message: error instanceof Error ? error.message : "invalid YAML",
				},
			]);
		}
		return {
			body: parsed.body,
			...validateEntry(path, parsed.data, parsed.body, this.scope),
		};
	}

	/** @internal shared with LoreSync */
	repoDir(worldId: string): string {
		if (!WORLD_ID.test(worldId))
			throw new LoreValidationError([
				{ field: "worldId", message: "invalid id" },
			]);
		return join(this.root, worldId);
	}

	/** @internal shared with LoreSync */
	async git(
		dir: string,
		args: string[],
		env: Record<string, string> = {},
	): Promise<string> {
		return (await this.gitRaw(dir, args, env)).trim();
	}

	/** @internal like `git`, but the output is returned untrimmed (file contents). */
	async gitRaw(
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
		return out;
	}

	/**
	 * Serialize writes per World so concurrent saves never interleave git commands.
	 * `tail` is the queue's end (errors swallowed so one failure doesn't block the next);
	 * the map entry is dropped once the queue drains, so idle Worlds hold no memory.
	 * @internal shared with LoreSync
	 */
	locked<T>(worldId: string, fn: () => Promise<T>): Promise<T> {
		const run = (this.locks.get(worldId) ?? Promise.resolve()).then(fn, fn);
		const tail = run.catch(() => {});
		this.locks.set(worldId, tail);
		tail.then(
			() => this.locks.get(worldId) === tail && this.locks.delete(worldId),
		);
		return run;
	}

	/** @internal shared with LoreSync */
	commit(dir: string, message: string, author: Author): Promise<string> {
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

	/**
	 * Clone a World's repository into a new Campaign's own repository (ADR 0001).
	 * The clone keeps the World's history; from then on the two evolve independently.
	 */
	async cloneWorld(worldId: string, campaignId: string): Promise<string> {
		const source = resolve(this.repoDir(worldId));
		const dir = resolve(this.repoDir(campaignId));
		if (!(await exists(source))) throw new LoreNotFoundError("World");
		return this.locked(campaignId, async () => {
			if (await exists(dir)) {
				throw new LoreValidationError([
					{ field: "campaignId", message: "Campaign Lore already exists" },
				]);
			}
			try {
				await mkdir(this.root, { recursive: true });
				await this.git(this.root, [
					"clone",
					"-q",
					"--no-hardlinks",
					source,
					dir,
				]);
				const head = await this.git(dir, ["rev-parse", "HEAD"]);
				await this.git(dir, ["update-ref", INHERITED_REF, head]); // Inheritance base
				return head;
			} catch (error) {
				await rm(dir, { recursive: true, force: true });
				throw error;
			}
		});
	}

	/** The commit id a repository (World or Campaign) currently points at. */
	async head(id: string): Promise<string> {
		return this.git(this.repoDir(id), ["rev-parse", "HEAD"]);
	}

	/** Reset a repository to `commit`, dropping later commits and any uncommitted work. */
	async resetTo(id: string, commit: string): Promise<void> {
		const dir = this.repoDir(id);
		await this.locked(id, async () => {
			await this.git(dir, ["reset", "-q", "--hard", commit]);
			await this.git(dir, ["clean", "-q", "-fd"]);
		});
	}

	/** Paths of Entries (`*.md`) changed between `commit` and HEAD, Authors' edits included. */
	async changedSince(id: string, commit: string): Promise<string[]> {
		const out = await this.git(this.repoDir(id), [
			"diff",
			"--name-only",
			"--diff-filter=AM",
			`${commit}..HEAD`,
			"--",
			"*.md",
		]);
		return out
			.split("\n")
			.filter((p) => p && typeof locateEntry(p, this.scope) !== "string");
	}

	/**
	 * Fold every commit after `from` into one commit (a Round's single GM commit).
	 * Returns the new HEAD, or `from` when nothing changed since.
	 */
	async squashSince(
		id: string,
		from: string,
		message: string,
		author: Author,
	): Promise<string> {
		const dir = this.repoDir(id);
		return this.locked(id, async () => {
			if ((await this.git(dir, ["rev-parse", "HEAD"])) === from) return from;
			await this.git(dir, ["reset", "-q", "--soft", from]);
			return this.commit(dir, message, author);
		});
	}

	async listEntries(worldId: string): Promise<EntrySummary[]> {
		const dir = this.repoDir(worldId);
		const files = await this.git(dir, ["ls-files", "*.md"]).catch(() => {
			throw new LoreNotFoundError("World");
		});
		const out: EntrySummary[] = [];
		for (const path of files.split("\n").filter(Boolean).sort()) {
			const loc = locateEntry(path, this.scope);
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
		const loc = locateEntry(path, this.scope);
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
		return this.write(worldId, path, input, author, false);
	}

	/** Like writeEntry but refuses to overwrite an existing Entry. */
	async createEntry(
		worldId: string,
		path: string,
		input: { frontmatter: unknown; body: string },
		author: Author,
	): Promise<WriteResult> {
		return this.write(worldId, path, input, author, true);
	}

	private async write(
		worldId: string,
		path: string,
		input: { frontmatter: unknown; body: string },
		author: Author,
		mustBeNew: boolean,
	): Promise<WriteResult> {
		const dir = this.repoDir(worldId);
		const checked = validateEntry(
			path,
			input.frontmatter,
			input.body,
			this.scope,
		);
		return this.locked(worldId, async () => {
			const { existed, warnings } = await this.place(
				dir,
				path,
				checked,
				input.body,
				mustBeNew,
			);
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

	/** Write the working file of a validated Entry (inside the World's write queue); commits nothing. */
	private async place(
		dir: string,
		path: string,
		checked: { frontmatter: Frontmatter; warnings: LoreWarning[] },
		body: string,
		mustBeNew: boolean,
	): Promise<{ existed: boolean; warnings: LoreWarning[] }> {
		if (!(await exists(dir))) throw new LoreNotFoundError("World");
		const existed = await exists(join(dir, path));
		if (existed && mustBeNew)
			throw new LoreValidationError([
				{ field: "path", message: "Entry already exists" },
			]);
		await mkdir(dirname(join(dir, path)), { recursive: true });
		const content = serializeEntry(checked.frontmatter, body);
		await Bun.write(join(dir, path), content);
		return {
			existed,
			warnings: [...checked.warnings, ...(await this.lint(dir, content))],
		};
	}

	/**
	 * Validate and write an Entry's working file without committing it, so several Entries can
	 * land in one commit (`commitPaths`) or be dropped (`discardPaths`). A turn's building block.
	 */
	async stageEntry(
		worldId: string,
		path: string,
		input: { frontmatter: unknown; body: string },
		mustBeNew: boolean,
	): Promise<{ existed: boolean; warnings: LoreWarning[] }> {
		const dir = this.repoDir(worldId);
		const checked = validateEntry(
			path,
			input.frontmatter,
			input.body,
			this.scope,
		);
		return this.locked(worldId, () =>
			this.place(dir, path, checked, input.body, mustBeNew),
		);
	}

	/** Commit the working files of `paths` as one commit. `null` when none of them changed. */
	async commitPaths(
		worldId: string,
		paths: string[],
		message: string,
		author: Author,
	): Promise<string | null> {
		const dir = this.repoDir(worldId);
		return this.locked(worldId, async () => {
			if (paths.length === 0) return null;
			await this.git(dir, ["add", "--", ...paths]);
			if (!(await this.git(dir, ["status", "--porcelain", "--", ...paths])))
				return null;
			return this.commit(dir, message, author);
		});
	}

	/** Drop uncommitted working-file changes of `paths`: restore them to HEAD, remove the new ones. */
	async discardPaths(worldId: string, paths: string[]): Promise<void> {
		const dir = this.repoDir(worldId);
		await this.locked(worldId, async () => {
			for (const path of paths) {
				const tracked = await this.git(dir, [
					"cat-file",
					"-e",
					`HEAD:${path}`,
				]).then(
					() => true,
					() => false,
				);
				if (tracked)
					await this.git(dir, ["checkout", "-q", "HEAD", "--", path]);
				else await rm(join(dir, path), { force: true });
			}
		});
	}

	/** The `*.md` paths a commit changed. */
	async pathsOfCommit(worldId: string, commit: string): Promise<string[]> {
		const out = await this.git(this.repoDir(worldId), [
			"diff-tree",
			"--no-commit-id",
			"--name-only",
			"-r",
			commit,
			"--",
			"*.md",
		]);
		return out.split("\n").filter(Boolean);
	}

	/**
	 * Undo one commit with a new commit that reverts only that commit's changes; later commits
	 * stay. Refused (nothing changes) when later work touched the same text.
	 */
	async revertCommit(
		worldId: string,
		commit: string,
		message: string,
		author: Author,
	): Promise<string> {
		const dir = this.repoDir(worldId);
		return this.locked(worldId, async () => {
			const env = {
				GIT_AUTHOR_NAME: author.name,
				GIT_AUTHOR_EMAIL: author.email,
				GIT_COMMITTER_NAME: author.name,
				GIT_COMMITTER_EMAIL: author.email,
			};
			try {
				await this.git(dir, ["revert", "--no-commit", commit], env);
			} catch {
				await this.git(dir, ["revert", "--abort"]).catch(() => {});
				await this.git(dir, ["reset", "-q", "--merge"]).catch(() => {});
				throw new LoreValidationError([
					{
						field: "commit",
						message:
							"cannot be undone: later changes touch the same Entries, or the commit is unknown",
					},
				]);
			}
			if (!(await this.git(dir, ["diff", "--cached", "--name-only"]))) {
				await this.git(dir, ["revert", "--abort"]).catch(() => {});
				throw new LoreValidationError([
					{ field: "commit", message: "already undone" },
				]);
			}
			return this.commit(dir, message, author);
		});
	}

	/**
	 * Undo one commit with a new commit, hunk by hunk: what later commits left alone reverts,
	 * what later work changed (same or neighbouring lines, git's rule) stays and is listed in
	 * `kept`. Never refused for overlap, never writes conflict markers.
	 */
	async revertKeeping(
		id: string,
		commit: string,
		message: string,
		author: Author,
	): Promise<PartialRevert> {
		const dir = this.repoDir(id);
		const show = (rev: string, path: string) =>
			this.gitRaw(dir, ["show", `${rev}:${path}`]).catch(() => undefined);
		return this.locked(id, async () => {
			const parent = await this.git(dir, [
				"rev-parse",
				"--verify",
				"-q",
				`${commit}^`,
			]).catch(() => {
				throw new LoreNotFoundError(`Commit ${commit}`);
			});
			const changed = (
				await this.git(dir, [
					"diff",
					"--name-only",
					"--no-renames",
					parent,
					commit,
					"--",
					"*.md",
				])
			)
				.split("\n")
				.filter(Boolean);
			const reverted: string[] = [];
			const kept: KeptHunk[] = [];
			const keepWhole = (path: string) =>
				kept.push({ path, whole: true, at: 0, lines: [] });
			for (const path of changed) {
				const before = await show(parent, path);
				const after = await show(commit, path);
				const now = await show("HEAD", path);
				if (now === before) continue; // already back to how it was
				let next: string | undefined;
				if (now === after) next = before;
				else if (
					now === undefined ||
					before === undefined ||
					after === undefined
				) {
					keepWhole(path);
					continue;
				} else {
					const segments = await merge3(
						toLines(now),
						toLines(after),
						toLines(before),
					);
					next = fromLines(oursWins(segments));
					const conflicts = segments.filter(isConflict);
					try {
						this.parseSource(path, next);
					} catch {
						keepWhole(path); // a half-reverted Entry would not be valid Lore
						continue;
					}
					for (const c of conflicts)
						kept.push({ path, whole: false, at: c.at, lines: c.ours });
					if (next === now) continue;
				}
				const file = join(dir, path);
				if (next === undefined)
					await this.git(dir, ["rm", "-q", "-f", "--", path]);
				else {
					await mkdir(dirname(file), { recursive: true });
					await Bun.write(file, next);
					await this.git(dir, ["add", "--", path]);
				}
				reverted.push(path);
			}
			if (
				reverted.length === 0 ||
				!(await this.git(dir, ["diff", "--cached", "--name-only"]))
			)
				return { commitId: null, reverted: [], kept };
			return {
				commitId: await this.commit(dir, message, author),
				reverted,
				kept,
			};
		});
	}

	/** The unified diff of `*.md` files one commit made, against its parent. */
	async commitDiff(id: string, commit: string): Promise<string> {
		return this.gitRaw(this.repoDir(id), [
			"show",
			"--no-color",
			"--format=",
			commit,
			"--",
			"*.md",
		]).catch(() => {
			throw new LoreNotFoundError(`Commit ${commit}`);
		});
	}

	/**
	 * Autosave of an editing session: validate the full source and write the working file.
	 * Commits nothing; the session's one commit is made by `commitEntry`.
	 */
	async saveDraft(
		worldId: string,
		path: string,
		content: string,
	): Promise<{ warnings: LoreWarning[] }> {
		const dir = this.repoDir(worldId);
		const { frontmatter, body, warnings } = this.parseSource(path, content);
		return this.locked(worldId, async () => {
			if (!(await exists(join(dir, path))))
				throw new LoreNotFoundError(`Entry ${path}`);
			const saved = serializeEntry(frontmatter, body);
			await Bun.write(join(dir, path), saved);
			warnings.push(...(await this.lint(dir, saved)));
			return { warnings };
		});
	}

	/**
	 * Commit whatever the working file of `path` holds. `commitId` is null when nothing changed.
	 * Links and denylisted terms are re-checked here; the warnings never block the commit.
	 */
	async commitEntry(
		worldId: string,
		path: string,
		author: Author,
	): Promise<{ commitId: string | null; warnings: LoreWarning[] }> {
		const dir = this.repoDir(worldId);
		return this.locked(worldId, async () => {
			await this.git(dir, ["add", "--", path]);
			if (!(await this.git(dir, ["status", "--porcelain", "--", path])))
				return { commitId: null, warnings: [] };
			const content = await readFile(join(dir, path), "utf8");
			const warnings = await this.lint(dir, content);
			const commitId = await this.commit(
				dir,
				`lore: edit ${path}\n\nAuthored-by: ${author.name} <${author.email}>`,
				author,
			);
			return { commitId, warnings };
		});
	}

	/**
	 * Boot-time recovery: autosaved working files that were never committed (the server stopped
	 * mid-session, so no lease survives). Each is committed under `author`; returns the paths.
	 */
	async recoverDirty(
		author: Author,
	): Promise<{ worldId: string; path: string }[]> {
		const recovered: { worldId: string; path: string }[] = [];
		const worlds = await readdir(this.root).catch(() => [] as string[]);
		for (const worldId of worlds.filter((w) => WORLD_ID.test(w))) {
			const dir = join(this.root, worldId);
			if (!(await exists(join(dir, ".git")))) continue;
			await this.locked(worldId, async () => {
				const status = await this.git(dir, [
					"status",
					"--porcelain",
					"--untracked-files=no",
					"--",
					"*.md",
				]);
				for (const line of status.split("\n").filter(Boolean)) {
					const path = line.replace(/^\s*\S+\s+/, ""); // `git()` trims the leading status blank
					if (typeof locateEntry(path, this.scope) === "string") continue;
					await this.git(dir, ["add", "--", path]);
					await this.commit(
						dir,
						`lore: recover unsaved edit of ${path}\n\nAutosaved before the server stopped.`,
						author,
					);
					recovered.push({ worldId, path });
				}
			});
		}
		return recovered;
	}

	/** Entries whose content links to `path` (markdown links and `about`). */
	async inboundLinks(worldId: string, path: string): Promise<string[]> {
		const dir = this.repoDir(worldId);
		const out: string[] = [];
		for (const file of await this.trackedEntries(dir).catch(() => {
			throw new LoreNotFoundError("World");
		})) {
			if (file === path) continue;
			const text = await readFile(join(dir, file), "utf8");
			if (extractLinks(text).includes(path)) out.push(file);
		}
		return out.sort();
	}

	private assertMovable(field: string, path: string) {
		const loc = locateEntry(path, this.scope);
		const errors = [];
		if (typeof loc === "string") errors.push({ field, message: loc });
		else if (path === OVERVIEW_PATH)
			errors.push({ field, message: "the World Overview cannot be moved" });
		if (errors.length > 0) throw new LoreValidationError(errors);
	}

	/** Move/rename an Entry and rewrite every inbound link, all in one commit. */
	async renameEntry(
		worldId: string,
		from: string,
		to: string,
		author: Author,
	): Promise<{ commitId: string; rewritten: string[] }> {
		const dir = this.repoDir(worldId);
		this.assertMovable("from", from);
		this.assertMovable("to", to);
		return this.locked(worldId, async () => {
			if (!(await exists(join(dir, from))))
				throw new LoreNotFoundError(`Entry ${from}`);
			if (await exists(join(dir, to)))
				throw new LoreValidationError([
					{ field: "to", message: "Entry already exists" },
				]);
			const moved = parseEntry(await readFile(join(dir, from), "utf8"));
			validateEntry(to, moved.data, moved.body, this.scope); // e.g. a protected Entry cannot enter journal/
			await mkdir(dirname(join(dir, to)), { recursive: true });
			await this.git(dir, ["mv", "--", from, to]);
			const rewritten: string[] = [];
			for (const file of await this.trackedEntries(dir)) {
				const text = await readFile(join(dir, file), "utf8");
				const result = rewriteLinks(text, from, to);
				if (result.count === 0) continue;
				await Bun.write(join(dir, file), result.content);
				await this.git(dir, ["add", "--", file]);
				if (file !== to) rewritten.push(file);
			}
			const commitId = await this.commit(
				dir,
				`lore: move ${from} to ${to}\n\nAuthored-by: ${author.name} <${author.email}>`,
				author,
			);
			return { commitId, rewritten: rewritten.sort() };
		});
	}

	/** Delete an Entry. `broken` lists the Entries that linked to it (their links now dangle). */
	async deleteEntry(
		worldId: string,
		path: string,
		author: Author,
	): Promise<{ commitId: string; broken: string[] }> {
		const dir = this.repoDir(worldId);
		this.assertMovable("path", path);
		const broken = await this.inboundLinks(worldId, path);
		return this.locked(worldId, async () => {
			if (!(await exists(join(dir, path))))
				throw new LoreNotFoundError(`Entry ${path}`);
			await this.git(dir, ["rm", "-q", "-f", "--", path]);
			const commitId = await this.commit(
				dir,
				`lore: delete ${path}\n\nAuthored-by: ${author.name} <${author.email}>`,
				author,
			);
			return { commitId, broken };
		});
	}
}
