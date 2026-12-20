import { afterEach, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";

import type {
	RevertView,
	RoundRecordView,
	RoundSummaryView,
} from "./round-record";

const calls: [string, unknown][] = [];

const flags = (
	over: Partial<RoundSummaryView["flags"]> = {},
): RoundSummaryView["flags"] => ({
	stuck: false,
	budgetExhausted: false,
	chronicleFailed: false,
	srd: null,
	...over,
});

const rows: RoundSummaryView[] = [2, 1].map((number) => ({
	number,
	status: "narrated",
	closedBy: number === 2 ? "timer" : "all-ready",
	defaultActions: number === 2 ? 1 : 0,
	actions: 1,
	chronicleStatus: "done",
	flags: flags(),
	createdAt: "2026-12-19T00:00:00.000Z",
}));

const recordOf = (number: number): RoundRecordView => ({
	number,
	status: "narrated",
	closedBy: "all-ready",
	actions: [],
	narration: `Narration du Round ${number}.`,
	choices: [],
	rolls: [],
	stateChanges: [],
	toolCalls: [],
	lore: { startCommit: "aaa", commit: `commit-${number}`, diff: "+UN" },
	usage: {
		round: { inputTokens: 1, outputTokens: 1 },
		attempts: 1,
		chronicle: null,
		failures: [],
		chronicleFailures: [],
	},
	diagnosis: null,
	chronicle: { status: "done", error: null, exit: null, running: false },
	flags: flags(),
	createdAt: "2026-12-19T00:00:00.000Z",
});

const revertResult: RevertView = {
	commitId: "fff",
	reverted: ["npcs/aldric.md"],
	kept: [],
	gameStateChanged: false,
};

const query = <I,>(name: string, data: (input: I) => unknown) => ({
	queryKey: () => [name],
	queryOptions: (input: I) => ({
		queryKey: [name, input],
		queryFn: async () => data(input),
	}),
});

const mutation = (name: string, result: unknown = { ok: true }) => ({
	mutationOptions: (o: object) => ({
		...o,
		mutationFn: async (input: unknown) => {
			calls.push([name, input]);
			return result;
		},
	}),
});

const key = (name: string) => ({ queryKey: () => [name] });

mock.module("@/utils/trpc", () => ({
	trpc: {
		history: {
			list: query("history.list", () => rows),
			record: query("history.record", (i: { number: number }) =>
				recordOf(i.number),
			),
			revert: mutation("revert", revertResult),
			retry: mutation("retry"),
			reopen: mutation("reopen"),
			rerunChronicle: mutation("rerunChronicle"),
			dismissChronicle: mutation("dismissChronicle"),
			acknowledge: mutation("acknowledge"),
		},
		promotion: { waiting: key("promotion.waiting") },
		world: {
			entries: key("world.entries"),
			locks: key("world.locks"),
			entry: key("world.entry"),
			inbound: key("world.inbound"),
		},
	},
}));

const { RoundHistory } = await import("./round-history");
const { TAB_ID } = await import("./lore-queries");

afterEach(() => {
	cleanup();
	calls.length = 0;
});

const renderHistory = () =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RoundHistory campaignId="c1" readOnly={false} />
		</QueryClientProvider>,
	);

test("lists every Round newest first and opens the newest one's record", async () => {
	const q = renderHistory();
	expect(await q.findByText("Narration du Round 2.")).toBeTruthy();
	const list = q.getByRole("navigation", { name: "Rounds" });
	expect(list.textContent).toContain("Clos par le minuteur · 1 par défaut");
	const [first] = q.getAllByRole("button", { name: /Round \d/ });
	expect(first?.textContent).toContain("Round 2");
	expect(first?.getAttribute("aria-current")).toBe("true");
	fireEvent.click(q.getByRole("button", { name: /Round 1/ }));
	expect(await q.findByText("Narration du Round 1.")).toBeTruthy();
});

test("a revert targets the selected Round and its result stays with that Round", async () => {
	const q = renderHistory();
	await q.findByText("Narration du Round 2.");
	fireEvent.click(
		q.getByRole("button", { name: "Annuler les changements de Lore" }),
	);
	await waitFor(() =>
		expect(calls).toContainEqual([
			"revert",
			{ campaignId: "c1", number: 2, sessionId: TAB_ID },
		]),
	);
	expect(await q.findByText(/L'état de jeu est inchangé\./)).toBeTruthy();
	fireEvent.click(q.getByRole("button", { name: /Round 1/ }));
	await q.findByText("Narration du Round 1.");
	expect(q.queryByText(/L'état de jeu est inchangé\./)).toBeNull();
});
