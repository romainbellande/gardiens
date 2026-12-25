import { fileURLToPath } from "node:url";
import { createDndMcp } from "@gardiens/api/dnd-mcp";
import { createRules } from "@gardiens/api/rules";

/**
 * The rules service. Its child process only starts when a Player needs it.
 *
 * `../.dnd-mcp` is where `bun run dnd-mcp:setup` puts it, both from `src` and
 * from the build in `dist`.
 */
export const rules = createRules(
	createDndMcp({
		entry: fileURLToPath(
			new URL("../.dnd-mcp/dist/index.js", import.meta.url),
		),
		// It fetches the SRD from a public API, one page after the other. The first
		// call usually takes one or two seconds, the next ones a few milliseconds.
		timeoutMs: 20_000,
	}),
);
