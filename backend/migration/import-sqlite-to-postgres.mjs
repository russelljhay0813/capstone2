import fs from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import {
  MigrationError,
  migrateSqliteToPostgres,
  renderMigrationReport,
  validateLocalPostgresDestination,
} from "./sqlite-to-postgres.mjs";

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
        "--destination-env",
        "--output",
      ].includes(option) ||
      !args[index + 1]
    ) {
      throw new Error(
        "Usage: node backend/migration/import-sqlite-to-postgres.mjs --source <verified-copy.db> --source-sha256 <sha256> --destination-env <LOCAL_URL_ENV_NAME> [--dry-run | --execute --approve-source-sha256 <same-sha256>] [--output <report.md>]",
      );
    }
    options[option.slice(2)] = args[index + 1];
    index += 1;
  }
  for (const required of ["source", "source-sha256", "destination-env"]) {
    if (!options[required]) {
      throw new MigrationError("CLI_ARGUMENT_REQUIRED", "configuration");
    }
  }
  if (!/^[a-f\d]{64}$/i.test(options["source-sha256"])) {
    throw new MigrationError("SOURCE_SHA256_REQUIRED", "configuration");
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(options["destination-env"])) {
    throw new MigrationError("CLI_DESTINATION_ENV_INVALID", "configuration");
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
    throw new Error("Report output path cannot overwrite the source database.");
  }
  await fs.writeFile(resolvedOutput, markdown, { flag: "wx" });
  process.stdout.write(`Migration report written to ${resolvedOutput}\n`);
}

async function main() {
  let options;
  let pool;
  let report;
  let migrationError;
  try {
    options = parseArgs(process.argv.slice(2));
    const connectionString = process.env[options["destination-env"]];
    if (!connectionString) {
      throw new MigrationError("DESTINATION_ENV_UNSET", "configuration");
    }
    validateLocalPostgresDestination(connectionString);
    pool = new pg.Pool({
      connectionString,
      max: 1,
      idleTimeoutMillis: 1000,
      connectionTimeoutMillis: 10000,
      allowExitOnIdle: true,
    });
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
        : new MigrationError("CLI_CONFIGURATION_INVALID", "configuration");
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
  process.stderr.write("SQLite-to-PostgreSQL migration utility failed.\n");
  process.exitCode = 1;
});
