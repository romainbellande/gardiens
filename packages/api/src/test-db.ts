import * as schema from "@gardiens/db/schema/index";
import {
	Column,
	getTableColumns,
	getTableName,
	is,
	Param,
	SQL,
	type Table,
} from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";

import type { Context } from "./context";

type Row = Record<string, unknown>;
type Where = Record<string, unknown> | undefined;

/** Evaluate the `eq` / `lt` / `isNull` / `and` conditions drizzle builds, against one plain row. */
function matchesSql(table: Table, row: Row, cond: unknown): boolean {
	if (!is(cond, SQL)) return true;
	const chunks = cond.queryChunks as unknown[];
	const column = chunks.find((c) => is(c, Column)) as Column | undefined;
	if (!column) return chunks.every((c) => matchesSql(table, row, c));
	const key = Object.entries(getTableColumns(table)).find(
		([, c]) => c === column,
	)?.[0] as string;
	const op = chunks
		.filter((c) => !is(c, Column) && !is(c, Param))
		.map((c) => {
			const v = (c as { value?: unknown }).value;
			return Array.isArray(v) ? v.join("") : typeof v === "string" ? v : "";
		})
		.join("");
	if (op.includes("is null")) return row[key] == null;
	const param = chunks.find((c) => is(c, Param)) as Param | undefined;
	if (op.trim() === "<")
		return (row[key] as number | Date) < (param?.value as number | Date);
	return row[key] === param?.value;
}

/** RQB v2 object filters: equality, `{ isNull: true }` and `{ in: [...] }`. */
function matchesObject(row: Row, where: Where): boolean {
	return Object.entries(where ?? {}).every(([key, want]) => {
		if (want && typeof want === "object") {
			const w = want as { isNull?: boolean; in?: unknown[] };
			if (w.isNull) return row[key] == null;
			if (w.in) return w.in.includes(row[key]);
		}
		return row[key] === want;
	});
}

const DEFAULTS: Record<string, Row> = {
	campaign: {
		status: "lobby",
		roundTimer: true,
		waitForReplacement: false,
		partyLevel: 1,
		roundOpenedAt: null,
		roundTimed: true,
		roundCutAt: null,
		startedAt: null,
		endedAt: null,
	},
	campaignPlayer: { leftAt: null },
	roundAction: { kind: null, text: "", ready: false },
	campaignInvite: { revokedAt: null },
	inheritanceConflict: { status: "open" },
	scribeProposal: { status: "pending", commitId: null },
	scribeTurn: { undoneAt: null, undoCommitId: null, stoppedBy: null },
	character: {
		validated: false,
		locked: false,
		shelved: false,
		secret: null,
		level: 1,
	},
};

let clock = 0;

/**
 * In-memory stand-in for the Database, keyed by schema table name. It supports
 * only the call shapes the routers use; a clock keeps `createdAt`/`joinedAt` ordered.
 */
export function fakeDb(
	data: Record<string, Row[]> = {},
	tables: Record<string, Table> = schema as unknown as Record<string, Table>,
) {
	const byName = new Map<string, string>();
	for (const [key, table] of Object.entries(tables))
		if (is(table, PgTable)) byName.set(getTableName(table), key);
	const keyOf = (table: Table) => byName.get(getTableName(table)) as string;
	const rowsOf = (key: string) => {
		data[key] ??= [];
		return data[key] as Row[];
	};

	const db = {
		insert: (table: Table) => ({
			values: (v: Row) => {
				const key = keyOf(table);
				const row: Row = {
					createdAt: new Date(++clock),
					joinedAt: new Date(++clock),
					...DEFAULTS[key],
					...v,
				};
				const rows = rowsOf(key);
				rows.push(row);
				return Object.assign(Promise.resolve(), {
					returning: async () => [row],
					/** Drops the new row when another one already has its `target` value. */
					onConflictDoNothing: ({ target }: { target: Column }) => {
						const col = Object.entries(getTableColumns(table)).find(
							([, c]) => c === target,
						)?.[0] as string;
						const clash = rows.some((r) => r !== row && r[col] === row[col]);
						if (clash) rows.splice(rows.indexOf(row), 1);
						return Object.assign(Promise.resolve(), {
							returning: async () => (clash ? [] : [row]),
						});
					},
				});
			},
		}),
		update: (table: Table) => ({
			set: (values: Row) => ({
				where: (cond: unknown) => {
					const hit = rowsOf(keyOf(table)).filter((r) =>
						matchesSql(table, r, cond),
					);
					for (const r of hit) Object.assign(r, values);
					return Object.assign(Promise.resolve(), {
						returning: async () => hit,
					});
				},
			}),
		}),
		delete: (table: Table) => ({
			where: async (cond: unknown) => {
				const key = keyOf(table);
				data[key] = rowsOf(key).filter((r) => !matchesSql(table, r, cond));
			},
		}),
		query: new Proxy(
			{},
			{
				get: (_, key: string) => ({
					findFirst: async ({ where }: { where?: Where } = {}) =>
						rowsOf(key).find((r) => matchesObject(r, where)),
					findMany: async ({
						where,
						orderBy,
						limit,
					}: {
						where?: Where;
						orderBy?: Record<string, "asc" | "desc">;
						limit?: number;
					} = {}) => {
						let rows = rowsOf(key).filter((r) => matchesObject(r, where));
						for (const [col, dir] of Object.entries(orderBy ?? {}))
							rows = [...rows].sort((a, b) => {
								const x = a[col] as number;
								const y = b[col] as number;
								return dir === "desc" ? y - x : x - y;
							});
						return limit === undefined ? rows : rows.slice(0, limit);
					},
				}),
			},
		),
		transaction: async (fn: (tx: unknown) => unknown) => fn(db),
	};
	return db as unknown as Context["db"];
}
