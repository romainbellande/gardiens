import type { AppRouter } from "@gardiens/api/routers/index";
import type { inferRouterOutputs } from "@trpc/server";

export type PlayState = inferRouterOutputs<AppRouter>["round"]["state"];
export type PartyMember = PlayState["party"][number];
