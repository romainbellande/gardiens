import { afterEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";

import { IndexTierWarning } from "./index-tier-warning";

afterEach(cleanup);

// ~100 characters a line: 900 entries is well over 20 000 tokens.
const entries = (n: number) =>
	Array.from({ length: n }, (_, i) => ({
		path: `npcs/pnj-${i}.md`,
		folder: "npcs",
		title: `Personnage numéro ${i}`,
		summary: "Un résumé d'une ligne qui occupe de la place dans l'index du MJ",
		protected: false,
	}));

test("a Campaign workspace warns when the index is in the folder tier", () => {
	const { getByRole } = render(
		<IndexTierWarning scope="campaign" entries={entries(900)} />,
	);
	expect(getByRole("status").textContent).toContain("dossiers");
});

test("a World workspace stays silent however big it is", () => {
	const { queryByRole } = render(
		<IndexTierWarning scope="world" entries={entries(900)} />,
	);
	expect(queryByRole("status")).toBeNull();
});

test("a Campaign below the budget shows nothing", () => {
	const { queryByRole } = render(
		<IndexTierWarning scope="campaign" entries={entries(10)} />,
	);
	expect(queryByRole("status")).toBeNull();
});
