import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";

import { EntryTree } from "./entry-tree";

afterEach(cleanup);

const entries = [
	{
		path: "overview.md",
		folder: "overview.md",
		title: "Eldoria",
		protected: true,
	},
	{ path: "npcs/aldric.md", folder: "npcs", title: "Aldric", protected: false },
	{
		path: "places/forge.md",
		folder: "places",
		title: "Forge",
		protected: true,
	},
];

test("tree shows French kind labels, lock and protected badges, and per-kind creation", () => {
	const created: string[] = [];
	const { getByText, getByLabelText, getAllByRole, getByRole } = render(
		<EntryTree
			entries={entries}
			locks={[{ path: "npcs/aldric.md", holder: "Ada", holderId: "u1" }]}
			meId="u2"
			onSelect={() => {}}
			onCreate={(p) => created.push(p)}
		/>,
	);
	expect(getByText("PNJ")).toBeTruthy();
	expect(getByText("Lieux")).toBeTruthy();
	expect(getByText("Ada modifie")).toBeTruthy();
	expect(getAllByRole("img", { name: "Protégé" })).toHaveLength(2);

	fireEvent.click(getAllByRole("button", { name: /Entrée/ })[1] as HTMLElement);
	fireEvent.change(getByLabelText(/Nom de la nouvelle entrée/), {
		target: { value: "Vieux Port" },
	});
	fireEvent.click(getByRole("button", { name: "Créer" }));
	expect(created).toEqual(["places/vieux-port.md"]);
});

const campaignEntries = [
	...entries,
	{
		path: "campaign/so-far.md",
		folder: "campaign",
		title: "Jusqu'ici",
		protected: false,
	},
	{
		path: "journal/npcs/homme.md",
		folder: "journal",
		title: "Un homme",
		protected: false,
	},
];

test("Campaign scope shows campaign/ and Journal entries under French labels", () => {
	const { getByText, queryByText } = render(
		<EntryTree
			entries={campaignEntries}
			locks={[]}
			meId="u1"
			scope="campaign"
			onSelect={() => {}}
			onCreate={() => {}}
		/>,
	);
	expect(getByText("Campagne")).toBeTruthy();
	expect(getByText("Personnages")).toBeTruthy();
	expect(getByText("Journal")).toBeTruthy();
	expect(getByText("Jusqu'ici")).toBeTruthy();
	// journal/npcs/ reads with the kind's French label
	expect(getByText("PNJ/")).toBeTruthy();
});

test("World scope never shows the Campaign-only folders", () => {
	const { queryByText } = render(
		<EntryTree
			entries={entries}
			locks={[]}
			meId="u1"
			onSelect={() => {}}
			onCreate={() => {}}
		/>,
	);
	expect(queryByText("Campagne")).toBeNull();
	expect(queryByText("Personnages")).toBeNull();
});

test("an ended Campaign offers no entry creation", () => {
	const { queryAllByRole } = render(
		<EntryTree
			entries={campaignEntries}
			locks={[]}
			meId="u1"
			scope="campaign"
			readOnly
			onSelect={() => {}}
			onCreate={() => {}}
		/>,
	);
	expect(queryAllByRole("button", { name: /Entrée/ })).toHaveLength(0);
});

test("Entries waiting for an Author show a badge with their count", () => {
	const { getByRole, queryAllByRole } = render(
		<EntryTree
			entries={campaignEntries}
			locks={[]}
			meId="u1"
			scope="campaign"
			waiting={{ "npcs/aldric.md": 2, "places/forge.md": 1 }}
			onSelect={() => {}}
			onCreate={() => {}}
		/>,
	);
	expect(
		getByRole("img", { name: "2 éléments en attente d'un Auteur" }).textContent,
	).toBe("2");
	expect(
		getByRole("img", { name: "1 élément en attente d'un Auteur" }).textContent,
	).toBe("1");
	expect(
		queryAllByRole("img", { name: /en attente d'un Auteur/ }),
	).toHaveLength(2);
});
