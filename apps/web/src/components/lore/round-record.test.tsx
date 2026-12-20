import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";

import { RoundRecord, type RoundRecordView } from "./round-record";

afterEach(cleanup);

const base = (over: Partial<RoundRecordView> = {}): RoundRecordView => ({
	number: 3,
	status: "narrated",
	closedBy: "all-ready",
	actions: [
		{
			characterId: "ch1",
			characterName: "Ysmé",
			kind: "written",
			text: "Je fouille.",
		},
		{
			characterId: "ch2",
			characterName: "Oren",
			kind: "default",
			text: "Je suis le groupe.",
		},
	],
	narration: "Un tyrannoeil flotte au-dessus de vous.",
	choices: [
		{ characterId: "ch1", characterName: "Ysmé", choices: ["Fuir", "Frapper"] },
	],
	rolls: [
		{
			tool: "request_check",
			actor: "ch1",
			label: "perception",
			rolls: [12],
			total: 14,
		},
	],
	stateChanges: [
		{
			phase: "resolve",
			name: "apply_damage",
			input: '{"targetId":"ch1","amount":3}',
			output: "{}",
			rejected: false,
		},
	],
	toolCalls: [
		{
			phase: "resolve",
			name: "request_check",
			input: '{"characterId":"ghost"}',
			output: "Unknown target",
			rejected: true,
		},
	],
	lore: { startCommit: "aaa", commit: "abcdef1234", diff: "+UN\n-ligne 1" },
	usage: {
		round: { inputTokens: 100, outputTokens: 20 },
		attempts: 1,
		chronicle: { inputTokens: 50, outputTokens: 10 },
		failures: [],
		chronicleFailures: [],
	},
	diagnosis: null,
	chronicle: { status: "done", error: null, exit: null, running: false },
	flags: {
		stuck: false,
		budgetExhausted: false,
		chronicleFailed: false,
		srd: null,
	},
	createdAt: "2026-12-19T00:00:00.000Z",
	...over,
});

const handlers = () => {
	const calls: string[] = [];
	return {
		calls,
		props: {
			busy: false,
			readOnly: false,
			onRevert: () => calls.push("revert"),
			onRetry: () => calls.push("retry"),
			onReopen: () => calls.push("reopen"),
			onRerunChronicle: () => calls.push("rerun"),
			onDismissChronicle: (exit: string) => calls.push(`dismiss:${exit}`),
			onAcknowledge: () => calls.push("acknowledge"),
		},
	};
};

test("shows the Actions, Narration, Choices, rolls, state changes, tool log and tokens", () => {
	const { props } = handlers();
	const q = render(<RoundRecord record={base()} {...props} />);
	expect(q.getByText("Clos : tous prêts · 1 action par défaut")).toBeTruthy();
	expect(
		q.getByText(/\(Action par défaut\) : Je suis le groupe\./),
	).toBeTruthy();
	expect(q.getByText(/Fuir \/ Frapper/)).toBeTruthy();
	expect(q.getByText(/perception : 12 = 14/)).toBeTruthy();
	expect(q.getByText(/apply_damage/)).toBeTruthy();
	expect(q.getByText(/Unknown target \(refusé\)/)).toBeTruthy();
	expect(q.getByText(/\+UN/)).toBeTruthy();
	expect(q.getByText(/100 en entrée, 20 en sortie/)).toBeTruthy();
});

test("a Round the Timer closed with nobody submitting says so", () => {
	const { props } = handlers();
	const record = base({
		closedBy: "timer",
		actions: base().actions.map((a) => ({ ...a, kind: "default" as const })),
	});
	const q = render(<RoundRecord record={record} {...props} />);
	expect(
		q.getByText(
			"Clos par le minuteur · 2 actions par défaut · aucune Action soumise",
		),
	).toBeTruthy();
});

test("a stuck Round shows the diagnosis and offers retry and reopen", () => {
	const { props, calls } = handlers();
	const record = base({
		status: "failed",
		narration: "",
		flags: {
			stuck: true,
			budgetExhausted: false,
			chronicleFailed: false,
			srd: null,
		},
		diagnosis: {
			phase: "narrate",
			attempts: 3,
			error: "no Choices",
			lastRejected: {
				name: "close_narration",
				input: "{}",
				output: "Choices missing",
			},
			budgetExhausted: false,
		},
	});
	const q = render(<RoundRecord record={record} {...props} />);
	expect(q.getByText("narration")).toBeTruthy();
	expect(q.getByText(/close_narration\(/)).toBeTruthy();
	fireEvent.click(q.getByRole("button", { name: "Réessayer" }));
	fireEvent.click(q.getByRole("button", { name: "Rouvrir aux Actions" }));
	expect(calls).toEqual(["retry", "reopen"]);
});

test("a failed Chronicle offers re-run, hand-fix and dismiss as-is", () => {
	const { props, calls } = handlers();
	const record = base({
		lore: { startCommit: "aaa", commit: null, diff: null },
		usage: {
			...base().usage,
			chronicle: null,
			chronicleFailures: [
				{
					at: "2026-12-19T00:00:00.000Z",
					error: "provider down",
					attempts: 2,
					usage: { inputTokens: 7, outputTokens: 3 },
				},
			],
		},
		chronicle: {
			status: "failed",
			error: "provider down",
			exit: null,
			running: false,
		},
		flags: {
			stuck: false,
			budgetExhausted: false,
			chronicleFailed: true,
			srd: null,
		},
	});
	const q = render(<RoundRecord record={record} {...props} />);
	expect(q.getByText(/Le prochain Round attend votre choix/)).toBeTruthy();
	expect(
		q.getByText(
			/Chronique en échec 1 \(2 tentatives\) : 7 en entrée, 3 en sortie/,
		),
	).toBeTruthy();
	fireEvent.click(q.getByRole("button", { name: "Relancer la Chronique" }));
	fireEvent.click(q.getByRole("button", { name: "Corrigée à la main, clore" }));
	fireEvent.click(
		q.getByRole("button", { name: "Clore sans changement de Lore" }),
	);
	expect(calls).toEqual(["rerun", "dismiss:hand-fixed", "dismiss:as-is"]);
});

test("a denylist flag is acknowledged, the term marked in the unchanged Narration", () => {
	const { props, calls } = handlers();
	const srd = {
		hits: [{ term: "tyrannoeil", excerpt: "Un tyrannoeil flotte" }],
		acknowledged: false,
		acknowledgedAt: null,
	};
	const record = base({
		flags: {
			stuck: false,
			budgetExhausted: false,
			chronicleFailed: false,
			srd,
		},
	});
	const q = render(<RoundRecord record={record} {...props} />);
	expect(q.container.querySelector("mark")?.textContent).toBe("tyrannoeil");
	expect(q.queryByRole("textbox")).toBeNull(); // nothing to amend
	fireEvent.click(q.getByRole("button", { name: "Prendre connaissance" }));
	expect(calls).toEqual(["acknowledge"]);
	cleanup();
	const seen = render(
		<RoundRecord
			record={base({
				flags: {
					stuck: false,
					budgetExhausted: false,
					chronicleFailed: false,
					srd: { ...srd, acknowledged: true },
				},
			})}
			{...props}
		/>,
	);
	expect(seen.getByText("Pris en compte.")).toBeTruthy();
	expect(seen.getByText("Hors SRD (vu)")).toBeTruthy();
});

test("revert says the game state is untouched and lists what it kept", () => {
	const { props, calls } = handlers();
	const q = render(
		<RoundRecord
			record={base()}
			{...props}
			revertResult={{
				commitId: "fff",
				reverted: ["npcs/aldric.md"],
				kept: [
					{
						path: "npcs/aldric.md",
						whole: false,
						at: 32,
						lines: ["HUIT, puis la forge"],
					},
					{ path: "npcs/bree.md", whole: true, at: 0, lines: [] },
				],
				gameStateChanged: false,
			}}
		/>,
	);
	expect(
		q.getByText(
			/L'état de jeu \(PV, états, inventaire, créatures\) n'est pas modifié/,
		),
	).toBeTruthy();
	fireEvent.click(
		q.getByRole("button", { name: "Annuler les changements de Lore" }),
	);
	expect(calls).toEqual(["revert"]);
	expect(
		q.getByText(/Lore rétabli dans 1 entrée\. L'état de jeu est inchangé\./),
	).toBeTruthy();
	const kept = q.getByRole("list", { name: "Passages conservés" });
	expect(kept.textContent).toContain("ligne 33 : HUIT, puis la forge");
	expect(kept.textContent).toContain("npcs/bree.md (entrée entière)");
});

test("an ended Campaign's record is read-only", () => {
	const { props } = handlers();
	const q = render(
		<RoundRecord
			record={base({
				flags: {
					stuck: true,
					budgetExhausted: false,
					chronicleFailed: false,
					srd: null,
				},
				diagnosis: {
					phase: "resolve",
					attempts: 1,
					error: "x",
					lastRejected: null,
					budgetExhausted: false,
				},
			})}
			{...props}
			readOnly
		/>,
	);
	for (const name of ["Réessayer", "Annuler les changements de Lore"])
		expect(
			(q.getByRole("button", { name }) as HTMLButtonElement).disabled,
		).toBe(true);
});
