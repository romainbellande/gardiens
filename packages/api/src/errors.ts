import { TRPCError } from "@trpc/server";

export const fail = (code: TRPCError["code"], message: string) =>
	new TRPCError({ code, message });
