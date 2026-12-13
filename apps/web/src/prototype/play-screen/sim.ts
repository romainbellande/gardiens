// PROTOTYPE — throwaway. In-memory simulation of the Round loop from "Round loop feel" (#10):
// open → resolving → narrating → next Round open, plus stuck. No server, no persistence.
import { useEffect, useReducer } from "react";

import {
	COMPANIONS,
	DEFAULT_ACTION,
	ROUND_TIMER,
	ROUNDS,
	type RoundScript,
	START_ROUND,
} from "./data";

export type Phase = "open" | "closing" | "resolving" | "narrating" | "stuck";
export type MyAction =
	{ kind: "choice"; index: number } | { kind: "written"; text: string } | null;

/** The knobs: open questions this prototype lets you flip. */
export interface Knobs {
	timer: boolean; // Round Timer on (Host setting)
	confirm: "click" | "button"; // does picking a Choice make me ready, or do I confirm?
	grace: boolean; // 3 s "everyone is ready" grace before the close
	retry: "anyone" | "host" | "author"; // who may retry a stuck Round
	host: boolean; // am I the Host?
}

export interface PastRound {
	script: RoundScript;
	mine: string; // what I did that Round (label)
	wasDefault: boolean;
}

export interface State {
	roundIndex: number;
	phase: Phase;
	phaseTime: number; // seconds spent in the current phase
	openTime: number; // seconds since this Round opened for Actions
	secondsLeft: number; // Round Timer (ignored when the timer is off)
	streamed: number; // characters of the Narration shown while narrating
	mine: MyAction;
	ready: boolean;
	draft: string;
	others: { name: string; ready: boolean }[];
	autoOthers: boolean;
	failNext: boolean;
	history: PastRound[];
	closedBy: string | null;
}

const RESOLVE_S = 2;
const STUCK_AFTER_S = 9; // stands in for 2 silent retries; a real one may take up to 3 min
const SLOW_HINT_S = 5;
const STREAM_S = 2.5;
const GRACE_S = 3;
const LAST_PLAYER_S = 30;

export const SLOW_HINT_AFTER = SLOW_HINT_S;

export function initial(): State {
	return {
		roundIndex: START_ROUND,
		phase: "open",
		phaseTime: 0,
		openTime: 0,
		secondsLeft: ROUND_TIMER[ROUNDS[START_ROUND].mode],
		streamed: ROUNDS[START_ROUND].narration.length,
		mine: null,
		ready: false,
		draft: "",
		others: COMPANIONS.map((c) => ({ name: c.name, ready: false })),
		autoOthers: true,
		failNext: false,
		history: ROUNDS.slice(0, START_ROUND).map((script) => ({
			script,
			mine:
				script.n === 13 ? "Observer Dame Hesta en silence" : "Suivre le groupe",
			wasDefault: script.n !== 13,
		})),
		closedBy: null,
	};
}

type Ev =
	| { t: "tick"; dt: number; knobs: Knobs }
	| { t: "pick"; index: number; knobs: Knobs }
	| { t: "draft"; text: string }
	| { t: "send" }
	| { t: "edit" }
	| { t: "withdraw" }
	| { t: "ready"; ready: boolean }
	| { t: "toggleOther"; name: string }
	| { t: "autoOthers"; on: boolean }
	| { t: "failNext" }
	| { t: "closeNow"; by: string }
	| { t: "retry" }
	| { t: "reset" };

export const script = (s: State) =>
	ROUNDS[Math.min(s.roundIndex, ROUNDS.length - 1)];

export const nextScript = (s: State) =>
	ROUNDS[Math.min(s.roundIndex + 1, ROUNDS.length - 1)];

export const actionLabel = (s: State, mine: MyAction = s.mine) =>
	mine === null
		? null
		: mine.kind === "choice"
			? script(s).choices[mine.index]
			: mine.text;

export const notReady = (s: State) =>
	(s.ready ? 0 : 1) + s.others.filter((o) => !o.ready).length;

/** Timer off: once every other Player is ready, any Player may close the Round. */
export const canCloseByHand = (s: State, knobs: Knobs) =>
	!knobs.timer && s.phase === "open" && s.ready && notReady(s) === 1;

function close(s: State, by: string | null): State {
	const sc = script(s);
	const label = actionLabel(s);
	return {
		...s,
		phase: "resolving",
		phaseTime: 0,
		closedBy: by,
		history: [
			...s.history,
			{
				script: sc,
				mine: label ?? DEFAULT_ACTION[sc.mode],
				wasDefault: label === null,
			},
		],
	};
}

function openNext(s: State): State {
	const roundIndex = Math.min(s.roundIndex + 1, ROUNDS.length - 1);
	return {
		...s,
		roundIndex,
		phase: "open",
		phaseTime: 0,
		openTime: 0,
		secondsLeft: ROUND_TIMER[ROUNDS[roundIndex].mode],
		mine: null,
		ready: false,
		draft: "",
		others: s.others.map((o) => ({ ...o, ready: false })),
		closedBy: null,
	};
}

export function reduce(s: State, e: Ev): State {
	switch (e.t) {
		case "reset":
			return initial();
		case "draft":
			return { ...s, draft: e.text.slice(0, 400) };
		case "toggleOther":
			if (s.phase !== "open" && s.phase !== "closing") return s;
			return {
				...s,
				others: s.others.map((o) =>
					o.name === e.name ? { ...o, ready: !o.ready } : o,
				),
			};
		case "autoOthers":
			return { ...s, autoOthers: e.on };
		case "failNext":
			return { ...s, failNext: !s.failNext };
		case "retry":
			return s.phase === "stuck"
				? { ...s, phase: "resolving", phaseTime: 0, failNext: false }
				: s;
		case "closeNow":
			return s.phase === "open" || s.phase === "closing" ? close(s, e.by) : s;
		default:
			break;
	}

	const accepting = s.phase === "open" || s.phase === "closing";
	switch (e.t) {
		case "pick": {
			if (!accepting) return s;
			const same = s.mine?.kind === "choice" && s.mine.index === e.index;
			if (e.knobs.confirm === "click")
				return same
					? { ...s, mine: null, ready: false }
					: { ...s, mine: { kind: "choice", index: e.index }, ready: true };
			return same
				? { ...s, mine: null, ready: false }
				: { ...s, mine: { kind: "choice", index: e.index } };
		}
		case "send":
			if (!accepting || !s.draft.trim()) return s;
			return {
				...s,
				mine: { kind: "written", text: s.draft.trim() },
				ready: true,
			};
		case "edit":
			if (!accepting || s.mine?.kind !== "written") return s;
			return { ...s, draft: s.mine.text, mine: null, ready: false };
		case "withdraw":
			if (!accepting) return s;
			return { ...s, mine: null, ready: false };
		case "ready":
			if (!accepting || (e.ready && s.mine === null)) return s;
			return { ...s, ready: e.ready };
		case "tick":
			return tick(s, e.dt, e.knobs);
	}
	return s;
}

function tick(s0: State, dt: number, knobs: Knobs): State {
	const s = { ...s0, phaseTime: s0.phaseTime + dt };
	const sc = script(s);

	if (s.phase === "open" || s.phase === "closing") {
		const before = s.openTime;
		s.openTime += dt;
		if (s.autoOthers) {
			s.others = s.others.map((o) => {
				const after = COMPANIONS.find((c) => c.name === o.name)?.readyAfter;
				return after != null && before < after && s.openTime >= after
					? { ...o, ready: true }
					: o;
			});
		}
		if (knobs.timer) {
			s.secondsLeft = Math.max(0, s.secondsLeft - dt);
			if (notReady(s) === 1 && s.secondsLeft > LAST_PLAYER_S)
				s.secondsLeft = LAST_PLAYER_S;
			if (s.secondsLeft <= 0) return close(s, "le minuteur");
		}
		if (notReady(s) === 0) {
			if (!knobs.grace) return close(s, null);
			if (s.phase === "open") return { ...s, phase: "closing", phaseTime: 0 };
			if (s.phaseTime >= GRACE_S) return close(s, null);
		} else if (s.phase === "closing") {
			s.phase = "open";
		}
		return s;
	}

	if (s.phase === "resolving") {
		if (s.failNext) {
			return s.phaseTime >= STUCK_AFTER_S
				? { ...s, phase: "stuck", phaseTime: 0 }
				: s;
		}
		if (s.phaseTime >= RESOLVE_S) {
			const next = openNext(s);
			return { ...next, phase: "narrating", phaseTime: 0, streamed: 0 };
		}
		return s;
	}

	if (s.phase === "narrating") {
		const len = sc.narration.length;
		const streamed = Math.min(len, s.streamed + (len / STREAM_S) * dt);
		if (streamed >= len)
			return { ...s, streamed: len, phase: "open", phaseTime: 0 };
		return { ...s, streamed };
	}

	return s;
}

export const GRACE_SECONDS = GRACE_S;

export function useRound(knobs: Knobs) {
	const [s, dispatch] = useReducer(reduce, undefined, initial);
	useEffect(() => {
		const id = setInterval(() => dispatch({ t: "tick", dt: 0.1, knobs }), 100);
		return () => clearInterval(id);
	}, [knobs]);

	const sc = script(s);
	return {
		s,
		sc,
		knobs,
		/** Narration text visible now (partial while streaming). */
		text:
			s.phase === "narrating"
				? sc.narration.slice(0, Math.floor(s.streamed))
				: sc.narration,
		/** Rolls show only next to the finished Narration. */
		showRolls: s.phase !== "narrating",
		/** Choices and Written Actions are accepted only while the Round is open. */
		accepting: s.phase === "open" || s.phase === "closing",
		pick: (index: number) => dispatch({ t: "pick", index, knobs }),
		setDraft: (text: string) => dispatch({ t: "draft", text }),
		send: () => dispatch({ t: "send" }),
		edit: () => dispatch({ t: "edit" }),
		withdraw: () => dispatch({ t: "withdraw" }),
		setReady: (ready: boolean) => dispatch({ t: "ready", ready }),
		toggleOther: (name: string) => dispatch({ t: "toggleOther", name }),
		setAutoOthers: (on: boolean) => dispatch({ t: "autoOthers", on }),
		toggleFailNext: () => dispatch({ t: "failNext" }),
		closeNow: () => dispatch({ t: "closeNow", by: "Maëlle" }),
		retry: () => dispatch({ t: "retry" }),
		reset: () => dispatch({ t: "reset" }),
	};
}

export type Round = ReturnType<typeof useRound>;
