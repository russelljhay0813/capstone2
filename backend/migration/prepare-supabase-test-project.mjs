import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  applySupabaseTestSchema,
  createSupabaseTestPool,
  inspectSupabaseTestConnection,
  MigrationError,
} from "./supabase-test-project.mjs";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = path.resolve(backendDir, "..");
const schemaPath = path.resolve(repoDir, "database", "postgres", "schema.sql");

async function main() {
  const mode = process.argv[2];
  if (!["--verify", "--apply-schema"].includes(mode) || process.argv.length !== 3) {
    throw new MigrationError("USAGE", "configuration");
  }
  const connectionString = process.env.PIAT_SUPABASE_TEST_DATABASE_URL;
  if (!connectionString) {
    throw new MigrationError("DESTINATION_ENV_UNSET", "configuration");
  }

  const pool = createSupabaseTestPool(connectionString);
  try {
    const identity = await inspectSupabaseTestConnection(pool);
    process.stdout.write(
      `PASS — TLS connection verified for designated Supabase test project (${identity.projectRef}); PostgreSQL ${identity.serverVersion}.\n`,
    );
    if (mode === "--apply-schema") {
      const schemaSql = await fs.readFile(schemaPath, "utf8");
      const counts = await applySupabaseTestSchema(pool, schemaSql);
      process.stdout.write(
        `PASS — schema applied and verified: ${counts.tables} tables, ${counts.columns} columns, ${counts.foreign_keys} foreign keys, ${counts.checks} checks, ${counts.named_indexes} named indexes, ${counts.defaults} defaults.\n`,
      );
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  const code = error instanceof MigrationError ? error.code : "SUPABASE_TEST_SETUP_FAILED";
  const stage = error instanceof MigrationError ? error.stage : "configuration";
  const detail = /^[A-Z0-9_]{2,64}$/.test(error?.code || "") ? `; driver ${error.code}` : "";
  process.stderr.write(`Supabase test setup stopped (${code}) at ${stage}${detail}.\n`);
  process.exitCode = 1;
});
