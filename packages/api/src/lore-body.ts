/**
 * The sections every Lore body must have. Headings are French, like the Lore.
 */
type SectionRule = {
	heading: string;
	/** Written "### Lieu : Le port". Names are unique unless `mayRepeat`. */
	named?: boolean;
	mayRepeat?: boolean;
	/** How many are needed. One by default. */
	min?: number;
	max?: number;
	/** Labelled lines it must have, such as "**But :** retrouver sa barque." */
	fields?: string[];
	/** Only groups its sub-sections, so it needs no text of its own. */
	groupOnly?: boolean;
	sections?: SectionRule[];
};

const LOCATION = "Lieu";
const CLUE = "Indice";

const BODY: SectionRule[] = [
	{
		heading: "Conflit principal",
		groupOnly: true,
		sections: [{ heading: "Antagoniste", named: true }, { heading: "Enjeux" }],
	},
	{
		heading: "Région",
		named: true,
		groupOnly: true,
		sections: [
			{
				heading: LOCATION,
				named: true,
				min: 4,
				max: 6,
				sections: [
					{
						heading: "PNJ",
						named: true,
						max: 2,
						fields: ["But", "Secret"],
					},
					{ heading: "Dangers" },
					{ heading: "Récompenses" },
				],
			},
		],
	},
	{
		heading: "Factions",
		groupOnly: true,
		sections: [
			{ heading: "Faction", named: true, min: 2, max: 2, fields: ["But"] },
		],
	},
	{
		heading: "Règle spéciale",
		named: true,
		sections: [{ heading: "Limite" }],
	},
	{
		heading: "Objets clés",
		groupOnly: true,
		sections: [{ heading: "Objet", named: true, min: 3, max: 5 }],
	},
	{
		heading: "Passé",
		sections: [
			{
				heading: CLUE,
				named: true,
				mayRepeat: true,
				min: 2,
				max: Number.POSITIVE_INFINITY,
			},
		],
	},
	{ heading: "Mystère" },
];

type Section = {
	depth: number;
	/** As written, to quote it in messages: "### Lieu : Le port". */
	source: string;
	heading: string;
	name: string;
	text: string;
	sections: Section[];
};

/** Everything that keeps a Lore body from having the required structure. */
export function findBodyProblems(body: string): string[] {
	const root = parseSections(body);
	return [...checkSections(root, BODY), ...checkClueLocations(root)];
}

function parseSections(body: string): Section {
	const root: Section = {
		// Sections start at "##": the title of the Lore is in the frontmatter.
		depth: 1,
		source: "",
		heading: "",
		name: "",
		text: "",
		sections: [],
	};
	const open = [root];
	for (const line of body.split("\n")) {
		const match = /^(#{1,6})\s+(.*\S)\s*$/.exec(line);
		if (!match) {
			const current = open.at(-1) ?? root;
			current.text += `${line}\n`;
			continue;
		}
		const [source, hashes = "", title = ""] = match;
		const depth = hashes.length;
		while (open.length > 1 && (open.at(-1)?.depth ?? 0) >= depth) open.pop();
		const [heading = "", ...name] = title.split(":");
		const section: Section = {
			depth,
			source: source.trim(),
			heading: heading.trim(),
			name: name.join(":").trim(),
			text: "",
			sections: [],
		};
		open.at(-1)?.sections.push(section);
		open.push(section);
	}
	return root;
}

function checkSections(parent: Section, rules: SectionRule[]): string[] {
	const problems: string[] = [];
	const depth = parent.depth + 1;
	const where = parent.source && ` in "${parent.source}"`;
	const unexpected = new Set(parent.sections);

	for (const rule of rules) {
		const found = parent.sections.filter(
			(section) => section.depth === depth && section.heading === rule.heading,
		);
		const { min = 1 } = rule;
		const { max = min } = rule;
		if (found.length < min || found.length > max) {
			problems.push(
				`needs ${formatCount(min, max)} "${"#".repeat(depth)} ${rule.heading}"${where}, found ${found.length}`,
			);
		}
		const names = new Set<string>();
		for (const section of found) {
			unexpected.delete(section);
			if (rule.named && !section.name) {
				problems.push(
					`"${section.source}"${where} needs a name, as in "${section.source} : …"`,
				);
			} else if (rule.named && !rule.mayRepeat && names.has(section.name)) {
				problems.push(`"${section.source}" appears more than once${where}`);
			}
			names.add(section.name);
			problems.push(...checkSection(section, rule, where));
		}
	}
	for (const section of unexpected) {
		problems.push(`unexpected heading "${section.source}"${where}`);
	}
	return problems;
}

function formatCount(min: number, max: number) {
	if (min === max) return `${min}`;
	return max === Number.POSITIVE_INFINITY
		? `at least ${min}`
		: `${min} to ${max}`;
}

function checkSection(section: Section, rule: SectionRule, where: string) {
	const problems: string[] = [];
	if (!rule.groupOnly && !section.text.trim()) {
		problems.push(`"${section.source}"${where} has no text`);
	}
	for (const field of rule.fields ?? []) {
		if (!hasField(section.text, field)) {
			problems.push(
				`"${section.source}"${where} needs a line starting with "**${field} :**"`,
			);
		}
	}
	return [...problems, ...checkSections(section, rule.sections ?? [])];
}

function hasField(text: string, field: string) {
	return text
		.split("\n")
		.some((line) => new RegExp(`^\\*\\*${field}\\s*:\\*\\*\\s*\\S`).test(line));
}

/** A clue names the location where it is found, and one place is not enough. */
function checkClueLocations(root: Section): string[] {
	const namesOf = (group: string, heading: string) =>
		root.sections
			.filter((section) => section.heading === group)
			.flatMap(({ sections }) => sections)
			.filter((section) => section.heading === heading && section.name)
			.map(({ name }) => name);

	const locations = namesOf("Région", LOCATION);
	const clues = namesOf("Passé", CLUE);
	const problems = clues
		.filter((name) => !locations.includes(name))
		.map((name) => `"### ${CLUE} : ${name}" does not name a "${LOCATION}"`);
	if (clues.length > 1 && new Set(clues).size === 1) {
		problems.push(
			`every "### ${CLUE}" is in the same "${LOCATION}", spread them over at least two`,
		);
	}
	return problems;
}
