import { expect } from "bun:test";

import type { Reply } from "./chapters";

/** The reply with ids of Events that no text contains, for `expectNoSecret` to find. */
export function withTellingIds(reply: Reply): Reply {
	return JSON.parse(
		JSON.stringify(reply).replaceAll(/"(\d[abc])"/g, '"event-$1"'),
	);
}

/**
 * Checks everything that a Player got, an answer or a refusal, against what they may know
 * at that point: `reached` has what may follow the word `SECRET`.
 */
export function expectNoSecret(answer: unknown, reached: string[]) {
	const text =
		answer instanceof Error ? Bun.inspect(answer) : JSON.stringify(answer);
	for (const secret of text.match(/SECRET [\w-]+/g) ?? []) {
		expect(reached).toContain(secret.slice("SECRET ".length));
	}
	expect(text).not.toMatch(/event-|item-/);
	expect(text).not.toMatch(/"(to|success|failure|nextEvent|needs|endings)"/);
}
