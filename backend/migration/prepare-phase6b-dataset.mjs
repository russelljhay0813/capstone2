import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sqlite3 from "sqlite3";
import { hashPassword, verifyPassword } from "../password-auth.js";
import { classifyRegistrarProvenance } from "./registrar-provenance.mjs";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = path.resolve(backendDir, "..");
const originalPath = path.join(repoDir, "database", "piat.db");
const expectedOriginalHash = "fdbb6eb43cc43150f601e18a878f9ad6de08284e1e2109c5fb71a1fc941c677d";
const expectedSourceHash = "90247ffcd8eb01048bdbe04bf91569c9a72fb7ddb1600392e9ac843cbb592839";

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

async function createBackup(sourcePath, destinationPath) {
  const source = await openDatabase(sourcePath, sqlite3.OPEN_READONLY);
  source.configure("busyTimeout", 10000);
  try {
    await new Promise((resolve, reject) => {
      let backup;
      backup = source.backup(destinationPath, (initializeError) => {
        if (initializeError) {
          reject(initializeError);
          return;
        }
        const step = () =>
          backup.step(-1, (stepError, isDone) => {
            if (stepError) {
              backup.finish(() => reject(stepError));
            } else if (isDone) {
              backup.finish((finishError) => (finishError ? reject(finishError) : resolve()));
            } else {
              setImmediate(step);
            }
          });
        step();
      });
    });
  } finally {
    await closeDatabase(source);
  }
}

async function readSchema(database) {
  const tables = await all(
    database,
    `SELECT name FROM sqlite_master
     WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
  );
  let columnCount = 0;
  const tableInfo = new Map();
  for (const { name } of tables) {
    const columns = await all(database, `PRAGMA table_info(${quoteIdentifier(name)})`);
    tableInfo.set(name, columns);
    columnCount += columns.length;
  }
  const objects = await all(
    database,
    `SELECT type, name, tbl_name, sql FROM sqlite_master
     WHERE type IN ('table', 'index', 'trigger') AND name NOT LIKE 'sqlite_%'
     ORDER BY type, name`,
  );
  return { tables, tableInfo, tableCount: tables.length, columnCount, objects };
}

async function inventory(database, schema) {
  const tableCounts = {};
  let rowCount = 0;
  for (const { name } of schema.tables) {
    const count = Number(
      (await get(database, `SELECT COUNT(*) AS count FROM ${quoteIdentifier(name)}`)).count,
    );
    tableCounts[name] = count;
    rowCount += count;
  }
  return {
    tableCounts,
    tableCount: schema.tableCount,
    columnCount: schema.columnCount,
    rowCount,
  };
}

async function captureRows(database, schema) {
  const rowsByTable = new Map();
  for (const { name } of schema.tables) {
    rowsByTable.set(name, await all(database, `SELECT * FROM ${quoteIdentifier(name)}`));
  }
  return rowsByTable;
}

function canonicalRows(rows) {
  return rows.map((row) => JSON.stringify(row)).sort();
}

function compareRows(expected, actual) {
  if (expected.size !== actual.size) return false;
  for (const [table, expectedRows] of expected) {
    const actualRows = actual.get(table);
    if (!actualRows || actualRows.length !== expectedRows.length) return false;
    const expectedCanonical = canonicalRows(expectedRows);
    const actualCanonical = canonicalRows(actualRows);
    if (expectedCanonical.some((row, index) => row !== actualCanonical[index])) return false;
  }
  return true;
}

function generateUniqueCredential(credentials) {
  let credential;
  do {
    credential = crypto.randomBytes(32).toString("hex");
  } while (credentials.has(credential));
  credentials.add(credential);
  return credential;
}

async function validateDatabase(database, schema) {
  const integrity = await get(database, "PRAGMA integrity_check");
  const foreignKeyViolations = await all(database, "PRAGMA foreign_key_check");
  assertCondition(integrity?.integrity_check === "ok", "COPY_INTEGRITY_FAILED");
  assertCondition(foreignKeyViolations.length === 0, "COPY_FOREIGN_KEY_CHECK_FAILED");

  let requiredFieldNullCount = 0;
  let uniqueIndexCount = 0;
  for (const { name } of schema.tables) {
    const quotedTable = quoteIdentifier(name);
    for (const column of schema.tableInfo.get(name)) {
      if (!column.notnull && !column.pk) continue;
      const nullCount = await get(
        database,
        `SELECT COUNT(*) AS count FROM ${quotedTable} WHERE ${quoteIdentifier(column.name)} IS NULL`,
      );
      requiredFieldNullCount += Number(nullCount.count);
    }
    const indexes = await all(database, `PRAGMA index_list(${quotedTable})`);
    uniqueIndexCount += indexes.filter((index) => index.unique).length;
  }
  assertCondition(requiredFieldNullCount === 0, "REQUIRED_FIELD_NULL_FOUND");
  return {
    integrity: integrity.integrity_check,
    foreignKeyViolations: 0,
    requiredFieldNullCount,
    uniqueIndexCount,
  };
}

async function findAccountDependencies(database, schema, userIds, facultyIds) {
  const dependencies = [];
  for (const { name: table } of schema.tables) {
    const groups = new Map();
    for (const foreignKey of await all(
      database,
      `PRAGMA foreign_key_list(${quoteIdentifier(table)})`,
    )) {
      if (!["users", "faculty"].includes(foreignKey.table)) continue;
      const group = groups.get(foreignKey.id) || {
        parent: foreignKey.table,
        column: foreignKey.from,
        onDelete: String(foreignKey.on_delete || "").toUpperCase(),
      };
      assertCondition(group.column === foreignKey.from, "COMPOSITE_FK_UNSUPPORTED");
      groups.set(foreignKey.id, group);
    }
    for (const group of groups.values()) {
      const parentIds = group.parent === "users" ? userIds : facultyIds;
      if (parentIds.size === 0) continue;
      const placeholders = [...parentIds].map(() => "?").join(", ");
      const count = Number(
        (
          await get(
            database,
            `SELECT COUNT(*) AS count FROM ${quoteIdentifier(table)}
             WHERE ${quoteIdentifier(group.column)} IN (${placeholders})`,
            [...parentIds],
          )
        ).count,
      );
      if (count) {
        dependencies.push({
          table,
          column: group.column,
          parent: group.parent,
          onDelete: group.onDelete,
          dependentRows: count,
        });
      }
    }
  }
  return dependencies;
}

function expectedRowsAfterPreparation(
  sourceRows,
  targetCredentials,
  excludedUserIds,
  excludedFacultyIds,
  disabledRegistrarIds,
) {
  const expected = new Map();
  for (const [table, rows] of sourceRows) {
    const transformed = [];
    for (const sourceRow of rows) {
      const row = { ...sourceRow };
      if (table === "users") {
        if (excludedUserIds.has(row.id)) continue;
        const credential = targetCredentials.get(row.id);
        if (credential) {
          row.password = credential.storedHash;
          row.temporaryPassword = null;
        }
        if (disabledRegistrarIds.has(row.id)) row.status = "inactive";
      } else if (table === "faculty" && excludedUserIds.has(row.userId)) {
        continue;
      } else if (table === "students") {
        const credential = targetCredentials.get(row.userId);
        if (credential) row.password = credential.storedHash;
      } else if (table === "subjectOfferings" && excludedFacultyIds.has(row.facultyId)) {
        row.facultyId = null;
      }
      transformed.push(row);
    }
    expected.set(table, transformed);
  }
  return expected;
}

function assertExpectedDependencies(dependencies) {
  const actual = dependencies
    .map((dependency) => ({
      table: dependency.table,
      column: dependency.column,
      parent: dependency.parent,
      onDelete: dependency.onDelete,
      dependentRows: dependency.dependentRows,
    }))
    .sort((left, right) =>
      `${left.table}.${left.column}`.localeCompare(`${right.table}.${right.column}`),
    );
  const expected = [
    {
      table: "faculty",
      column: "userId",
      parent: "users",
      onDelete: "CASCADE",
      dependentRows: 5,
    },
    {
      table: "subjectOfferings",
      column: "facultyId",
      parent: "faculty",
      onDelete: "SET NULL",
      dependentRows: 186,
    },
  ].sort((left, right) =>
    `${left.table}.${left.column}`.localeCompare(`${right.table}.${right.column}`),
  );
  assertCondition(
    JSON.stringify(actual) === JSON.stringify(expected),
    "ACCOUNT_DEPENDENCIES_UNEXPECTED",
  );
}

async function prepare(sourcePath, expectedHash, outputPath) {
  const resolvedSource = path.resolve(sourcePath);
  const resolvedOutput = path.resolve(outputPath);
  assertCondition(
    /^[a-f\d]{64}$/i.test(expectedHash || "") && expectedHash.toLowerCase() === expectedSourceHash,
    "EXPECTED_PHASE6A4_SHA256_REQUIRED",
  );
  assertCondition(
    resolvedSource.toLowerCase() !== resolvedOutput.toLowerCase() &&
      resolvedOutput.toLowerCase() !== originalPath.toLowerCase(),
    "OUTPUT_PATH_MUST_BE_DISTINCT",
  );
  for (const filePath of [resolvedSource, resolvedOutput]) {
    const relative = path.relative(repoDir, filePath);
    assertCondition(
      relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative),
      "DATABASE_PATH_MUST_BE_OUTSIDE_REPOSITORY",
    );
  }

  const sourceHashBefore = await hashFile(resolvedSource);
  assertCondition(
    sourceHashBefore.toLowerCase() === expectedHash.toLowerCase(),
    "SOURCE_SHA256_MISMATCH",
  );
  const originalHashBefore = await hashFile(originalPath);
  assertCondition(
    originalHashBefore.toLowerCase() === expectedOriginalHash,
    "ORIGINAL_DATABASE_SHA256_MISMATCH",
  );
  await fs.access(resolvedOutput).then(
    () => {
      throw new Error("OUTPUT_ALREADY_EXISTS");
    },
    (error) => {
      if (error.code !== "ENOENT") throw error;
    },
  );
  await fs.mkdir(path.dirname(resolvedOutput), { recursive: false });

  let outputCreated = false;
  try {
    const source = await openDatabase(resolvedSource, sqlite3.OPEN_READONLY);
    let sourceSchema;
    let sourceRows;
    let sourceInventory;
    let targets;
    let dependencies;
    try {
      await new Promise((resolve, reject) =>
        source.exec("PRAGMA query_only=ON", (error) => (error ? reject(error) : resolve())),
      );
      const integrity = await get(source, "PRAGMA integrity_check");
      const foreignKeyViolations = await all(source, "PRAGMA foreign_key_check");
      assertCondition(integrity?.integrity_check === "ok", "SOURCE_INTEGRITY_FAILED");
      assertCondition(foreignKeyViolations.length === 0, "SOURCE_FOREIGN_KEY_CHECK_FAILED");

      sourceSchema = await readSchema(source);
      sourceInventory = await inventory(source, sourceSchema);
      assertCondition(
        sourceInventory.tableCount === 29 &&
          sourceInventory.columnCount === 259 &&
          sourceInventory.rowCount === 15322,
        "SOURCE_INVENTORY_MISMATCH",
      );
      sourceRows = await captureRows(source, sourceSchema);

      const users = await all(
        source,
        `SELECT id, userId, username, email, firstName, lastName, role, status, createdAt,
                password, temporaryPassword
         FROM users`,
      );
      const students = await all(source, `SELECT id, userId, password FROM students`);
      const facultyProfiles = await all(source, `SELECT id, userId FROM faculty`);
      const studentUsers = users.filter(
        (user) => user.role === "student" && /^MOCK-/i.test(String(user.userId || "")),
      );
      const facultyUsers = users.filter((user) => user.role === "faculty");
      const markedFaculty = facultyUsers.filter((user) =>
        /^MOCK-FAC2026-\d{4}$/i.test(String(user.userId || "")),
      );
      const unclassifiedFaculty = facultyUsers.filter(
        (user) => !/^MOCK-FAC2026-\d{4}$/i.test(String(user.userId || "")),
      );
      const adminUsers = users.filter(
        (user) => user.role === "admin" && user.userId === "ADM-00001",
      );
      const registrarProvenance = classifyRegistrarProvenance(users);
      assertCondition(
        users.length === 204 &&
          studentUsers.length === 180 &&
          facultyUsers.length === 20 &&
          markedFaculty.length === 15 &&
          unclassifiedFaculty.length === 5 &&
          adminUsers.length === 1 &&
          registrarProvenance.registrars.length === 3,
        "SOURCE_ACCOUNT_COUNTS_MISMATCH",
      );

      const targetUsers = [...studentUsers, ...markedFaculty, ...adminUsers];
      assertCondition(targetUsers.length === 196, "TARGET_ACCOUNT_COUNT_MISMATCH");
      const targetIds = new Set(targetUsers.map((user) => user.id));
      const excludedUserIds = new Set(unclassifiedFaculty.map((user) => user.id));
      const facultyByUserId = new Map(facultyProfiles.map((profile) => [profile.userId, profile]));
      const excludedFaculty = unclassifiedFaculty.map((user) => facultyByUserId.get(user.id));
      assertCondition(excludedFaculty.every(Boolean), "UNCLASSIFIED_FACULTY_PROFILE_MISSING");
      const excludedFacultyIds = new Set(excludedFaculty.map((profile) => profile.id));
      assertCondition(excludedFacultyIds.size === 5, "UNCLASSIFIED_FACULTY_PROFILE_COUNT_MISMATCH");
      assertCondition(
        unclassifiedFaculty.filter((user) => user.temporaryPassword !== null).length === 4,
        "SHARED_CREDENTIAL_OVERLAP_MISMATCH",
      );

      const studentProfiles = students.filter((profile) => targetIds.has(profile.userId));
      assertCondition(studentProfiles.length === 180, "STUDENT_PROFILE_COUNT_MISMATCH");
      const profilesByUserId = new Map(studentProfiles.map((profile) => [profile.userId, profile]));
      assertCondition(profilesByUserId.size === 180, "STUDENT_PROFILE_LINK_DUPLICATE");
      for (const student of studentUsers) {
        assertCondition(
          profilesByUserId.has(student.id) &&
            profilesByUserId.get(student.id).password === student.password,
          "STUDENT_PROFILE_PRECONDITION_MISMATCH",
        );
      }

      dependencies = await findAccountDependencies(
        source,
        sourceSchema,
        excludedUserIds,
        excludedFacultyIds,
      );
      assertExpectedDependencies(dependencies);
      targets = {
        users,
        targetUsers,
        targetIds,
        studentUsers,
        facultyUsers,
        markedFaculty,
        unclassifiedFaculty,
        excludedUserIds,
        excludedFacultyIds,
        excludedFaculty,
        studentProfiles,
        profilesByUserId,
        registrarProvenance,
      };
    } finally {
      await closeDatabase(source);
    }

    outputCreated = true;
    await createBackup(resolvedSource, resolvedOutput);
    const copyHashBefore = await hashFile(resolvedOutput);
    const copy = await openDatabase(resolvedOutput, sqlite3.OPEN_READWRITE);
    copy.configure("busyTimeout", 10000);
    let credentialByUserId;
    let verificationCounts;
    let copySchema;
    let copyInventory;
    let copyValidation;
    let expectedRows;
    try {
      await run(copy, "PRAGMA foreign_keys = ON");
      const foreignKeysEnabled = await get(copy, "PRAGMA foreign_keys");
      assertCondition(Number(foreignKeysEnabled.foreign_keys) === 1, "FOREIGN_KEYS_NOT_ENABLED");
      const beforeIntegrity = await validateDatabase(copy, sourceSchema);
      assertCondition(beforeIntegrity.foreignKeyViolations === 0, "COPY_BASELINE_FK_FAILURE");
      const backupRows = await captureRows(copy, sourceSchema);
      assertCondition(compareRows(sourceRows, backupRows), "ONLINE_BACKUP_ROW_MISMATCH");

      const credentialSet = new Set();
      const credentialHashes = new Set();
      credentialByUserId = new Map();
      const resetUsers = [
        ...targets.targetUsers,
        ...targets.registrarProvenance.confirmedSynthetic,
      ];
      assertCondition(
        resetUsers.length === 196 + targets.registrarProvenance.confirmedSynthetic.length,
        "RESET_SCOPE_MISMATCH",
      );
      for (const user of resetUsers) {
        const plaintext = generateUniqueCredential(credentialSet);
        const storedHash = hashPassword(plaintext);
        assertCondition(storedHash.startsWith("scrypt$"), "PASSWORD_HASH_FORMAT_UNEXPECTED");
        assertCondition(!credentialHashes.has(storedHash), "DUPLICATE_PASSWORD_HASH");
        credentialHashes.add(storedHash);
        credentialByUserId.set(user.id, { plaintext, storedHash, role: user.role });
      }

      await run(copy, "BEGIN IMMEDIATE");
      let transactionOpen = true;
      try {
        for (const user of resetUsers) {
          const credential = credentialByUserId.get(user.id);
          const update = await run(
            copy,
            `UPDATE users SET password = ?, temporaryPassword = NULL
             WHERE id = ? AND role = ? AND password = ?`,
            [credential.storedHash, user.id, user.role, user.password],
          );
          assertCondition(update.changes === 1, "TARGET_ACCOUNT_UPDATE_MISMATCH");
          if (user.role === "student") {
            const profile = targets.profilesByUserId.get(user.id);
            const profileUpdate = await run(
              copy,
              `UPDATE students SET password = ?
               WHERE id = ? AND userId = ? AND password = ?`,
              [credential.storedHash, profile.id, user.id, profile.password],
            );
            assertCondition(profileUpdate.changes === 1, "STUDENT_PROFILE_UPDATE_MISMATCH");
          }
        }

        for (const user of targets.registrarProvenance.unconfirmed) {
          const update = await run(
            copy,
            `UPDATE users SET status = 'inactive' WHERE id = ? AND role = 'registrar'`,
            [user.id],
          );
          assertCondition(update.changes === 1, "UNCONFIRMED_REGISTRAR_DISABLE_FAILED");
        }

        const facultyIds = [...targets.excludedFacultyIds];
        const placeholders = facultyIds.map(() => "?").join(", ");
        const offeringUpdate = await run(
          copy,
          `UPDATE subjectOfferings SET facultyId = NULL WHERE facultyId IN (${placeholders})`,
          facultyIds,
        );
        assertCondition(offeringUpdate.changes === 186, "OFFERING_FACULTY_CLEAR_COUNT_MISMATCH");
        const userIds = [...targets.excludedUserIds];
        const deleteResult = await run(
          copy,
          `DELETE FROM users WHERE id IN (${userIds.map(() => "?").join(", ")})`,
          userIds,
        );
        assertCondition(deleteResult.changes === 5, "UNCLASSIFIED_ACCOUNT_DELETE_COUNT_MISMATCH");

        const activeRegistrarCount = Number(
          (
            await get(
              copy,
              `SELECT COUNT(*) AS count FROM users WHERE role = 'registrar' AND status = 'active'`,
            )
          ).count,
        );
        const remainingRegistrarCount = Number(
          (await get(copy, `SELECT COUNT(*) AS count FROM users WHERE role = 'registrar'`)).count,
        );
        assertCondition(
          activeRegistrarCount === 0 &&
            remainingRegistrarCount === 3 &&
            targets.registrarProvenance.unconfirmed.length === 3,
          "REGISTRAR_AUTH_SCOPE_MISMATCH",
        );

        const usersAfter = await all(
          copy,
          `SELECT id, role, status, password, temporaryPassword FROM users`,
        );
        const usersById = new Map(usersAfter.map((user) => [user.id, user]));
        let acceptedCredentials = 0;
        let rejectedWrongCredentials = 0;
        let verifiedStudentProfiles = 0;
        let disabledRegistrars = 0;
        for (const [userId, credential] of credentialByUserId) {
          const user = usersById.get(userId);
          assertCondition(
            user && user.status === "active" && user.temporaryPassword === null,
            "TARGET_ACCOUNT_STATE_INVALID",
          );
          assertCondition(
            verifyPassword(credential.plaintext, user.password),
            "CREDENTIAL_VERIFY_FAILED",
          );
          acceptedCredentials += 1;
          const wrongCredential = generateUniqueCredential(credentialSet);
          assertCondition(
            !verifyPassword(wrongCredential, user.password),
            "WRONG_CREDENTIAL_ACCEPTED",
          );
          rejectedWrongCredentials += 1;
          if (credential.role === "student") {
            const profile = await get(copy, `SELECT password FROM students WHERE userId = ?`, [
              userId,
            ]);
            assertCondition(
              profile &&
                profile.password === user.password &&
                verifyPassword(credential.plaintext, profile.password),
              "STUDENT_PROFILE_AUTH_VERIFY_FAILED",
            );
            verifiedStudentProfiles += 1;
          }
        }
        for (const user of targets.registrarProvenance.unconfirmed) {
          const inactiveUser = usersById.get(user.id);
          assertCondition(
            inactiveUser &&
              inactiveUser.status === "inactive" &&
              inactiveUser.password === user.password &&
              inactiveUser.temporaryPassword === user.temporaryPassword,
            "REGISTRAR_ACCOUNT_NOT_PRESERVED",
          );
          disabledRegistrars += 1;
        }
        assertCondition(
          acceptedCredentials === resetUsers.length &&
            rejectedWrongCredentials === resetUsers.length &&
            verifiedStudentProfiles === 180 &&
            disabledRegistrars === 3,
          "AUTHENTICATION_VERIFICATION_TOTAL_MISMATCH",
        );
        verificationCounts = {
          acceptedCredentials,
          rejectedWrongCredentials,
          verifiedStudentProfiles,
          disabledRegistrars,
        };

        expectedRows = expectedRowsAfterPreparation(
          sourceRows,
          credentialByUserId,
          targets.excludedUserIds,
          targets.excludedFacultyIds,
          new Set(targets.registrarProvenance.unconfirmed.map((user) => user.id)),
        );
        copySchema = await readSchema(copy);
        copyInventory = await inventory(copy, copySchema);
        assertCondition(
          copyInventory.tableCount === 29 &&
            copyInventory.columnCount === 259 &&
            copyInventory.rowCount === sourceInventory.rowCount - 10,
          "OUTPUT_INVENTORY_MISMATCH",
        );
        const actualRows = await captureRows(copy, copySchema);
        assertCondition(compareRows(expectedRows, actualRows), "UNEXPECTED_RECORD_CHANGE");
        assertCondition(
          JSON.stringify(sourceSchema.objects) === JSON.stringify(copySchema.objects),
          "SCHEMA_OBJECTS_CHANGED",
        );
        const validation = await validateDatabase(copy, copySchema);
        assertCondition(validation.foreignKeyViolations === 0, "OUTPUT_FOREIGN_KEY_FAILURE");
        copyValidation = validation;
        await run(copy, "COMMIT");
        transactionOpen = false;
      } catch (error) {
        if (transactionOpen) await run(copy, "ROLLBACK");
        throw error;
      }
    } finally {
      await closeDatabase(copy);
    }

    const persistedHash = await hashFile(resolvedOutput);
    const persisted = await openDatabase(resolvedOutput, sqlite3.OPEN_READONLY);
    let persistedInventory;
    let persistedValidation;
    let persistedRoleCounts;
    try {
      await new Promise((resolve, reject) =>
        persisted.exec("PRAGMA query_only=ON", (error) => (error ? reject(error) : resolve())),
      );
      const persistedSchema = await readSchema(persisted);
      persistedInventory = await inventory(persisted, persistedSchema);
      persistedValidation = await validateDatabase(persisted, persistedSchema);
      const persistedUsers = await all(
        persisted,
        `SELECT id, role, status, password, temporaryPassword FROM users`,
      );
      persistedRoleCounts = await get(
        persisted,
        `SELECT COUNT(*) AS users,
                SUM(CASE WHEN role = 'student' THEN 1 ELSE 0 END) AS students,
                SUM(CASE WHEN role = 'faculty' THEN 1 ELSE 0 END) AS faculty,
                SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS administrators,
                SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeAccounts,
                SUM(CASE WHEN role = 'registrar' THEN 1 ELSE 0 END) AS registrarAccounts,
                SUM(CASE WHEN role = 'registrar' AND status = 'active' THEN 1 ELSE 0 END) AS activeRegistrars
         FROM users`,
      );
      const persistedById = new Map(persistedUsers.map((user) => [user.id, user]));
      let persistedCredentialVerifications = 0;
      let persistedStudentVerifications = 0;
      for (const [userId, credential] of credentialByUserId) {
        const user = persistedById.get(userId);
        assertCondition(
          user &&
            user.status === "active" &&
            user.temporaryPassword === null &&
            verifyPassword(credential.plaintext, user.password),
          "PERSISTED_CREDENTIAL_VERIFY_FAILED",
        );
        persistedCredentialVerifications += 1;
        if (credential.role === "student") {
          const profile = await get(persisted, `SELECT password FROM students WHERE userId = ?`, [
            userId,
          ]);
          assertCondition(
            profile &&
              profile.password === user.password &&
              verifyPassword(credential.plaintext, profile.password),
            "PERSISTED_STUDENT_CREDENTIAL_VERIFY_FAILED",
          );
          persistedStudentVerifications += 1;
        }
      }
      for (const user of targets.registrarProvenance.unconfirmed) {
        assertCondition(
          persistedById.get(user.id)?.status === "inactive" &&
            persistedById.get(user.id)?.password === user.password,
          "PERSISTED_REGISTRAR_AUTH_DISABLE_FAILED",
        );
      }
      assertCondition(
        persistedCredentialVerifications === credentialByUserId.size &&
          persistedStudentVerifications === 180,
        "PERSISTED_AUTH_VERIFICATION_TOTAL_MISMATCH",
      );
      assertCondition(
        copyValidation.integrity === persistedValidation.integrity &&
          persistedValidation.foreignKeyViolations === 0 &&
          persistedValidation.requiredFieldNullCount === 0 &&
          JSON.stringify(copyInventory.tableCounts) ===
            JSON.stringify(persistedInventory.tableCounts),
        "PERSISTED_COPY_VALIDATION_MISMATCH",
      );
    } finally {
      await closeDatabase(persisted);
    }

    const sourceHashAfter = await hashFile(resolvedSource);
    const originalHashAfter = await hashFile(originalPath);
    assertCondition(
      sourceHashAfter.toLowerCase() === expectedSourceHash &&
        originalHashAfter.toLowerCase() === expectedOriginalHash,
      "SOURCE_DATABASE_CHANGED",
    );

    const roleCounts = Object.fromEntries(
      Object.entries(persistedRoleCounts).map(([key, count]) => [key, Number(count)]),
    );
    assertCondition(
      roleCounts.users === 199 &&
        roleCounts.students === 180 &&
        roleCounts.faculty === 15 &&
        roleCounts.administrators === 1 &&
        roleCounts.activeAccounts === 196 &&
        roleCounts.registrarAccounts === 3 &&
        roleCounts.activeRegistrars === 0,
      "FINAL_ROLE_COUNTS_MISMATCH",
    );

    return {
      result: "PASS",
      sourceDatabaseSha256Before: sourceHashBefore,
      sourceDatabaseSha256After: sourceHashAfter,
      originalDatabaseSha256Before: originalHashBefore,
      originalDatabaseSha256After: originalHashAfter,
      migrationDatasetSha256Before: copyHashBefore,
      migrationDatasetSha256After: persistedHash,
      migrationDatasetPath: resolvedOutput,
      sourceUnchanged: sourceHashBefore === sourceHashAfter,
      originalUnchanged: originalHashBefore === originalHashAfter,
      sourceInventory,
      outputInventory: persistedInventory,
      roleCounts,
      registrarProvenance: {
        total: targets.registrarProvenance.registrars.length,
        syntheticConfirmed: targets.registrarProvenance.confirmedSynthetic.length,
        preservedUnchangedExceptDisabledStatus: targets.registrarProvenance.unconfirmed.length,
        authenticationDisabled: targets.registrarProvenance.unconfirmed.length,
        reset: targets.registrarProvenance.confirmedSynthetic.length,
        creationAuditTablePresent: false,
      },
      exclusions: {
        unclassifiedFacultyAccounts: targets.unclassifiedFaculty.length,
        unclassifiedFacultyProfiles: targets.excludedFaculty.length,
        priorSharedCredentialOverlap: 4,
        subjectOfferingRowsRetainedWithFacultySetNull: 186,
        remainingUnclassifiedFacultyAccounts: 0,
      },
      authentication: {
        credentialsGeneratedInMemory: verificationCounts.acceptedCredentials,
        correctCredentialAccepted: verificationCounts.acceptedCredentials,
        wrongCredentialRejected: verificationCounts.rejectedWrongCredentials,
        studentProfileCredentialsVerified: verificationCounts.verifiedStudentProfiles,
        registrarAccountsDisabled: verificationCounts.disabledRegistrars,
        persistedCredentialVerifications: verificationCounts.acceptedCredentials,
        plaintextCredentialsPersistedOrEmitted: 0,
      },
      schemaValidation: {
        ...persistedValidation,
        schemaObjectsUnchanged: true,
        perTableCounts: persistedInventory.tableCounts,
      },
      outputBoundary:
        "No Supabase connection, import, production change, or original/source write.",
    };
  } catch (error) {
    if (outputCreated) await fs.rm(resolvedOutput, { force: true });
    const parent = path.dirname(resolvedOutput);
    await fs.rmdir(parent).catch(() => {});
    throw error;
  }
}

async function main() {
  const [sourcePath, expectedHash, outputPath] = process.argv.slice(2);
  assertCondition(sourcePath && expectedHash && outputPath, "USAGE");
  process.stdout.write(`${JSON.stringify(await prepare(sourcePath, expectedHash, outputPath))}\n`);
}

main().catch((error) => {
  const code = /^[A-Z0-9_]{2,64}$/.test(error?.message || "")
    ? error.message
    : "PHASE6B_DATASET_PREPARATION_FAILED";
  process.stderr.write(`Phase 6B preparation stopped (${code}). No record values were output.\n`);
  process.exitCode = 1;
});
