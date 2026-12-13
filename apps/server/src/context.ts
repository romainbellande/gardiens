import type { Context as ApiContext } from "@gardiens/api/context";
import type { Context as HonoContext } from "hono";

import {
	auth,
	campaignLore,
	campaignSessions,
	db,
	gm,
	lore,
	rounds,
	scribe,
	sessions,
} from "./services";

export type CreateContextOptions = {
	context: HonoContext;
};

export async function createContext({
	context,
}: CreateContextOptions): Promise<ApiContext> {
	const session = await auth.api.getSession({
		headers: context.req.raw.headers,
	});
	return {
		db,
		gm,
		lore,
		sessions,
		campaignLore,
		campaignSessions,
		scribe,
		rounds,
		session,
	};
}

export type Context = Awaited<ReturnType<typeof createContext>>;
