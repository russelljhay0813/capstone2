import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sqlite3 from "sqlite3";
import { classifyRegistrarProvenance } from "./registrar-provenance.mjs";

function assertCondition(condition, code) {
  if (!condition) throw new Error(code);
}

function openReadOnly(databasePath) {
  return new Promise((resolve, reject) => {
    const database = new sqlite3.Database(databasePath, sqlite3.OPEN_READONLY, (error) =>
      error ? reject(error) : resolve(database),
    );
  });
}

function close(database) {
  return new Promise((resolve, reject) => {
    database.close((error) => (error ? reject(error) : resolve()));
  });
}

function all(database, sql, parameters = []) {
  return new Promise((resolve, reject) => {
    database.all(sql, parameters, (error, rows) => (error ? reject(error) : resolve(rows)));
  });
}

function hashFile(filePath) {
  return fs
    .readFile(filePath)
    .then((content) => crypto.createHash("sha256").update(content).digest("hex"));
}

async function investigate(databasePath, expectedHash) {
  assertCondition(/^[a-f\d]{64}$/i.test(expectedHash || ""), "EXPECTED_SHA256_REQUIRED");
  const sourceHash = await hashFile(databasePath);
  assertCondition(
    sourceHash.toLowerCase() === expectedHash.toLowerCase(),
    "SOURCE_SHA256_MISMATCH",
  );

  const database = await openReadOnly(databasePath);
  try {
    await new Promise((resolve, reject) =>
      database.exec("PRAGMA query_only=ON", (error) => (error ? reject(error) : resolve())),
    );
    const users = await all(
      database,
      `SELECT id, userId, username, email, firstName, lastName, role, status, createdAt
       FROM users WHERE role IN ('registrar', 'admin')`,
    );
    const provenance = classifyRegistrarProvenance(users);
    const { registrars, confirmedSynthetic, defaultRegistrarMatches } = provenance;
    const databaseTables = await all(
      database,
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
    );
    const tableNames = new Set(databaseTables.map(({ name }) => name));
    const hasAccountCreationAuditTable = [...tableNames].some((name) =>
      /user.*(audit|history)|account.*(audit|history)/i.test(name),
    );
    const finalHash = await hashFile(databasePath);
    assertCondition(finalHash === sourceHash, "SOURCE_SHA256_CHANGED_DURING_INSPECTION");
    assertCondition(registrars.length === 3, "REGISTRAR_COUNT_MISMATCH");
    return {
      sourceSha256: sourceHash,
      sourceSha256UnchangedDuringInspection: true,
      registrarAccounts: registrars.length,
      activeRegistrars: registrars.filter((user) => user.status === "active").length,
      mockMarkedRegistrars: registrars.filter((user) => /mock/i.test(String(user.userId))).length,
      defaultFixtureMetadataMatches: defaultRegistrarMatches.length,
      sharedDefaultCreationTimestampMatches: confirmedSynthetic.length,
      confirmedSyntheticRegistrars: confirmedSynthetic.length,
      preserveUnchangedAndDisableAuthentication: provenance.unconfirmed.length,
      matchingDefaultAdminMetadata: provenance.defaultAdminFound,
      accountCreationAuditTablePresent: hasAccountCreationAuditTable,
      creationEvidence:
        "Exact metadata match to the repository's built-in default registrar fixture plus the default admin's shared creation timestamp.",
      privacy: "Aggregate results only; no account values or credentials emitted.",
    };
  } finally {
    await close(database);
  }
}

async function main() {
  const databasePath = process.argv[2];
  const expectedHash = process.argv[3];
  assertCondition(databasePath && expectedHash, "USAGE");
  process.stdout.write(
    `${JSON.stringify(await investigate(path.resolve(databasePath), expectedHash))}\n`,
  );
}

main().catch((error) => {
  const code = /^[A-Z0-9_]{2,64}$/.test(error?.message || "")
    ? error.message
    : "REGISTRAR_PROVENANCE_INVESTIGATION_FAILED";
  process.stderr.write(`Read-only registrar investigation stopped (${code}).\n`);
  process.exitCode = 1;
});
