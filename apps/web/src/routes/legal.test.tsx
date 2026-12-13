import { afterEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";

import { CC_BY_URL, SRD_ATTRIBUTION_EN, SRD_URL } from "@/lib/legal";
import { Route } from "./legal";

afterEach(cleanup);

test("legal page renders the verbatim attribution and the CC-BY link", () => {
	const Page = Route.options.component as () => React.JSX.Element;
	const { container, getByRole } = render(<Page />);

	expect(container.querySelector("blockquote")?.textContent).toBe(
		SRD_ATTRIBUTION_EN,
	);
	expect(getByRole("link", { name: SRD_URL }).getAttribute("href")).toBe(
		SRD_URL,
	);
	expect(getByRole("link", { name: "CC-BY-4.0" }).getAttribute("href")).toBe(
		CC_BY_URL,
	);
	expect(container.textContent).not.toMatch(/D&D|Dungeons/i);
});
