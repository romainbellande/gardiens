/**
 * Records what the real dnd-mcp answers, for the tests to replay. Needs the
 * network and `bun run dnd-mcp:setup`. Afterwards, `git diff` shows whether the
 * rules changed.
 */
import { fileURLToPath } from "node:url";

import { type CallTool, createDndMcp } from "../src/dnd-mcp";
import { createRules, type SheetPicks } from "../src/rules";
import {
	ABILITY_KEYS,
	BACKGROUND_KEYS,
	CLASS_KEYS,
	SPECIES_KEYS,
} from "../src/srd";
import { CREATURE_KEYS } from "../src/srd-gear";
import { SPELL_KEYS } from "../src/srd-spells";
import { nameSpell, RECORDING, type RecordedCall } from "./recorded-dnd-mcp";

const callTool = createDndMcp({
	entry: fileURLToPath(
		new URL("../../../apps/server/.dnd-mcp/dist/index.js", import.meta.url),
	),
	timeoutMs: 60_000,
});

const calls: RecordedCall[] = [];
const recordCall: CallTool = async (tool, args) => {
	const isNew = !calls.some(
		(call) => call.tool === tool && Bun.deepEquals(call.args, args),
	);
	const call: RecordedCall = { tool, args, result: null };
	// In the order of the questions, because that of the answers changes each time.
	if (isNew) calls.push(call);
	call.result = await callTool(tool, args);
	return call.result;
};
const rules = createRules(recordCall);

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

// The weapons, armour and creatures of the static table, for srd-gear.test.ts.
const sources = ["srd-2024"];
await recordCall("search_weapons", { limit: 50, sources });
await recordCall("search_armor", { limit: 50, sources });
for (const key of CREATURE_KEYS) {
	const query = key.replace("srd-2024_", "").replaceAll("-", " ");
	await recordCall("search_monsters", { query, sources });
}
// The spells, for srd-spells.test.ts.
for (const key of SPELL_KEYS) {
	await recordCall("get_spell_details", {
		spell_name: nameSpell(key),
		sources,
	});
}

// Each build has an identifier made from the clock.
const json = JSON.stringify(calls, null, "\t").replace(/build_\d+/g, "build_0");
await Bun.write(RECORDING, `${json}\n`);
console.log(`${calls.length} calls recorded in ${RECORDING}`);
process.exit();

function pick<T>(items: readonly T[], index: number) {
	return items[index % items.length] as T;
}
