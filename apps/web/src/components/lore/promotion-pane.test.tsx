import { afterEach, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	waitFor,
	within,
} from "@testing-library/react";
import { TRPCClientError } from "@trpc/client";

import type { PromotionChunkView } from "./promotion-review";

const chunks: PromotionChunkView[] = [
	{
		id: "c1",
		path: "npcs/aldric.md",
		kind: "change",
		before: ["deux"],
		after: ["DEUX"],
		conflict: null,
	},
	{
		id: "c2",
		path: "places/forge.md",
		kind: "change",
		before: ["trois"],
		after: ["CAMPAIGN"],
		conflict: { reason: "world-changed", world: ["WORLD"] },
	},
];

/** What `promotion.resolve` does next: return a result or throw a refusal. */
let resolveFn: (input: { chunkId: string }) => Promise<unknown>;

const key = (...k: string[]) => ({ queryKey: () => k });
const mutation = (fn: (input: never) => Promise<unknown>) => ({
	mutationOptions: (o: object) => ({ ...o, mutationFn: fn }),
});

mock.module("@/utils/trpc", () => ({
	trpc: {
		world: {
			entries: key("world", "entries"),
			locks: key("world", "locks"),
			entry: key("world", "entry"),
			inbound: key("world", "inbound"),
		},
		promotion: {
			chunks: {
				queryKey: () => ["promotion", "chunks"],
				queryOptions: () => ({
					queryKey: ["promotion", "chunks"],
					queryFn: async () => chunks,
				}),
			},
			promote: mutation(async () => ({})),
			resolve: mutation((input: { chunkId: string }) => resolveFn(input)),
			dismiss: mutation(async () => ({})),
		},
	},
}));

const { PromotionPane } = await import("./promotion-pane");

afterEach(cleanup);

function renderPane(onOpenEntry: (path: string) => void = () => {}) {
	return render(
		<QueryClientProvider client={new QueryClient()}>
			<PromotionPane
				campaignId="camp"
				ended={false}
				onOpenEntry={onOpenEntry}
			/>
		</QueryClientProvider>,
	);
}

const forge = async (q: ReturnType<typeof renderPane>) =>
	within(await q.findByRole("article", { name: "places/forge.md" }));

test("'Take the World's text' opens the Entry when the server hands back its session", async () => {
	const opened: string[] = [];
	resolveFn = async () => ({ path: "places/forge.md", session: { entry: {} } });
	const q = renderPane((path) => opened.push(path));
	fireEvent.click(
		(await forge(q)).getByRole("button", {
			name: "Prendre le texte du Monde",
		}),
	);
	await waitFor(() => expect(opened).toEqual(["places/forge.md"]));
});

test("keeping the Campaign's text opens nothing", async () => {
	const opened: string[] = [];
	let resolved = false;
	resolveFn = async () => {
		resolved = true;
		return { path: "places/forge.md", session: null };
	};
	const q = renderPane((path) => opened.push(path));
	fireEvent.click(
		(await forge(q)).getByRole("button", {
			name: "Garder le texte de la Campagne",
		}),
	);
	await waitFor(() => expect(resolved).toBe(true));
	// Once settled, the buttons are enabled again: onSuccess has run.
	await waitFor(async () =>
		expect(
			(
				(await forge(q)).getByRole("button", {
					name: "Garder le texte de la Campagne",
				}) as HTMLButtonElement
			).disabled,
		).toBe(false),
	);
	expect(opened).toEqual([]);
});

test("a lock refusal shows on the chunk that was refused, in French", async () => {
	resolveFn = async () => {
		throw new TRPCClientError("Bob is editing", {
			result: {
				error: {
					code: -32009,
					message: "Bob is editing",
					data: { code: "CONFLICT", lock: { holder: "Bob", ownTab: false } },
				},
			},
		});
	};
	const q = renderPane();
	fireEvent.click(
		(await forge(q)).getByRole("button", {
			name: "Garder le texte de la Campagne",
		}),
	);
	const alert = await (await forge(q)).findByRole("alert");
	expect(alert.textContent).toBe(
		"Bob modifie cette entrée : réessayez une fois la modification terminée.",
	);
	const other = within(q.getByRole("article", { name: "npcs/aldric.md" }));
	expect(other.queryByRole("alert")).toBeNull();
});
