import { parse, stringify } from "yaml";

import {
	type FieldError,
	LoreValidationError,
	type LoreWarning,
} from "./errors";
import {
	type EntryLocation,
	isSlug,
	JOURNAL_FOLDER,
	type LoreScope,
	locateEntry,
} from "./kinds";
import { extractLinks } from "./links";

export type Frontmatter = {
	title: string;
	summary: string;
	aliases?: string[];
	tags?: string[];
	protected?: boolean;
	stat_block?: string;
	about?: string;
};

const KEYS = [
	"title",
	"summary",
	"aliases",
	"tags",
	"protected",
	"stat_block",
	"about",
] as const;
export const SUMMARY_SOFT_LIMIT = 160;
export const BODY_SOFT_WORDS = 2000;
export const OVERVIEW_SOFT_WORDS = 1500;

const isStringArray = (v: unknown): v is string[] =>
	Array.isArray(v) && v.every((x) => typeof x === "string");

/** Effective protected flag: the World Overview is protected by default. */
export function isProtected(fm: Frontmatter, loc: EntryLocation): boolean {
	return fm.protected ?? loc.type === "overview";
}

/**
 * Validate a save. Unknown keys, missing required keys, wrong types and kind-rule violations
 * are rejected (field-level); an over-long summary or body only yields warnings.
 */
export function validateEntry(
	path: string,
	input: unknown,
	body: string,
	scope: LoreScope = "world",
): { frontmatter: Frontmatter; warnings: LoreWarning[] } {
	const errors: FieldError[] = [];
	const warnings: LoreWarning[] = [];
	const loc = locateEntry(path, scope);
	if (typeof loc === "string") errors.push({ field: "path", message: loc });

	if (typeof input !== "object" || input === null || Array.isArray(input)) {
		throw new LoreValidationError([
			...errors,
			{ field: "frontmatter", message: "must be a mapping" },
		]);
	}
	const fm = input as Record<string, unknown>;
	for (const key of Object.keys(fm)) {
		if (!(KEYS as readonly string[]).includes(key)) {
			errors.push({ field: key, message: "unknown frontmatter key" });
		}
	}
	if (typeof fm.title !== "string" || fm.title.trim() === "") {
		errors.push({ field: "title", message: "required non-empty string" });
	}
	if (typeof fm.summary !== "string") {
		errors.push({
			field: "summary",
			message: "required (may be an empty string)",
		});
	} else if (fm.summary.length > SUMMARY_SOFT_LIMIT) {
		warnings.push({
			field: "summary",
			message: `longer than ~${SUMMARY_SOFT_LIMIT} characters`,
		});
	}
	for (const key of ["aliases", "tags"] as const) {
		if (fm[key] !== undefined && !isStringArray(fm[key])) {
			errors.push({ field: key, message: "must be a list of strings" });
		}
	}
	if (fm.protected !== undefined && typeof fm.protected !== "boolean") {
		errors.push({ field: "protected", message: "must be true or false" });
	}
	if (
		fm.stat_block !== undefined &&
		(typeof fm.stat_block !== "string" || !isSlug(fm.stat_block))
	) {
		errors.push({
			field: "stat_block",
			message: "must be an SRD id such as 'bandit-captain'",
		});
	}
	if (fm.about !== undefined) {
		const aboutLoc =
			typeof fm.about === "string"
				? locateEntry(fm.about, scope)
				: "must be a string";
		if (typeof loc !== "string" && loc.type !== "journal") {
			errors.push({
				field: "about",
				message: "only allowed on Journal entries",
			});
		} else if (typeof aboutLoc === "string") {
			errors.push({
				field: "about",
				message: `must be the path of a Lore Entry: ${aboutLoc}`,
			});
		} else if (aboutLoc.type === "journal") {
			errors.push({ field: "about", message: "must point outside journal/" });
		}
	}
	if (typeof loc !== "string") {
		if (loc.type === "journal" && fm.protected === true) {
			errors.push({
				field: "protected",
				message: "Journal entries cannot be protected",
			});
		}
		if (loc.type === "overview" && fm.protected === false) {
			errors.push({
				field: "protected",
				message: "the World Overview is always protected",
			});
		}
		if (loc.type === "journal") {
			// ADR 0003: a Journal Entry links only to other Journal Entries, for everyone.
			for (const link of extractLinks(body)) {
				if (!link.startsWith(`${JOURNAL_FOLDER}/`))
					errors.push({
						field: "body",
						message: `a Journal entry may only link to Journal entries, not /${link}`,
					});
			}
		}
		const words = body.trim() === "" ? 0 : body.trim().split(/\s+/).length;
		const limit =
			loc.type === "overview" ? OVERVIEW_SOFT_WORDS : BODY_SOFT_WORDS;
		if (words > limit)
			warnings.push({ field: "body", message: `longer than ~${limit} words` });
	}

	if (errors.length > 0) throw new LoreValidationError(errors);
	return { frontmatter: fm as unknown as Frontmatter, warnings };
}

export function serializeEntry(fm: Frontmatter, body: string): string {
	const ordered: Record<string, unknown> = {};
	for (const key of KEYS) if (fm[key] !== undefined) ordered[key] = fm[key];
	return `---\n${stringify(ordered)}---\n${body.replace(/^\n+/, "")}`;
}

const FENCE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

export function parseEntry(content: string): { data: unknown; body: string } {
	const m = FENCE.exec(content);
	if (!m) return { data: undefined, body: content };
	return { data: parse(m[1] ?? "") ?? {}, body: m[2] ?? "" };
}
