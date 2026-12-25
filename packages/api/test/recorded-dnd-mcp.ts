import { fileURLToPath } from "node:url";

import type { CallTool } from "../src/dnd-mcp";

export type RecordedCall = {
	tool: string;
	args: Record<string, unknown>;
	result: unknown;
};

export const RECORDING = fileURLToPath(
	new URL("./fixtures/dnd-mcp.json", import.meta.url),
);

/**
 * dnd-mcp as recorded by record-dnd-mcp.ts. A call that was not recorded fails,
 * as a call with arguments that the real server refuses would.
 */
export const recordedDndMcp: CallTool = async (tool, args) => {
	const calls: RecordedCall[] = await Bun.file(RECORDING).json();
	const call = calls.find(
		(recorded) =>
			recorded.tool === tool && Bun.deepEquals(recorded.args, args, true),
	);
	if (!call) {
		throw new Error(`Not recorded: ${tool} ${JSON.stringify(args)}`);
	}
	return call.result;
};
