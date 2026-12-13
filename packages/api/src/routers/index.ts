import { router } from "../index";
import { campaignRouter } from "./campaign";
import { characterRouter } from "./character";
import { promotionRouter } from "./promotion";
import { roundRouter } from "./round";
import { worldRouter } from "./world";

export const appRouter = router({
	campaign: campaignRouter,
	character: characterRouter,
	promotion: promotionRouter,
	round: roundRouter,
	world: worldRouter,
});
export type AppRouter = typeof appRouter;
