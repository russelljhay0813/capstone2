import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import sqlite3 from "sqlite3";
import { PGlite } from "@electric-sql/pglite";
import { fileURLToPath } from "node:url";
import { toPostgresTimestamptz } from "../migration/activity-log-timestamp.mjs";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(testDir, "../../database/postgres/schema.sql");
const originalDatabasePath = path.resolve(testDir, "../../database/piat.db");

test("preserves valid UTC and offset ISO timestamps for PostgreSQL", () => {
  const utc = "2026-10-13T04:56:44.305Z";
  const offset = "2026-10-13T10:26:44.305+05:30";

  assert.equal(toPostgresTimestamptz(utc), utc);
  assert.equal(toPostgresTimestamptz(offset), offset);
});

test("PGlite preserves timestamp instants and sorts by timestamptz", async () => {
  const database = new PGlite();
  try {
    await database.exec(await fs.readFile(schemaPath, "utf8"));
    const column = await database.query(
      `SELECT data_type FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'activityLogs'
         AND column_name = 'createdAt'`,
    );
    assert.equal(column.rows[0].data_type, "timestamp with time zone");

    await database.exec("CREATE TEMP TABLE timestamp_probe (created_at TIMESTAMPTZ NOT NULL)");
    const timestamps = [
      "2026-10-13T05:00:59.088Z",
      "2026-10-13T10:26:44.305+05:30",
      "2026-10-13T04:56:37.699Z",
    ];
    for (const timestamp of timestamps) {
      await database.query("INSERT INTO timestamp_probe VALUES ($1)", [
        toPostgresTimestamptz(timestamp),
      ]);
    }

    const stored = await database.query(
      `SELECT
         (EXTRACT(EPOCH FROM created_at) * 1000)::numeric::text AS epoch_ms,
         to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS iso_utc
       FROM timestamp_probe
       ORDER BY created_at`,
    );
    const expected = [...timestamps].sort((left, right) => Date.parse(left) - Date.parse(right));
    assert.deepEqual(
      stored.rows.map((row) => row.iso_utc),
      expected.map((timestamp) => new Date(timestamp).toISOString()),
    );
    assert.deepEqual(
      stored.rows.map((row) => Number(row.epoch_ms)),
      expected.map((timestamp) => Date.parse(timestamp)),
    );
  } finally {
    await database.close();
  }
});

if (process.env.PIAT_ACTIVITY_LOG_SOURCE_COPY) {
  test("all verified SQLite activity log timestamps convert losslessly in PGlite", async () => {
    const sourcePath = await fs.realpath(process.env.PIAT_ACTIVITY_LOG_SOURCE_COPY);
    assert.notEqual(sourcePath.toLowerCase(), originalDatabasePath.toLowerCase());
    const source = new sqlite3.Database(sourcePath, sqlite3.OPEN_READONLY);
    let sourceRows;
    try {
      sourceRows = await new Promise((resolve, reject) => {
        source.all('SELECT "createdAt" FROM "activityLogs" ORDER BY "createdAt"', (error, rows) =>
          error ? reject(error) : resolve(rows),
        );
      });
    } finally {
      await new Promise((resolve, reject) =>
        source.close((error) => (error ? reject(error) : resolve())),
      );
    }
    assert.equal(sourceRows.length, 11);

    const database = new PGlite();
    try {
      await database.exec(await fs.readFile(schemaPath, "utf8"));
      await database.exec("CREATE TEMP TABLE timestamp_probe (created_at TIMESTAMPTZ NOT NULL)");
      for (const { createdAt } of sourceRows) {
        await database.query("INSERT INTO timestamp_probe VALUES ($1)", [
          toPostgresTimestamptz(createdAt),
        ]);
      }

      const stored = await database.query(
        `SELECT
           (EXTRACT(EPOCH FROM created_at) * 1000)::numeric::text AS epoch_ms,
           to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS iso_utc
         FROM timestamp_probe
         ORDER BY created_at`,
      );
      const expected = sourceRows
        .map(({ createdAt }) => createdAt)
        .sort((left, right) => Date.parse(left) - Date.parse(right));
      assert.equal(stored.rows.length, sourceRows.length);
      assert.deepEqual(
        stored.rows.map((row) => row.iso_utc),
        expected.map((timestamp) => new Date(timestamp).toISOString()),
      );
      assert.deepEqual(
        stored.rows.map((row) => Number(row.epoch_ms)),
        expected.map((timestamp) => Date.parse(timestamp)),
      );
    } finally {
      await database.close();
    }
  });
}
test("rejects invalid, ambiguous, and unsupported-precision timestamps without echoing values", () => {
  for (const value of [
    "2026-02-30T04:56:44.305Z",
    "2026-10-13T04:56:44.305",
    "2026-10-13T04:56:44.1234567Z",
    "2026-10-13T04:56:44.305+14:30",
    null,
  ]) {
    assert.throws(
      () => toPostgresTimestamptz(value),
      (error) =>
        error instanceof TypeError &&
        !error.message.includes(String(value)) &&
        /valid ISO-8601 timestamp with an explicit timezone/.test(error.message),
    );
  }
});
