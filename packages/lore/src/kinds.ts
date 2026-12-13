/** Fixed English kind folders of a World (issue #11). Kind = top-level folder. */
export const KINDS = [
	"world",
	"places",
	"npcs",
	"factions",
	"story",
	"items",
] as const;
export type Kind = (typeof KINDS)[number];

export const OVERVIEW_PATH = "overview.md";
export const JOURNAL_FOLDER = "journal";

/** Folders that only exist in Campaign Lore. A World never gets them. */
export const CAMPAIGN_ONLY_FOLDERS = ["campaign", "characters"] as const;

export type EntryLocation =
	| { type: "overview" }
	| { type: "kind"; kind: Kind }
	| { type: "journal"; kind: Kind }
	| { type: "campaign" }
	| { type: "characters" };

/** A World's Lore, or a Campaign's: only Campaign Lore holds `campaign/` and `characters/`. */
export type LoreScope = "world" | "campaign";

const SEGMENT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const isSlug = (s: string) => SEGMENT.test(s);

/**
 * Path is identity: classify a World Entry path or explain why it is invalid.
 * Valid: overview.md, <kind>/**.md, journal/<kind>/**.md (slug segments, French ASCII kebab-case).
 */
export function locateEntry(
	path: string,
	scope: LoreScope = "world",
): EntryLocation | string {
	if (!path.endsWith(".md")) return "must end with .md";
	const segments = path.slice(0, -3).split("/");
	if (!segments.every(isSlug))
		return "segments must be ASCII kebab-case slugs (no '..', no leading '/')";
	if (path === OVERVIEW_PATH) return { type: "overview" };
	const [top, second] = segments as [string, string | undefined];
	if ((CAMPAIGN_ONLY_FOLDERS as readonly string[]).includes(top)) {
		if (scope === "campaign" && segments.length >= 2)
			return { type: top as "campaign" | "characters" };
		return `'${top}/' exists only in Campaign Lore, never in a World`;
	}
	if (top === JOURNAL_FOLDER) {
		if (
			segments.length < 3 ||
			!(KINDS as readonly string[]).includes(second ?? "")
		) {
			return `journal entries live under journal/<kind>/ with kind one of ${KINDS.join(", ")}`;
		}
		return { type: "journal", kind: second as Kind };
	}
	if (segments.length < 2)
		return `must live in a kind folder (${KINDS.join(", ")})`;
	if (!(KINDS as readonly string[]).includes(top)) {
		return `unknown top-level folder '${top}' (expected one of ${KINDS.join(", ")})`;
	}
	return { type: "kind", kind: top as Kind };
}
