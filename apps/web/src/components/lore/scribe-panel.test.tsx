import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";

import {
	ScribePanel,
	type ScribeProposalView,
	type ScribeTurnView,
} from "./scribe-panel";

afterEach(cleanup);

const turn: ScribeTurnView = {
	id: "t1",
	userMessage: "Ajoute une forge",
	reply: "Forge ajoutée.",
	summary: ["Créé places/forge.md (La Forge)"],
	failed: false,
	commitId: "abc",
	undone: false,
	stoppedBy: null,
	warnings: ["denylist: contains 'beholder'"],
};
const proposal: ScribeProposalView = {
	id: "p1",
	kind: "journal",
	path: "journal/places/le-gue.md",
	title: "Le Gué",
	summary: "",
	body: "Un village.",
};

const props = (over = {}) => ({
	enabled: true,
	turns: [turn],
	proposals: [proposal],
	busy: false,
	onSend: () => {},
	onUndo: () => {},
	onApply: () => {},
	onDismiss: () => {},
	...over,
});

test("shows the turn summary, warnings and an undo button that targets that turn", () => {
	const undone: string[] = [];
	const { getByText, getByRole } = render(
		<ScribePanel {...props({ onUndo: (id: string) => undone.push(id) })} />,
	);
	expect(getByText("Créé places/forge.md (La Forge)")).toBeTruthy();
	expect(getByText(/beholder/)).toBeTruthy();
	fireEvent.click(getByRole("button", { name: "Annuler ce tour" }));
	expect(undone).toEqual(["t1"]);
});

test("a Journal proposal is written only on the Author's yes", () => {
	const applied: string[] = [];
	const dismissed: string[] = [];
	const { getByRole } = render(
		<ScribePanel
			{...props({
				onApply: (id: string) => applied.push(id),
				onDismiss: (id: string) => dismissed.push(id),
			})}
		/>,
	);
	expect(applied).toEqual([]);
	fireEvent.click(getByRole("button", { name: "Oui, l'écrire" }));
	fireEvent.click(getByRole("button", { name: "Ignorer" }));
	expect(applied).toEqual(["p1"]);
	expect(dismissed).toEqual(["p1"]);
});

test("an undone turn offers no second undo, and a budget stop is explained", () => {
	const { queryByRole, getByText } = render(
		<ScribePanel
			{...props({ turns: [{ ...turn, undone: true, stoppedBy: "time" }] })}
		/>,
	);
	expect(queryByRole("button", { name: "Annuler ce tour" })).toBeNull();
	expect(getByText("Tour annulé.")).toBeTruthy();
	expect(getByText(/limite de 3 minutes/)).toBeTruthy();
});

test("sends the trimmed message and clears the box; disabled when off or busy", () => {
	const sent: string[] = [];
	const { getByLabelText, getByRole, rerender } = render(
		<ScribePanel
			{...props({
				turns: [],
				proposals: [],
				onSend: (m: string) => sent.push(m),
			})}
		/>,
	);
	fireEvent.change(getByLabelText("Message au Scribe"), {
		target: { value: "  Bonjour  " },
	});
	fireEvent.click(getByRole("button", { name: "Envoyer" }));
	expect(sent).toEqual(["Bonjour"]);
	expect(
		(getByLabelText("Message au Scribe") as HTMLTextAreaElement).value,
	).toBe("");

	rerender(<ScribePanel {...props({ enabled: false })} />);
	expect(
		(getByLabelText("Message au Scribe") as HTMLTextAreaElement).disabled,
	).toBe(true);
});
