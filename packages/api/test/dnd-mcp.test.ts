import { afterAll, afterEach, expect, test } from "bun:test";
import {
	copyFileSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { createDndMcp } from "../src/dnd-mcp";
import type { Background, Class, Skill } from "../src/srd";
import { NEUTRAL_ANSWERS } from "./answers";
import { RECORDING } from "./recorded-dnd-mcp";
import { setupApi } from "./setup";

/** One of the recorded builds. */
const PICKS = {
	lore: "la-mine-chantante",
	race: "Orcs du puits",
	class: "srd-2024_monk" as Class,
	background: "srd-2024_soldier" as Background,
	answers: NEUTRAL_ANSWERS,
	classSkills: ["acrobatics", "stealth"] as Skill[],
};

const folder = mkdtempSync(join(tmpdir(), "gardiens-dnd-mcp-"));
const entry = join(folder, "stub-dnd-mcp.mjs");
copyFileSync(
	fileURLToPath(new URL("./fixtures/stub-dnd-mcp.mjs", import.meta.url)),
	entry,
);
copyFileSync(RECORDING, join(folder, "dnd-mcp.json"));
const starts = join(folder, "starts.jsonl");

/** The child processes started since the start of the test. */
function children(): { pid: number; env: Record<string, string> }[] {
	if (!existsSync(starts)) return [];
	return readFileSync(starts, "utf8")
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));
}

afterEach(() => {
	for (const { pid } of children()) {
		if (isAlive(pid)) process.kill(pid, "SIGKILL");
	}
	rmSync(starts, { force: true });
});
afterAll(() => rmSync(folder, { recursive: true }));

function isAlive(pid: number) {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

const signIn = async (options: { entry: string; timeoutMs: number }) =>
	(await setupApi({ dndMcp: createDndMcp(options) })).signIn();

test("one child process serves several requests, even at the same time", async () => {
	const player = await signIn({ entry, timeoutMs: 5000 });

	await Promise.all([
		player.character.previewSheet(PICKS),
		player.character.previewSheet(PICKS),
	]);
	await player.character.previewSheet(PICKS);

	expect(children()).toHaveLength(1);
});

test("a child process that died is started again by the next request", async () => {
	const player = await signIn({ entry, timeoutMs: 5000 });
	const before = await player.character.previewSheet(PICKS);

	const [first] = children();
	if (!first) throw new Error("No child process was started");
	process.kill(first.pid, "SIGKILL");
	while (isAlive(first.pid)) await Bun.sleep(10);

	expect(await player.character.previewSheet(PICKS)).toEqual(before);
	expect(children()).toHaveLength(2);
});

test("a child process that no longer answers times out, then is replaced", async () => {
	const player = await signIn({ entry, timeoutMs: 500 });
	await player.character.previewSheet(PICKS);

	const [first] = children();
	if (!first) throw new Error("No child process was started");
	process.kill(first.pid, "SIGSTOP");

	await expect(player.character.previewSheet(PICKS)).rejects.toMatchObject({
		code: "SERVICE_UNAVAILABLE",
	});
	expect(await player.character.previewSheet(PICKS)).toMatchObject({
		hitPoints: 9,
	});
});

test("the child process never receives the secrets of the server", async () => {
	const secrets = ["MODEL_API_KEY", "DATABASE_URL", "BETTER_AUTH_SECRET"];
	for (const name of secrets) process.env[name] = "secret";
	try {
		const player = await signIn({ entry, timeoutMs: 5000 });
		await player.character.previewSheet(PICKS);
	} finally {
		for (const name of secrets) delete process.env[name];
	}

	const [child] = children();
	expect(child?.env).toHaveProperty("PATH");
	for (const name of secrets) expect(child?.env).not.toHaveProperty(name);
});

test("without dnd-mcp installed, the rules are unavailable", async () => {
	const player = await signIn({
		entry: join(folder, "absent.js"),
		timeoutMs: 5000,
	});

	await expect(player.character.previewSheet(PICKS)).rejects.toMatchObject({
		code: "SERVICE_UNAVAILABLE",
	});
});
