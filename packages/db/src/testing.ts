import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

import { createDb, type Database } from "./index";

const DEFAULT_URL =
	"postgresql://postgres:password@localhost:5432/gardiens_test";

const MIGRATIONS_FOLDER = fileURLToPath(
	new URL("./migrations", import.meta.url),
);

const DUPLICATE_DATABASE = "42P04";
const UNIQUE_VIOLATION = "23505";

export type TestDatabase = {
	db: Database;
	/** Closes the connections and deletes everything this database holds. */
	drop: () => Promise<void>;
};

/**
 * A fresh, fully migrated database that nothing else uses.
 *
 * Each call gets its own Postgres schema inside the test database, so test
 * files can run in parallel. The test database is created when missing. It
 * comes from `TEST_DATABASE_URL` and never from `DATABASE_URL`, so a run cannot
 * reach development data.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
	const url = new URL(process.env.TEST_DATABASE_URL || DEFAULT_URL);
	const databaseName = url.pathname.slice(1);
	if (!/^\w+_test$/.test(databaseName)) {
		throw new Error(
			`TEST_DATABASE_URL must name a database ending in "_test", got "${databaseName}"`,
		);
	}
	await createDatabaseIfMissing(url, databaseName);

	const schema = `test_${crypto.randomUUID().replaceAll("-", "")}`;
	url.searchParams.set("options", `-c search_path=${schema}`);
	const db = createDb({ DATABASE_URL: url.href });
	await migrate(db, {
		migrationsFolder: MIGRATIONS_FOLDER,
		migrationsSchema: schema,
	});

	return {
		db,
		drop: async () => {
			await db.execute(`DROP SCHEMA "${schema}" CASCADE`);
			await db.$client.end();
		},
	};
}

async function createDatabaseIfMissing(url: URL, name: string) {
	const adminUrl = new URL(url);
	adminUrl.pathname = "/postgres";
	const client = new Client({ connectionString: adminUrl.href });
	try {
		await client.connect();
	} catch (cause) {
		throw new Error(
			`Tests need Postgres at ${url.host}. Start it with "bun run db:start".`,
			{ cause },
		);
	}
	try {
		const { rowCount } = await client.query(
			"SELECT 1 FROM pg_database WHERE datname = $1",
			[name],
		);
		if (!rowCount) await client.query(`CREATE DATABASE "${name}"`);
	} catch (error) {
		// Another test file created it between our check and our CREATE.
		const code = (error as { code?: string }).code;
		if (code !== DUPLICATE_DATABASE && code !== UNIQUE_VIOLATION) throw error;
	} finally {
		await client.end();
	}
}
