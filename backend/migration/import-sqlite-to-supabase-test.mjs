import fs from "node:fs/promises";
import path from "node:path";
import { migrateSqliteToPostgres, renderMigrationReport } from "./sqlite-to-postgres.mjs";
import {
  createSupabaseTestPool,
  expectedProjectRef,
  inspectSupabaseTestConnection,
  MigrationError,
} from "./supabase-test-project.mjs";

function parseArgs(args) {
  const options = {};
  const flags = new Set(["--dry-run", "--execute"]);
  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];
    if (flags.has(option)) {
      options[option.slice(2)] = true;
      continue;
    }
    if (
      ![
        "--source",
        "--source-sha256",
        "--approve-source-sha256",
        "--confirm-project-ref",
        "--output",
      ].includes(option) ||
      !args[index + 1]
    ) {
      throw new MigrationError("CLI_ARGUMENT_INVALID", "configuration");
    }
    options[option.slice(2)] = args[index + 1];
    index += 1;
  }
  if (!options.source || !/^[a-f\d]{64}$/i.test(options["source-sha256"] || "")) {
    throw new MigrationError("SOURCE_APPROVAL_REQUIRED", "configuration");
  }
  if (options["confirm-project-ref"] !== expectedProjectRef) {
    throw new MigrationError("TEST_PROJECT_CONFIRMATION_REQUIRED", "configuration");
  }
  if (options.execute && options["dry-run"]) {
    throw new MigrationError("MIGRATION_MODE_CONFLICT", "configuration");
  }
  if (options.execute && !options["approve-source-sha256"]) {
    throw new MigrationError("EXECUTION_APPROVAL_REQUIRED", "configuration");
  }
  if (
    options.execute &&
    options["approve-source-sha256"].toLowerCase() !== options["source-sha256"].toLowerCase()
  ) {
    throw new MigrationError("APPROVAL_SOURCE_MISMATCH", "configuration");
  }
  if (!options.execute && options["approve-source-sha256"]) {
    throw new MigrationError("MIGRATION_MODE_CONFLICT", "configuration");
  }
  return options;
}

async function writeReport(report, error, outputPath, sourcePath) {
  const markdown = renderMigrationReport(report, error);
  if (!outputPath) {
    process.stdout.write(markdown);
    return;
  }
  const resolvedOutput = path.resolve(outputPath);
  if (resolvedOutput.toLowerCase() === path.resolve(sourcePath).toLowerCase()) {
    throw new MigrationError("REPORT_SOURCE_PATH_CONFLICT", "report");
  }
  await fs.writeFile(resolvedOutput, markdown, { flag: "wx" });
  process.stdout.write("Migration report written.\n");
}

async function main() {
  let options;
  let pool;
  let report;
  let migrationError;
  try {
    options = parseArgs(process.argv.slice(2));
    const connectionString = process.env.PIAT_SUPABASE_TEST_DATABASE_URL;
    if (!connectionString) {
      throw new MigrationError("DESTINATION_ENV_UNSET", "configuration");
    }
    pool = createSupabaseTestPool(connectionString);
    await inspectSupabaseTestConnection(pool);
    report = await migrateSqliteToPostgres({
      sourcePath: options.source,
      expectedSourceSha256: options["source-sha256"],
      destination: pool,
      dryRun: Boolean(options["dry-run"]),
      execute: Boolean(options.execute),
    });
  } catch (error) {
    migrationError =
      error instanceof MigrationError
        ? error
        : new MigrationError("SUPABASE_TEST_MIGRATION_FAILED", "configuration");
    process.exitCode = 1;
  } finally {
    if (pool) await pool.end();
  }
  try {
    await writeReport(report, migrationError, options?.output, options?.source || "");
  } catch (error) {
    process.stderr.write(
      `Unable to write the migration report (${error.code || "REPORT_ERROR"}).\n`,
    );
    process.exitCode = 1;
  }
}

main().catch(() => {
  process.stderr.write("Supabase test migration utility failed.\n");
  process.exitCode = 1;
});
