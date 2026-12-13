/** « 1:59 » for a number of seconds, never below zero. */
export function clock(seconds: number): string {
	const s = Math.max(0, Math.ceil(seconds));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Whole seconds left before `deadline`, measured on the server's clock (`serverNow` at fetch time). */
export function secondsLeft(
	deadline: number,
	serverNow: number,
	fetchedAt: number,
	now: number,
): number {
	return Math.max(0, (deadline - serverNow - (now - fetchedAt)) / 1000);
}

/** The ready button agrees with the Character's « il / elle »; neutral when it is not set. */
export function readyLabel(pronoun: "il" | "elle" | null | undefined): string {
	if (pronoun === "elle") return "Je suis prête";
	if (pronoun === "il") return "Je suis prêt";
	return "Je suis prêt·e";
}

export type Inline =
	| { type: "text"; text: string }
	| { type: "strong"; text: string }
	| { type: "em"; text: string }
	/** A link to another Entry: `path` has no leading slash. */
	| { type: "link"; text: string; path: string };

const INLINE =
	/\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]*)\]\(\/?([^)\s#]+\.md)(?:#[^)\s]*)?\)|\[([^\]]*)\]\([^)]*\)/g;

/**
 * The small slice of Markdown a Journal Entry uses: bold, italic and links to other Entries. Any
 * other link keeps its text and loses its target, so a Journal never sends a Player elsewhere.
 */
export function parseInline(source: string): Inline[] {
	const out: Inline[] = [];
	let last = 0;
	for (const m of source.matchAll(INLINE)) {
		if (m.index > last)
			out.push({ type: "text", text: source.slice(last, m.index) });
		if (m[1] !== undefined) out.push({ type: "strong", text: m[1] });
		else if (m[2] !== undefined) out.push({ type: "em", text: m[2] });
		else if (m[4] !== undefined)
			out.push({ type: "link", text: m[3] ?? "", path: m[4] });
		else out.push({ type: "text", text: m[5] ?? "" });
		last = m.index + m[0].length;
	}
	if (last < source.length)
		out.push({ type: "text", text: source.slice(last) });
	return out;
}

export type Block =
	| { type: "heading"; text: string }
	| { type: "paragraph"; text: string }
	| { type: "list"; items: string[] };

/** Blank-line separated blocks: headings (`#`), bullet lists (`-`) and paragraphs. */
export function parseBlocks(body: string): Block[] {
	return body
		.split(/\n{2,}/)
		.map((chunk) => chunk.trim())
		.filter(Boolean)
		.map((chunk): Block => {
			const heading = /^#{1,6}\s+(.*)$/.exec(chunk);
			if (heading && !chunk.includes("\n"))
				return { type: "heading", text: heading[1] ?? "" };
			const lines = chunk.split("\n");
			if (lines.every((l) => /^\s*[-*]\s+/.test(l)))
				return {
					type: "list",
					items: lines.map((l) => l.replace(/^\s*[-*]\s+/, "")),
				};
			return { type: "paragraph", text: lines.join(" ") };
		});
}

/** HP as a fraction for the bar, kept inside 0..1. */
export const hpRatio = (hp: number, maxHp: number) =>
	maxHp <= 0 ? 0 : Math.min(1, Math.max(0, hp / maxHp));

/** French names of the SRD conditions the GM may apply. */
export const CONDITION_LABELS: Record<string, string> = {
	blinded: "Aveuglé",
	charmed: "Charmé",
	deafened: "Assourdi",
	frightened: "Effrayé",
	grappled: "Agrippé",
	incapacitated: "Neutralisé",
	invisible: "Invisible",
	paralyzed: "Paralysé",
	petrified: "Pétrifié",
	poisoned: "Empoisonné",
	prone: "À terre",
	restrained: "Entravé",
	stunned: "Étourdi",
	unconscious: "Inconscient",
};
