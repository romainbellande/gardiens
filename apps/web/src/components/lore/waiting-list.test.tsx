import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, within } from "@testing-library/react";

import { type WaitingItem, WaitingList } from "./waiting-list";

afterEach(cleanup);

const items: WaitingItem[] = [
	{
		id: "c1",
		type: "inheritance-conflict",
		path: "npcs/aldric.md",
		before: ["Aldric est forgeron."],
		world: ["Aldric est maître forgeron."],
		campaign: ["Aldric est mort."],
	},
	{
		id: "c2",
		type: "inheritance-conflict",
		path: "places/forge.md",
		before: [],
		world: ["La forge brûle."],
		campaign: ["La forge est froide."],
	},
];

const props = (over = {}) => ({
	items,
	count: items.length,
	readOnly: false,
	busy: false,
	onKeep: () => {},
	onTake: () => {},
	onOpen: () => {},
	...over,
});

test("lists every open item with the total count and both texts", () => {
	const { getByRole, getAllByRole, getByText } = render(
		<WaitingList {...props()} />,
	);
	expect(
		getByRole("heading", { name: /En attente d'un Auteur/ }).textContent,
	).toContain("2");
	expect(getAllByRole("listitem")).toHaveLength(2);
	expect(getByText("Aldric est mort.")).toBeTruthy();
	expect(getByText("Aldric est maître forgeron.")).toBeTruthy();
});

test("Keep and Take target the item they belong to", () => {
	const kept: string[] = [];
	const taken: string[] = [];
	const { getAllByRole } = render(
		<WaitingList
			{...props({
				onKeep: (id: string) => kept.push(id),
				onTake: (id: string) => taken.push(id),
			})}
		/>,
	);
	const second = getAllByRole("listitem")[1] as HTMLElement;
	fireEvent.click(
		within(second).getByRole("button", {
			name: "Garder le texte de la Campagne",
		}),
	);
	const first = getAllByRole("listitem")[0] as HTMLElement;
	fireEvent.click(
		within(first).getByRole("button", { name: "Prendre le texte du Monde" }),
	);
	expect(kept).toEqual(["c2"]);
	expect(taken).toEqual(["c1"]);
});

test("an ended Campaign shows its items but cannot resolve them", () => {
	const { getAllByRole, getByText } = render(
		<WaitingList {...props({ readOnly: true })} />,
	);
	expect(getAllByRole("listitem")).toHaveLength(2);
	expect(getByText(/Campagne terminée/)).toBeTruthy();
	for (const name of [
		"Garder le texte de la Campagne",
		"Prendre le texte du Monde",
	])
		for (const button of getAllByRole("button", { name }))
			expect((button as HTMLButtonElement).disabled).toBe(true);
});

test("an empty list says nothing is waiting", () => {
	const { getByText } = render(
		<WaitingList {...props({ items: [], count: 0 })} />,
	);
	expect(getByText("Rien n'attend un Auteur.")).toBeTruthy();
});
