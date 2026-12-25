import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY = "https://github.com/heffrey78/dnd-mcp";
const COMMIT = "3a82eccaaa79ede41906104ccb85141a94568af6";

const folder = fileURLToPath(new URL("../.dnd-mcp", import.meta.url));
// Written last, so an interrupted setup starts again from nothing.
const marker = join(folder, ".gardiens-setup");

if (existsSync(marker) && readFileSync(marker, "utf8") === COMMIT) {
	console.log("dnd-mcp is already set up.");
} else {
	rmSync(folder, { recursive: true, force: true });
	mkdirSync(folder);
	run("git", "init", "--quiet");
	run("git", "fetch", "--quiet", "--depth", "1", REPOSITORY, COMMIT);
	run("git", "checkout", "--quiet", "--detach", COMMIT);
	// The versions of its lockfile, and no code of theirs run on this machine.
	// npm leaves the compiler out when NODE_ENV is "production", unless told.
	run(
		"npm",
		"ci",
		"--include=dev",
		"--ignore-scripts",
		"--no-audit",
		"--no-fund",
	);
	run("node", join("node_modules", "typescript", "bin", "tsc"));
	writeFileSync(marker, COMMIT);
	console.log("dnd-mcp is ready.");
}

function run(command: string, ...args: string[]) {
	const { status, error } = spawnSync(command, args, {
		cwd: folder,
		stdio: "inherit",
	});
	if (status === 0) return;
	console.error(`Setting up dnd-mcp failed at: ${command} ${args.join(" ")}`);
	if (error) console.error(error.message);
	process.exit(1);
}
