import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sqlite3 from "sqlite3";

const marker = /(test|demo|mock|sample|dummy|fake|placeholder|seed)/i;
const nameMarker = /\b(test|demo|mock|sample|dummy|fake|placeholder|seed)\b/i;
const identifierFields = new Set(["studentId", "employeeId", "userId", "username", "email"]);
const profileFields = {
  students: ["studentId", "email", "firstName", "lastName"],
  faculty: ["employeeId", "email", "firstName", "lastName"],
};
const accountFields = ["userId", "username", "email", "firstName", "lastName"];

function openReadOnly(databasePath) {
  return new Promise((resolve, reject) => {
    const database = new sqlite3.Database(databasePath, sqlite3.OPEN_READONLY, (error) =>
      error ? reject(error) : resolve(database),
    );
  });
}

function query(database, sql) {
  return new Promise((resolve, reject) => {
    database.all(sql, (error, rows) => (error ? reject(error) : resolve(rows)));
  });
}

function close(database) {
  return new Promise((resolve, reject) => {
    database.close((error) => (error ? reject(error) : resolve()));
  });
}

async function sha256(filePath) {
  const contents = await fs.readFile(filePath);
  return crypto.createHash("sha256").update(contents).digest("hex");
}

function hasValue(value) {
  return value !== null && value !== undefined && String(value) !== "";
}

function passwordFormat(value) {
  const text = String(value);
  if (text.startsWith("scrypt$")) return "scrypt";
  if (/^\$2[aby]\$/.test(text)) return "bcrypt";
  if (text.startsWith("$argon2")) return "argon2";
  if (/^pbkdf2/i.test(text)) return "pbkdf2";
  if (/^[0-9a-f]{64}$/i.test(text)) return "hexSha256";
  if (/^[0-9a-f]{128}$/i.test(text)) return "hexSha512";
  return "unrecognized";
}

function lengthBucket(value) {
  const length = String(value).length;
  if (length <= 8) return "1-8";
  if (length <= 16) return "9-16";
  if (length <= 32) return "17-32";
  if (length <= 64) return "33-64";
  return "65+";
}

function matchesSeedCredential(stored, password) {
  if (!password || typeof stored !== "string" || !stored.startsWith("scrypt$")) return false;
  const [, salt, expected] = stored.split("$");
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64).toString("hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  const actualBuffer = Buffer.from(actual, "hex");
  return (
    expectedBuffer.length === actualBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, actualBuffer)
  );
}

function markerMatch(row, fields) {
  return fields.some((field) => {
    const value = String(row[field] || "");
    return marker.test(value) && (identifierFields.has(field) || nameMarker.test(value));
  });
}

function increment(target, key) {
  target[key] = (target[key] || 0) + 1;
}

async function investigate(databasePath, expectedHash) {
  if (!/^[a-f\d]{64}$/i.test(expectedHash || "")) {
    throw new Error("EXPECTED_SOURCE_SHA256_REQUIRED");
  }
  const before = await sha256(databasePath);
  if (before.toLowerCase() !== expectedHash.toLowerCase()) {
    throw new Error("SOURCE_SHA256_MISMATCH");
  }

  const seedSource = await fs.readFile(new URL("../seed-test-data.mjs", import.meta.url), "utf8");
  const seedPasswordMatch = seedSource.match(/^const PASSWORD = "([^"]+)";/m);
  const seedTestPassword = seedPasswordMatch?.[1];
  if (!seedTestPassword) throw new Error("SEED_CREDENTIAL_REFERENCE_UNAVAILABLE");

  const database = await openReadOnly(databasePath);
  try {
    await new Promise((resolve, reject) =>
      database.exec("PRAGMA query_only=ON", (error) => (error ? reject(error) : resolve())),
    );
    const users = await query(
      database,
      `SELECT id, role, status, userId, username, email, firstName, lastName,
              password, temporaryPassword
       FROM users`,
    );
    const students = await query(
      database,
      `SELECT studentId, userId, email, firstName, lastName, password
       FROM students`,
    );
    const faculty = await query(
      database,
      `SELECT employeeId, userId, email, firstName, lastName FROM faculty`,
    );

    const roleStats = {};
    const markerCountsByField = Object.fromEntries(accountFields.map((field) => [field, 0]));
    for (const user of users) {
      const stats = (roleStats[user.role] ||= {
        accounts: 0,
        active: 0,
        markerMatched: 0,
        markerUnmatched: 0,
        mockIdentifierMatched: 0,
        temporaryPasswordNonempty: 0,
        markerMatchedWithSeedPassword: 0,
        markerUnmatchedWithSeedPassword: 0,
        unrecognizedPassword: 0,
        passwordMatchesSeedTestCredential: 0,
      });
      stats.accounts += 1;
      if (user.status === "active") stats.active += 1;
      if (/mock/i.test(String(user.userId || ""))) {
        stats.mockIdentifierMatched += 1;
      }
      if (hasValue(user.temporaryPassword)) stats.temporaryPasswordNonempty += 1;
      if (hasValue(user.password) && passwordFormat(user.password) === "unrecognized") {
        stats.unrecognizedPassword += 1;
      }
      if (matchesSeedCredential(user.password, seedTestPassword)) {
        stats.passwordMatchesSeedTestCredential += 1;
      }
      const matchedFields = accountFields.filter((field) => {
        const value = String(user[field] || "");
        const matches =
          marker.test(value) && (identifierFields.has(field) || nameMarker.test(value));
        if (matches) markerCountsByField[field] += 1;
        return matches;
      });
      if (matchedFields.length) stats.markerMatched += 1;
      else stats.markerUnmatched += 1;
      if (matchesSeedCredential(user.password, seedTestPassword)) {
        if (matchedFields.length) stats.markerMatchedWithSeedPassword += 1;
        else stats.markerUnmatchedWithSeedPassword += 1;
      }
    }

    const usersById = new Map(users.map((user) => [user.id, user]));
    const profileMarkerCounts = {};
    for (const [table, records] of [
      ["students", students],
      ["faculty", faculty],
    ]) {
      const stats = {
        profiles: records.length,
        profileMarkerMatched: 0,
        profileMarkerUnmatched: 0,
        linkedUserMarkerMatched: 0,
        linkedUserMarkerUnmatched: 0,
        linkedUserMockIdentifierMatched: 0,
        linkedUserMatchesSeedPassword: 0,
        linkedUserHasTemporaryPassword: 0,
        linkedUserMissing: 0,
      };
      for (const record of records) {
        if (markerMatch(record, profileFields[table])) {
          stats.profileMarkerMatched += 1;
        } else {
          stats.profileMarkerUnmatched += 1;
        }
        const user = usersById.get(record.userId);
        if (!user) {
          stats.linkedUserMissing += 1;
        } else if (markerMatch(user, accountFields)) {
          stats.linkedUserMarkerMatched += 1;
        } else {
          stats.linkedUserMarkerUnmatched += 1;
        }
        if (user && /mock/i.test(String(user.userId || ""))) {
          stats.linkedUserMockIdentifierMatched += 1;
        }
        if (matchesSeedCredential(user.password, seedTestPassword)) {
          stats.linkedUserMatchesSeedPassword += 1;
        }
        if (hasValue(user.temporaryPassword)) {
          stats.linkedUserHasTemporaryPassword += 1;
        }
      }
      profileMarkerCounts[table] = stats;
    }

    const temporaryRows = users.filter((user) => hasValue(user.temporaryPassword));
    const temporaryFormats = {};
    const temporaryLengths = {};
    const temporaryRoles = {};
    const temporaryStatuses = {};
    const distinctTemporaryValues = new Set();
    const primaryValues = new Set(
      users.filter((user) => hasValue(user.password)).map((user) => String(user.password)),
    );
    let temporaryMatchesSeedCredential = 0;
    let temporaryEqualsOwnPassword = 0;
    let temporaryEqualsAnyPrimaryPassword = 0;
    let temporaryValuesPrintable = 0;
    let temporaryValuesWithWhitespace = 0;
    let temporaryValuesAlphanumericOnly = 0;
    for (const user of temporaryRows) {
      const value = String(user.temporaryPassword);
      increment(temporaryFormats, passwordFormat(value));
      increment(temporaryLengths, lengthBucket(value));
      increment(temporaryRoles, user.role);
      increment(temporaryStatuses, user.status || "null");
      distinctTemporaryValues.add(value);
      if (value === String(user.password)) temporaryEqualsOwnPassword += 1;
      if (primaryValues.has(value)) temporaryEqualsAnyPrimaryPassword += 1;
      if (value === seedTestPassword) temporaryMatchesSeedCredential += 1;
      if (/^[\x20-\x7e]+$/.test(value)) temporaryValuesPrintable += 1;
      if (/\s/.test(value)) temporaryValuesWithWhitespace += 1;
      if (/^[A-Za-z0-9]+$/.test(value)) temporaryValuesAlphanumericOnly += 1;
    }

    const unknownUsers = users.filter(
      (user) => hasValue(user.password) && passwordFormat(user.password) === "unrecognized",
    );
    const unknownRoles = {};
    const unknownLengths = {};
    const unknownStatuses = {};
    let unknownMatchesSeedCredential = 0;
    let unknownEqualsTemporaryPassword = 0;
    let unknownMatchesDefaultDemoCredential = 0;
    for (const user of unknownUsers) {
      increment(unknownRoles, user.role);
      increment(unknownLengths, lengthBucket(user.password));
      increment(unknownStatuses, user.status || "null");
      if (String(user.password) === seedTestPassword) unknownMatchesSeedCredential += 1;
      if (
        hasValue(user.temporaryPassword) &&
        String(user.password) === String(user.temporaryPassword)
      ) {
        unknownEqualsTemporaryPassword += 1;
      }
      if (["admin123", "password"].includes(String(user.password))) {
        unknownMatchesDefaultDemoCredential += 1;
      }
    }

    const linkedStudents = students.filter((student) => usersById.has(student.userId));
    const studentPasswordMatches = linkedStudents.filter(
      (student) => String(student.password) === String(usersById.get(student.userId).password),
    ).length;
    const after = await sha256(databasePath);
    if (after.toLowerCase() !== expectedHash.toLowerCase()) {
      throw new Error("SOURCE_SHA256_CHANGED");
    }

    return {
      sourceBaselineMatchedBeforeAndAfter: true,
      accountRows: {
        users: users.length,
        students: students.length,
        faculty: faculty.length,
      },
      markerHeuristic: {
        userMarkerCountsByField: markerCountsByField,
        usersByRole: roleStats,
        profilesAndLinkedUsers: profileMarkerCounts,
      },
      temporaryPasswords: {
        populated: temporaryRows.length,
        formats: temporaryFormats,
        lengthBuckets: temporaryLengths,
        accountRoles: temporaryRoles,
        accountStatuses: temporaryStatuses,
        distinctValues: distinctTemporaryValues.size,
        duplicatesBeyondFirst: temporaryRows.length - distinctTemporaryValues.size,
        printableAscii: temporaryValuesPrintable,
        containWhitespace: temporaryValuesWithWhitespace,
        alphanumericOnly: temporaryValuesAlphanumericOnly,
        matchSeedTestCredential: temporaryMatchesSeedCredential,
        equalOwnPrimaryPassword: temporaryEqualsOwnPassword,
        equalAnyPrimaryPassword: temporaryEqualsAnyPrimaryPassword,
      },
      unrecognizedUserPasswords: {
        count: unknownUsers.length,
        accountRoles: unknownRoles,
        accountStatuses: unknownStatuses,
        lengthBuckets: unknownLengths,
        matchSeedTestCredential: unknownMatchesSeedCredential,
        equalTemporaryPassword: unknownEqualsTemporaryPassword,
        matchDocumentedDemoCredential: unknownMatchesDefaultDemoCredential,
      },
      linkedStudentPasswordOwnership: {
        linkedProfiles: linkedStudents.length,
        passwordsMatchingUserAccount: studentPasswordMatches,
        passwordsDifferingFromUserAccount: linkedStudents.length - studentPasswordMatches,
      },
      outputScope: "Aggregate counts only; no record values or credential material.",
    };
  } finally {
    await close(database);
  }
}

async function main() {
  const sourcePath = process.argv[2];
  const expectedHash = process.argv[3];
  if (!sourcePath || !expectedHash) throw new Error("USAGE");
  const result = await investigate(path.resolve(sourcePath), expectedHash);
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

main().catch((error) => {
  const code = /^[A-Z0-9_]{2,64}$/.test(error?.message || "")
    ? error.message
    : "CREDENTIAL_INVESTIGATION_FAILED";
  process.stderr.write(
    `Read-only credential investigation stopped (${code}). No record values were output.\n`,
  );
  process.exitCode = 1;
});
