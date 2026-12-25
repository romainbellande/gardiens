import { router } from "../index";
import { characterRouter } from "./character";
import { loreRouter } from "./lore";
import { playerRouter } from "./player";

export const appRouter = router({
	character: characterRouter,
	lore: loreRouter,
	player: playerRouter,
});
export type AppRouter = typeof appRouter;
