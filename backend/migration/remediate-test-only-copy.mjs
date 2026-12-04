import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sqlite3 from "sqlite3";
import { hashPassword, verifyPassword } from "../password-auth.js";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = path.resolve(backendDir, "..");
const demoCredentialSourcePath = path.join(backendDir, "db.js");
const seedCredentialSourcePath = path.join(backendDir, "seed-test-data.mjs");

function assertCondition(condition, code) {
  if (!condition) throw new Error(code);
}

function quoteIdentifier(identifier) {
  return `"${String(identifier).replaceAll('"', '""')}"`;
}

function openDatabase(databasePath, mode) {
  return new Promise((resolve, reject) => {
    const database = new sqlite3.Database(databasePath, mode, (error) =>
      error ? reject(error) : resolve(database),
    );
  });
}

function closeDatabase(database) {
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

function run(database, sql, parameters = []) {
  return new Promise((resolve, reject) => {
    database.run(sql, parameters, function (error) {
      error ? reject(error) : resolve({ changes: this.changes });
    });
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

async function inventory(database) {
  const tableRows = await all(
    database,
    `SELECT name FROM sqlite_master
     WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
  );
  const tables = [];
  let columnCount = 0;
  let rowCount = 0;
  for (const { name } of tableRows) {
    const quoted = quoteIdentifier(name);
    const columns = await all(database, `PRAGMA table_info(${quoted})`);
    const count = Number((await get(database, `SELECT COUNT(*) AS count FROM ${quoted}`)).count);
    columnCount += columns.length;
    rowCount += count;
    tables.push({ name, columns, count });
  }
  return { tables, tableCount: tables.length, columnCount, rowCount };
}

async function captureRows(database, schema, targetUserIds, targetStudentIds) {
  const snapshot = new Map();
  for (const table of schema.tables) {
    const tableName = table.name;
    const rows = await all(database, `SELECT * FROM ${quoteIdentifier(tableName)}`);
    const projectedRows = rows.map((row) => {
      const isTargetUser = tableName === "users" && targetUserIds.has(row.id);
      const isTargetStudent = tableName === "students" && targetStudentIds.has(row.id);
      const projection = {};
      for (const column of table.columns) {
        if (
          (isTargetUser && ["password", "temporaryPassword"].includes(column.name)) ||
          (isTargetStudent && column.name === "password")
        ) {
          continue;
        }
        projection[column.name] = row[column.name];
      }
      return JSON.stringify(projection);
    });
    projectedRows.sort();
    snapshot.set(tableName, projectedRows);
  }
  return snapshot;
}

function snapshotsEqual(left, right) {
  if (left.size !== right.size) return false;
  for (const [tableName, rows] of left) {
    const otherRows = right.get(tableName);
    if (!otherRows || rows.length !== otherRows.length) return false;
    for (let index = 0; index < rows.length; index += 1) {
      if (rows[index] !== otherRows[index]) return false;
    }
  }
  return true;
}

function extractCredential(source, expression, errorCode) {
  const match = source.match(expression);
  assertCondition(match?.[1], errorCode);
  return match[1];
}

function generateUniqueCredential(existing) {
  let credential;
  do {
    credential = crypto.randomBytes(32).toString("hex");
  } while (existing.has(credential));
  existing.add(credential);
  return credential;
}

async function validateDatabase(database) {
  const integrity = await get(database, "PRAGMA integrity_check");
  const violations = await all(database, "PRAGMA foreign_key_check");
  assertCondition(integrity?.integrity_check === "ok", "COPY_INTEGRITY_FAILED");
  assertCondition(violations.length === 0, "COPY_FOREIGN_KEY_CHECK_FAILED");
  return { integrity: integrity.integrity_check, foreignKeyViolations: 0 };
}

async function remediate(originalPath, copyPath, expectedSourceHash) {
  assertCondition(
    /^[a-f\d]{64}$/i.test(expectedSourceHash || ""),
    "EXPECTED_SOURCE_SHA256_REQUIRED",
  );
  const resolvedOriginal = path.resolve(originalPath);
  const resolvedCopy = path.resolve(copyPath);
  assertCondition(
    resolvedOriginal.toLowerCase() !== resolvedCopy.toLowerCase(),
    "COPY_MUST_DIFFER_FROM_SOURCE",
  );
  const relativeCopy = path.relative(repoDir, resolvedCopy);
  assertCondition(
    relativeCopy === ".." ||
      relativeCopy.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relativeCopy),
    "COPY_MUST_BE_OUTSIDE_REPOSITORY",
  );
  const sourceHashBefore = await hashFile(resolvedOriginal);
  assertCondition(
    sourceHashBefore.toLowerCase() === expectedSourceHash.toLowerCase(),
    "SOURCE_SHA256_MISMATCH_BEFORE",
  );
  await fs.access(resolvedCopy);
  const copyHashBefore = await hashFile(resolvedCopy);

  const [seedSource, databaseSource] = await Promise.all([
    fs.readFile(seedCredentialSourcePath, "utf8"),
    fs.readFile(demoCredentialSourcePath, "utf8"),
  ]);
  const seedCredential = extractCredential(
    seedSource,
    /^const PASSWORD = "([^"]+)";/m,
    "SEED_CREDENTIAL_SOURCE_UNAVAILABLE",
  );
  const demoCredential = extractCredential(
    databaseSource,
    /const adminPassword = hashSeedPassword\("([^"]+)"\);/,
    "DEMO_CREDENTIAL_SOURCE_UNAVAILABLE",
  );

  const database = await openDatabase(resolvedCopy, sqlite3.OPEN_READWRITE);
  database.configure("busyTimeout", 10000);
  let stage = "open-copy";
  try {
    await run(database, "PRAGMA foreign_keys = ON");
    stage = "validate-source-copy";
    await validateDatabase(database);
    const beforeSchema = await inventory(database);
    assertCondition(
      beforeSchema.tableCount === 29 &&
        beforeSchema.columnCount === 259 &&
        beforeSchema.rowCount === 15322,
      "COPY_INVENTORY_UNEXPECTED",
    );

    stage = "classify-allowlist";
    const users = await all(
      database,
      `SELECT id, userId, role, status, email, password, temporaryPassword
       FROM users`,
    );
    const students = await all(database, `SELECT id, userId, password FROM students`);
    const facultyUsers = users.filter((user) => user.role === "faculty");
    const studentUsers = users.filter((user) => user.role === "student");
    const adminUsers = users.filter((user) => user.role === "admin");
    const studentTargets = studentUsers.filter(
      (user) =>
        /^MOCK-/i.test(String(user.userId || "")) &&
        String(user.password || "").startsWith("scrypt$") &&
        verifyPassword(seedCredential, user.password),
    );
    const facultyFixtureTargets = facultyUsers.filter(
      (user) =>
        /^MOCK-FAC2026-\d{4}$/i.test(String(user.userId || "")) &&
        verifyPassword(seedCredential, user.password) &&
        user.temporaryPassword === seedCredential,
    );
    const unclassifiedFaculty = facultyUsers.filter(
      (user) => !/^MOCK-FAC2026-\d{4}$/i.test(String(user.userId || "")),
    );
    const sharedPasswordFaculty = facultyUsers.filter((user) =>
      verifyPassword(seedCredential, user.password),
    );
    const adminTarget = adminUsers.filter(
      (user) =>
        user.password === demoCredential &&
        user.temporaryPassword === demoCredential &&
        verifyPassword(demoCredential, user.password),
    );

    assertCondition(studentUsers.length === 180, "STUDENT_ACCOUNT_COUNT_MISMATCH");
    assertCondition(studentTargets.length === 180, "STUDENT_FIXTURE_ALLOWLIST_MISMATCH");
    assertCondition(facultyUsers.length === 20, "FACULTY_ACCOUNT_COUNT_MISMATCH");
    assertCondition(facultyFixtureTargets.length === 15, "FACULTY_FIXTURE_ALLOWLIST_MISMATCH");
    assertCondition(unclassifiedFaculty.length === 5, "UNCLASSIFIED_FACULTY_COUNT_MISMATCH");
    assertCondition(sharedPasswordFaculty.length === 19, "SHARED_FACULTY_COUNT_MISMATCH");
    assertCondition(
      sharedPasswordFaculty.filter((user) => unclassifiedFaculty.includes(user)).length === 4,
      "UNCLASSIFIED_FACULTY_OVERLAP_MISMATCH",
    );
    assertCondition(
      adminUsers.length === 1 && adminTarget.length === 1,
      "ADMIN_ALLOWLIST_MISMATCH",
    );
    assertCondition(
      users.length === 204 && users.filter((user) => user.status === "active").length === 204,
      "USER_ACCOUNT_STATE_MISMATCH",
    );

    const studentTargetsById = new Map(studentTargets.map((user) => [user.id, user]));
    const studentProfiles = students.filter((student) => studentTargetsById.has(student.userId));
    assertCondition(studentProfiles.length === 180, "STUDENT_PROFILE_LINK_COUNT_MISMATCH");
    const profilesByUserId = new Map();
    for (const profile of studentProfiles) {
      assertCondition(!profilesByUserId.has(profile.userId), "DUPLICATE_STUDENT_PROFILE_LINK");
      profilesByUserId.set(profile.userId, profile);
      assertCondition(
        profile.password === studentTargetsById.get(profile.userId).password,
        "STUDENT_PASSWORD_PRECONDITION_MISMATCH",
      );
    }

    const targetUsers = [...studentTargets, ...facultyFixtureTargets, ...adminTarget];
    const targetUserIds = new Set(targetUsers.map((user) => user.id));
    assertCondition(targetUserIds.size === 196, "TARGET_ACCOUNT_OVERLAP_MISMATCH");
    assertCondition(
      !unclassifiedFaculty.some((user) => targetUserIds.has(user.id)),
      "UNCLASSIFIED_FACULTY_INCLUDED",
    );
    const targetStudentProfiles = studentProfiles;
    const targetStudentIds = new Set(targetStudentProfiles.map((student) => student.id));
    const beforeRows = await captureRows(database, beforeSchema, targetUserIds, targetStudentIds);

    stage = "generate-credentials";
    const plaintexts = new Set();
    const hashes = new Set();
    const credentialByUserId = new Map();
    for (const user of targetUsers) {
      const plaintext = generateUniqueCredential(plaintexts);
      const storedHash = hashPassword(plaintext);
      assertCondition(storedHash.startsWith("scrypt$"), "PASSWORD_HASH_FORMAT_UNEXPECTED");
      assertCondition(!hashes.has(storedHash), "DUPLICATE_STORED_PASSWORD_HASH");
      hashes.add(storedHash);
      credentialByUserId.set(user.id, { plaintext, storedHash, role: user.role });
    }
    assertCondition(plaintexts.size === 196 && hashes.size === 196, "CREDENTIAL_UNIQUENESS_FAILED");

    stage = "update-and-verify-transaction";
    let rejectedWrongCredentials = 0;
    await run(database, "BEGIN IMMEDIATE");
    let transactionOpen = true;
    try {
      for (const user of targetUsers) {
        const credential = credentialByUserId.get(user.id);
        const userUpdate = await run(
          database,
          `UPDATE users SET password = ?, temporaryPassword = NULL
           WHERE id = ? AND role = ? AND password = ?`,
          [credential.storedHash, user.id, user.role, user.password],
        );
        assertCondition(userUpdate.changes === 1, "TARGET_USER_UPDATE_COUNT_MISMATCH");
        if (user.role === "student") {
          const profile = profilesByUserId.get(user.id);
          const profileUpdate = await run(
            database,
            `UPDATE students SET password = ?
             WHERE id = ? AND userId = ? AND password = ?`,
            [credential.storedHash, profile.id, user.id, profile.password],
          );
          assertCondition(
            profileUpdate.changes === 1,
            "TARGET_STUDENT_PROFILE_UPDATE_COUNT_MISMATCH",
          );
        }
      }

      const usersAfter = await all(
        database,
        `SELECT id, role, status, password, temporaryPassword FROM users`,
      );
      const userRowsById = new Map(usersAfter.map((user) => [user.id, user]));
      let verifiedCredentials = 0;
      let synchronizedStudentProfiles = 0;
      for (const [userId, credential] of credentialByUserId) {
        const user = userRowsById.get(userId);
        assertCondition(
          user && user.temporaryPassword === null,
          "TARGET_TEMPORARY_VALUE_NOT_CLEARED",
        );
        assertCondition(
          verifyPassword(credential.plaintext, user.password),
          "TARGET_CREDENTIAL_VERIFICATION_FAILED",
        );
        const wrongCredential = crypto.randomBytes(32).toString("hex");
        assertCondition(
          !verifyPassword(wrongCredential, user.password),
          "WRONG_CREDENTIAL_ACCEPTED",
        );
        verifiedCredentials += 1;
        rejectedWrongCredentials += 1;

        if (credential.role === "student") {
          const profile = await get(
            database,
            `SELECT id, userId, password FROM students WHERE userId = ?`,
            [userId],
          );
          assertCondition(profile, "TARGET_STUDENT_PROFILE_MISSING");
          assertCondition(profile.password === user.password, "STUDENT_PASSWORDS_NOT_SYNCHRONIZED");
          assertCondition(
            verifyPassword(credential.plaintext, profile.password),
            "STUDENT_PROFILE_CREDENTIAL_VERIFICATION_FAILED",
          );
          synchronizedStudentProfiles += 1;
        }
      }
      assertCondition(
        verifiedCredentials === 196 &&
          rejectedWrongCredentials === 196 &&
          synchronizedStudentProfiles === 180,
        "CREDENTIAL_VERIFICATION_TOTAL_MISMATCH",
      );

      const afterSchema = await inventory(database);
      assertCondition(
        afterSchema.tableCount === beforeSchema.tableCount &&
          afterSchema.columnCount === beforeSchema.columnCount &&
          afterSchema.rowCount === beforeSchema.rowCount,
        "COPY_INVENTORY_CHANGED",
      );
      const afterRows = await captureRows(database, afterSchema, targetUserIds, targetStudentIds);
      assertCondition(snapshotsEqual(beforeRows, afterRows), "UNRELATED_RECORDS_CHANGED");
      const validation = await validateDatabase(database);
      assertCondition(validation.foreignKeyViolations === 0, "COPY_FOREIGN_KEY_CHECK_FAILED");
      const sourceHashDuring = await hashFile(resolvedOriginal);
      assertCondition(
        sourceHashDuring.toLowerCase() === expectedSourceHash.toLowerCase(),
        "SOURCE_SHA256_CHANGED_DURING_REMEDIATION",
      );

      await run(database, "COMMIT");
      transactionOpen = false;
    } catch (error) {
      if (transactionOpen) await run(database, "ROLLBACK");
      throw error;
    }

    stage = "post-commit-inventory";
    const afterCommitSchema = await inventory(database);
    const afterCommitRows = await captureRows(
      database,
      afterCommitSchema,
      targetUserIds,
      targetStudentIds,
    );
    assertCondition(
      snapshotsEqual(beforeRows, afterCommitRows),
      "POST_COMMIT_UNRELATED_RECORDS_CHANGED",
    );
    const afterCommitValidation = await validateDatabase(database);
    stage = "close-copy";
    await closeDatabase(database);

    stage = "hash-copy";
    const copyHashAfter = await hashFile(resolvedCopy);
    const sourceHashAfter = await hashFile(resolvedOriginal);
    assertCondition(
      sourceHashAfter.toLowerCase() === expectedSourceHash.toLowerCase(),
      "SOURCE_SHA256_CHANGED_AFTER_REMEDIATION",
    );

    stage = "persisted-credential-verification";
    const verification = await openDatabase(resolvedCopy, sqlite3.OPEN_READONLY);
    let persistedCredentialVerifications = 0;
    let persistedStudentProfileVerifications = 0;
    try {
      for (const [userId, credential] of credentialByUserId) {
        stage = "verify-persisted-user";
        const user = await get(
          verification,
          `SELECT role, password, temporaryPassword FROM users WHERE id = ?`,
          [userId],
        );
        assertCondition(
          user && user.temporaryPassword === null,
          "PERSISTED_TEMPORARY_VALUE_NOT_CLEARED",
        );
        assertCondition(
          verifyPassword(credential.plaintext, user.password),
          "PERSISTED_CREDENTIAL_VERIFICATION_FAILED",
        );
        persistedCredentialVerifications += 1;
        if (credential.role === "student") {
          stage = "verify-persisted-student";
          const profile = await get(
            verification,
            `SELECT password FROM students WHERE userId = ?`,
            [userId],
          );
          assertCondition(
            profile && profile.password === user.password,
            "PERSISTED_STUDENT_PASSWORDS_NOT_SYNCHRONIZED",
          );
          assertCondition(
            verifyPassword(credential.plaintext, profile.password),
            "PERSISTED_STUDENT_CREDENTIAL_VERIFICATION_FAILED",
          );
          persistedStudentProfileVerifications += 1;
        }
      }
    } finally {
      stage = "close-verification";
      await closeDatabase(verification);
    }
    stage = "verify-persisted-total";
    assertCondition(
      persistedCredentialVerifications === 196 && persistedStudentProfileVerifications === 180,
      "PERSISTED_VERIFICATION_TOTAL_MISMATCH",
    );
    stage = "verify-final-source";
    const sourceHashFinal = await hashFile(resolvedOriginal);
    assertCondition(
      sourceHashFinal.toLowerCase() === expectedSourceHash.toLowerCase(),
      "SOURCE_SHA256_CHANGED_AFTER_VERIFICATION",
    );

    return {
      result: "PASS",
      sourceDatabaseSha256Before: sourceHashBefore,
      sourceDatabaseSha256After: sourceHashFinal,
      isolatedCopySha256Before: copyHashBefore,
      isolatedCopySha256After: copyHashAfter,
      sourceDatabaseUnchanged:
        sourceHashBefore === sourceHashAfter && sourceHashAfter === sourceHashFinal,
      sourceInventory: {
        tables: beforeSchema.tableCount,
        columns: beforeSchema.columnCount,
        rows: beforeSchema.rowCount,
      },
      copyInventoryAfter: {
        tables: afterCommitSchema.tableCount,
        columns: afterCommitSchema.columnCount,
        rows: afterCommitSchema.rowCount,
        integrity: afterCommitValidation.integrity,
        foreignKeyViolations: afterCommitValidation.foreignKeyViolations,
      },
      counts: {
        updatedUserAccounts: targetUsers.length,
        studentAccounts: studentTargets.length,
        markedFacultyAccounts: facultyFixtureTargets.length,
        demoAdministratorAccounts: adminTarget.length,
        excludedUnclassifiedFacultyAccounts: unclassifiedFaculty.length,
        sharedCredentialUnclassifiedFacultyOverlap: 4,
        updatedStudentProfileRows: targetStudentProfiles.length,
        updatedCredentialRows: targetUsers.length + targetStudentProfiles.length,
        unchangedUnrelatedRows:
          beforeSchema.rowCount - targetUsers.length - targetStudentProfiles.length,
      },
      verification: {
        uniqueGeneratedCredentials: plaintexts.size,
        uniqueStoredScryptHashes: hashes.size,
        correctCredentialsAccepted: persistedCredentialVerifications,
        incorrectCredentialsRejected: rejectedWrongCredentials,
        studentProfileCredentialsVerified: persistedStudentProfileVerifications,
        temporaryPasswordFieldsCleared: 196,
        unrelatedRowsAndOtherFieldsUnchanged: true,
        unclassifiedFacultyRowsUnchanged: unclassifiedFaculty.length,
      },
      outputScope:
        "Aggregate results and database-file SHA-256 values only; no account or credential values.",
    };
  } catch (error) {
    await closeDatabase(database).catch(() => {});
    if (error && typeof error === "object") error.auditStage = stage;
    throw error;
  }
}

async function main() {
  const originalPath = process.argv[2];
  const copyPath = process.argv[3];
  const expectedSourceHash = process.argv[4];
  assertCondition(originalPath && copyPath && expectedSourceHash, "USAGE");
  const result = await remediate(originalPath, copyPath, expectedSourceHash);
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

main().catch((error) => {
  const messageCode = /^[A-Z0-9_]{2,64}$/.test(error?.message || "") ? error.message : null;
  const driverCode = /^[A-Z0-9_]{2,64}$/.test(error?.code || "") ? error.code : null;
  const code = messageCode || driverCode || "TEST_COPY_REMEDIATION_FAILED";
  const stage = /^[a-z-]{2,64}$/.test(error?.auditStage || "") ? `; stage ${error.auditStage}` : "";
  const errorType = /^[A-Za-z][A-Za-z0-9]*$/.test(error?.name || "") ? `; type ${error.name}` : "";
  const referenceMatch =
    error instanceof ReferenceError
      ? error.message.match(/^([A-Za-z_$][A-Za-z0-9_$]*) is not defined(?: in ES module scope)?$/)
      : null;
  const reference = referenceMatch ? `; reference ${referenceMatch[1]}` : "";
  const lineMatch = error?.stack?.match(/remediate-test-only-copy\.mjs:(\d+):\d+/);
  const line = lineMatch ? `; line ${lineMatch[1]}` : "";
  process.stderr.write(
    `Test-only credential remediation stopped (${code}${stage}${errorType}${reference}${line}). No credential or record values were output.\n`,
  );
  process.exitCode = 1;
});
