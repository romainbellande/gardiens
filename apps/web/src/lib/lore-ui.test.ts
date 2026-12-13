import { expect, test } from "bun:test";

import { buildTree, entryPath, KIND_LABELS, slugify } from "./lore-ui";

const row = (path: string) => ({
	path,
	folder: path.split("/")[0] as string,
	title: path,
	protected: false,
});

test("tree shows every kind with French labels and nests free subfolders", () => {
	const tree = buildTree([
		row("overview.md"),
		row("npcs/aldric.md"),
		row("npcs/guilde/maitre.md"),
		row("journal/npcs/note.md"),
	]);
	expect(tree.overview?.path).toBe("overview.md");
	expect(tree.folders.map((f) => f.label)).toEqual([
		"Monde",
		"Lieux",
		"PNJ",
		"Factions",
		"Intrigues",
		"Objets",
		"Journal",
	]);
	const npcs = tree.folders.find((f) => f.folder === "npcs");
	expect(npcs?.nodes.map((n) => n.name)).toEqual(["guilde", "aldric.md"]);
	expect(npcs?.nodes[0]?.children[0]?.entry?.path).toBe(
		"npcs/guilde/maitre.md",
	);
	expect(KIND_LABELS.places).toBe("Lieux");
});

test("slugify and entryPath produce valid kebab-case paths", () => {
	expect(slugify("Vieille Forge d'Éole")).toBe("vieille-forge-d-eole");
	expect(entryPath("places", "Sud/Port Roc")).toBe("places/sud/port-roc.md");
	expect(entryPath("places", "  ")).toBeUndefined();
});
