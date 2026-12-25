import { router } from "../index";
import { playerRouter } from "./player";

export const appRouter = router({
	player: playerRouter,
});
export type AppRouter = typeof appRouter;
