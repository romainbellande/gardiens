import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { LoreNotFoundError, LoreValidationError } from "./errors";
import { locateEntry } from "./kinds";
import {
	type Conflict,
	fromLines,
	isConflict,
	merge3,
	oursWins,
	pick,
	toLines,
} from "./merge";
import { type Author, INHERITED_REF, type LoreStore } from "./store";

/** A Campaign change that conflicted with the World's during Inheritance; the Campaign's text won. */
export type InheritanceConflict = {
	path: string;
	before: string[];
	world: string[];
	campaign: string[];
	/** Line of the conflict in the Campaign Entry when it was flagged. */
	at: number;
};

export type InheritResult = {
	/** Commit made in the Campaign's repository; null when nothing changed. */
	commitId: string | null;
	/** Entries the World changed that now carry those changes. */
	merged: string[];
	conflicts: InheritanceConflict[];
};

export type ConflictReason =
	/** The World changed the same or neighbouring lines (or the Entry). */
	| "world-changed"
	/** The Campaign kept its own text against the World at these lines. */
	| "kept-text"
	/** A new Campaign Entry whose path the World already uses. */
	| "entry-exists";

/** A run of changed lines in one Entry, or a whole new Entry, compared with the World now. */
export type PromotionChunk = {
	/** Identifies this exact change: it changes when the text changes. */
	id: string;
	path: string;
	kind: "change" | "new";
	/** The lines as they were at the Campaign's last Inheritance. */
	before: string[];
	/** The Campaign's lines now. */
	after: string[];
	conflict: { reason: ConflictReason; world: string[] } | null;
};

/** Text a Campaign kept against the World (an open or kept Inheritance conflict). */
export type KeptText = { path: string; world: string[]; campaign: string[] };

export type Choice =
	{ type: "campaign" } | { type: "world" } | { type: "custom"; text: string };

type Located = PromotionChunk & {
	baseFile: string[];
	baseAt: number;
	baseCount: number;
	campaignAt: number;
};

const inheritable = (path: string) => typeof locateEntry(path) !== "string";
const promotable = (path: string) => {
	const loc = locateEntry(path);
	return typeof loc !== "string" && loc.type !== "journal";
};

const sameLines = (a: string[], b: string[]) =>
	a.length === b.length && a.every((l, i) => l === b[i]);

/** Index of `block` in `lines`: at `hint` if it sits there, else its only occurrence, else -1. */
function findBlock(lines: string[], block: string[], hint: number): number {
	const at = (i: number) => sameLines(lines.slice(i, i + block.length), block);
	if (hint <= lines.length && at(hint)) return hint;
	if (block.length === 0) return -1;
	const hits = lines.flatMap((_, i) => (at(i) ? [i] : []));
	return hits.length === 1 ? (hits[0] as number) : -1;
}

const contains = (lines: string[], block: string[]) =>
	block.length > 0 && findBlock(lines, block, -1) >= 0;

const chunkId = (path: string, before: string[], after: string[]) =>
	new Bun.CryptoHasher("sha256")
		.update([path, fromLines(before), fromLines(after)].join("\0"))
		.digest("hex")
		.slice(0, 16);

const stale = (path: string) =>
	new LoreValidationError([
		{ field: "path", message: `${path} changed since: reload and retry` },
	]);

/**
 * Inheritance (World -> Campaign, automatic) and Promotion (Campaign -> World, by hand) over a
 * Campaign's git clone of its World. A Campaign repository remembers the World commit it last
 * inherited (`INHERITED_REF`): Promotion compares the Campaign with that base, never with the World.
 */
export class LoreSync {
	constructor(private readonly store: LoreStore) {}

	private show(dir: string, rev: string, path: string) {
		return this.store
			.gitRaw(dir, ["show", `${rev}:${path}`])
			.catch(() => undefined);
	}

	private async baseOf(dir: string): Promise<string> {
		const ref = await this.store
			.git(dir, ["rev-parse", "--verify", "-q", INHERITED_REF])
			.catch(() => "");
		return ref || this.store.git(dir, ["merge-base", "HEAD", "origin/main"]);
	}

	/** Bring the World's commits into the Campaign repository; returns the World's head. */
	private async fetchWorld(dir: string): Promise<string> {
		await this.store.git(dir, ["fetch", "-q", "origin"]);
		return this.store.git(dir, ["rev-parse", "origin/main"]);
	}

	private async changes(dir: string, from: string, to: string) {
		const out = await this.store.git(dir, [
			"diff",
			"--name-status",
			"--no-renames",
			from,
			to,
		]);
		return out
			.split("\n")
			.filter(Boolean)
			.map((line) => line.split("\t") as [string, string])
			.filter(([, path]) => path.endsWith(".md"));
	}

	/** Entries the World changed since the Campaign last inherited: the ones Inheritance would touch. */
	async pendingPaths(campaignId: string): Promise<string[]> {
		const dir = this.store.repoDir(campaignId);
		return this.store.locked(campaignId, async () => {
			const head = await this.fetchWorld(dir);
			const base = await this.baseOf(dir);
			return (await this.changes(dir, base, head))
				.map(([, path]) => path)
				.filter(inheritable);
		});
	}

	/**
	 * Bring the World's changes made since the last Inheritance into the Campaign, one commit.
	 * A World change that touches the same or neighbouring lines as a Campaign change never
	 * overwrites it: the Campaign's text stays and the conflict is returned for flagging.
	 * `record` stores the conflicts before the inherited ref moves: if it throws, the ref stays put
	 * and the next Inheritance reports the same conflicts again, so none is lost.
	 */
	async inherit(
		campaignId: string,
		author: Author,
		record?: (conflicts: InheritanceConflict[]) => Promise<void>,
	): Promise<InheritResult> {
		const dir = this.store.repoDir(campaignId);
		return this.store.locked(campaignId, async () => {
			const head = await this.fetchWorld(dir);
			const base = await this.baseOf(dir);
			const merged: string[] = [];
			const conflicts: InheritanceConflict[] = [];
			const touched: string[] = [];
			for (const [status, path] of await this.changes(dir, base, head)) {
				if (!inheritable(path)) continue;
				const baseText =
					status === "A" ? undefined : await this.show(dir, base, path);
				const worldText =
					status === "D" ? undefined : await this.show(dir, head, path);
				const file = join(dir, path);
				const campaignText = await readFile(file, "utf8").catch(
					() => undefined,
				);
				if (campaignText === worldText) continue;
				if (worldText === undefined) {
					// The World deleted it: follow unless the Campaign changed it.
					if (campaignText !== baseText) continue;
					await this.store.git(dir, ["rm", "-q", "-f", "--", path]);
				} else if (campaignText === undefined) {
					if (status !== "A") continue; // the Campaign deleted it: its choice stands
					await mkdir(dirname(file), { recursive: true });
					await Bun.write(file, worldText);
				} else if (campaignText === baseText) {
					await Bun.write(file, worldText);
				} else {
					const segments = await merge3(
						toLines(campaignText),
						toLines(baseText ?? ""),
						toLines(worldText),
					);
					for (const s of segments.filter(isConflict))
						conflicts.push({
							path,
							before: s.base,
							world: s.theirs,
							campaign: s.ours,
							at: s.at,
						});
					await Bun.write(file, fromLines(oursWins(segments)));
				}
				touched.push(path);
				merged.push(path);
			}
			let commitId: string | null = null;
			if (touched.length > 0) {
				await this.store.git(dir, ["add", "-A", "--", ...touched]);
				if (
					await this.store.git(dir, ["status", "--porcelain", "--", ...touched])
				)
					commitId = await this.store.commit(
						dir,
						`lore: inherit World changes\n\nAuthored-by: ${author.name} <${author.email}>`,
						author,
					);
			}
			if (record && conflicts.length > 0) await record(conflicts);
			await this.store.git(dir, ["update-ref", INHERITED_REF, head]);
			return { commitId, merged: merged.sort(), conflicts };
		});
	}

	/**
	 * Replace the Campaign's text of a flagged conflict with the World's, one commit.
	 * Fails (so the Author edits by hand) when that text is no longer found in the Entry.
	 */
	async takeWorldText(
		campaignId: string,
		conflict: InheritanceConflict,
		author: Author,
	): Promise<string> {
		const dir = this.store.repoDir(campaignId);
		const { path } = conflict;
		return this.store.locked(campaignId, async () => {
			const text = await readFile(join(dir, path), "utf8").catch(() => {
				throw new LoreNotFoundError(`Entry ${path}`);
			});
			const lines = toLines(text);
			const at = findBlock(lines, conflict.campaign, conflict.at);
			if (at < 0) throw stale(path);
			lines.splice(at, conflict.campaign.length, ...conflict.world);
			return this.commitText(
				dir,
				path,
				fromLines(lines),
				`lore: take the World's text in ${path}`,
				author,
			);
		});
	}

	private async commitText(
		dir: string,
		path: string,
		content: string,
		message: string,
		author: Author,
	): Promise<string> {
		this.store.parseSource(path, content);
		await mkdir(dirname(join(dir, path)), { recursive: true });
		await Bun.write(join(dir, path), content);
		await this.store.git(dir, ["add", "--", path]);
		return this.store.commit(
			dir,
			`${message}\n\nAuthored-by: ${author.name} <${author.email}>`,
			author,
		);
	}

	/** The Campaign's chunks since its last Inheritance, compared with the World now. */
	async promotionChunks(
		campaignId: string,
		kept: KeptText[] = [],
	): Promise<PromotionChunk[]> {
		const located = await this.locate(campaignId, kept);
		return located.map(
			({ baseFile: _a, baseAt: _b, baseCount: _c, campaignAt: _d, ...chunk }) =>
				chunk,
		);
	}

	private async locate(
		campaignId: string,
		kept: KeptText[],
	): Promise<Located[]> {
		const dir = this.store.repoDir(campaignId);
		return this.store.locked(campaignId, async () => {
			const head = await this.fetchWorld(dir);
			const base = await this.baseOf(dir);
			const out: Located[] = [];
			const seen = new Map<string, number>();
			// Identical changes in one Entry get distinct ids: the id carries the occurrence number.
			const uniqueId = (path: string, before: string[], after: string[]) => {
				const id = chunkId(path, before, after);
				const n = seen.get(id) ?? 0;
				seen.set(id, n + 1);
				return n === 0 ? id : chunkId(path, before, [...after, `#${n}`]);
			};
			for (const [status, path] of await this.changes(dir, base, "HEAD")) {
				if (status === "D" || !promotable(path)) continue;
				const campaignText = (await this.show(dir, "HEAD", path)) as string;
				const worldText = await this.show(dir, head, path);
				if (status === "A") {
					if (worldText === campaignText) continue;
					const after = toLines(campaignText);
					out.push({
						id: uniqueId(path, [], after),
						path,
						kind: "new",
						before: [],
						after,
						conflict:
							worldText === undefined
								? null
								: { reason: "entry-exists", world: toLines(worldText) },
						baseFile: [],
						baseAt: 0,
						baseCount: 0,
						campaignAt: 0,
					});
					continue;
				}
				if (worldText === undefined) continue; // the World deleted it: nothing to promote into
				const baseFile = toLines((await this.show(dir, base, path)) as string);
				const worldLines = toLines(worldText);
				const diff = await this.store.gitRaw(dir, [
					"diff",
					"-U0",
					"--no-renames",
					base,
					"HEAD",
					"--",
					path,
				]);
				for (const m of diff.matchAll(
					/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm,
				)) {
					const [oldStart, oldCount, newStart, newCount] = [
						Number(m[1]),
						Number(m[2] ?? 1),
						Number(m[3]),
						Number(m[4] ?? 1),
					];
					const baseAt = oldCount === 0 ? oldStart : oldStart - 1;
					const campaignAt = newCount === 0 ? newStart : newStart - 1;
					const before = baseFile.slice(baseAt, baseAt + oldCount);
					const after = toLines(campaignText).slice(
						campaignAt,
						campaignAt + newCount,
					);
					const chunk: Located = {
						id: uniqueId(path, before, after),
						path,
						kind: "change",
						before,
						after,
						conflict: null,
						baseFile,
						baseAt,
						baseCount: oldCount,
						campaignAt,
					};
					const segments = await merge3(
						worldLines,
						baseFile,
						this.apply(chunk, after),
					);
					const conflicts = segments.filter(isConflict);
					if (conflicts.length > 0) {
						chunk.conflict = {
							reason: "world-changed",
							world: conflicts.flatMap((c) => c.ours),
						};
					} else if (sameLines(oursWins(segments), worldLines)) {
						continue; // the World already has it
					} else if (
						kept.some(
							(k) =>
								k.path === path &&
								(k.campaign.length > 0
									? contains(after, k.campaign)
									: contains(before, k.world)),
						)
					) {
						chunk.conflict = { reason: "kept-text", world: before };
					}
					out.push(chunk);
				}
			}
			return out;
		});
	}

	/** The base file with the chunk's lines replaced by `lines`. */
	private apply(chunk: Located, lines: string[]): string[] {
		const file = [...chunk.baseFile];
		file.splice(chunk.baseAt, chunk.baseCount, ...lines);
		return file;
	}

	/** Entries a chunk touches, in the World and in the Campaign (for edit-lock checks). */
	async chunkPath(campaignId: string, id: string, kept: KeptText[] = []) {
		const found = (await this.locate(campaignId, kept)).find(
			(c) => c.id === id,
		);
		if (!found) throw new LoreNotFoundError("Chunk");
		return found.path;
	}

	/**
	 * Promote one chunk into the World, one commit there. A clean chunk needs no `choice`; a
	 * conflict never applies without one. The text the Author settled on is written back into the
	 * source Campaign (when it differs), so the Campaign is not flagged against its own approval.
	 */
	async promote(
		campaignId: string,
		worldId: string,
		id: string,
		choice: Choice | undefined,
		kept: KeptText[],
		author: Author,
	): Promise<{
		path: string;
		worldCommit: string | null;
		campaignCommit: string | null;
	}> {
		const chunk = (await this.locate(campaignId, kept)).find(
			(c) => c.id === id,
		);
		if (!chunk) throw new LoreNotFoundError("Chunk");
		if (chunk.conflict && !choice)
			throw new LoreValidationError([
				{ field: "choice", message: "a conflict needs an explicit choice" },
			]);
		const { path } = chunk;
		const wdir = this.store.repoDir(worldId);
		const cdir = this.store.repoDir(campaignId);

		// Fail before the World changes when the write-back could not land afterwards.
		const staleBeforeCommit = () =>
			this.store.locked(campaignId, async () => {
				const text = await readFile(join(cdir, path), "utf8").catch(() => {
					throw stale(path);
				});
				const at = chunk.campaignAt;
				if (
					!sameLines(
						toLines(text).slice(at, at + chunk.after.length),
						chunk.after,
					)
				)
					throw stale(path);
			});
		await staleBeforeCommit();

		const settled = await this.store.locked(worldId, async () => {
			const worldText = await readFile(join(wdir, path), "utf8").catch(
				() => undefined,
			);
			const result = await this.settle(
				chunk,
				worldText,
				choice ?? { type: "campaign" },
			);
			let worldCommit: string | null = null;
			if (result.content !== undefined && result.content !== worldText)
				worldCommit = await this.commitText(
					wdir,
					path,
					result.content,
					`lore: promote ${path} from a Campaign`,
					author,
				);
			return { worldCommit, writeBack: result.writeBack };
		});

		let campaignCommit: string | null = null;
		const { writeBack } = settled;
		if (writeBack)
			campaignCommit = await this.store.locked(campaignId, async () => {
				const text = await readFile(join(cdir, path), "utf8").catch(() => {
					throw stale(path);
				});
				const lines = toLines(text);
				const at = chunk.campaignAt;
				if (!sameLines(lines.slice(at, at + chunk.after.length), chunk.after))
					throw stale(path);
				lines.splice(at, chunk.after.length, ...writeBack);
				return this.commitText(
					cdir,
					path,
					fromLines(lines),
					`lore: write back the promoted text of ${path}`,
					author,
				);
			});
		return { path, worldCommit: settled.worldCommit, campaignCommit };
	}

	/** What the World file becomes and what replaces the chunk in the Campaign (undefined: nothing). */
	private async settle(
		chunk: Located,
		worldText: string | undefined,
		choice: Choice,
	): Promise<{ content: string | undefined; writeBack: string[] | undefined }> {
		const custom = choice.type === "custom" ? toLines(choice.text) : undefined;
		const worldWins = {
			content: undefined,
			writeBack: chunk.conflict ? chunk.conflict.world : undefined,
		};
		if (choice.type === "world" && !chunk.conflict)
			throw new LoreValidationError([
				{ field: "choice", message: "a clean chunk has no World text to take" },
			]);
		if (chunk.kind === "new") {
			if (choice.type === "world") {
				if (worldText === undefined)
					throw new LoreValidationError([
						{ field: "choice", message: "the World has no such Entry" },
					]);
				return worldWins;
			}
			return custom
				? {
						content: choice.type === "custom" ? choice.text : "",
						writeBack: custom,
					}
				: { content: fromLines(chunk.after), writeBack: undefined };
		}
		if (worldText === undefined)
			throw new LoreNotFoundError(`Entry ${chunk.path}`);
		if (choice.type === "world") return worldWins;
		const segments = await merge3(
			toLines(worldText),
			chunk.baseFile,
			this.apply(chunk, custom ?? chunk.after),
		);
		const resolve = (c: Conflict, i: number) =>
			custom ? (i === 0 ? custom : c.ours) : c.theirs;
		return {
			content: fromLines(pick(segments, resolve)),
			writeBack: custom,
		};
	}
}
