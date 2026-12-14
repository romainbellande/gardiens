/**
 * Seeds the local dev stack for browser checks: a test user plus one
 * ready-made Character. Needs the server (:3000) running and the schema
 * pushed (`bun run db:push`).
 *
 * It RESETS the local data first: every table is truncated (users, Worlds, Campaigns,
 * Characters, Rounds...) and the Lore repositories on disk are deleted. Refuses to touch a
 * database that is not on localhost. Pass `--keep` to skip the reset.
 *
 *   bun run dev:seed          # reset, then seed; prints the sheet URL
 *   bun run dev:seed --keep   # seed without resetting
 */
import { existsSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { SQL } from "bun";

const SERVER = process.env.SERVER_URL ?? "http://localhost:3000";
const WEB = process.env.WEB_URL ?? "http://localhost:3001";
const EMAIL = "qa@example.com";
const PASSWORD = "Passw0rd-qa-12345";

const headers = { "content-type": "application/json", origin: WEB };

/** Reads KEY=value from apps/server/.env (the server's own settings), falling back to the process env. */
function serverEnv(key: string): string | undefined {
	const file = resolve(import.meta.dir, "../apps/server/.env");
	if (existsSync(file)) {
		for (const line of readFileSync(file, "utf8").split("\n")) {
			const m = line.match(new RegExp(`^${key}=(.*)$`));
			if (m) return m[1]?.trim().replace(/^["']|["']$/g, "");
		}
	}
	return process.env[key];
}

/** Empties every table and deletes the Lore repositories, so the seed starts from nothing. */
async function reset() {
	const url = serverEnv("DATABASE_URL");
	if (!url) throw new Error("DATABASE_URL is not set in apps/server/.env");
	const host = new URL(url).hostname;
	if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host))
		throw new Error(`Refusing to reset a non-local database (${host})`);
	const sql = new SQL(url);
	try {
		const tables =
			await sql`select tablename from pg_tables where schemaname = 'public'`;
		if (tables.length > 0) {
			const list = tables
				.map((t: { tablename: string }) => `"${t.tablename}"`)
				.join(", ");
			await sql.unsafe(`truncate table ${list} restart identity cascade`);
		}
	} finally {
		await sql.close();
	}
	const loreRoot = resolve(
		import.meta.dir,
		"../apps/server",
		serverEnv("LORE_ROOT") ?? "./data/lore",
	);
	await rm(loreRoot, { recursive: true, force: true });
	console.log(`reset: truncated the database and removed ${loreRoot}`);
}

if (!process.argv.includes("--keep")) await reset();

async function authenticate(): Promise<string> {
	for (const path of ["sign-up/email", "sign-in/email"]) {
		const res = await fetch(`${SERVER}/api/auth/${path}`, {
			method: "POST",
			headers,
			body: JSON.stringify({
				name: "QA Tester",
				email: EMAIL,
				password: PASSWORD,
			}),
		});
		if (res.ok) {
			const cookie = res.headers
				.getSetCookie()
				.map((c) => c.split(";")[0])
				.join("; ");
			if (cookie) return cookie;
		}
	}
	throw new Error(`Could not sign up or sign in as ${EMAIL} on ${SERVER}`);
}

const cookie = await authenticate();

type Envelope<T> = { result?: { data: T }; error?: { message: string } };

async function call<T>(procedure: string, input: unknown): Promise<T> {
	const res = await fetch(`${SERVER}/trpc/${procedure}`, {
		method: "POST",
		headers: { ...headers, cookie },
		body: JSON.stringify(input),
	});
	const json = (await res.json()) as Envelope<T>;
	if (!json.result) {
		throw new Error(
			`${procedure} failed: ${json.error?.message ?? res.status} (is the schema pushed? run \`bun run db:push\`)`,
		);
	}
	return json.result.data;
}

// A Campaign needs a World and a Host: the seeded user is both.
const world = await call<{ id: string }>("world.create", { name: "Monde QA" });
const campaign = await call<{ id: string }>("campaign.create", {
	worldId: world.id,
	name: "Campagne QA",
});
const character = await call<{ id: string }>("character.adoptReadyMade", {
	campaignId: campaign.id,
	readyMadeId: "ready-fighter",
	name: "Brann",
});
console.log(`login:  ${EMAIL} / ${PASSWORD}`);
console.log(`sheet:  ${WEB}/characters/${character.id}`);
