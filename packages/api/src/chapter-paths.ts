/**
 * Follows the links once each, so its time does not depend on the number of
 * paths, which can double with every Event. For each Event reached, gives the
 * shortest path to it, the longest, and one with the most fights.
 */
export function explore(
	start: string,
	linksOf: (id: string) => string[],
	isFight: (id: string) => boolean,
) {
	const loops: string[][] = [];
	/** What was reached, each id before those it leads to, loops aside. */
	const order: string[] = [];
	const trail: string[] = [];
	const seen = new Set<string>();
	const visit = (id: string) => {
		seen.add(id);
		trail.push(id);
		for (const next of linksOf(id)) {
			const loopStart = trail.indexOf(next);
			if (loopStart >= 0) loops.push([...trail.slice(loopStart), next]);
			else if (!seen.has(next)) visit(next);
		}
		trail.pop();
		order.unshift(id);
	};
	visit(start);

	const position = new Map(order.map((id, index) => [id, index]));
	const countFights = (path: string[]) => path.filter(isFight).length;
	const paths = new Map([
		[start, { shortest: [start], longest: [start], hardest: [start] }],
	]);
	for (const [index, id] of order.entries()) {
		const here = paths.get(id);
		if (!here) continue;
		for (const next of linksOf(id)) {
			// The link that closes a loop.
			if ((position.get(next) ?? 0) <= index) continue;
			const known = paths.get(next);
			const shortest = [...here.shortest, next];
			const longest = [...here.longest, next];
			const hardest = [...here.hardest, next];
			paths.set(next, {
				shortest:
					known && known.shortest.length <= shortest.length
						? known.shortest
						: shortest,
				longest:
					known && known.longest.length >= longest.length
						? known.longest
						: longest,
				hardest:
					known && countFights(known.hardest) >= countFights(hardest)
						? known.hardest
						: hardest,
			});
		}
	}
	return { loops, paths };
}

/** Tells whether the story can go from one Event to another, or is already there. */
export function traceReach(linksOf: (id: string) => string[]) {
	const reached = new Map<string, Set<string>>();
	return (from: string, to: string) => {
		let ahead = reached.get(from);
		if (!ahead) {
			ahead = new Set([from]);
			// A Set also goes through what is added on the way.
			for (const id of ahead) for (const next of linksOf(id)) ahead.add(next);
			reached.set(from, ahead);
		}
		return ahead.has(to);
	};
}
