import { router } from "../index";
import { campaignRouter } from "./campaign";
import { characterRouter } from "./character";
import { worldRouter } from "./world";

export const appRouter = router({
	campaign: campaignRouter,
	character: characterRouter,
	world: worldRouter,
});
export type AppRouter = typeof appRouter;
