/** Root-relative markdown links between Entries: `[text](/places/ville.md)` or `...md#ancre`. */
const LINK = /(\[[^\]]*\]\()\/([^)\s#]+\.md)(#[^)\s]*)?(\))/g;
const ABOUT_LINE = /^(about:[ \t]*["']?)([^"'\n]+)(["']?[ \t]*)$/m;

/** Distinct Entry paths (no leading slash) the content links to, plus its `about:` target. */
export function extractLinks(content: string): string[] {
	const found = new Set<string>();
	for (const m of content.matchAll(LINK)) found.add(m[2] as string);
	const about = ABOUT_LINE.exec(content)?.[2];
	if (about) found.add(about.trim());
	return [...found];
}

/** Point every link to `from` at `to`. Returns the new content and how many links changed. */
export function rewriteLinks(
	content: string,
	from: string,
	to: string,
): { content: string; count: number } {
	let count = 0;
	let out = content.replace(
		LINK,
		(whole, open: string, path: string, anchor: string | undefined, close) => {
			if (path !== from) return whole;
			count++;
			return `${open}/${to}${anchor ?? ""}${close}`;
		},
	);
	out = out.replace(ABOUT_LINE, (whole, open, path, close) => {
		if (path.trim() !== from) return whole;
		count++;
		return `${open}${to}${close}`;
	});
	return { content: out, count };
}

export function wordCount(text: string): number {
	const t = text.trim();
	return t === "" ? 0 : t.split(/\s+/).length;
}
