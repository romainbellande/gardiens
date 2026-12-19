import {
	emptyState,
	type PlayRoundInput,
	type ResolvedRound,
} from "@gardiens/gm";

import { dbRoundStore } from "./round-store";
import type { fakeDb } from "./test-db";

type Db = ReturnType<typeof fakeDb>;

/** What a fake Game Master records for any Round it played, resolved or not. */
export async function fakeRoundBase(db: Db, input: PlayRoundInput) {
	const head = await dbRoundStore(db).nextRound(input.campaignId);
	return {
		campaignId: input.campaignId,
		number: head.number,
		actions: input.actions,
		startCommit: "c0",
		usage: { inputTokens: 1, outputTokens: 1 },
		attempts: 1,
	};
}

/** Save a resolved Round like the real Game Master does, and return its outcome. */
export async function saveFakeResolved(
	db: Db,
	base: Awaited<ReturnType<typeof fakeRoundBase>>,
	overrides: Partial<ResolvedRound> = {},
) {
	const resolved: ResolvedRound = {
		...base,
		state: emptyState(),
		narration: "Le vent se lève.",
		choices: [],
		rolls: [],
		toolCalls: [],
		flags: [],
		...overrides,
	};
	await dbRoundStore(db).saveResolved(resolved);
	return { resolved: { ok: true as const, ...resolved } };
}
