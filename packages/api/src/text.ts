/** At least one character that shows, not only blanks and invisible ones. */
export const VISIBLE =
	/[^\s\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/u;

/**
 * A text of several lines, without what does not belong in it. Postgres refuses
 * NUL everywhere, and half a surrogate pair in JSON.
 */
export function cleanText(text: string) {
	return text
		.toWellFormed()
		.replace(/\r\n?/g, "\n")
		.replace(/[^\P{Cc}\n\t]/gu, "")
		.trim();
}

/** The spaces and apostrophes of French, which models only get right at times. */
export function typeset(french: string) {
	return french
		.replace(/ (?=[:;?!»])/g, "\u00a0")
		.replace(/« /g, "«\u00a0")
		.replace(/(?<=\p{L})'(?=\p{L})/gu, "’");
}
