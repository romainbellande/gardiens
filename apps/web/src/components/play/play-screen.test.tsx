import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	waitFor,
} from "@testing-library/react";

import type { PlayState } from "./types";

const calls: [string, unknown][] = [];
let state: PlayState;

const base = (over: Partial<PlayState> = {}): PlayState => ({
	campaignId: "c1",
	name: "Les Gardiens",
	phase: "open",
	isHost: true,
	roundNumber: 2,
	timer: {
		on: true,
		combat: false,
		deadline: Date.now() + 90_000,
		now: Date.now(),
	},
	party: [
		{
			characterId: "ch1",
			name: "Ysmé",
			className: "Guerrier",
			hp: 9,
			maxHp: 12,
			conditions: ["poisoned"],
			life: "up",
			deathSaves: null,
			ready: false,
			mine: true,
		},
		{
			characterId: "ch2",
			name: "Oren",
			className: "Magicien",
			hp: 6,
			maxHp: 6,
			conditions: [],
			life: "up",
			deathSaves: null,
			ready: true,
			mine: false,
		},
	],
	me: {
		characterId: "ch1",
		pronoun: "elle",
		ready: false,
		draft: null,
		choices: ["Je force la porte.", "Je frappe."],
		defaultAction: "Je suis le groupe.",
	},
	canClose: false,
	streaming: null,
	log: [
		{
			number: 1,
			narration: "Le vent se lève sur la lande.",
			rolls: [
				{
					tool: "check",
					actor: "ch1",
					label: "Perception",
					rolls: [12],
					total: 14,
					dc: 12,
					success: true,
				},
			],
			myAction: { kind: "default", text: "Je suis le groupe." },
		},
	],
	currentRound: 1,
	...over,
});

const mutation = (name: string) => ({
	mutationOptions: (o: { onSettled?: () => void }) => ({
		...o,
		mutationFn: async (input: unknown) => {
			calls.push([name, input]);
			return { ok: true };
		},
	}),
});

mock.module("@/utils/trpc", () => ({
	trpc: {
		round: {
			state: {
				queryKey: () => ["round", "state"],
				queryOptions: () => ({
					queryKey: ["round", "state"],
					queryFn: async () => state,
				}),
			},
			setAction: mutation("setAction"),
			clearAction: mutation("clearAction"),
			setReady: mutation("setReady"),
			close: mutation("close"),
			retry: mutation("retry"),
		},
		journal: {
			list: {
				queryOptions: () => ({
					queryKey: ["journal", "list"],
					queryFn: async () => ({
						commit: "abc",
						entries: [
							{
								path: "journal/npcs/aldric.md",
								title: "Aldric",
								summary: "Forgeron",
							},
						],
					}),
				}),
			},
			read: {
				queryOptions: () => ({
					queryKey: ["journal", "read"],
					queryFn: async () => ({
						title: "Aldric",
						body: "Il forge des lames.",
					}),
				}),
			},
		},
		character: {
			get: {
				queryOptions: () => ({
					queryKey: ["character", "get"],
					queryFn: async () => ({
						profile: { name: "Ysmé" },
						build: { classIds: ["fighter"] },
						sheet: {
							level: 1,
							hp: 12,
							ac: 16,
							proficiencyBonus: 2,
							abilities: {
								str: 16,
								dex: 12,
								con: 14,
								int: 10,
								wis: 10,
								cha: 8,
							},
							modifiers: { str: 3, dex: 1, con: 2, int: 0, wis: 0, cha: -1 },
						},
					}),
				}),
			},
		},
	},
}));

const { PlayScreen } = await import("./play-screen");

const viewport = (width: number) =>
	(
		window as unknown as {
			happyDOM: { setViewport(v: { width: number; height: number }): void };
		}
	).happyDOM.setViewport({ width, height: 800 });

beforeEach(() => {
	state = base();
	viewport(1280);
});
afterEach(() => {
	cleanup();
	calls.length = 0;
});

const renderScreen = () =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			<PlayScreen campaignId="c1" />
		</QueryClientProvider>,
	);

test("desktop shows Party, Round log, Action bar and the Journal tab at once", async () => {
	const q = renderScreen();
	await q.findByText("Le vent se lève sur la lande.");
	expect(q.getByText("Ysmé", { exact: false })).toBeTruthy();
	// others show only ready / thinking
	expect(q.getByText("✓ prêt")).toBeTruthy();
	expect(q.getByText("réfléchit…")).toBeTruthy();
	expect(q.getByText("Empoisonné")).toBeTruthy();
	// rolls boxed under the Narration, our earlier Action marked as the Default Action
	expect(q.getByRole("complementary", { name: "Jets de dés" })).toBeTruthy();
	expect(
		q.getByText("Vous : Je suis le groupe. (action par défaut)"),
	).toBeTruthy();
	// Journal tab open, Fiche one click away
	expect(q.getByRole("tab", { name: "Journal", selected: true })).toBeTruthy();
	expect(await q.findByText("Aldric")).toBeTruthy();
	fireEvent.click(q.getByRole("tab", { name: "Fiche" }));
	expect(await q.findByText("Force")).toBeTruthy();
});

test("picking a Choice only selects it; the ready label agrees with the Character", async () => {
	const q = renderScreen();
	fireEvent.click(await q.findByRole("button", { name: /Je frappe\./ }));
	await waitFor(() =>
		expect(calls).toContainEqual([
			"setAction",
			{ campaignId: "c1", action: { kind: "choice", index: 1 } },
		]),
	);
	expect(calls.some(([n]) => n === "setReady")).toBe(false);
	fireEvent.click(q.getByRole("button", { name: "Je suis prête" }));
	await waitFor(() =>
		expect(calls).toContainEqual([
			"setReady",
			{ campaignId: "c1", ready: true },
		]),
	);
});

test("pressing the ready button again un-readies", async () => {
	state = base({
		me: { ...(base().me as NonNullable<PlayState["me"]>), ready: true },
	});
	const q = renderScreen();
	const button = await q.findByRole("button", { name: /Je suis prête/ });
	expect(button.getAttribute("aria-pressed")).toBe("true");
	fireEvent.click(button);
	await waitFor(() =>
		expect(calls).toContainEqual([
			"setReady",
			{ campaignId: "c1", ready: false },
		]),
	);
});

test("a typed Written Action is saved as the selected one, then confirmed", async () => {
	const q = renderScreen();
	const box = await q.findByLabelText("Ou agissez avec vos mots");
	fireEvent.change(box, { target: { value: "Je fouille le coffre." } });
	fireEvent.click(q.getByRole("button", { name: "Je suis prête" }));
	await waitFor(() =>
		expect(calls).toContainEqual([
			"setAction",
			{
				campaignId: "c1",
				action: { kind: "written", text: "Je fouille le coffre." },
			},
		]),
	);
	expect(calls.at(-1)?.[0]).toBe("setReady");
});

test("Round Timer off: the close button appears once every other Player is Ready", async () => {
	state = base({
		timer: { on: false, combat: false, deadline: null, now: Date.now() },
		canClose: true,
	});
	const q = renderScreen();
	expect(await q.findByText("Sans minuteur")).toBeTruthy();
	fireEvent.click(q.getByRole("button", { name: "Clore le Round" }));
	await waitFor(() =>
		expect(calls).toContainEqual(["close", { campaignId: "c1" }]),
	);
});

test("a stuck Game Master keeps the Actions and offers « Réessayer »", async () => {
	state = base({ phase: "stuck" });
	const q = renderScreen();
	expect(
		await q.findByText(
			"Le Maître du jeu est bloqué. Vos Actions sont conservées.",
		),
	).toBeTruthy();
	fireEvent.click(q.getByRole("button", { name: "Réessayer" }));
	await waitFor(() =>
		expect(calls).toContainEqual(["retry", { campaignId: "c1" }]),
	);
	expect(
		q.getByRole("button", { name: "Je suis prête" }).hasAttribute("disabled"),
	).toBe(true);
});

test("while resolving, only the streamed text shows, with no rolls for it", async () => {
	state = base({ phase: "resolving", streaming: "Un cri déchire" });
	const q = renderScreen();
	const live = await q.findByRole("article", { name: "Narration en cours" });
	expect(live.textContent).toContain("Un cri déchire");
	expect(live.querySelector("aside")).toBeNull();
});

test("on a phone the same Round is in tabs and the « Agir » sheet", async () => {
	viewport(360);
	const q = renderScreen();
	await q.findByText("Le vent se lève sur la lande.");
	expect(q.getByRole("tab", { name: "Récit" })).toBeTruthy();
	expect(q.queryByRole("button", { name: /Je frappe\./ })).toBeNull();
	fireEvent.click(q.getByRole("button", { name: "Agir" }));
	const sheet = q.getByRole("dialog", { name: "Agir" });
	expect(sheet.textContent).toContain("Je frappe.");
	fireEvent.click(q.getByRole("button", { name: /Je frappe\./ }));
	await waitFor(() =>
		expect(calls).toContainEqual([
			"setAction",
			{ campaignId: "c1", action: { kind: "choice", index: 1 } },
		]),
	);
	fireEvent.keyDown(window, { key: "Escape" });
	expect(q.queryByRole("dialog")).toBeNull();
	fireEvent.click(q.getByRole("tab", { name: "Journal" }));
	expect(await q.findByText("Aldric")).toBeTruthy();
});

test("a Narration arriving on another tab badges « Récit »", async () => {
	viewport(360);
	const client = new QueryClient();
	const q = render(
		<QueryClientProvider client={client}>
			<PlayScreen campaignId="c1" />
		</QueryClientProvider>,
	);
	await q.findByText("Le vent se lève sur la lande.");
	fireEvent.click(q.getByRole("tab", { name: "Journal" }));
	expect(q.queryByRole("img", { name: "nouveau" })).toBeNull();
	act(() => {
		client.setQueryData(["round", "state"], base({ currentRound: 2 }));
	});
	expect(await q.findByRole("img", { name: "nouveau" })).toBeTruthy();
	fireEvent.click(q.getByRole("tab", { name: /Récit/ }));
	await waitFor(() =>
		expect(q.queryByRole("img", { name: "nouveau" })).toBeNull(),
	);
});

test("Party cards show a dead Character and a dying one's death saving throws", async () => {
	const [mine, other] = base().party as [
		PlayState["party"][number],
		PlayState["party"][number],
	];
	state = base({
		party: [
			{
				...mine,
				hp: 0,
				life: "dying",
				deathSaves: { successes: 1, failures: 2 },
			},
			{ ...other, hp: 0, life: "dead" },
		],
	});
	const q = renderScreen();
	expect(await q.findByText("Mourant : 1 succès, 2 échecs")).toBeTruthy();
	expect(q.getByText("Mort")).toBeTruthy();
});
