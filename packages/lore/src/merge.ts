import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Lines of a text. A trailing newline yields a last empty line, so `join("\n")` restores the text. */
export const toLines = (text: string): string[] => text.split("\n");
export const fromLines = (lines: string[]): string => lines.join("\n");

/** A region both sides changed (or changed next to each other), as git sees it. */
export type Conflict = {
	base: string[];
	/** The side being merged into (the Campaign for Inheritance, the World for Promotion). */
	ours: string[];
	/** The incoming side. */
	theirs: string[];
	/** Index of the conflict's first line in the `ours`-wins result. */
	at: number;
};

export type Segment = string[] | Conflict;
export const isConflict = (s: Segment): s is Conflict => !Array.isArray(s);

/** Lines of the result, `ours` winning every conflict. */
export function oursWins(segments: Segment[]): string[] {
	return pick(segments, (c) => c.ours);
}

/** Lines of the result, each conflict replaced by what `choose` returns for it. */
export function pick(
	segments: Segment[],
	choose: (conflict: Conflict, index: number) => string[],
): string[] {
	let n = 0;
	return segments.flatMap((s) => (isConflict(s) ? choose(s, n++) : s));
}

/**
 * Three-way merge with git's own rules (`git merge-file`): changes to the same or neighbouring
 * lines conflict. Conflicts are returned, never written as markers.
 */
export async function merge3(
	ours: string[],
	base: string[],
	theirs: string[],
): Promise<Segment[]> {
	const dir = await mkdtemp(join(tmpdir(), "lore-merge-"));
	try {
		const files = { ours, base, theirs };
		for (const [name, lines] of Object.entries(files))
			await Bun.write(join(dir, name), fromLines(lines));
		const proc = Bun.spawn(
			[
				"git",
				"merge-file",
				"-p",
				"--diff3",
				"-L",
				"ours",
				"-L",
				"base",
				"-L",
				"theirs",
				"ours",
				"base",
				"theirs",
			],
			{
				cwd: dir,
				stdout: "pipe",
				stderr: "pipe",
				env: {
					PATH: process.env.PATH ?? "",
					HOME: dir,
					GIT_CONFIG_GLOBAL: "/dev/null",
					GIT_CONFIG_SYSTEM: "/dev/null",
				},
			},
		);
		const [out, err, code] = await Promise.all([
			new Response(proc.stdout).text(),
			new Response(proc.stderr).text(),
			proc.exited,
		]);
		if (code >= 127) throw new Error(`git merge-file failed: ${err.trim()}`);
		return parseDiff3(toLines(out));
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

function parseDiff3(lines: string[]): Segment[] {
	const segments: Segment[] = [];
	let plain: string[] = [];
	let at = 0;
	let conflict: (Conflict & { part: "ours" | "base" | "theirs" }) | undefined;
	for (const line of lines) {
		if (!conflict) {
			if (line.startsWith("<<<<<<< ")) {
				if (plain.length) segments.push(plain);
				at += plain.length;
				plain = [];
				conflict = { ours: [], base: [], theirs: [], at, part: "ours" };
			} else plain.push(line);
		} else if (line.startsWith("||||||| ")) conflict.part = "base";
		else if (line === "=======") conflict.part = "theirs";
		else if (line.startsWith(">>>>>>> ")) {
			const { part: _, ...done } = conflict;
			segments.push(done);
			at += done.ours.length;
			conflict = undefined;
		} else conflict[conflict.part].push(line);
	}
	if (plain.length) segments.push(plain);
	return segments;
}
