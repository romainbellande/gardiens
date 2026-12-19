import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, within } from "@testing-library/react";

import {
	type PromotionChunkView,
	PromotionReview,
	promotionNotice,
} from "./promotion-review";

afterEach(cleanup);

const clean: PromotionChunkView = {
	id: "c1",
	path: "npcs/aldric.md",
	kind: "change",
	before: ["deux"],
	after: ["DEUX"],
	conflict: null,
};
const conflict: PromotionChunkView = {
	id: "c2",
	path: "places/forge.md",
	kind: "change",
	before: ["trois"],
	after: ["CAMPAIGN"],
	conflict: { reason: "world-changed", world: ["WORLD"] },
};

const props = (over = {}) => ({
	chunks: [clean, conflict],
	ended: false,
	onApply: () => {},
	onResolve: () => {},
	onDismiss: () => {},
	...over,
});

const chunk = (
	getByRole: (r: string, o: object) => HTMLElement,
	path: string,
) => within(getByRole("article", { name: path }));

test("lists each chunk with its before / after text and the World's text of a conflict", () => {
	const { getByRole } = render(<PromotionReview {...props()} />);
	const first = chunk(getByRole, "npcs/aldric.md");
	expect(first.getByText("deux")).toBeTruthy();
	expect(first.getByText("DEUX")).toBeTruthy();
	const second = chunk(getByRole, "places/forge.md");
	expect(second.getByText("WORLD")).toBeTruthy();
	expect(second.getByText(/le Monde a changé ces lignes/)).toBeTruthy();
});

test("a clean chunk applies; 'Not for the World' dismisses that chunk", () => {
	const applied: string[] = [];
	const dismissed: string[] = [];
	const { getByRole } = render(
		<PromotionReview
			{...props({
				onApply: (id: string) => applied.push(id),
				onDismiss: (id: string) => dismissed.push(id),
			})}
		/>,
	);
	const first = chunk(getByRole, "npcs/aldric.md");
	fireEvent.click(first.getByRole("button", { name: "Appliquer au Monde" }));
	fireEvent.click(first.getByRole("button", { name: "Pas pour le Monde" }));
	expect(applied).toEqual(["c1"]);
	expect(dismissed).toEqual(["c1"]);
});

test("a conflict offers no plain apply: only an explicit choice resolves it", () => {
	const resolved: unknown[] = [];
	const { getByRole } = render(
		<PromotionReview
			{...props({
				onResolve: (id: string, choice: unknown) => resolved.push([id, choice]),
			})}
		/>,
	);
	const second = chunk(getByRole, "places/forge.md");
	expect(
		second.queryByRole("button", { name: "Appliquer au Monde" }),
	).toBeNull();
	fireEvent.click(
		second.getByRole("button", { name: "Garder le texte de la Campagne" }),
	);
	fireEvent.click(
		second.getByRole("button", { name: "Prendre le texte du Monde" }),
	);
	fireEvent.click(second.getByRole("button", { name: "Écrire mon texte" }));
	fireEvent.change(second.getByLabelText("Mon texte"), {
		target: { value: "MIX" },
	});
	fireEvent.click(second.getByRole("button", { name: "Appliquer mon texte" }));
	expect(resolved).toEqual([
		["c2", { type: "campaign" }],
		["c2", { type: "world" }],
		["c2", { type: "custom", text: "MIX" }],
	]);
});

test("kept Campaign text is shown as a conflict, never as clean", () => {
	const kept = {
		...clean,
		conflict: { reason: "kept-text" as const, world: ["deux"] },
	};
	const { getByRole } = render(
		<PromotionReview {...props({ chunks: [kept] })} />,
	);
	const only = chunk(getByRole, "npcs/aldric.md");
	expect(only.getByText(/la Campagne a gardé son texte/)).toBeTruthy();
	expect(only.queryByRole("button", { name: "Appliquer au Monde" })).toBeNull();
});

test("an ended Campaign can still promote, but not take the World's text into it", () => {
	const { getByRole } = render(<PromotionReview {...props({ ended: true })} />);
	const first = chunk(getByRole, "npcs/aldric.md");
	expect(
		(
			first.getByRole("button", {
				name: "Appliquer au Monde",
			}) as HTMLButtonElement
		).disabled,
	).toBe(false);
	const second = chunk(getByRole, "places/forge.md");
	expect(
		(
			second.getByRole("button", {
				name: "Prendre le texte du Monde",
			}) as HTMLButtonElement
		).disabled,
	).toBe(true);
});

test("shows the refusal on its chunk, and an empty review says so", () => {
	const { getByRole, rerender, getByText } = render(
		<PromotionReview
			{...props({ notice: { chunkId: "c2", text: "Refusé." } })}
		/>,
	);
	expect(
		chunk(getByRole, "places/forge.md").getByRole("alert").textContent,
	).toBe("Refusé.");
	rerender(<PromotionReview {...props({ chunks: [] })} />);
	expect(getByText(/Rien à promouvoir/)).toBeTruthy();
});

test("explains a lock refusal and text that is no longer found", () => {
	expect(promotionNotice("CONFLICT", "Bob is editing")).toBe(
		"Bob modifie cette entrée : réessayez quand il aura terminé.",
	);
	expect(promotionNotice("CONFLICT", "Ann (another tab) is editing")).toBe(
		"Ann (autre onglet) modifie cette entrée : réessayez quand il aura terminé.",
	);
	expect(
		promotionNotice(
			"BAD_REQUEST",
			"path: npcs/a.md changed since: reload and retry",
		),
	).toBe("Ce texte n'est plus trouvé : la revue a été rechargée.");
	expect(promotionNotice("NOT_FOUND", "Chunk not found")).toBe(
		"Ce texte n'est plus trouvé : la revue a été rechargée.",
	);
	expect(promotionNotice("INTERNAL_SERVER_ERROR", "boom")).toBe("boom");
});
