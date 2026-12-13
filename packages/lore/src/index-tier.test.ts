import { describe, expect, test } from "bun:test";

import { buildLoreIndex, indexLine } from "./index-tier";
import type { EntrySummary } from "./store";

const entry = (
	path: string,
	over: Partial<EntrySummary> = {},
): EntrySummary => ({
	path,
	folder: path.split("/")[0] ?? path,
	title: path,
	summary: "Un résumé",
	protected: false,
	...over,
});

const many = (n: number) =>
	Array.from({ length: n }, (_, i) => entry(`npcs/pnj-${i}.md`));

describe("buildLoreIndex", () => {
	test("below the budget: one line per Entry, Protected marked", () => {
		const entries = [
			entry("npcs/a.md"),
			entry("npcs/b.md", { protected: true }),
		];
		const index = buildLoreIndex(entries, 1_000);
		expect(index.tier).toBe("full");
		expect(index.text).toBe(entries.map(indexLine).join("\n"));
		expect(index.text).toContain("PROTÉGÉ");
	});

	test("overview and Campaign Summary are not indexed", () => {
		const index = buildLoreIndex(
			[entry("overview.md"), entry("campaign/so-far.md"), entry("npcs/a.md")],
			1_000,
		);
		expect(index.text).not.toContain("overview.md");
		expect(index.text).not.toContain("so-far");
	});

	test("above the budget: folder tier with counts and a truncation notice", () => {
		const entries = [...many(30), entry("places/nord/x.md")];
		const index = buildLoreIndex(entries, 50);
		expect(index.tier).toBe("folder");
		expect(index.text).toContain("Index tronqué");
		expect(index.text).toContain("- npcs/ | 30 entrées");
		expect(index.text).toContain("- places/nord/ | 1 entrée");
		expect(index.text).not.toContain("pnj-3.md");
	});

	test("Protected Entries are listed in full in both tiers and do not count", () => {
		const secret = entry("npcs/aldric.md", {
			protected: true,
			summary: "x".repeat(4_000),
		});
		expect(buildLoreIndex([secret], 50).tier).toBe("full");
		const index = buildLoreIndex([secret, ...many(30)], 50);
		expect(index.tier).toBe("folder");
		expect(index.text).toContain(indexLine(secret));
	});

	test("the threshold is the budget: exactly at it stays full", () => {
		const entries = many(3);
		const { unprotectedTokens } = buildLoreIndex(entries);
		expect(buildLoreIndex(entries, unprotectedTokens).tier).toBe("full");
		expect(buildLoreIndex(entries, unprotectedTokens - 1).tier).toBe("folder");
	});
});
