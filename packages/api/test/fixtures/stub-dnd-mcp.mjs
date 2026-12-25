// Stands in for the child process of dnd-mcp: it speaks MCP over stdio and
// answers with the recorded calls. Each start adds a line to starts.jsonl beside
// this file, so that tests can find the process and what it received.
import { appendFileSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { isDeepStrictEqual } from "node:util";

const beside = (name) => new URL(name, import.meta.url);

appendFileSync(
	beside("./starts.jsonl"),
	`${JSON.stringify({ pid: process.pid, env: process.env })}\n`,
);
const calls = JSON.parse(readFileSync(beside("./dnd-mcp.json"), "utf8"));

const HANDLERS = {
	initialize: ({ protocolVersion }) => ({
		protocolVersion,
		capabilities: { tools: {} },
		serverInfo: { name: "stub", version: "1.0.0" },
	}),
	ping: () => ({}),
	"tools/call": ({ name, arguments: args }) =>
		calls.find(
			(call) => call.tool === name && isDeepStrictEqual(call.args, args),
		).result,
};

for await (const line of createInterface({ input: process.stdin })) {
	const { id, method, params } = JSON.parse(line);
	if (id === undefined) continue;
	const result = HANDLERS[method](params);
	process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
}
