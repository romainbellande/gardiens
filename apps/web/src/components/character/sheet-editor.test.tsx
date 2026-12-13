import { afterEach, expect, test } from "bun:test";
import { EMPTY_PROFILE, recommendedBuild } from "@gardiens/rules";
import { cleanup, render } from "@testing-library/react";

import { SheetEditor } from "./sheet-editor";

afterEach(cleanup);

const props = {
	initialBuild: recommendedBuild("fighter", "soldier", "human"),
	initialProfile: EMPTY_PROFILE,
	validated: false,
	saving: false,
	onSave: () => {},
	onValidate: () => {},
};

test("the sheet shows computed stats and what is still missing", () => {
	const { container, getByText } = render(
		<SheetEditor {...props} locked={false} />,
	);
	expect(container.textContent).toContain("PV 12");
	expect(container.textContent).toContain("CA 18");
	expect(getByText("name")).toBeTruthy();
	expect(getByText("origins")).toBeTruthy();
});

test("after Campaign start only reactions and prepared spells stay editable", () => {
	const { container } = render(<SheetEditor {...props} locked />);
	expect(container.textContent).toContain("La Campagne a commencé");
	expect((container.querySelector("#name") as HTMLInputElement).disabled).toBe(
		true,
	);
	expect(
		(container.querySelector("#score-str") as HTMLSelectElement).disabled,
	).toBe(true);
});
