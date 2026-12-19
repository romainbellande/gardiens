/**
 * A stand-in for `@/utils/trpc` in component tests: every procedure path answers
 * `queryOptions`, `queryKey`, `mutationOptions` and `subscriptionOptions`. Queries and
 * mutations answer from `responses` (by dotted path, e.g. "world.entries"); mutations record
 * (and vanilla `trpcClient` calls) record their input in `calls`. Subscriptions never connect.
 */
export function createTrpcMock(
	responses: Record<string, (input: unknown) => unknown>,
	calls: [string, unknown][],
) {
	const answer = (name: string, input: unknown) =>
		responses[name]?.(input) ?? null;
	const node = (path: string[]): unknown =>
		new Proxy(
			{},
			{
				get(_, key) {
					const name = path.join(".");
					if (key === "queryKey") return () => [name];
					if (key === "queryOptions")
						return (input: unknown, opts: object = {}) => ({
							...opts,
							queryKey: [name, input],
							queryFn: async () => answer(name, input),
						});
					if (key === "mutationOptions")
						return (opts: object = {}) => ({
							...opts,
							mutationFn: async (input: unknown) => {
								calls.push([name, input]);
								return answer(name, input);
							},
						});
					if (key === "subscriptionOptions")
						return (input: unknown, opts: object = {}) => ({
							...opts,
							enabled: false,
							queryKey: [name, input],
							subscribe: () => ({ unsubscribe: () => {} }),
						});
					// Vanilla client calls (`trpcClient.x.y.mutate(input)`).
					if (key === "mutate" || key === "query")
						return async (input: unknown) => {
							calls.push([name, input]);
							return answer(name, input);
						};
					return node([...path, String(key)]);
				},
			},
		);
	return { trpc: node([]), trpcClient: node([]) };
}
