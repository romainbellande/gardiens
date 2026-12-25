import type { AppRouter } from "@gardiens/api/routers/index";
import { QueryClient } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink, TRPCClientError } from "@trpc/client";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";

import { ENV } from "../env";

export const queryClient = new QueryClient();

export const trpcClient = createTRPCClient<AppRouter>({
	links: [
		httpBatchLink({
			url: `${ENV.VITE_SERVER_URL.replace(/\/$/, "")}/trpc`,
			fetch(url, options) {
				return fetch(url, {
					...options,
					credentials: "include",
				});
			},
		}),
	],
});

export const trpc = createTRPCOptionsProxy<AppRouter>({
	client: trpcClient,
	queryClient,
});

/** The server understood the request and said no: asking again changes nothing. */
export function isRefused(error: unknown) {
	const status =
		error instanceof TRPCClientError ? error.data?.httpStatus : undefined;
	return status >= 400 && status < 500;
}
