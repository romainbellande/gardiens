import { EventEmitter } from "node:events";

import {
	LoreLockedError,
	LoreLockLostError,
	LoreValidationError,
	type LoreWarning,
} from "./errors";
import type {
	Author,
	Entry,
	LoreStore,
	PartialRevert,
	WriteResult,
} from "./store";
import {
	type Choice,
	type InheritanceConflict,
	type InheritResult,
	type KeptText,
	LoreSync,
} from "./sync";

/** Idle minutes after which an edit lock lapses and its session is committed. */
export const LEASE_MS = 5 * 60_000;

/** An Author acting from one browser tab (`sessionId`): a lock belongs to a user *and* a tab. */
export type Holder = Author & { id: string; sessionId?: string };

const sameHolder = (a: Holder, b: Holder) =>
	a.id === b.id && a.sessionId === b.sessionId;

/** Who to show in "X is editing": the same user from another tab reads "Name (another tab)". */
const lockedBy = (lease: Holder, caller: Holder) =>
	new LoreLockedError(
		lease.id === caller.id ? `${lease.name} (another tab)` : lease.name,
	);

export type LoreEvent =
	| {
			type: "committed";
			worldId: string;
			paths: string[];
			commitId: string;
			by: string;
	  }
	| { type: "lock"; worldId: string; path: string; holder: string | null }
	/** The Game Master took over (`holder` set) or handed back (null): `sessions` are the frozen Author sessions. */
	| {
			type: "gm";
			worldId: string;
			holder: string | null;
			sessions: { path: string; holderId: string }[];
	  };

export type LockInfo = {
	path: string;
	holder: string;
	holderId: string;
	expiresAt: number;
};

type Lease = { holder: Holder; expiresAt: number };

/** The id an agent acting for an Author holds locks under, so tabs of that Author read "X is editing". */
const agentId = (author: Author & { id: string }) => `agent:${author.id}`;

/**
 * An agent (the Scribe) working for one Author as a single unit: its writes are staged, take
 * over the Author's edit locks, and land as exactly one commit (or none, on `abort`).
 */
export interface LoreTurn {
	list(): ReturnType<LoreStore["listEntries"]>;
	read(path: string): Promise<Entry>;
	/** Stage a write (no commit) under the lock; returns the soft warnings. */
	write(
		path: string,
		input: { frontmatter: unknown; body: string },
		create: boolean,
	): Promise<{ warnings: LoreWarning[] }>;
	/** Paths staged so far. */
	readonly touched: ReadonlySet<string>;
	/** One commit of everything staged, then release the locks. `commitId` is null when nothing changed. */
	commit(message: string): Promise<{ commitId: string | null }>;
	/** Drop everything staged and release the locks. */
	abort(): Promise<void>;
}

/**
 * Edit locks and editing sessions over a LoreStore.
 * One Holder edits an Entry at a time; the lock is a lease renewed by every save or heartbeat.
 * A session (lock taken -> released or lapsed) is exactly one commit, however many autosaves it had.
 */
export class LoreSessions {
	private readonly leases = new Map<string, Lease>();
	private readonly emitter = new EventEmitter();
	/** Repositories the Game Master holds: who holds them, and the Author sessions it froze. */
	private readonly takeovers = new Map<
		string,
		{ by: string; sessions: { path: string; holderId: string }[] }
	>();

	/** Inheritance and Promotion between a World and its Campaigns' repositories. */
	readonly sync: LoreSync;

	constructor(
		readonly store: LoreStore,
		private readonly options: { now?: () => number; leaseMs?: number } = {},
	) {
		this.emitter.setMaxListeners(0);
		this.sync = new LoreSync(store);
	}

	private now = () => (this.options.now ?? Date.now)();
	private leaseMs = () => this.options.leaseMs ?? LEASE_MS;
	private static key = (worldId: string, path: string) => `${worldId}\0${path}`;
	private static split = (key: string) => key.split("\0") as [string, string];

	/** Subscribe to every Lore event; returns the unsubscribe function. */
	subscribe(listener: (event: LoreEvent) => void): () => void {
		this.emitter.on("event", listener);
		return () => this.emitter.off("event", listener);
	}

	private emit(event: LoreEvent) {
		this.emitter.emit("event", event);
	}

	/** Commit the session of `lease` (if it changed anything). */
	private async commitLease(worldId: string, path: string, lease: Lease) {
		const { commitId, warnings } = await this.store.commitEntry(
			worldId,
			path,
			lease.holder,
		);
		if (commitId)
			this.emit({
				type: "committed",
				worldId,
				paths: [path],
				commitId,
				by: lease.holder.id,
			});
		return warnings;
	}

	private async release(key: string, lease: Lease): Promise<LoreWarning[]> {
		const [worldId, path] = LoreSessions.split(key);
		const warnings = await this.commitLease(worldId, path, lease);
		this.leases.delete(key);
		this.emit({ type: "lock", worldId, path, holder: null });
		return warnings;
	}

	/** Lapsed lease: commit the autosaved work and free the lock. */
	private async lapseIfExpired(key: string) {
		const lease = this.leases.get(key);
		if (lease && lease.expiresAt <= this.now()) await this.release(key, lease);
	}

	/** Lapse every expired lease. Run periodically (see `startSweeper`). */
	async sweep(): Promise<void> {
		for (const key of [...this.leases.keys()]) {
			await this.lapseIfExpired(key).catch(() => {}); // retried on the next sweep
		}
	}

	startSweeper(intervalMs = 15_000): () => void {
		const timer = setInterval(() => void this.sweep(), intervalMs);
		timer.unref?.();
		return () => clearInterval(timer);
	}

	private assertNotTaken(worldId: string) {
		const taken = this.takeovers.get(worldId);
		if (taken) throw new LoreLockedError(taken.by);
	}

	/**
	 * Round close (#21): the Game Master takes every lock of `worldId`. Each open Author session
	 * is saved and committed and its editor goes read-only ("`by` is editing") until `resume`.
	 */
	async takeOver(worldId: string, by: string): Promise<void> {
		if (this.takeovers.has(worldId)) return;
		const frozen: { path: string; holderId: string }[] = [];
		const taken = { by, sessions: frozen };
		// Refuse new sessions first so none opens while the open ones are being committed.
		this.takeovers.set(worldId, taken);
		for (const [key, lease] of [...this.leases]) {
			const [w, path] = LoreSessions.split(key);
			if (w !== worldId) continue;
			await this.release(key, lease);
			frozen.push({ path, holderId: lease.holder.id });
		}
		this.emit({ type: "gm", worldId, holder: by, sessions: [...frozen] });
	}

	/** Hand the repository back. Returns the Author sessions that were frozen so they can carry on. */
	resume(worldId: string): { path: string; holderId: string }[] {
		const taken = this.takeovers.get(worldId);
		if (!taken) return [];
		this.takeovers.delete(worldId);
		this.emit({
			type: "gm",
			worldId,
			holder: null,
			sessions: [...taken.sessions],
		});
		return taken.sessions;
	}

	/**
	 * Start an agent turn for `author` (see LoreTurn). Staging an Entry takes over the lock the
	 * Author holds on it (their open session is committed first, so the turn commit holds only the
	 * agent's work); an Entry locked by another Author is refused. The turn's one commit is
	 * attributed to `agent` on the Author's behalf.
	 */
	beginTurn(
		worldId: string,
		author: Author & { id: string },
		agent: Author,
	): LoreTurn {
		const holder: Holder = {
			id: agentId(author),
			name: agent.name,
			email: agent.email,
		};
		const touched = new Set<string>();
		const keys = new Set<string>();
		const renew = () => {
			for (const key of keys) {
				const lease = this.leases.get(key);
				if (lease) lease.expiresAt = this.now() + this.leaseMs();
			}
		};
		const free = (path: string) => {
			const key = LoreSessions.key(worldId, path);
			this.leases.delete(key);
			keys.delete(key);
			this.emit({ type: "lock", worldId, path, holder: null });
		};
		const finish = () => {
			for (const key of [...keys]) free(LoreSessions.split(key)[1]);
		};
		return {
			list: () => this.store.listEntries(worldId),
			read: (path) => this.store.readEntry(worldId, path),
			touched,
			write: async (path, input, create) => {
				this.assertNotTaken(worldId);
				const key = LoreSessions.key(worldId, path);
				await this.lapseIfExpired(key);
				const existing = this.leases.get(key);
				const ours = existing && sameHolder(existing.holder, holder);
				if (existing && !ours) {
					if (existing.holder.id !== author.id)
						throw lockedBy(existing.holder, holder);
					await this.release(key, existing); // the Author's own session: commit it, hand over
				}
				if (!ours) {
					this.leases.set(key, {
						holder,
						expiresAt: this.now() + this.leaseMs(),
					});
					keys.add(key);
					this.emit({ type: "lock", worldId, path, holder: holder.name });
				}
				try {
					const result = await this.store.stageEntry(
						worldId,
						path,
						input,
						create,
					);
					touched.add(path);
					renew();
					return { warnings: result.warnings };
				} catch (error) {
					if (!touched.has(path)) free(path);
					throw error;
				}
			},
			commit: async (message) => {
				try {
					const paths = [...touched];
					const commitId = await this.store.commitPaths(
						worldId,
						paths,
						`${message}\n\nRequested-by: ${author.name} <${author.email}>`,
						agent,
					);
					if (commitId) this.announce(worldId, paths, commitId, holder);
					return { commitId };
				} finally {
					finish();
				}
			},
			abort: async () => {
				try {
					await this.store.discardPaths(worldId, [...touched]);
				} finally {
					finish();
				}
			},
		};
	}

	/**
	 * Undo one earlier commit with a new commit; later commits stay. Refused while another Author
	 * edits one of its Entries or when later changes overlap it.
	 */
	async undoCommit(
		worldId: string,
		commit: string,
		message: string,
		holder: Holder,
	): Promise<{ commitId: string }> {
		this.assertNotTaken(worldId);
		const paths = await this.store.pathsOfCommit(worldId, commit);
		for (const path of paths) await this.guard(worldId, path, holder);
		const commitId = await this.store.revertCommit(
			worldId,
			commit,
			message,
			holder,
		);
		this.announce(worldId, paths, commitId, holder);
		return { commitId };
	}

	/**
	 * Revert one commit hunk by hunk (see `LoreStore.revertKeeping`): what later work built on
	 * stays and is listed. Refused while another Author edits one of its Entries.
	 */
	async revertKeeping(
		worldId: string,
		commit: string,
		message: string,
		holder: Holder,
	): Promise<PartialRevert> {
		this.assertNotTaken(worldId);
		const paths = await this.store.pathsOfCommit(worldId, commit);
		for (const path of paths) await this.guard(worldId, path, holder);
		const result = await this.store.revertKeeping(
			worldId,
			commit,
			message,
			holder,
		);
		if (result.commitId)
			this.announce(worldId, result.reverted, result.commitId, holder);
		return result;
	}

	/** Active locks of a World (for the tree badges). */
	locks(worldId: string): LockInfo[] {
		const now = this.now();
		const out: LockInfo[] = [];
		for (const [key, lease] of this.leases) {
			const [w, path] = LoreSessions.split(key);
			if (w === worldId && lease.expiresAt > now)
				out.push({
					path,
					holder: lease.holder.name,
					holderId: lease.holder.id,
					expiresAt: lease.expiresAt,
				});
		}
		return out.sort((a, b) => a.path.localeCompare(b.path));
	}

	/** Take (or keep) the lock and return the Entry. Throws LoreLockedError if someone else edits it. */
	async open(
		worldId: string,
		path: string,
		holder: Holder,
	): Promise<{ entry: Entry; expiresAt: number }> {
		this.assertNotTaken(worldId);
		const key = LoreSessions.key(worldId, path);
		await this.lapseIfExpired(key);
		const existing = this.leases.get(key);
		if (existing && !sameHolder(existing.holder, holder))
			throw lockedBy(existing.holder, holder);
		const entry = await this.store.readEntry(worldId, path);
		const expiresAt = this.now() + this.leaseMs();
		this.leases.set(key, { holder, expiresAt });
		if (!existing)
			this.emit({ type: "lock", worldId, path, holder: holder.name });
		return { entry, expiresAt };
	}

	private async owned(worldId: string, path: string, holder: Holder) {
		this.assertNotTaken(worldId);
		const key = LoreSessions.key(worldId, path);
		await this.lapseIfExpired(key);
		const lease = this.leases.get(key);
		if (!lease) throw new LoreLockLostError(path);
		if (!sameHolder(lease.holder, holder)) throw lockedBy(lease.holder, holder);
		return { key, lease };
	}

	/** Autosave: writes the working file, renews the lease, commits nothing. */
	async save(
		worldId: string,
		path: string,
		holder: Holder,
		content: string,
	): Promise<{ warnings: LoreWarning[]; expiresAt: number }> {
		const { lease } = await this.owned(worldId, path, holder);
		lease.expiresAt = this.now() + this.leaseMs(); // typing renews, even if the text is invalid
		const { warnings } = await this.store.saveDraft(worldId, path, content);
		return { warnings, expiresAt: lease.expiresAt };
	}

	async heartbeat(
		worldId: string,
		path: string,
		holder: Holder,
	): Promise<{ expiresAt: number }> {
		const { lease } = await this.owned(worldId, path, holder);
		lease.expiresAt = this.now() + this.leaseMs();
		return { expiresAt: lease.expiresAt };
	}

	/**
	 * End the session: save the final buffer (if given), one commit for everything saved since
	 * `open`, then free the lock. Warnings from the commit-time link check never block it.
	 */
	async close(
		worldId: string,
		path: string,
		holder: Holder,
		content?: string,
	): Promise<{ warnings: LoreWarning[] }> {
		const key = LoreSessions.key(worldId, path);
		await this.lapseIfExpired(key);
		const lease = this.leases.get(key);
		if (lease && content !== undefined && sameHolder(lease.holder, holder)) {
			// Typing that the debounced autosave has not sent yet. Invalid text must not trap the
			// Author in edit mode: the last valid autosave is committed instead.
			await this.store.saveDraft(worldId, path, content).catch((error) => {
				if (!(error instanceof LoreValidationError)) throw error;
			});
		}
		return { warnings: await this.guard(worldId, path, holder) };
	}

	/** Refuse when someone else edits `path`; end the caller's own session on it first. */
	private async guard(
		worldId: string,
		path: string,
		holder: Holder,
	): Promise<LoreWarning[]> {
		const key = LoreSessions.key(worldId, path);
		await this.lapseIfExpired(key);
		const lease = this.leases.get(key);
		if (!lease) return [];
		if (!sameHolder(lease.holder, holder)) throw lockedBy(lease.holder, holder);
		return this.release(key, lease);
	}

	private announce(
		worldId: string,
		paths: string[],
		commitId: string,
		holder: Holder,
	) {
		this.emit({ type: "committed", worldId, paths, commitId, by: holder.id });
	}

	async createEntry(
		worldId: string,
		path: string,
		input: { frontmatter: unknown; body: string },
		holder: Holder,
	): Promise<WriteResult> {
		this.assertNotTaken(worldId);
		const result = await this.store.createEntry(worldId, path, input, holder);
		this.announce(worldId, [path], result.commitId, holder);
		return result;
	}

	/** One-shot write (no editing session); refused while someone else holds the lock. */
	async writeEntry(
		worldId: string,
		path: string,
		input: { frontmatter: unknown; body: string },
		holder: Holder,
	): Promise<WriteResult> {
		this.assertNotTaken(worldId);
		await this.guard(worldId, path, holder);
		const result = await this.store.writeEntry(worldId, path, input, holder);
		this.announce(worldId, [path], result.commitId, holder);
		return result;
	}

	/**
	 * A rename rewrites the Entries linking to `from`. Refuse while another Author (or tab) edits
	 * one, so their autosaved draft is never overwritten or folded into the rename commit.
	 */
	private async guardInbound(worldId: string, from: string, holder: Holder) {
		const inbound = await this.store.inboundLinks(worldId, from);
		const holders = new Set<string>();
		for (const path of inbound) {
			const key = LoreSessions.key(worldId, path);
			await this.lapseIfExpired(key);
			const lease = this.leases.get(key);
			if (lease && !sameHolder(lease.holder, holder))
				holders.add(lockedBy(lease.holder, holder).holder);
		}
		if (holders.size > 0) throw new LoreLockedError([...holders].join(", "));
		for (const path of inbound) await this.guard(worldId, path, holder); // our own sessions: commit first
	}

	async renameEntry(worldId: string, from: string, to: string, holder: Holder) {
		this.assertNotTaken(worldId);
		await this.guard(worldId, from, holder);
		await this.guardInbound(worldId, from, holder);
		const result = await this.store.renameEntry(worldId, from, to, holder);
		this.announce(
			worldId,
			[from, to, ...result.rewritten],
			result.commitId,
			holder,
		);
		return result;
	}

	async deleteEntry(worldId: string, path: string, holder: Holder) {
		this.assertNotTaken(worldId);
		await this.guard(worldId, path, holder);
		const result = await this.store.deleteEntry(worldId, path, holder);
		this.announce(worldId, [path, ...result.broken], result.commitId, holder);
		return result;
	}

	/**
	 * Inheritance into a Campaign. Refused while someone else edits an Entry the World changed,
	 * so their draft is never overwritten.
	 */
	async inherit(campaignId: string, holder: Holder): Promise<InheritResult> {
		for (const path of await this.sync.pendingPaths(campaignId))
			await this.guard(campaignId, path, holder);
		const result = await this.sync.inherit(campaignId, holder);
		if (result.commitId)
			this.announce(campaignId, result.merged, result.commitId, holder);
		return result;
	}

	/** Promote (or resolve) one chunk of a Campaign into its World; see `LoreSync.promote`. */
	async promote(
		campaignId: string,
		worldId: string,
		chunkId: string,
		choice: Choice | undefined,
		kept: KeptText[],
		holder: Holder,
	) {
		const path = await this.sync.chunkPath(campaignId, chunkId, kept);
		await this.guard(worldId, path, holder);
		await this.guard(campaignId, path, holder);
		const result = await this.sync.promote(
			campaignId,
			worldId,
			chunkId,
			choice,
			kept,
			holder,
		);
		for (const [id, commit] of [
			[worldId, result.worldCommit],
			[campaignId, result.campaignCommit],
		] as const)
			if (commit) this.announce(id, [path], commit, holder);
		// "Take the World's text" opens the Campaign's Entry in the editor under lock.
		const session =
			choice?.type === "world"
				? await this.open(campaignId, path, holder)
				: null;
		return { ...result, session };
	}

	/** "Take the World's text": replace the conflicting chunk, then open the Entry under lock. */
	async takeWorldText(
		campaignId: string,
		conflict: InheritanceConflict,
		holder: Holder,
	) {
		await this.guard(campaignId, conflict.path, holder);
		const commitId = await this.sync.takeWorldText(
			campaignId,
			conflict,
			holder,
		);
		this.announce(campaignId, [conflict.path], commitId, holder);
		return this.open(campaignId, conflict.path, holder);
	}
}
