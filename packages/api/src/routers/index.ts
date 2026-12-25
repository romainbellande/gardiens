import { router } from "../index";
import { loreRouter } from "./lore";
import { playerRouter } from "./player";

export const appRouter = router({
	lore: loreRouter,
	player: playerRouter,
});
export type AppRouter = typeof appRouter;
