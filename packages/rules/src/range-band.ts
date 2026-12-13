/** The only distance model: no grid, no feet. */
export const RANGE_BANDS = ["engaged", "near", "far"] as const;
export type RangeBand = (typeof RANGE_BANDS)[number];

export function isRangeBand(v: unknown): v is RangeBand {
	return (RANGE_BANDS as readonly unknown[]).includes(v);
}
