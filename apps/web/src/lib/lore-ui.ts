import { KINDS, type Kind } from "@gardiens/lore/kinds";

/** French labels of the fixed kind folders (paths stay English). */
export const KIND_LABELS: Record<Kind | "journal", string> = {
	world: "Monde",
	places: "Lieux",
	npcs: "PNJ",
	factions: "Factions",
	story: "Intrigues",
	items: "Objets",
	journal: "Journal",
};

export const FOLDER_ORDER = [...KINDS, "journal"] as const;
export type Folder = (typeof FOLDER_ORDER)[number];

export type EntryRow = {
	path: string;
	folder: string;
	title: string;
	protected: boolean;
};

export type TreeNode = {
	name: string;
	path: string;
	entry?: EntryRow;
	children: TreeNode[];
};

export type Tree = {
	overview?: EntryRow;
	folders: { folder: Folder; label: string; nodes: TreeNode[] }[];
};

/** Group Entries under the fixed kind folders (always shown), free subfolders nested below. */
export function buildTree(entries: EntryRow[]): Tree {
	const folders = FOLDER_ORDER.map((folder) => ({
		folder,
		label: KIND_LABELS[folder],
		nodes: [] as TreeNode[],
	}));
	let overview: EntryRow | undefined;
	for (const entry of entries) {
		if (entry.path === "overview.md") {
			overview = entry;
			continue;
		}
		const [top, ...rest] = entry.path.split("/") as [string, ...string[]];
		const root = folders.find((f) => f.folder === top);
		if (!root) continue;
		let level = root.nodes;
		let acc = top;
		rest.forEach((segment, i) => {
			acc = `${acc}/${segment}`;
			const last = i === rest.length - 1;
			let node = level.find((n) => n.name === segment);
			if (!node) {
				node = { name: segment, path: acc, children: [] };
				level.push(node);
			}
			if (last) node.entry = entry;
			level = node.children;
		});
	}
	const sort = (nodes: TreeNode[]) => {
		nodes.sort(
			(a, b) =>
				Number(!!a.entry && !a.children.length) -
					Number(!!b.entry && !b.children.length) ||
				a.name.localeCompare(b.name),
		);
		for (const n of nodes) sort(n.children);
	};
	for (const f of folders) sort(f.nodes);
	return { overview, folders };
}

export function slugify(text: string): string {
	return text
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

/** `places` + "Vieille Forge" -> `places/vieille-forge.md`; "sud/Port Roc" adds a free subfolder. */
export function entryPath(folder: string, name: string): string | undefined {
	const segments = name
		.split("/")
		.map(slugify)
		.filter((s) => s !== "");
	return segments.length ? `${folder}/${segments.join("/")}.md` : undefined;
}

const TEMPLATES: Record<string, string> = {
	world: "## Présentation\n\n## Règles et ambiance\n",
	places: "## Description\n\n## Habitants\n\n## Secrets\n",
	npcs: "## Apparence\n\n## Personnalité\n\n## Motivations\n",
	factions: "## But\n\n## Membres\n\n## Alliés et rivaux\n",
	story: "## Contexte\n\n## Étapes\n\n## Dénouements possibles\n",
	items: "## Description\n\n## Pouvoirs\n",
};

/** Suggested body of a new Entry of that kind (a hint, never validated). */
export const templateFor = (folder: string): string => TEMPLATES[folder] ?? "";

export const titleFromPath = (path: string): string => {
	const last = (path.split("/").pop() ?? "").replace(/\.md$/, "");
	const words = last.replace(/-/g, " ");
	return words.charAt(0).toUpperCase() + words.slice(1);
};
