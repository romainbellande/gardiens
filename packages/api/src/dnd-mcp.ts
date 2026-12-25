import { existsSync } from "node:fs";
import { Client, SdkError, SdkErrorCode } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

/** Calls one tool of dnd-mcp and gives its result as received, unchecked. */
export type CallTool = (
	name: string,
	args: Record<string, unknown>,
) => Promise<unknown>;

type Options = {
	/** The built server: "dist/index.js" in the folder of dnd-mcp. */
	entry: string;
	/** For the handshake, then for each call. */
	timeoutMs: number;
};

/**
 * dnd-mcp as a child process, started by the first call that needs it and again
 * by the first call after it died.
 */
export function createDndMcp({ entry, timeoutMs: timeout }: Options): CallTool {
	let running: Promise<Client> | undefined;

	function start() {
		if (!existsSync(entry)) {
			throw new Error(
				`dnd-mcp is missing (${entry}). Run "bun run dnd-mcp:setup".`,
			);
		}
		const client = new Client({ name: "gardiens", version: "1.0.0" });
		// Without `env`, the child gets PATH, HOME and the like, and none of the
		// server's own variables, which hold secrets.
		const transport = new StdioClientTransport({
			command: "node",
			args: [entry],
		});
		const started = client
			.connect(transport, { timeout })
			.then(() => client)
			.catch((error) => {
				forget();
				throw error;
			});
		const forget = () => {
			if (running === started) running = undefined;
		};
		client.onclose = forget;
		return started;
	}

	return async (name, args) => {
		running ??= start();
		const current = running;
		const client = await current;
		try {
			return await client.callTool({ name, arguments: args }, { timeout });
		} catch (error) {
			// A slow call leaves the child busy filling its cache, which the next
			// call profits from. A child that answers nothing at all is replaced.
			if (
				error instanceof SdkError &&
				error.code === SdkErrorCode.RequestTimeout
			) {
				await client.ping({ timeout: 1000 }).catch(() => {
					if (running === current) running = undefined;
					client.close();
				});
			}
			throw error;
		}
	};
}
