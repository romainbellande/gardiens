import type { Context as ApiContext } from "@gardiens/api/context";
import type { Context as HonoContext } from "hono";
import { lores } from "./lores";
import { rules } from "./rules";
import { auth, db } from "./services";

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
		lores,
		rules,
		session,
	};
}

export type Context = Awaited<ReturnType<typeof createContext>>;
