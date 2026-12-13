import { router } from "../index";
import { characterRouter } from "./character";
import { worldRouter } from "./world";

export const appRouter = router({
	character: characterRouter,
	world: worldRouter,
});
export type AppRouter = typeof appRouter;
