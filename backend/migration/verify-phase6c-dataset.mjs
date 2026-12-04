import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sqlite3 from "sqlite3";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const originalPath = path.join(repoRoot, "database", "piat.db");
const expectedOriginalHash = "fdbb6eb43cc43150f601e18a878f9ad6de08284e1e2109c5fb71a1fc941c677d";
const expectedPhase6A4Hash = "90247ffcd8eb01048bdbe04bf91569c9a72fb7ddb1600392e9ac843cbb592839";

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

function get(database, sql, parameters = []) {
  return new Promise((resolve, reject) => {
    database.get(sql, parameters, (error, row) => (error ? reject(error) : resolve(row)));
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

async function verify(datasetPath, expectedDatasetHash, phase6A4Path) {
  assertCondition(
    /^[a-f\d]{64}$/i.test(expectedDatasetHash || "") &&
      expectedDatasetHash.toLowerCase() ===
        "3e33945a16dd4a982506106a714ed204358f9ed5656fbdd425ed832c942e47ae",
    "EXPECTED_DATASET_SHA256_REQUIRED",
  );
  const before = {
    dataset: await hashFile(datasetPath),
    phase6A4: await hashFile(phase6A4Path),
    original: await hashFile(originalPath),
  };
  assertCondition(before.dataset === expectedDatasetHash, "DATASET_SHA256_MISMATCH");
  assertCondition(before.phase6A4 === expectedPhase6A4Hash, "PHASE6A4_SHA256_MISMATCH");
  assertCondition(before.original === expectedOriginalHash, "ORIGINAL_SHA256_MISMATCH");

  const database = await openReadOnly(datasetPath);
  try {
    await new Promise((resolve, reject) =>
      database.exec("PRAGMA query_only=ON", (error) => (error ? reject(error) : resolve())),
    );
    const integrity = (await get(database, "PRAGMA integrity_check")).integrity_check;
    const foreignKeyViolations = (await all(database, "PRAGMA foreign_key_check")).length;
    const tables = await all(
      database,
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
    );
    const tableCounts = {};
    for (const { name } of tables) {
      tableCounts[name] = Number(
        (await get(database, `SELECT COUNT(*) AS count FROM ${quoteIdentifier(name)}`)).count,
      );
    }

    const activeUsers = await all(
      database,
      `SELECT role, password, temporaryPassword
       FROM users WHERE status = 'active'`,
    );
    const activeByRole = {};
    for (const user of activeUsers) {
      activeByRole[user.role] = (activeByRole[user.role] || 0) + 1;
    }
    const activeScryptHashes = activeUsers.filter(
      (user) => typeof user.password === "string" && user.password.startsWith("scrypt$"),
    );
    const distinctActiveHashes = new Set(activeScryptHashes.map((user) => user.password)).size;
    const activeTemporaryPasswordsCleared = activeUsers.every(
      (user) => user.temporaryPassword === null,
    );
    const registrarCounts = await get(
      database,
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status = 'inactive' THEN 1 ELSE 0 END) AS inactive,
              SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active
       FROM users WHERE role = 'registrar'`,
    );
    const facultyAccounts = await all(database, `SELECT userId FROM users WHERE role = 'faculty'`);
    const unclassifiedFaculty = facultyAccounts.filter(
      (user) => !/^MOCK-FAC2026-\d{4}$/i.test(String(user.userId || "")),
    ).length;
    const studentPasswordPairs = await all(
      database,
      `SELECT user.password AS userPassword, student.password AS studentPassword
       FROM users AS user
       JOIN students AS student ON student.userId = user.id
       WHERE user.role = 'student' AND user.status = 'active'`,
    );
    const synchronizedStudentPasswords = studentPasswordPairs.filter(
      (pair) =>
        pair.userPassword === pair.studentPassword &&
        String(pair.userPassword).startsWith("scrypt$"),
    ).length;
    const unassignedOfferings = await get(
      database,
      `SELECT COUNT(*) AS total,
              SUM(CASE
                WHEN subject.id IS NULL OR academicYear.id IS NULL
                  OR semester.id IS NULL OR section.id IS NULL
                THEN 1 ELSE 0 END) AS invalidReferences
       FROM subjectOfferings AS offering
       LEFT JOIN subjects AS subject ON subject.id = offering.subjectId
       LEFT JOIN academicYears AS academicYear ON academicYear.id = offering.academicYearId
       LEFT JOIN semesters AS semester ON semester.id = offering.semesterId
       LEFT JOIN sections AS section ON section.id = offering.sectionId
       WHERE offering.facultyId IS NULL`,
    );
    const after = {
      dataset: await hashFile(datasetPath),
      phase6A4: await hashFile(phase6A4Path),
      original: await hashFile(originalPath),
    };

    assertCondition(integrity === "ok" && foreignKeyViolations === 0, "DATASET_INTEGRITY_FAILED");
    assertCondition(
      tables.length === 29 &&
        Object.values(tableCounts).reduce((sum, count) => sum + count, 0) === 15312,
      "DATASET_INVENTORY_MISMATCH",
    );
    assertCondition(
      activeUsers.length === 196 &&
        activeByRole.student === 180 &&
        activeByRole.faculty === 15 &&
        activeByRole.admin === 1 &&
        activeScryptHashes.length === 196 &&
        distinctActiveHashes === 196 &&
        activeTemporaryPasswordsCleared,
      "ACTIVE_ACCOUNT_VALIDATION_FAILED",
    );
    assertCondition(
      Number(registrarCounts.total) === 3 &&
        Number(registrarCounts.inactive) === 3 &&
        Number(registrarCounts.active) === 0,
      "REGISTRAR_STATUS_VALIDATION_FAILED",
    );
    assertCondition(
      unclassifiedFaculty === 0 && synchronizedStudentPasswords === 180,
      "FACULTY_EXCLUSION_OR_STUDENT_HASH_VALIDATION_FAILED",
    );
    assertCondition(
      Number(unassignedOfferings.total) >= 186,
      "NULL_FACULTY_OFFERING_COUNT_MISMATCH",
    );
    assertCondition(
      Number(unassignedOfferings.invalidReferences || 0) === 0,
      "NULL_FACULTY_OFFERING_REFERENCE_INVALID",
    );
    assertCondition(
      JSON.stringify(before) === JSON.stringify(after),
      "DATABASE_CHANGED_DURING_AUDIT",
    );

    return {
      hashes: before,
      hashesUnchangedDuringAudit: true,
      integrity,
      foreignKeyViolations,
      tableCount: tables.length,
      rowCount: Object.values(tableCounts).reduce((sum, count) => sum + count, 0),
      tableCounts,
      activeAccounts: activeUsers.length,
      activeAccountsByRole: activeByRole,
      activeScryptHashCount: activeScryptHashes.length,
      distinctActiveScryptHashCount: distinctActiveHashes,
      activeTemporaryPasswordsCleared,
      registrarAccounts: {
        total: Number(registrarCounts.total),
        inactive: Number(registrarCounts.inactive),
        active: Number(registrarCounts.active),
      },
      unclassifiedFacultyAccounts: unclassifiedFaculty,
      synchronizedStudentPasswordPairs: synchronizedStudentPasswords,
      nullFacultyOfferings: Number(unassignedOfferings.total),
      nullFacultyOfferingsWithInvalidRequiredReferences: Number(
        unassignedOfferings.invalidReferences || 0,
      ),
    };
  } finally {
    await close(database);
  }
}

async function main() {
  const [datasetPath, expectedDatasetHash, phase6A4Path] = process.argv.slice(2);
  assertCondition(datasetPath && expectedDatasetHash && phase6A4Path, "USAGE");
  process.stdout.write(
    `${JSON.stringify(
      await verify(path.resolve(datasetPath), expectedDatasetHash, path.resolve(phase6A4Path)),
    )}\n`,
  );
}

main().catch((error) => {
  const code = /^[A-Z0-9_]{2,64}$/.test(error?.message || "")
    ? error.message
    : "PHASE6C_DATASET_VERIFICATION_FAILED";
  process.stderr.write(
    `Read-only Phase 6C verification stopped (${code}). No record values were output.\n`,
  );
  process.exitCode = 1;
});
