import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { MigrationError } from "./sqlite-to-postgres.mjs";

const expectedProjectRef = "cmtzbfysfpltjmzdpvmy";
const expectedPoolerHost = "aws-0-ap-southeast-1.pooler.supabase.com";
const expectedPoolerUser = `postgres.${expectedProjectRef}`;
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export function validateSupabaseTestConnectionString(connectionString) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new MigrationError("INVALID_DESTINATION_URL", "destination-configuration");
  }

  let username;
  try {
    username = decodeURIComponent(url.username);
  } catch {
    throw new MigrationError("INVALID_DESTINATION_URL", "destination-configuration");
  }

  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.hostname.toLowerCase() !== expectedPoolerHost ||
    url.port !== "5432" ||
    url.pathname !== "/postgres" ||
    username !== expectedPoolerUser ||
    !url.password ||
    url.searchParams.has("sslmode")
  ) {
    throw new MigrationError("SUPABASE_TEST_DESTINATION_REFUSED", "destination-configuration");
  }

  return {
    projectRef: expectedProjectRef,
    host: expectedPoolerHost,
    port: 5432,
    database: "postgres",
    username: expectedPoolerUser,
  };
}

export function createSupabaseTestPool(connectionString) {
  validateSupabaseTestConnectionString(connectionString);
  const certificatePath = process.env.PIAT_SUPABASE_TEST_SSL_CA;
  if (!certificatePath) {
    throw new MigrationError("SUPABASE_CA_REQUIRED", "destination-configuration");
  }
  const resolvedCertificatePath = path.resolve(certificatePath);
  const relativeCertificatePath = path.relative(repoRoot, resolvedCertificatePath);
  if (
    relativeCertificatePath === "" ||
    (!relativeCertificatePath.startsWith(`..${path.sep}`) &&
      relativeCertificatePath !== ".." &&
      !path.isAbsolute(relativeCertificatePath))
  ) {
    throw new MigrationError("SUPABASE_CA_PATH_REFUSED", "destination-configuration");
  }
  let ca;
  try {
    ca = fs.readFileSync(resolvedCertificatePath, "utf8");
  } catch {
    throw new MigrationError("SUPABASE_CA_UNAVAILABLE", "destination-configuration");
  }
  if (!ca.includes("-----BEGIN CERTIFICATE-----") || !ca.includes("-----END CERTIFICATE-----")) {
    throw new MigrationError("SUPABASE_CA_INVALID", "destination-configuration");
  }
  const pool = new pg.Pool({
    connectionString,
    ssl: { ca, rejectUnauthorized: true },
    max: 3,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 10000,
    allowExitOnIdle: true,
  });
  pool.on("error", (error) => {
    process.stderr.write(
      `Unexpected idle Supabase test connection error (${/^[0-9A-Z]{5}$/.test(error?.code || "") ? error.code : "unknown"}).\n`,
    );
  });
  return pool;
}

export async function inspectSupabaseTestConnection(pool) {
  const client = await pool.connect();
  try {
    const result = await client.query(
      `SELECT current_database() AS database_name,
              current_user AS database_user,
              current_setting('server_version') AS server_version`,
    );
    const identity = result.rows[0];
    const tlsSocket = client.connection?.stream;
    const tlsVerified = tlsSocket?.encrypted === true && tlsSocket?.authorized === true;
    if (
      identity.database_name !== "postgres" ||
      !["postgres", expectedPoolerUser].includes(identity.database_user) ||
      !tlsVerified
    ) {
      throw new MigrationError("SUPABASE_TEST_IDENTITY_MISMATCH", "connection-validation");
    }
    return {
      projectRef: expectedProjectRef,
      database: identity.database_name,
      user: identity.database_user,
      ssl: tlsVerified,
      serverVersion: identity.server_version,
    };
  } finally {
    client.release();
  }
}

export async function applySupabaseTestSchema(pool, schemaSql) {
  const client = await pool.connect();
  try {
    const existing = await client.query(
      `SELECT COUNT(*)::integer AS relation_count
       FROM pg_class relation
       JOIN pg_namespace schema ON schema.oid = relation.relnamespace
       WHERE schema.nspname = 'public'
         AND relation.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')`,
    );
    if (existing.rows[0].relation_count !== 0) {
      throw new MigrationError("SUPABASE_TEST_SCHEMA_NOT_EMPTY", "schema-preflight");
    }

    try {
      await client.query(schemaSql);
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // The connection may already have been reset by PostgreSQL.
      }
      if (error instanceof MigrationError) throw error;
      const code = /^[0-9A-Z]{5}$/.test(error?.code || "") ? error.code : "unknown";
      throw new MigrationError("SUPABASE_TEST_SCHEMA_APPLY_FAILED", "schema-apply", {
        databaseCode: code,
      });
    }

    const catalog = await client.query(
      `SELECT
         (SELECT COUNT(*) FROM information_schema.tables
          WHERE table_schema = 'public' AND table_type = 'BASE TABLE')::integer AS tables,
         (SELECT COUNT(*) FROM information_schema.columns
          WHERE table_schema = 'public')::integer AS columns,
         (SELECT COUNT(*) FROM pg_constraint constraint_row
          JOIN pg_class table_row ON table_row.oid = constraint_row.conrelid
          JOIN pg_namespace schema ON schema.oid = table_row.relnamespace
          WHERE schema.nspname = 'public' AND constraint_row.contype = 'f')::integer AS foreign_keys,
         (SELECT COUNT(*) FROM pg_constraint constraint_row
          JOIN pg_class table_row ON table_row.oid = constraint_row.conrelid
          JOIN pg_namespace schema ON schema.oid = table_row.relnamespace
          WHERE schema.nspname = 'public' AND constraint_row.contype = 'c')::integer AS checks,
         (SELECT COUNT(*) FROM pg_indexes
          WHERE schemaname = 'public' AND indexname LIKE 'idx_%')::integer AS named_indexes,
         (SELECT COUNT(*) FROM information_schema.columns
          WHERE table_schema = 'public' AND column_default IS NOT NULL)::integer AS defaults`,
    );
    const counts = catalog.rows[0];
    if (
      counts.tables !== 29 ||
      counts.columns !== 259 ||
      counts.foreign_keys !== 47 ||
      counts.checks !== 27 ||
      counts.named_indexes !== 31 ||
      counts.defaults !== 23
    ) {
      throw new MigrationError("SUPABASE_TEST_SCHEMA_COUNTS_MISMATCH", "schema-validation");
    }
    return counts;
  } finally {
    client.release();
  }
}

export { expectedProjectRef, MigrationError };
