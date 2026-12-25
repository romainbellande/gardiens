/**
 * Records what the real dnd-mcp answers, for the tests to replay. Needs the
 * network and `bun run dnd-mcp:setup`. Afterwards, `git diff` shows whether the
 * rules changed.
 */
import { fileURLToPath } from "node:url";

import { createDndMcp } from "../src/dnd-mcp";
import { createRules, type SheetPicks } from "../src/rules";
import {
	ABILITY_KEYS,
	BACKGROUND_KEYS,
	CLASS_KEYS,
	SPECIES_KEYS,
} from "../src/srd";
import { RECORDING, type RecordedCall } from "./recorded-dnd-mcp";

const callTool = createDndMcp({
	entry: fileURLToPath(
		new URL("../../../apps/server/.dnd-mcp/dist/index.js", import.meta.url),
	),
	timeoutMs: 60_000,
});

const calls: RecordedCall[] = [];
const rules = createRules(async (tool, args) => {
	const result = await callTool(tool, args);
	const isNew = !calls.some(
		(call) => call.tool === tool && Bun.deepEquals(call.args, args),
	);
	if (isNew) calls.push({ tool, args, result });
	return result;
});

/** Any class skills: they do not reach dnd-mcp. */
async function record(picks: Omit<SheetPicks, "classSkills">) {
	const { count, options } = await rules.skillChoice(picks);
	const classSkills = options.slice(0, count);
	await rules.computeSheet({ ...picks, classSkills });
}

// Every class, with each species and background at least once.
for (const [index, key] of CLASS_KEYS.entries()) {
	await record({
		class: key,
		species: pick(SPECIES_KEYS, index),
		background: pick(BACKGROUND_KEYS, index),
		ranking: ABILITY_KEYS,
	});
}

// What WISE_ANSWERS should lead to, written out so that the tests check it.
await record({
	class: "srd-2024_fighter",
	species: "srd-2024_halfling",
	background: "srd-2024_criminal",
	ranking: [
		"wisdom",
		"charisma",
		"constitution",
		"dexterity",
		"intelligence",
		"strength",
	],
});

// Each build has an identifier made from the clock.
const json = JSON.stringify(calls, null, "\t").replace(/build_\d+/g, "build_0");
await Bun.write(RECORDING, `${json}\n`);
console.log(`${calls.length} calls recorded in ${RECORDING}`);
process.exit();

function pick<T>(items: readonly T[], index: number) {
	return items[index % items.length] as T;
}
