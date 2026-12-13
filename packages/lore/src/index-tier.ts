import type { EntrySummary } from "./store";

/** Server setting (operator-raised only, never a Campaign setting): the unprotected index token budget. */
export const LORE_INDEX_TOKEN_BUDGET = 20_000;

/** Where the Campaign Summary lives. It is always given in full, so it is not part of the index. */
export const CAMPAIGN_SUMMARY_PATH = "campaign/so-far.md";
const OVERVIEW_PATH = "overview.md";

/** Rough token count (about 4 characters a token): enough to pick a tier, never billed. */
export const estimateTokens = (text: string): number =>
	Math.ceil(text.length / 4);

/** One line of the Lore index: path, title, one-line summary, whether it is read-only to the GM. */
export function indexLine(e: EntrySummary): string {
	return `- ${e.path} | ${e.title} | ${e.summary || "(sans résumé)"}${e.protected ? " | PROTÉGÉ" : ""}`;
}

export type LoreIndex = {
	/** "full": one line per Entry. "folder": subfolders and Entry counts, Protected Entries still in full. */
	tier: "full" | "folder";
	text: string;
	/** Estimated tokens of the unprotected one-line-per-Entry index: what the budget is compared with. */
	unprotectedTokens: number;
};

/** Folder name as list_lore(folder) takes it: no trailing slash; Entries at the root are "(racine)". */
const dirOf = (path: string) =>
	path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "(racine)";

/**
 * The GM's Lore index. Below the budget: every Entry on one line. Above it: Protected Entries in
 * full (always, whatever the budget) and, for the rest, subfolder names with Entry counts plus a
 * one-line truncation notice. Protected Entries never count towards the budget.
 */
export function buildLoreIndex(
	entries: EntrySummary[],
	budget: number = LORE_INDEX_TOKEN_BUDGET,
): LoreIndex {
	const listed = entries.filter(
		(e) => e.path !== OVERVIEW_PATH && e.path !== CAMPAIGN_SUMMARY_PATH,
	);
	const protectedLines = listed.filter((e) => e.protected).map(indexLine);
	const open = listed.filter((e) => !e.protected);
	const unprotectedTokens = estimateTokens(open.map(indexLine).join("\n"));
	if (unprotectedTokens <= budget)
		return {
			tier: "full",
			text: listed.length
				? listed.map(indexLine).join("\n")
				: "(aucune entrée)",
			unprotectedTokens,
		};
	const counts = new Map<string, number>();
	for (const e of open)
		counts.set(dirOf(e.path), (counts.get(dirOf(e.path)) ?? 0) + 1);
	const folders = [...counts]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([dir, n]) => `- ${dir} | ${n} entrée${n > 1 ? "s" : ""}`);
	return {
		tier: "folder",
		text: [
			`Index tronqué : ${open.length} entrées non protégées (~${unprotectedTokens} tokens) dépassent le budget de ${budget} tokens. Appelle list_lore(dossier) pour lister un dossier.`,
			...folders,
			...(protectedLines.length
				? ["Entrées protégées (toujours en entier) :", ...protectedLines]
				: []),
		].join("\n"),
		unprotectedTokens,
	};
}
