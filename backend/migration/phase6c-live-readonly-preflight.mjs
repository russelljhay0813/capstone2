import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sqlite3 from "sqlite3";
import {
  createSupabaseTestPool,
  expectedProjectRef,
  inspectSupabaseTestConnection,
} from "./supabase-test-project.mjs";
import { migrateSqliteToPostgres } from "./sqlite-to-postgres.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const originalPath = path.join(repoRoot, "database", "piat.db");
const expectedSourceHash = "3e33945a16dd4a982506106a714ed204358f9ed5656fbdd425ed832c942e47ae";
const expectedPhase6A4Hash = "90247ffcd8eb01048bdbe04bf91569c9a72fb7ddb1600392e9ac843cbb592839";
const expectedOriginalHash = "fdbb6eb43cc43150f601e18a878f9ad6de08284e1e2109c5fb71a1fc941c677d";
const expectedSchema = {
  tables: 29,
  columns: 259,
  primaryKeys: 29,
  foreignKeys: 47,
  uniqueEnforcers: 55,
  checks: 27,
  namedIndexes: 31,
  defaults: 23,
};

function assertCondition(condition, code) {
  if (!condition) throw new Error(code);
}

function quoteIdentifier(identifier) {
  return `"${String(identifier).replaceAll('"', '""')}"`;
}

function openReadOnly(databasePath) {
  return new Promise((resolve, reject) => {
    const database = new sqlite3.Database(databasePath, sqlite3.OPEN_READONLY, (error) =>
      error ? reject(error) : resolve(database),
    );
  });
}

function closeSqlite(database) {
  return new Promise((resolve, reject) => {
    database.close((error) => (error ? reject(error) : resolve()));
  });
}

function sqliteAll(database, sql) {
  return new Promise((resolve, reject) => {
    database.all(sql, (error, rows) => (error ? reject(error) : resolve(rows)));
  });
}

function sqliteGet(database, sql) {
  return new Promise((resolve, reject) => {
    database.get(sql, (error, row) => (error ? reject(error) : resolve(row)));
  });
}

async function hashFile(filePath) {
  const hash = crypto.createHash("sha256");
  const file = await fs.open(filePath, "r");
  try {
    for await (const chunk of file.createReadStream()) hash.update(chunk);
  } finally {
    await file.close();
  }
  return hash.digest("hex");
}

async function inspectSource(sourcePath) {
  const hashBefore = await hashFile(sourcePath);
  assertCondition(hashBefore === expectedSourceHash, "SOURCE_SHA256_MISMATCH");
  const database = await openReadOnly(sourcePath);
  try {
    await new Promise((resolve, reject) =>
      database.exec("PRAGMA query_only=ON", (error) => (error ? reject(error) : resolve())),
    );
    const integrity = (await sqliteGet(database, "PRAGMA integrity_check")).integrity_check;
    const foreignKeyViolations = (await sqliteAll(database, "PRAGMA foreign_key_check")).length;
    const tables = await sqliteAll(
      database,
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
    );
    const tableCounts = {};
    for (const { name } of tables) {
      tableCounts[name] = Number(
        (await sqliteGet(database, `SELECT COUNT(*) AS count FROM ${quoteIdentifier(name)}`))
          .count,
      );
    }
    const hashAfter = await hashFile(sourcePath);
    assertCondition(hashAfter === hashBefore, "SOURCE_CHANGED_DURING_AUDIT");
    assertCondition(integrity === "ok" && foreignKeyViolations === 0, "SOURCE_INTEGRITY_FAILED");
    assertCondition(tables.length === 29, "SOURCE_TABLE_COUNT_MISMATCH");
    return {
      sha256: hashBefore,
      tables: tables.map(({ name }) => name),
      tableCounts,
      rowCount: Object.values(tableCounts).reduce((sum, count) => sum + count, 0),
      integrity,
      foreignKeyViolations,
    };
  } finally {
    await closeSqlite(database);
  }
}

async function readSchemaCounts(client) {
  const result = await client.query(
    `SELECT
       (SELECT COUNT(*) FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE')::integer AS tables,
       (SELECT COUNT(*) FROM information_schema.columns
        WHERE table_schema = 'public')::integer AS columns,
       (SELECT COUNT(*) FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public' AND c.contype = 'p')::integer AS primary_keys,
       (SELECT COUNT(*) FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public' AND c.contype = 'f')::integer AS foreign_keys,
       (SELECT COUNT(*) FROM pg_index i
        JOIN pg_class t ON t.oid = i.indrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public' AND i.indisunique)::integer AS unique_enforcers,
       (SELECT COUNT(*) FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public' AND c.contype = 'c')::integer AS checks,
       (SELECT COUNT(*) FROM pg_indexes
        WHERE schemaname = 'public' AND indexname LIKE 'idx_%')::integer AS named_indexes,
       (SELECT COUNT(*) FROM information_schema.columns
        WHERE table_schema = 'public' AND column_default IS NOT NULL)::integer AS defaults`,
  );
  const counts = result.rows[0];
  return {
    tables: Number(counts.tables),
    columns: Number(counts.columns),
    primaryKeys: Number(counts.primary_keys),
    foreignKeys: Number(counts.foreign_keys),
    uniqueEnforcers: Number(counts.unique_enforcers),
    checks: Number(counts.checks),
    namedIndexes: Number(counts.named_indexes),
    defaults: Number(counts.defaults),
  };
}

async function readTableCounts(client, sourceTableCounts, destinationTables) {
  const sourceTables = Object.keys(sourceTableCounts);
  const destinationTableSet = new Set(destinationTables);
  const counts = [];
  for (const table of sourceTables) {
    assertCondition(/^[A-Za-z_][A-Za-z0-9_]*$/.test(table), "SOURCE_TABLE_IDENTIFIER_INVALID");
    if (!destinationTableSet.has(table)) {
      counts.push({
        table,
        sourceRows: sourceTableCounts[table],
        destinationRows: null,
        missing: true,
      });
      continue;
    }
    const result = await client.query(
      `SELECT COUNT(*)::bigint AS count FROM public.${quoteIdentifier(table)}`,
    );
    counts.push({
      table,
      sourceRows: sourceTableCounts[table],
      destinationRows: Number(result.rows[0].count),
      missing: false,
    });
  }
  return counts;
}

async function readAccountChecks(client) {
  const result = await client.query(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'active')::integer AS active_accounts,
       COUNT(*) FILTER (WHERE role = 'student' AND status = 'active')::integer AS active_students,
       COUNT(*) FILTER (WHERE role = 'faculty' AND status = 'active')::integer AS active_faculty,
       COUNT(*) FILTER (WHERE role = 'admin' AND status = 'active')::integer AS active_admins,
       COUNT(*) FILTER (WHERE role = 'registrar')::integer AS registrars,
       COUNT(*) FILTER (WHERE role = 'registrar' AND status = 'inactive')::integer AS inactive_registrars,
       COUNT(*) FILTER (WHERE role = 'registrar' AND status = 'active')::integer AS active_registrars,
       COUNT(*) FILTER (
         WHERE role = 'faculty'
           AND ("userId" IS NULL OR "userId" !~* '^MOCK-FAC2026-[0-9]{4}$')
       )::integer AS unclassified_faculty
     FROM public.users`,
  );
  return Object.fromEntries(
    Object.entries(result.rows[0]).map(([key, value]) => [key, Number(value)]),
  );
}

async function readOfferingChecks(client) {
  const result = await client.query(
    `SELECT
       COUNT(*) FILTER (WHERE offering."facultyId" IS NULL)::integer AS null_faculty_offerings,
       COUNT(*) FILTER (
         WHERE offering."facultyId" IS NULL
           AND (subject.id IS NULL OR academic_year.id IS NULL
             OR semester.id IS NULL OR section.id IS NULL)
       )::integer AS invalid_null_faculty_references
     FROM public."subjectOfferings" AS offering
     LEFT JOIN public.subjects AS subject ON subject.id = offering."subjectId"
     LEFT JOIN public."academicYears" AS academic_year
       ON academic_year.id = offering."academicYearId"
     LEFT JOIN public.semesters AS semester ON semester.id = offering."semesterId"
     LEFT JOIN public.sections AS section ON section.id = offering."sectionId"`,
  );
  return Object.fromEntries(
    Object.entries(result.rows[0]).map(([key, value]) => [key, Number(value)]),
  );
}

async function inspectDestination(source, pool) {
  const identity = await inspectSupabaseTestConnection(pool);
  assertCondition(identity.projectRef === expectedProjectRef, "PROJECT_REFERENCE_MISMATCH");
  assertCondition(
    identity.ssl === true && identity.database === "postgres",
    "TLS_OR_DATABASE_CHECK_FAILED",
  );

  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    let transactionOpen = true;
    try {
      const schema = await readSchemaCounts(client);
      const tablesResult = await client.query(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
         ORDER BY table_name`,
      );
      const destinationTables = tablesResult.rows.map((row) => row.table_name);
      const tableCounts = await readTableCounts(client, source.tableCounts, destinationTables);
      const accounts = await readAccountChecks(client);
      const offerings = await readOfferingChecks(client);
      await client.query("COMMIT");
      transactionOpen = false;
      const extras = destinationTables.filter((table) => !source.tables.includes(table));
      const allPresent = tableCounts.every((entry) => !entry.missing);
      const totalRows = tableCounts.reduce(
        (sum, entry) => sum + (entry.destinationRows ?? 0),
        0,
      );
      return {
        identity: {
          projectRef: identity.projectRef,
          database: identity.database,
          tlsVerified: identity.ssl,
          serverVersion: identity.serverVersion,
        },
        schema,
        schemaMatchesExpected: Object.entries(expectedSchema).every(
          ([key, expected]) => schema[key] === expected,
        ),
        destinationTables: destinationTables.length,
        unexpectedTables: extras,
        tableCounts,
        missingTables: tableCounts.filter((entry) => entry.missing).map((entry) => entry.table),
        destinationRowCount: totalRows,
        destinationEmpty:
          allPresent && extras.length === 0 && totalRows === 0 && tableCounts.length === 29,
        destinationMatchesSource:
          allPresent &&
          extras.length === 0 &&
          tableCounts.length === 29 &&
          tableCounts.every((entry) => entry.destinationRows === entry.sourceRows) &&
          totalRows === source.rowCount,
        accounts,
        offerings,
      };
    } catch (error) {
      if (transactionOpen) await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    client.release();
  }
}

async function run(sourcePath, phase6A4Path, mode) {
  assertCondition(["preflight", "post-import"].includes(mode), "MODE_INVALID");
  const hashesBefore = {
    source: await hashFile(sourcePath),
    phase6A4: await hashFile(phase6A4Path),
    original: await hashFile(originalPath),
  };
  assertCondition(hashesBefore.source === expectedSourceHash, "SOURCE_SHA256_MISMATCH");
  assertCondition(hashesBefore.phase6A4 === expectedPhase6A4Hash, "PHASE6A4_SHA256_MISMATCH");
  assertCondition(hashesBefore.original === expectedOriginalHash, "ORIGINAL_SHA256_MISMATCH");
  const source = await inspectSource(sourcePath);
  assertCondition(source.rowCount === 15312, "SOURCE_ROW_COUNT_MISMATCH");

  const pool = createSupabaseTestPool(process.env.PIAT_SUPABASE_TEST_DATABASE_URL || "");
  try {
    const destination = await inspectDestination(source, pool);
    let migrationPreview = null;
    let previewError = null;
    const expectedDestinationState =
      mode === "preflight" ? destination.destinationEmpty : destination.destinationMatchesSource;
    if (destination.schemaMatchesExpected && expectedDestinationState) {
      const previewClient = await pool.connect();
      let previewTransactionOpen = false;
      try {
        await previewClient.query("BEGIN READ ONLY");
        previewTransactionOpen = true;
        migrationPreview = await migrateSqliteToPostgres({
          sourcePath,
          expectedSourceSha256: expectedSourceHash,
          destination: previewClient,
          dryRun: true,
          execute: false,
        });
      } catch (error) {
        previewError =
          error?.code && /^[A-Z0-9_]{2,64}$/.test(error.code)
            ? error.code
            : "MIGRATION_PREVIEW_FAILED";
      } finally {
        if (previewTransactionOpen) {
          try {
            await previewClient.query("ROLLBACK");
          } catch {
            previewError = "READ_ONLY_PREVIEW_ROLLBACK_FAILED";
          }
        }
        previewClient.release();
      }
    }
    const hashesAfter = {
      source: await hashFile(sourcePath),
      phase6A4: await hashFile(phase6A4Path),
      original: await hashFile(originalPath),
    };
    assertCondition(JSON.stringify(hashesBefore) === JSON.stringify(hashesAfter), "SOURCE_HASH_CHANGED");
    const status =
      destination.identity.tlsVerified &&
      destination.identity.projectRef === expectedProjectRef &&
      destination.schemaMatchesExpected &&
      migrationPreview?.status === "DRY_RUN" &&
      migrationPreview?.dryRun === true &&
      migrationPreview?.sourceSha256 === expectedSourceHash &&
      migrationPreview?.tables.length === 29 &&
      (mode === "preflight"
        ? destination.destinationEmpty &&
          migrationPreview.tables.every(
            (table) =>
              table.destinationRows === 0 &&
              table.countsMatch === (table.sourceRows === 0),
          )
        : destination.destinationMatchesSource &&
          migrationPreview.reconciled &&
          migrationPreview.tables.every(
            (table) => table.countsMatch && table.keysMatch && table.valuesMatch,
          ) &&
          destination.accounts.active_accounts === 196 &&
          destination.accounts.active_students === 180 &&
          destination.accounts.active_faculty === 15 &&
          destination.accounts.active_admins === 1 &&
          destination.accounts.registrars === 3 &&
          destination.accounts.inactive_registrars === 3 &&
          destination.accounts.active_registrars === 0 &&
          destination.accounts.unclassified_faculty === 0 &&
          destination.offerings.null_faculty_offerings === 425 &&
          destination.offerings.invalid_null_faculty_references === 0) &&
      !previewError
        ? "PASS"
        : "BLOCKED";
    return {
      mode,
      status,
      hashesBefore,
      hashesAfter,
      source,
      destination,
      migrationPreview: migrationPreview
        ? {
            status: migrationPreview.status,
            sourceSha256: migrationPreview.sourceSha256,
            sourceTables: migrationPreview.sourceTables,
            sourceColumns: migrationPreview.sourceColumns,
            sourceRows: migrationPreview.sourceRows,
            schemaValidation: migrationPreview.schemaValidation,
            destinationTables: migrationPreview.tables.map((table) => ({
              table: table.table,
              sourceRows: table.sourceRows,
              destinationRows: table.destinationRows,
              countsMatch: table.countsMatch,
              keysMatch: table.keysMatch,
              valuesMatch: table.valuesMatch,
              missingPrimaryKeys: table.missingPrimaryKeys,
              extraPrimaryKeys: table.extraPrimaryKeys,
              valueMismatches: table.valueMismatches,
            })),
            reconciled: migrationPreview.reconciled,
            idempotent: migrationPreview.idempotent,
          }
        : null,
      previewError,
      writesPerformed: false,
      importPerformed: false,
    };
  } finally {
    await pool.end();
  }
}

async function main() {
  const [sourcePath, phase6A4Path, mode = "preflight"] = process.argv.slice(2);
  assertCondition(sourcePath && phase6A4Path, "USAGE");
  const result = await run(path.resolve(sourcePath), path.resolve(phase6A4Path), mode);
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

main().catch((error) => {
  const code = /^[A-Z0-9_]{2,64}$/.test(error?.message || "")
    ? error.message
    : "LIVE_READ_ONLY_PREFLIGHT_FAILED";
  process.stderr.write(`Read-only Supabase preflight stopped (${code}). No record values were output.\n`);
  process.exitCode = 1;
});
