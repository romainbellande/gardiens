import { router } from "../index";
import { adventureRouter } from "./adventure";
import { characterRouter } from "./character";
import { loreRouter } from "./lore";
import { playerRouter } from "./player";

export const appRouter = router({
	adventure: adventureRouter,
	character: characterRouter,
	lore: loreRouter,
	player: playerRouter,
});
export type AppRouter = typeof appRouter;
