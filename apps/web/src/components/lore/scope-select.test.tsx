import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";

import { ScopeSelect } from "./scope-select";

afterEach(cleanup);

const campaigns = [
	{ id: "c1", name: "Hiver", status: "active" },
	{ id: "c2", name: "Été", status: "ended" },
];

test("scope select offers the World and each Campaign, flagging ended ones", () => {
	const { getByLabelText, getByRole } = render(
		<ScopeSelect
			worldName="Eldoria"
			campaigns={campaigns}
			onChange={() => {}}
		/>,
	);
	expect((getByLabelText("Portée") as HTMLSelectElement).value).toBe("");
	expect(getByRole("option", { name: "Monde : Eldoria" })).toBeTruthy();
	expect(getByRole("option", { name: "Campagne : Hiver" })).toBeTruthy();
	expect(
		getByRole("option", { name: "Campagne : Été (terminée)" }),
	).toBeTruthy();
});

test("switching scope reports the Campaign id, and the World as undefined", () => {
	const seen: (string | undefined)[] = [];
	const { getByLabelText } = render(
		<ScopeSelect
			worldName="Eldoria"
			campaigns={campaigns}
			value="c1"
			onChange={(id) => seen.push(id)}
		/>,
	);
	const select = getByLabelText("Portée");
	fireEvent.change(select, { target: { value: "c2" } });
	fireEvent.change(select, { target: { value: "" } });
	expect(seen).toEqual(["c2", undefined]);
});
