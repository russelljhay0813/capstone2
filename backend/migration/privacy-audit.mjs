import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sqlite3 from "sqlite3";

const identifier = (value) => `"${String(value).replaceAll('"', '""')}"`;
const syntheticMarker = /(test|demo|mock|sample|dummy|fake|placeholder|seed)/i;
const nameMarker = /\b(test|demo|mock|sample|dummy|fake|placeholder|seed)\b/i;
const placeholderEmail = /@(example\.(com|org|net)|test\.[a-z]{2,}|[^@]+\.invalid|localhost)$/i;
const sensitiveName =
  /(password|passwd|token|secret|credential|api.?key|private.?key|salt|hash|access.?key|refresh)/i;
const secretSettingName =
  /(password|secret|token|credential|api.?key|private|access|refresh|service.?role)/i;
const secretCandidates =
  /(eyj|bearer|private key|akia|sb_|sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza|ya29\.)/i;
const secretPatterns = {
  jwtLike: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/i,
  bearerTokenLike: /\bBearer\s+[A-Za-z0-9._~+/-]{12,}/i,
  privateKeyPem: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  awsAccessKeyLike: /\bAKIA[0-9A-Z]{16}\b/,
  supabaseKeyLike: /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{12,}\b/,
  providerApiKeyLike: /\bsk-[A-Za-z0-9_-]{20,}\b/,
  githubTokenLike: /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/,
  slackTokenLike: /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/,
  googleCredentialLike: /\b(?:AIza[0-9A-Za-z_-]{30,}|ya29\.[0-9A-Za-z_-]{20,})\b/,
};

function openSqliteReadOnly(databasePath) {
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

function all(database, sql) {
  return new Promise((resolve, reject) => {
    database.all(sql, (error, rows) => (error ? reject(error) : resolve(rows)));
  });
}

function get(database, sql, parameters = []) {
  return new Promise((resolve, reject) => {
    database.get(sql, parameters, (error, row) => (error ? reject(error) : resolve(row)));
  });
}

async function hashFile(filePath) {
  const hash = crypto.createHash("sha256");
  const input = await fs.open(filePath, "r");
  try {
    for await (const chunk of input.createReadStream()) hash.update(chunk);
  } finally {
    await input.close();
  }
  return hash.digest("hex");
}

function nonemptyCountExpression(column, alias) {
  const name = identifier(column);
  return `SUM(CASE WHEN ${name} IS NOT NULL AND CAST(${name} AS TEXT) <> '' THEN 1 ELSE 0 END) AS ${identifier(alias)}`;
}

function classifyPassword(value) {
  const text = String(value);
  if (text.startsWith("scrypt$")) return "scrypt";
  if (/^\$2[aby]\$/.test(text)) return "bcrypt";
  if (text.startsWith("$argon2")) return "argon2";
  if (/^pbkdf2/i.test(text)) return "pbkdf2";
  if (/^[0-9a-f]{64}$/i.test(text)) return "hexSha256";
  if (/^[0-9a-f]{128}$/i.test(text)) return "hexSha512";
  return "unrecognized";
}

function findSyntheticProfiles(tableName, columns, rows) {
  const identifiers = new Set(["studentId", "employeeId", "userId", "username", "email"]);
  let marked = 0;
  let placeholderEmails = 0;
  const markerMatchesByField = Object.fromEntries(columns.map((column) => [column, 0]));
  for (const row of rows) {
    let hasMarker = false;
    for (const column of columns) {
      const value = String(row[column] || "");
      if (syntheticMarker.test(value) && (identifiers.has(column) || nameMarker.test(value))) {
        hasMarker = true;
        markerMatchesByField[column] += 1;
      }
      if (column === "email" && placeholderEmail.test(value)) placeholderEmails += 1;
    }
    if (hasMarker) marked += 1;
  }
  return {
    profiles: rows.length,
    obviousSyntheticMarkers: marked,
    markerMatchesByField,
    placeholderEmailDomains: placeholderEmails,
    unmarkedNotProvenReal: rows.length - marked,
    table: tableName,
  };
}

async function audit(databasePath, expectedHash) {
  if (!/^[a-f\d]{64}$/i.test(expectedHash || "")) {
    throw new Error("SNAPSHOT_SHA256_REQUIRED");
  }
  const snapshotHash = await hashFile(databasePath);
  if (snapshotHash.toLowerCase() !== expectedHash.toLowerCase()) {
    throw new Error("SNAPSHOT_SHA256_MISMATCH");
  }

  const database = await openSqliteReadOnly(databasePath);
  try {
    await new Promise((resolve, reject) =>
      database.exec("PRAGMA query_only=ON", (error) => (error ? reject(error) : resolve())),
    );
    const integrity = await get(database, "PRAGMA integrity_check");
    const foreignKeyViolations = await all(database, "PRAGMA foreign_key_check");
    const tableRows = await all(
      database,
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
    );
    const tableNames = tableRows.map((row) => row.name);
    const tableInfo = new Map();
    const tableCounts = {};
    for (const table of tableNames) {
      tableInfo.set(table, await all(database, `PRAGMA table_info(${identifier(table)})`));
      const count = await get(database, `SELECT COUNT(*) AS count FROM ${identifier(table)}`);
      tableCounts[table] = Number(count.count);
    }

    const piiFields = {
      students: [
        "studentId",
        "firstName",
        "lastName",
        "middleName",
        "suffix",
        "email",
        "gender",
        "dob",
        "civilStatus",
        "nationality",
        "religion",
        "contactNumber",
        "address",
        "city",
        "province",
        "zip",
        "fatherName",
        "fatherOccupation",
        "fatherContact",
        "motherName",
        "motherOccupation",
        "motherContact",
        "guardianName",
        "guardianOccupation",
        "guardianContact",
        "guardianRelation",
        "parentName",
        "parentContact",
        "parentAddress",
        "emergencyName",
        "emergencyContact",
        "emergencyAddress",
        "emergencyRelation",
        "placeOfBirth",
        "barangay",
        "parentRelationship",
        "region",
      ],
      faculty: [
        "employeeId",
        "firstName",
        "lastName",
        "middleName",
        "email",
        "department",
        "designation",
      ],
      users: ["userId", "username", "email", "firstName", "lastName", "middleName"],
    };
    const piiCounts = {};
    const sensitiveColumns = [];
    for (const table of tableNames) {
      const columns = tableInfo.get(table);
      const names = columns.map((column) => column.name);
      const selectedPii = (piiFields[table] || []).filter((name) => names.includes(name));
      const selectedSensitive = names.filter((name) => sensitiveName.test(name));
      const selected = [...new Set([...selectedPii, ...selectedSensitive])];
      if (!selected.length) continue;
      const expressions = selected.map((name, index) => nonemptyCountExpression(name, `c${index}`));
      const counts =
        (await get(database, `SELECT ${expressions.join(", ")} FROM ${identifier(table)}`)) || {};
      if (selectedPii.length) {
        piiCounts[table] = Object.fromEntries(
          selectedPii.map((name) => [name, Number(counts[`c${selected.indexOf(name)}`] || 0)]),
        );
      }
      for (const name of selectedSensitive) {
        sensitiveColumns.push({
          table,
          column: name,
          nonempty: Number(counts[`c${selected.indexOf(name)}`] || 0),
        });
      }
    }

    const syntheticProfiles = {};
    const markerFields = {
      students: ["studentId", "email", "firstName", "lastName", "username"],
      faculty: ["employeeId", "email", "firstName", "lastName", "username"],
      users: ["userId", "username", "email", "firstName", "lastName"],
    };
    for (const [table, candidates] of Object.entries(markerFields)) {
      const names = new Set(tableInfo.get(table).map((column) => column.name));
      const columns = candidates.filter((name) => names.has(name));
      const rows = await all(
        database,
        `SELECT ${columns.map(identifier).join(", ")} FROM ${identifier(table)}`,
      );
      syntheticProfiles[table] = findSyntheticProfiles(table, columns, rows);
      delete syntheticProfiles[table].table;
    }

    const roleCounts = Object.fromEntries(
      (
        await all(database, "SELECT role, COUNT(*) AS count FROM users GROUP BY role ORDER BY role")
      ).map((row) => [row.role, Number(row.count)]),
    );
    const passwordCounts = {};
    const passwordFormats = {};
    const userRolePasswordFormats = {};
    for (const table of ["users", "students"]) {
      const rows = await all(
        database,
        `SELECT id, password${table === "users" ? ", role" : ""}
         FROM ${identifier(table)}
         WHERE password IS NOT NULL AND CAST(password AS TEXT) <> ''`,
      );
      const distinctHashes = new Set();
      const formats = {
        scrypt: 0,
        bcrypt: 0,
        argon2: 0,
        pbkdf2: 0,
        hexSha256: 0,
        hexSha512: 0,
        unrecognized: 0,
      };
      for (const row of rows) {
        const format = classifyPassword(row.password);
        formats[format] += 1;
        if (table === "users") {
          if (!userRolePasswordFormats[row.role]) {
            userRolePasswordFormats[row.role] = {
              scrypt: 0,
              bcrypt: 0,
              argon2: 0,
              pbkdf2: 0,
              hexSha256: 0,
              hexSha512: 0,
              unrecognized: 0,
            };
          }
          userRolePasswordFormats[row.role][format] += 1;
        }
        distinctHashes.add(crypto.createHash("sha256").update(String(row.password)).digest("hex"));
      }
      passwordCounts[table] = {
        nonempty: rows.length,
        rowsWithAccountPrimaryKey: rows.filter((row) => row.id !== null && row.id !== "").length,
        duplicateStoredValuesBeyondFirst: rows.length - distinctHashes.size,
      };
      passwordFormats[table] = formats;
    }

    const usersColumns = new Set(tableInfo.get("users").map((column) => column.name));
    const temporaryPasswordCount = usersColumns.has("temporaryPassword")
      ? Number(
          (
            await get(
              database,
              `SELECT COUNT(*) AS count FROM users
             WHERE "temporaryPassword" IS NOT NULL AND CAST("temporaryPassword" AS TEXT) <> ''`,
            )
          ).count,
        )
      : 0;
    const temporaryPasswordFormats = {
      scrypt: 0,
      bcrypt: 0,
      argon2: 0,
      pbkdf2: 0,
      hexSha256: 0,
      hexSha512: 0,
      unrecognized: 0,
    };
    if (temporaryPasswordCount > 0) {
      const temporaryValues = await all(
        database,
        `SELECT "temporaryPassword" FROM users
         WHERE "temporaryPassword" IS NOT NULL AND CAST("temporaryPassword" AS TEXT) <> ''`,
      );
      for (const row of temporaryValues) {
        temporaryPasswordFormats[classifyPassword(row.temporaryPassword)] += 1;
      }
    }

    const ownership = {
      studentProfilesLinkedToUser: Number(
        (
          await get(
            database,
            `SELECT COUNT(*) AS count FROM students s
           JOIN users u ON u.id = s.userId WHERE s.userId IS NOT NULL`,
          )
        ).count,
      ),
      studentProfilesWithUnmatchedUser: Number(
        (
          await get(
            database,
            `SELECT COUNT(*) AS count FROM students s
           WHERE s.userId IS NOT NULL
             AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = s.userId)`,
          )
        ).count,
      ),
      studentProfilesWithoutUserLink: Number(
        (await get(database, "SELECT COUNT(*) AS count FROM students WHERE userId IS NULL")).count,
      ),
      linkedStudentPasswordsMatchingUser: Number(
        (
          await get(
            database,
            `SELECT COUNT(*) AS count FROM students s
             JOIN users u ON u.id = s.userId
             WHERE s.password = u.password`,
          )
        ).count,
      ),
      linkedStudentPasswordsDifferentFromUser: Number(
        (
          await get(
            database,
            `SELECT COUNT(*) AS count FROM students s
             JOIN users u ON u.id = s.userId
             WHERE s.password <> u.password`,
          )
        ).count,
      ),
      facultyProfilesLinkedToUser: Number(
        (
          await get(
            database,
            `SELECT COUNT(*) AS count FROM faculty f
           JOIN users u ON u.id = f.userId`,
          )
        ).count,
      ),
      facultyProfilesWithUnmatchedUser: Number(
        (
          await get(
            database,
            `SELECT COUNT(*) AS count FROM faculty f
           WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = f.userId)`,
          )
        ).count,
      ),
    };

    const settingsSecretNames = { matchingNames: 0, nonemptyValues: 0 };
    if (tableNames.includes("settings")) {
      const settings = await all(database, 'SELECT "key", "value" FROM settings');
      for (const row of settings) {
        if (secretSettingName.test(String(row.key || ""))) {
          settingsSecretNames.matchingNames += 1;
          if (row.value !== null && String(row.value) !== "")
            settingsSecretNames.nonemptyValues += 1;
        }
      }
    }

    const secretScan = Object.fromEntries(
      Object.keys(secretPatterns).map((name) => [name, { matchingCells: 0, matchingColumns: 0 }]),
    );
    const matchedColumns = Object.fromEntries(
      Object.keys(secretPatterns).map((name) => [name, new Set()]),
    );
    for (const table of tableNames) {
      const textColumns = tableInfo
        .get(table)
        .filter((column) => /(TEXT|CHAR|CLOB)/i.test(String(column.type)))
        .map((column) => column.name);
      if (!textColumns.length) continue;
      const rows = await all(
        database,
        `SELECT ${textColumns.map(identifier).join(", ")} FROM ${identifier(table)}`,
      );
      for (const row of rows) {
        for (const column of textColumns) {
          const value = row[column];
          if (typeof value !== "string" || !secretCandidates.test(value)) continue;
          for (const [patternName, pattern] of Object.entries(secretPatterns)) {
            if (pattern.test(value)) {
              secretScan[patternName].matchingCells += 1;
              matchedColumns[patternName].add(`${table}.${column}`);
            }
          }
        }
      }
    }
    for (const name of Object.keys(secretPatterns)) {
      secretScan[name].matchingColumns = matchedColumns[name].size;
    }

    let sqliteChecks = 0;
    for (const table of tableNames) {
      const definition = await get(
        database,
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?",
        [table],
      );
      sqliteChecks += (String(definition?.sql || "").match(/\bCHECK\s*\(/gi) || []).length;
    }
    return {
      sourceSha256: snapshotHash,
      source: {
        tables: tableNames.length,
        columns: tableInfoValues(tableInfo).reduce((total, columns) => total + columns.length, 0),
        rows: Object.values(tableCounts).reduce((total, count) => total + count, 0),
        integrity: integrity.integrity_check,
        foreignKeyViolations: foreignKeyViolations.length,
        sqliteCheckExpressions: sqliteChecks,
        tableRowCounts: tableCounts,
      },
      syntheticHeuristics: syntheticProfiles,
      userRoleCounts: roleCounts,
      piiNonemptyFieldCounts: piiCounts,
      passwords: {
        formats: passwordFormats,
        accountValues: passwordCounts,
        userRoleFormats: userRolePasswordFormats,
        temporaryPasswordNonempty: temporaryPasswordCount,
        temporaryPasswordFormats,
        profileUserLinks: ownership,
      },
      sensitiveColumnsNonempty: sensitiveColumns,
      settingsSecretNameCounts: settingsSecretNames,
      secretPatternScan: secretScan,
      privacyNote: "Aggregate counts and schema field names only; record values are never output.",
    };
  } finally {
    await closeSqlite(database);
  }
}

function tableInfoValues(map) {
  return [...map.values()];
}

async function main() {
  const sourcePath = process.argv[2];
  const expectedHash = process.argv[3];
  if (!sourcePath || !expectedHash) throw new Error("USAGE");
  const report = await audit(path.resolve(sourcePath), expectedHash);
  process.stdout.write(`${JSON.stringify(report)}\n`);
}

main().catch((error) => {
  const code = /^[A-Z0-9_]{2,64}$/.test(error?.message || "")
    ? error.message
    : "PRIVACY_AUDIT_FAILED";
  process.stderr.write(
    `Read-only privacy audit stopped (${code}). No record values were output.\n`,
  );
  process.exitCode = 1;
});
