import type { RoundAction } from "@gardiens/gm";

/** Round Timer length in exploration (issue #10); it counts from the end of the previous Narration. */
export const TIMER_EXPLORATION_MS = 120_000;
/** Round Timer length in combat. */
export const TIMER_COMBAT_MS = 60_000;
/** The Timer is cut to this long once only one Player is left not Ready. */
export const TIMER_LAST_PLAYER_MS = 30_000;
/** Longest Written Action, in characters. */
export const WRITTEN_ACTION_MAX = 400;

/** The Action a Player gets when they picked and wrote nothing: follow the Party, or Dodge in combat. */
export const DEFAULT_ACTION_TEXT = {
	exploration: "Je suis le groupe.",
	combat: "Je me mets sur la défensive (Esquive).",
} as const;

/** One Character's place at the Table for the open Round. */
export type Seat = {
	characterId: string;
	ready: boolean;
	/** The selected Choice or typed Written Action, if any. */
	draft: { kind: "choice" | "written"; text: string } | null;
};

export type Timing = {
	/** Round Timer on for this Round. */
	timed: boolean;
	openedAt: number;
	/** Set while exactly one Player is left not Ready. */
	cutAt: number | null;
	combat: boolean;
};

export const everyoneReady = (seats: Seat[]) =>
	seats.length > 0 && seats.every((s) => s.ready);

/** When the Round Timer runs out, or null when it is off. */
export function deadline(timing: Timing): number | null {
	if (!timing.timed) return null;
	const full =
		timing.openedAt + (timing.combat ? TIMER_COMBAT_MS : TIMER_EXPLORATION_MS);
	return timing.cutAt === null
		? full
		: Math.min(full, timing.cutAt + TIMER_LAST_PLAYER_MS);
}

/**
 * The 30 s cut starts when the last-but-one Player becomes Ready (never for a solo Player) and is
 * lost as soon as a second Player is not Ready again.
 */
export function cutAfter(
	cutAt: number | null,
	seats: Seat[],
	now: number,
): number | null {
	const waiting = seats.filter((s) => !s.ready).length;
	if (seats.length < 2 || waiting !== 1) return null;
	return cutAt ?? now;
}

/** Why a Round should close right now, if it should. */
export function dueClose(
	timing: Timing,
	seats: Seat[],
	now: number,
): "all-ready" | "timer" | null {
	if (everyoneReady(seats)) return "all-ready";
	const limit = deadline(timing);
	return limit !== null && now >= limit ? "timer" : null;
}

/**
 * With the Timer off, any Player may close the Round once every other Player is Ready: the one
 * left behind is submitted as they stand.
 */
export function canCloseNow(timing: Timing, seats: Seat[]): boolean {
	return (
		!timing.timed &&
		seats.length > 1 &&
		seats.filter((s) => !s.ready).length === 1
	);
}

/**
 * The Actions submitted when the Round closes: a Player's selected or typed Action even if it was
 * never confirmed, otherwise the Default Action.
 */
export function closingActions(seats: Seat[], combat: boolean): RoundAction[] {
	return seats.map((s) =>
		s.draft
			? { characterId: s.characterId, kind: s.draft.kind, text: s.draft.text }
			: {
					characterId: s.characterId,
					kind: "default",
					text: DEFAULT_ACTION_TEXT[combat ? "combat" : "exploration"],
				},
	);
}
