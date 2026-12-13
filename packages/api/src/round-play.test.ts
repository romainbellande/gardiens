import { describe, expect, test } from "bun:test";

import {
	canCloseNow,
	closingActions,
	cutAfter,
	DEFAULT_ACTION_TEXT,
	deadline,
	dueClose,
	type Seat,
	type Timing,
} from "./round-play";

const seat = (id: string, over: Partial<Seat> = {}): Seat => ({
	characterId: id,
	ready: false,
	draft: null,
	...over,
});
const timing = (over: Partial<Timing> = {}): Timing => ({
	timed: true,
	openedAt: 1_000,
	cutAt: null,
	combat: false,
	...over,
});

describe("Round Timer", () => {
	test("lasts 120 s in exploration and 60 s in combat, from the Narration's end", () => {
		expect(deadline(timing())).toBe(121_000);
		expect(deadline(timing({ combat: true }))).toBe(61_000);
	});

	test("is cut to 30 s from the moment one Player is left, never longer than the full Timer", () => {
		expect(deadline(timing({ cutAt: 10_000 }))).toBe(40_000);
		expect(deadline(timing({ cutAt: 100_000 }))).toBe(121_000);
	});

	test("is absent when turned off", () => {
		expect(deadline(timing({ timed: false }))).toBeNull();
	});

	test("the cut starts when the last-but-one Player is Ready and ends when a second one is not", () => {
		const a = seat("a", { ready: true });
		expect(cutAfter(null, [a, seat("b")], 5)).toBe(5);
		expect(cutAfter(5, [a, seat("b")], 9)).toBe(5);
		expect(cutAfter(5, [seat("a"), seat("b")], 9)).toBeNull();
		expect(cutAfter(null, [seat("a")], 5)).toBeNull(); // solo: no cut
	});
});

describe("closing", () => {
	test("closes at once when every Player is Ready", () => {
		const ready = [seat("a", { ready: true }), seat("b", { ready: true })];
		expect(dueClose(timing(), ready, 2_000)).toBe("all-ready");
		expect(dueClose(timing({ timed: false }), ready, 2_000)).toBe("all-ready");
	});

	test("closes on Timer expiry, and never with the Timer off", () => {
		const waiting = [seat("a", { ready: true }), seat("b")];
		expect(dueClose(timing(), waiting, 120_999)).toBeNull();
		expect(dueClose(timing(), waiting, 121_000)).toBe("timer");
		expect(dueClose(timing({ timed: false }), waiting, 9e9)).toBeNull();
	});

	test("with the Timer off, any Player may close once only one is left", () => {
		const off = timing({ timed: false });
		expect(canCloseNow(off, [seat("a", { ready: true }), seat("b")])).toBe(
			true,
		);
		expect(canCloseNow(off, [seat("a"), seat("b")])).toBe(false);
		expect(canCloseNow(timing(), [seat("a", { ready: true }), seat("b")])).toBe(
			false,
		);
		expect(canCloseNow(off, [seat("a")])).toBe(false);
	});
});

describe("closing Actions", () => {
	test("submits the selected or typed Action even when unconfirmed, the Default Action otherwise", () => {
		const seats = [
			seat("a", { draft: { kind: "written", text: "Je fouille." } }),
			seat("b", { ready: true, draft: { kind: "choice", text: "Je pars." } }),
			seat("c"),
		];
		expect(closingActions(seats, false)).toEqual([
			{ characterId: "a", kind: "written", text: "Je fouille." },
			{ characterId: "b", kind: "choice", text: "Je pars." },
			{
				characterId: "c",
				kind: "default",
				text: DEFAULT_ACTION_TEXT.exploration,
			},
		]);
	});

	test("the Default Action is Dodge in combat", () => {
		expect(closingActions([seat("a")], true)[0]?.text).toBe(
			DEFAULT_ACTION_TEXT.combat,
		);
	});
});
