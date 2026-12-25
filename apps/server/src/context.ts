import type { Context as ApiContext } from "@gardiens/api/context";
import { dice } from "@gardiens/api/dice";
import type { Context as HonoContext } from "hono";
import { lores } from "./lores";
import { rules } from "./rules";
import { auth, db } from "./services";
import { storyModel } from "./story-model";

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
		dice,
		lores,
		rules,
		session,
		storyModel,
	};
}

export type Context = Awaited<ReturnType<typeof createContext>>;
