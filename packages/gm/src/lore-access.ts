import {
	type Author,
	type Entry,
	type EntrySummary,
	LoreNotFoundError,
	type LoreStore,
	type WriteResult,
} from "@gardiens/lore";

export const GM_AUTHOR: Author = {
	name: "Game Master",
	email: "game-master@gardiens.local",
};

export type EntryInput = { frontmatter: unknown; body: string };

/** What the Round loop needs from one Campaign's Lore: a port, so tests need no git. */
export interface CampaignLore {
	head(): Promise<string>;
	/** Reset to a Round-start commit, dropping the commits and files written since. */
	reset(commit: string): Promise<void>;
	list(): Promise<EntrySummary[]>;
	/** Throws LoreNotFoundError. */
	read(path: string): Promise<Entry>;
	create(path: string, input: EntryInput): Promise<WriteResult>;
	write(path: string, input: EntryInput): Promise<WriteResult>;
	/** Entries changed since `commit` (by Authors or through Inheritance). */
	changedSince(commit: string): Promise<string[]>;
	/** Fold everything written since `from` into one GM commit. Returns the new head. */
	squash(from: string, message: string): Promise<string>;
}

/** Campaign Lore backed by a campaign-scoped LoreStore; every write is attributed to the Game Master. */
export function storeLore(
	store: LoreStore,
	campaignId: string,
	author: Author = GM_AUTHOR,
): CampaignLore {
	return {
		head: () => store.head(campaignId),
		reset: (commit) => store.resetTo(campaignId, commit),
		list: () => store.listEntries(campaignId),
		read: (path) => store.readEntry(campaignId, path),
		create: (path, input) => store.createEntry(campaignId, path, input, author),
		write: (path, input) => store.writeEntry(campaignId, path, input, author),
		changedSince: (commit) => store.changedSince(campaignId, commit),
		squash: (from, message) =>
			store.squashSince(campaignId, from, message, author),
	};
}

export const entryExists = (lore: CampaignLore, path: string) =>
	lore.read(path).then(
		() => true,
		(e) => {
			if (e instanceof LoreNotFoundError) return false;
			throw e;
		},
	);
