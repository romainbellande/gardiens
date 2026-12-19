import { router } from "../index";
import { campaignRouter } from "./campaign";
import { characterRouter } from "./character";
import { historyRouter } from "./history";
import { journalRouter } from "./journal";
import { promotionRouter } from "./promotion";
import { roundRouter } from "./round";
import { scribeRouter } from "./scribe";
import { worldRouter } from "./world";

export const appRouter = router({
	campaign: campaignRouter,
	character: characterRouter,
	history: historyRouter,
	journal: journalRouter,
	promotion: promotionRouter,
	round: roundRouter,
	scribe: scribeRouter,
	world: worldRouter,
});
export type AppRouter = typeof appRouter;
