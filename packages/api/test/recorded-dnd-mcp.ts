import { fileURLToPath } from "node:url";

import type { CallTool } from "../src/dnd-mcp";
import type { Ability } from "../src/srd";

export type RecordedCall = {
	tool: string;
	args: Record<string, unknown>;
	result: unknown;
};

export const RECORDING = fileURLToPath(
	new URL("./fixtures/dnd-mcp.json", import.meta.url),
);

let recording: Promise<RecordedCall[]> | undefined;

/**
 * dnd-mcp as recorded by record-dnd-mcp.ts. A call that was not recorded fails,
 * as a call with arguments that the real server refuses would.
 */
export const recordedDndMcp: CallTool = async (tool, args) => {
	recording ??= Bun.file(RECORDING).json();
	const call = (await recording).find(
		(recorded) =>
			recorded.tool === tool && Bun.deepEquals(recorded.args, args, true),
	);
	if (!call) {
		throw new Error(`Not recorded: ${tool} ${JSON.stringify(args)}`);
	}
	return call.result;
};

/** The English name of a spell, to look it up: "Hunter's Mark". */
export function nameSpell(key: string) {
	return key
		.replace("srd-2024_", "")
		.replace("hunters", "hunter's")
		.replaceAll("-", " ");
}

export type Modifiers = Partial<Record<Ability, number>>;

/** The same, with these ability modifiers in place of those of the recorded builds. */
export function withModifiers(chosen: () => Modifiers): CallTool {
	return async (tool, args) => {
		const result = await recordedDndMcp(tool, args);
		if (tool !== "generate_character_build") return result;
		const { content } = result as { content: [{ type: "text"; text: string }] };
		const build = JSON.parse(content[0].text);
		Object.assign(build.abilityScores.modifiers, chosen());
		return { content: [{ type: "text", text: JSON.stringify(build) }] };
	};
}
