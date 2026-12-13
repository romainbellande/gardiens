import { EventEmitter } from "node:events";

import { LoreLockedError, LoreLockLostError, type LoreWarning } from "./errors";
import type { Author, Entry, LoreStore, WriteResult } from "./store";

/** Idle minutes after which an edit lock lapses and its session is committed. */
export const LEASE_MS = 5 * 60_000;

export type Holder = Author & { id: string };

export type LoreEvent =
	| {
			type: "committed";
			worldId: string;
			paths: string[];
			commitId: string;
			by: string;
	  }
	| { type: "lock"; worldId: string; path: string; holder: string | null };

export type LockInfo = {
	path: string;
	holder: string;
	holderId: string;
	expiresAt: number;
};

type Lease = { holder: Holder; expiresAt: number; dirty: boolean };

/**
 * Edit locks and editing sessions over a LoreStore.
 * One Holder edits an Entry at a time; the lock is a lease renewed by every save or heartbeat.
 * A session (lock taken -> released or lapsed) is exactly one commit, however many autosaves it had.
 */
export class LoreSessions {
	private readonly leases = new Map<string, Lease>();
	private readonly emitter = new EventEmitter();

	constructor(
		readonly store: LoreStore,
		private readonly options: { now?: () => number; leaseMs?: number } = {},
	) {
		this.emitter.setMaxListeners(0);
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
		const commitId = await this.store.commitEntry(worldId, path, lease.holder);
		if (commitId)
			this.emit({
				type: "committed",
				worldId,
				paths: [path],
				commitId,
				by: lease.holder.id,
			});
	}

	private async release(key: string, lease: Lease) {
		const [worldId, path] = LoreSessions.split(key);
		await this.commitLease(worldId, path, lease);
		this.leases.delete(key);
		this.emit({ type: "lock", worldId, path, holder: null });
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
		const key = LoreSessions.key(worldId, path);
		await this.lapseIfExpired(key);
		const existing = this.leases.get(key);
		if (existing && existing.holder.id !== holder.id)
			throw new LoreLockedError(existing.holder.name);
		const entry = await this.store.readEntry(worldId, path);
		const expiresAt = this.now() + this.leaseMs();
		this.leases.set(key, {
			holder,
			expiresAt,
			dirty: existing?.dirty ?? false,
		});
		if (!existing)
			this.emit({ type: "lock", worldId, path, holder: holder.name });
		return { entry, expiresAt };
	}

	private async owned(worldId: string, path: string, holder: Holder) {
		const key = LoreSessions.key(worldId, path);
		await this.lapseIfExpired(key);
		const lease = this.leases.get(key);
		if (!lease) throw new LoreLockLostError(path);
		if (lease.holder.id !== holder.id)
			throw new LoreLockedError(lease.holder.name);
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
		lease.dirty = true;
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

	/** End the session: one commit for everything saved since `open`, then free the lock. */
	async close(worldId: string, path: string, holder: Holder): Promise<void> {
		const key = LoreSessions.key(worldId, path);
		await this.lapseIfExpired(key);
		const lease = this.leases.get(key);
		if (!lease) return;
		if (lease.holder.id !== holder.id)
			throw new LoreLockedError(lease.holder.name);
		await this.release(key, lease);
	}

	/** Refuse when someone else edits `path`; end the caller's own session on it first. */
	private async guard(worldId: string, path: string, holder: Holder) {
		const key = LoreSessions.key(worldId, path);
		await this.lapseIfExpired(key);
		const lease = this.leases.get(key);
		if (!lease) return;
		if (lease.holder.id !== holder.id)
			throw new LoreLockedError(lease.holder.name);
		await this.release(key, lease);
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
		await this.guard(worldId, path, holder);
		const result = await this.store.writeEntry(worldId, path, input, holder);
		this.announce(worldId, [path], result.commitId, holder);
		return result;
	}

	async renameEntry(worldId: string, from: string, to: string, holder: Holder) {
		await this.guard(worldId, from, holder);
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
		await this.guard(worldId, path, holder);
		const result = await this.store.deleteEntry(worldId, path, holder);
		this.announce(worldId, [path, ...result.broken], result.commitId, holder);
		return result;
	}
}
