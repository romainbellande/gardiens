/**
 * Curated non-SRD names (issue #9, ADR 0002): product, setting and creature names that
 * SRD 5.2.1 does not license. A Lore write that hits one is rejected and the GM rewrites it; a
 * Narration that hits one has already streamed, so it is flagged for an Author to review and
 * acknowledge, and never blocks play.
 */
export const SRD_DENYLIST: readonly string[] = [
	// creatures that are not in the SRD
	"beholder",
	"tyrannoeil",
	"mind flayer",
	"illithid",
	"flagelleur mental",
	"displacer beast",
	"carrion crawler",
	"umber hulk",
	"githyanki",
	"githzerai",
	"yuan-ti",
	"kenku",
	"tabaxi",
	"aarakocra",
	"warforged",
	"slaad",
	"modron",
	"neogi",
	"kuo-toa",
	// settings and campaigns
	"forgotten realms",
	"royaumes oublies",
	"faerun",
	"waterdeep",
	"neverwinter",
	"baldur's gate",
	"greyhawk",
	"eberron",
	"ravenloft",
	"dragonlance",
	"dark sun",
	"spelljammer",
	// named characters and spells of the books
	"strahd",
	"drizzt",
	"elminster",
	"vecna",
	"mordenkainen",
	"bigby",
	"tasha",
	"otiluke",
	"tenser",
];

/** Lowercase, strip accents, fold ligatures so "Tyrannœil" matches "tyrannoeil". */
export function fold(text: string): string {
	return text
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.replace(/œ/g, "oe")
		.replace(/æ/g, "ae")
		.replace(/[’‘]/g, "'")
		.toLowerCase();
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type DenylistHit = { term: string; excerpt: string };

/** Compile once: whole-word match, optional plural `s`, accent- and case-insensitive. */
export function denylistScanner(terms: readonly string[] = SRD_DENYLIST) {
	const compiled = terms.map((term) => ({
		term,
		re: new RegExp(
			`(?<![\\p{L}\\p{N}])${escapeRe(fold(term)).replace(/ /g, "\\s+")}s?(?![\\p{L}\\p{N}])`,
			"u",
		),
	}));
	return (text: string): DenylistHit[] => {
		const folded = fold(text);
		const hits: DenylistHit[] = [];
		for (const { term, re } of compiled) {
			const m = re.exec(folded);
			if (!m) continue;
			// fold() keeps string length except for ligatures; excerpt is best-effort context.
			const at = Math.max(0, m.index - 30);
			hits.push({ term, excerpt: text.slice(at, m.index + m[0].length + 30) });
		}
		return hits;
	};
}

export const scanDenylist = denylistScanner();
