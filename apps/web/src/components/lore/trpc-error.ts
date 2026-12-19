import { TRPCClientError } from "@trpc/client";

/** What the API's error formatter adds to a Lore refusal (see `packages/api/src/index.ts`). */
export type ErrorData = {
	code?: string;
	fieldErrors?: { field: string; message: string }[];
	/** Who holds the edit lock; `ownTab`: the caller, from another tab. */
	lock?: { holder: string; ownTab: boolean };
};

/** The structured data of a tRPC error, or undefined for anything else. */
export const errorData = (error: unknown): ErrorData | undefined =>
	error instanceof TRPCClientError
		? (error.data as ErrorData | undefined)
		: undefined;
