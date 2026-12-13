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
