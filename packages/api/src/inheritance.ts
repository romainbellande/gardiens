import { inheritanceConflict } from "@gardiens/db/schema/promotion";
import type { Holder } from "@gardiens/lore";

import type { Context } from "./context";

/** Who commits Inheritance when no Author triggered it: the Round loop. */
const inheritanceHolder: Holder = {
	id: "gardiens:inheritance",
	name: "Gardiens",
	email: "inheritance@gardiens.local",
};

/**
 * Bring the World's new commits into a Campaign, storing every conflict as an Author item. The
 * Campaign keeps its text on a conflict. Runs between Rounds, or when an Author asks for it.
 * The conflicts are stored in one transaction before Lore moves its inherited ref, so a failed
 * store flags them again at the next Inheritance instead of losing them.
 */
export function inheritCampaign(
	deps: Pick<Context, "db" | "sessions">,
	campaignId: string,
	holder: Holder = inheritanceHolder,
) {
	return deps.sessions.inherit(campaignId, holder, (conflicts) =>
		deps.db.transaction(async (tx) => {
			for (const c of conflicts)
				await tx.insert(inheritanceConflict).values({
					id: crypto.randomUUID(),
					campaignId,
					path: c.path,
					before: c.before,
					world: c.world,
					campaignText: c.campaign,
					at: c.at,
				});
		}),
	);
}
