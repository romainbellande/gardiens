import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render } from "@testing-library/react";

import { Choice, PageProgress } from "./choice";

afterEach(cleanup);

test("a Choice is a numbered toggle button that reports its selection", () => {
	let picked = 0;
	const { getByRole } = render(
		<Choice
			number={2}
			text="Je me glisse dans son dos."
			title="Roublard"
			detail="dé de vie d8"
			selected={false}
			onPick={() => picked++}
		/>,
	);
	const button = getByRole("button", { name: /Je me glisse dans son dos/ });
	expect(button.getAttribute("type")).toBe("button");
	expect(button.getAttribute("aria-pressed")).toBe("false");
	expect(button.textContent).toContain("2");
	expect(button.textContent).toContain("Roublard : dé de vie d8");
	fireEvent.click(button);
	expect(picked).toBe(1);
});

test("the selected Choice carries a marker that is not colour alone", () => {
	const { getByRole, rerender } = render(
		<Choice
			number={1}
			text="A"
			title="B"
			detail="C"
			selected
			onPick={() => {}}
		/>,
	);
	const button = getByRole("button");
	expect(button.getAttribute("aria-pressed")).toBe("true");
	expect(button.querySelector("[data-slot=choice-marker]")).not.toBeNull();

	rerender(
		<Choice
			number={1}
			text="A"
			title="B"
			detail="C"
			selected={false}
			onPick={() => {}}
		/>,
	);
	expect(button.querySelector("[data-slot=choice-marker]")).toBeNull();
});

test("page progress reads « Page N sur 5 » with decorative pips", () => {
	const { container } = render(<PageProgress current={2} total={5} />);
	expect(container.textContent).toBe("Page 2 sur 5");
	const pips = container.querySelector(".pips");
	expect(pips?.getAttribute("aria-hidden")).toBe("true");
	expect(pips?.children.length).toBe(5);
	expect(pips?.querySelectorAll("[data-on]").length).toBe(2);
});
