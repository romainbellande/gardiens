import { router } from "../index";
import { campaignRouter } from "./campaign";
import { characterRouter } from "./character";
import { promotionRouter } from "./promotion";
import { worldRouter } from "./world";

export const appRouter = router({
	campaign: campaignRouter,
	character: characterRouter,
	promotion: promotionRouter,
	world: worldRouter,
});
export type AppRouter = typeof appRouter;
