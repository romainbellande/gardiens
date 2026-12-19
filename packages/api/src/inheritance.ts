import { inheritanceConflict } from "@gardiens/db/schema/promotion";
import type { Holder } from "@gardiens/lore";

import type { Context } from "./context";

/** Who commits Inheritance when no Author triggered it: the Round loop. */
export const inheritanceHolder: Holder = {
	id: "gardiens:inheritance",
	name: "Gardiens",
	email: "inheritance@gardiens.local",
};

/**
 * Bring the World's new commits into a Campaign, storing every conflict as an Author item. The
 * Campaign keeps its text on a conflict. Runs between Rounds, or when an Author asks for it.
 */
export async function inheritCampaign(
	deps: Pick<Context, "db" | "sessions">,
	campaignId: string,
	holder: Holder = inheritanceHolder,
) {
	const result = await deps.sessions.inherit(campaignId, holder);
	for (const c of result.conflicts)
		await deps.db.insert(inheritanceConflict).values({
			id: crypto.randomUUID(),
			campaignId,
			path: c.path,
			before: c.before,
			world: c.world,
			campaignText: c.campaign,
			at: c.at,
		});
	return result;
}
