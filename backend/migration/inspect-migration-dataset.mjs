import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sqlite3 from "sqlite3";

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
  const contents = await fs.readFile(filePath);
  return crypto.createHash("sha256").update(contents).digest("hex");
}

async function inspect(databasePath, expectedHash) {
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
    const integrity = await get(database, "PRAGMA integrity_check");
    const foreignKeyViolations = await all(database, "PRAGMA foreign_key_check");
    assertCondition(integrity?.integrity_check === "ok", "SOURCE_INTEGRITY_FAILED");
    assertCondition(foreignKeyViolations.length === 0, "SOURCE_FOREIGN_KEY_CHECK_FAILED");

    const userRows = await all(database, `SELECT id, role, userId FROM users ORDER BY id`);
    const facultyRows = await all(database, `SELECT id, userId FROM faculty ORDER BY id`);
    const unclassifiedUsers = userRows.filter(
      (user) => user.role === "faculty" && !/^MOCK-FAC2026-\d{4}$/i.test(String(user.userId || "")),
    );
    const excludedUserIds = new Set(unclassifiedUsers.map((user) => user.id));
    const facultyByUserId = new Map(facultyRows.map((faculty) => [faculty.userId, faculty]));
    const excludedFaculty = unclassifiedUsers.map((user) => facultyByUserId.get(user.id));
    assertCondition(unclassifiedUsers.length === 5, "UNCLASSIFIED_FACULTY_COUNT_MISMATCH");
    assertCondition(excludedFaculty.every(Boolean), "UNCLASSIFIED_FACULTY_PROFILE_MISSING");
    const excludedFacultyIds = new Set(excludedFaculty.map((faculty) => faculty.id));

    const tableRows = await all(
      database,
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
    );
    const tableCounts = {};
    const dependencies = [];
    for (const { name: table } of tableRows) {
      const quotedTable = quoteIdentifier(table);
      tableCounts[table] = Number(
        (await get(database, `SELECT COUNT(*) AS count FROM ${quotedTable}`)).count,
      );
      const foreignKeys = await all(database, `PRAGMA foreign_key_list(${quotedTable})`);
      const parentGroups = new Map();
      for (const foreignKey of foreignKeys) {
        if (!["users", "faculty"].includes(foreignKey.table)) continue;
        const group = parentGroups.get(foreignKey.id) || {
          parent: foreignKey.table,
          onDelete: foreignKey.on_delete,
          columns: [],
        };
        group.columns.push(foreignKey.from);
        parentGroups.set(foreignKey.id, group);
      }
      if (!parentGroups.size) continue;

      const rows = await all(database, `SELECT * FROM ${quotedTable}`);
      for (const group of parentGroups.values()) {
        assertCondition(group.columns.length === 1, "UNSUPPORTED_COMPOSITE_ACCOUNT_FOREIGN_KEY");
        const parentIds = group.parent === "users" ? excludedUserIds : excludedFacultyIds;
        const column = group.columns[0];
        const referencedRows = rows.filter((row) => parentIds.has(row[column]));
        if (referencedRows.length) {
          dependencies.push({
            table,
            column,
            parent: group.parent,
            onDelete: String(group.onDelete || "").toUpperCase(),
            dependentRows: referencedRows.length,
          });
        }
      }
    }

    const foreignKeyViolationRows = await all(database, "PRAGMA foreign_key_check");
    const finalHash = await hashFile(databasePath);
    assertCondition(finalHash === sourceHash, "SOURCE_SHA256_CHANGED_DURING_INSPECTION");
    return {
      sourceSha256: sourceHash,
      sourceSha256UnchangedDuringInspection: true,
      integrity: integrity.integrity_check,
      foreignKeyViolations: foreignKeyViolationRows.length,
      accountCounts: {
        users: userRows.length,
        students: tableCounts.students,
        faculty: facultyRows.length,
        unclassifiedFacultyUsers: unclassifiedUsers.length,
        unclassifiedFacultyProfiles: excludedFacultyIds.size,
      },
      tableCounts,
      dependencies,
      outputScope: "Aggregate counts and schema relationships only; no record values emitted.",
    };
  } finally {
    await close(database);
  }
}

async function main() {
  const sourcePath = process.argv[2];
  const expectedHash = process.argv[3];
  assertCondition(sourcePath && expectedHash, "USAGE");
  process.stdout.write(
    `${JSON.stringify(await inspect(path.resolve(sourcePath), expectedHash))}\n`,
  );
}

main().catch((error) => {
  const code = /^[A-Z0-9_]{2,64}$/.test(error?.message || "")
    ? error.message
    : "DATASET_PREFLIGHT_FAILED";
  process.stderr.write(
    `Read-only dataset preflight stopped (${code}). No record values were output.\n`,
  );
  process.exitCode = 1;
});
