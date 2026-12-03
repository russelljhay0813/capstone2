import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sqlite3 from "sqlite3";
import jwt from "jsonwebtoken";
import { after, before, test } from "node:test";

const here = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(here, "..");
const sourceDatabase = path.resolve(backendDir, "..", "database", "piat.db");
const jwtSecret = "piat_admin_analytics_test_secret_for_isolated_database";
const testPassword = "Admin-Analytics-Test-Password-123!";
let tempDir;
let databasePath;
let baseUrl;
let serverProcess;
let adminToken;
let syntheticUsers;
let academicContext;
let programs;

function openTestDatabase() {
  return new sqlite3.Database(databasePath);
}

function dbGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => (error ? reject(error) : resolve(row)));
  });
}

function dbAll(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => (error ? reject(error) : resolve(rows)));
  });
}

function dbRun(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) reject(error);
      else resolve(this);
    });
  });
}

function closeDatabase(db) {
  return new Promise((resolve, reject) => {
    db.close((error) => (error ? reject(error) : resolve()));
  });
}

async function findFreePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function request(method, route, body, token) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

async function waitForBackend() {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (serverProcess.exitCode !== null) {
      throw new Error(`Isolated backend exited before readiness (code ${serverProcess.exitCode})`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/users`);
      if (response.status === 401) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Isolated backend did not become ready");
}

async function createSyntheticRecords() {
  const db = openTestDatabase();
  syntheticUsers = Array.from({ length: 123 }, (_, index) => {
    const number = index + 1;
    return {
      id: `synthetic-user-${number}`,
      profileId: `synthetic-profile-${number}`,
      studentId: `SYNTHETIC-${String(number).padStart(4, "0")}`,
      firstName: `Synthetic${String(number).padStart(3, "0")}`,
      email: `synthetic${number}@example.test`,
    };
  });

  try {
    await dbRun(db, "BEGIN");
    for (const [index, account] of syntheticUsers.entries()) {
      const isEligibleTestStudent = index < 7;
      const userStatus =
        index < 7 || index === 7 ? "active" : index % 2 === 0 ? "inactive" : "active";
      const studentStatus =
        index < 4 ? "approved" : index === 5 ? "active" : index < 8 ? "pending" : "pending";
      await dbRun(
        db,
        `INSERT INTO users
          (id, userId, username, email, password, firstName, lastName, role, status, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'student', ?, ?)`,
        [
          account.id,
          account.studentId,
          account.email,
          account.email,
          "synthetic-password-hash",
          account.firstName,
          "Test",
          userStatus,
          Date.now() + index,
        ],
      );
      await dbRun(
        db,
        `INSERT INTO students
          (id, studentId, userId, firstName, lastName, email, password,
           educationLevel, status, submittedAt)
         VALUES (?, ?, ?, ?, 'Test', ?, 'synthetic-password-hash', 'College', ?, ?)`,
        [
          account.profileId,
          account.studentId,
          account.id,
          account.firstName,
          account.email,
          studentStatus,
          Date.now() + index,
        ],
      );
      if (!isEligibleTestStudent) continue;

      const yearLevel = ["1st Year", "2nd Year", "3rd Year", "4th Year"][index];
      if (index < 4) {
        await dbRun(
          db,
          `INSERT INTO sections
            (id, code, name, programId, yearLevel, semesterId, academicYearId, status, createdAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
          [
            `synthetic-section-${index}`,
            `SYNTH-SECTION-${index}`,
            `Synthetic Section ${index + 1}`,
            programs[0].id,
            yearLevel,
            academicContext.semesterId,
            academicContext.academicYearId,
            Date.now(),
          ],
        );
        await dbRun(
          db,
          `INSERT INTO subjectOfferings
            (id, subjectId, academicYearId, semesterId, sectionId, status, createdAt)
           VALUES (?, ?, ?, ?, ?, 'active', ?)`,
          [
            `synthetic-offering-${index}`,
            academicContext.subjectId,
            academicContext.academicYearId,
            academicContext.semesterId,
            `synthetic-section-${index}`,
            Date.now(),
          ],
        );
        await dbRun(
          db,
          `INSERT INTO enrollments (id, studentId, subjectOfferingId, status, enrolledAt)
           VALUES (?, ?, ?, 'enrolled', ?)`,
          [
            `synthetic-enrollment-${index}`,
            account.profileId,
            `synthetic-offering-${index}`,
            Date.now(),
          ],
        );
      }

      if (index === 0) {
        const historicalYear = await dbGet(
          db,
          "SELECT id, code FROM academicYears WHERE id != ? ORDER BY code LIMIT 1",
          [academicContext.academicYearId],
        );
        const historicalSemester = await dbGet(
          db,
          "SELECT id FROM semesters WHERE academicYearId = ? ORDER BY sequence LIMIT 1",
          [historicalYear.id],
        );
        await dbRun(
          db,
          `INSERT INTO sections
            (id, code, name, programId, yearLevel, semesterId, academicYearId, status, createdAt)
           VALUES (?, ?, ?, ?, '3rd Year', ?, ?, 'active', ?)`,
          [
            "synthetic-historical-section",
            "SYNTH-HISTORICAL-SECTION",
            "Historical Section",
            programs[1].id,
            historicalSemester.id,
            historicalYear.id,
            Date.now() - 1000,
          ],
        );
        await dbRun(
          db,
          `INSERT INTO subjectOfferings
            (id, subjectId, academicYearId, semesterId, sectionId, status, createdAt)
           VALUES (?, ?, ?, ?, ?, 'active', ?)`,
          [
            "synthetic-historical-offering",
            academicContext.subjectId,
            historicalYear.id,
            historicalSemester.id,
            "synthetic-historical-section",
            Date.now() - 1000,
          ],
        );
        await dbRun(
          db,
          `INSERT INTO enrollments (id, studentId, subjectOfferingId, status, enrolledAt)
           VALUES (?, ?, ?, 'enrolled', ?)`,
          [
            "synthetic-historical-enrollment",
            account.profileId,
            "synthetic-historical-offering",
            Date.now() - 1000,
          ],
        );
      }
    }

    const approvedApplication = syntheticUsers[6];
    await dbRun(
      db,
      `INSERT INTO studentRegistrationApplications
        (studentId, programId, yearLevel, semesterId, academicYearId, submittedAt)
       VALUES (?, ?, '2nd Year', ?, ?, ?)`,
      [
        approvedApplication.profileId,
        programs[1].id,
        academicContext.semesterId,
        academicContext.academicYearId,
        Date.now(),
      ],
    );
    await dbRun(db, "UPDATE students SET status = 'approved' WHERE id = ?", [
      approvedApplication.profileId,
    ]);

    const pendingApplication = syntheticUsers[7];
    await dbRun(
      db,
      `INSERT INTO studentRegistrationApplications
        (studentId, programId, yearLevel, semesterId, academicYearId, submittedAt)
       VALUES (?, ?, '4th Year', ?, ?, ?)`,
      [
        pendingApplication.profileId,
        programs[2].id,
        academicContext.semesterId,
        academicContext.academicYearId,
        Date.now(),
      ],
    );
    await dbRun(db, "COMMIT");
  } finally {
    await closeDatabase(db);
  }
}

before(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), "piat-admin-analytics-"));
  databasePath = path.join(tempDir, "piat-admin-test.db");
  await copyFile(sourceDatabase, databasePath);

  const db = openTestDatabase();
  try {
    const admin = await dbGet(db, "SELECT id, email FROM users WHERE role = 'admin' LIMIT 1");
    assert.ok(admin, "isolated test database must contain an administrator");
    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = `scrypt$${salt}$${crypto.scryptSync(testPassword, salt, 64).toString("hex")}`;
    await dbRun(db, "UPDATE users SET password = ?, status = 'active' WHERE id = ?", [
      passwordHash,
      admin.id,
    ]);

    const settings = await dbAll(
      db,
      "SELECT key, value FROM settings WHERE key IN ('academicYear', 'semester')",
    );
    const values = Object.fromEntries(settings.map(({ key, value }) => [key, value]));
    const year = await dbGet(
      db,
      "SELECT id FROM academicYears WHERE code = ? OR name = ? LIMIT 1",
      [values.academicYear, values.academicYear],
    );
    const semester = await dbGet(
      db,
      `SELECT id FROM semesters
       WHERE academicYearId = ? AND (code = ? OR name = ? OR code LIKE ?)
       ORDER BY sequence LIMIT 1`,
      [year.id, values.semester, values.semester, `${values.semester}%`],
    );
    const subject = await dbGet(db, "SELECT id FROM subjects ORDER BY code LIMIT 1");
    const availablePrograms = await dbAll(
      db,
      "SELECT id, name FROM programs WHERE status = 'active' ORDER BY name LIMIT 3",
    );
    assert.ok(semester && subject && availablePrograms.length >= 3);
    academicContext = {
      academicYearId: year.id,
      academicYear: values.academicYear,
      semesterId: semester.id,
      semester: values.semester,
      subjectId: subject.id,
    };
    programs = availablePrograms;
    await closeDatabase(db);
  } catch (error) {
    await closeDatabase(db);
    throw error;
  }

  const port = await findFreePort();
  baseUrl = `http://127.0.0.1:${port}`;
  serverProcess = spawn(process.execPath, ["index.js"], {
    cwd: backendDir,
    env: {
      ...process.env,
      JWT_SECRET: jwtSecret,
      PIAT_DB_PATH: databasePath,
      PORT: String(port),
    },
    stdio: "ignore",
  });
  await waitForBackend();

  const loginResponse = await request("POST", "/api/users/login", {
    email: "admin@piat.edu.ph",
    password: testPassword,
  });
  if (loginResponse.status !== 200) {
    const db = openTestDatabase();
    try {
      const admin = await dbGet(db, "SELECT email FROM users WHERE role = 'admin' LIMIT 1");
      const retry = await request("POST", "/api/users/login", {
        email: admin.email,
        password: testPassword,
      });
      assert.equal(retry.status, 200, JSON.stringify(retry.data));
      adminToken = retry.data.token;
    } finally {
      await closeDatabase(db);
    }
  } else {
    adminToken = loginResponse.data.token;
  }
  await createSyntheticRecords();
});

after(async () => {
  if (serverProcess && serverProcess.exitCode === null) {
    serverProcess.kill();
    await Promise.race([
      new Promise((resolve) => serverProcess.once("exit", resolve)),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
  }
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
});

test("admin can retrieve every student across deterministic pages and the all option", async () => {
  const database = openTestDatabase();
  let expectedTotal;
  try {
    const count = await dbGet(
      database,
      "SELECT COUNT(*) AS count FROM users WHERE role = 'student'",
    );
    expectedTotal = count.count;
  } finally {
    await closeDatabase(database);
  }

  const allAccounts = await request(
    "GET",
    "/api/users?role=student&limit=all",
    undefined,
    adminToken,
  );
  assert.equal(allAccounts.status, 200, JSON.stringify(allAccounts.data));
  assert.equal(allAccounts.data.total, expectedTotal);
  assert.equal(allAccounts.data.data.length, expectedTotal);

  const seenIds = new Set();
  for (let page = 1; page <= Math.ceil(expectedTotal / 25); page += 1) {
    const result = await request(
      "GET",
      `/api/users?role=student&page=${page}&limit=25`,
      undefined,
      adminToken,
    );
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(result.data.total, expectedTotal);
    for (const account of result.data.data) {
      assert.equal(seenIds.has(account.id), false, `duplicate account on page ${page}`);
      seenIds.add(account.id);
    }
  }
  assert.equal(seenIds.size, expectedTotal);
  assert.ok(
    allAccounts.data.data.some((account) => account.studentId === syntheticUsers[122].studentId),
  );
});

test("student detail uses the configured term, verified program links, and approved application fallback", async () => {
  const currentStudent = await request(
    "GET",
    `/api/users?role=student&limit=all`,
    undefined,
    adminToken,
  );
  const enrolled = currentStudent.data.data.find(
    (account) => account.studentId === syntheticUsers[0].studentId,
  );
  assert.equal(enrolled.program, programs[0].name);
  assert.equal(enrolled.yearLevel, "1st Year");
  assert.equal(enrolled.academicYear, academicContext.academicYear);
  assert.equal(enrolled.section, "Synthetic Section 1");
  assert.notEqual(
    enrolled.program,
    programs[1].name,
    "historical program must not replace current one",
  );

  const approvedApplication = currentStudent.data.data.find(
    (account) => account.studentId === syntheticUsers[6].studentId,
  );
  assert.equal(approvedApplication.program, programs[1].name);
  assert.equal(approvedApplication.yearLevel, "2nd Year");

  const pendingApplication = currentStudent.data.data.find(
    (account) => account.studentId === syntheticUsers[7].studentId,
  );
  assert.equal(pendingApplication.program, null);
  assert.equal(pendingApplication.yearLevel, null);

  const unassigned = currentStudent.data.data.find(
    (account) => account.studentId === syntheticUsers[8].studentId,
  );
  assert.equal(unassigned.program, null);
});

test("year-level analytics separate enrolled and approved students and match SQL totals", async () => {
  const analytics = await request("GET", "/api/dashboard/analytics", undefined, adminToken);
  assert.equal(analytics.status, 200, JSON.stringify(analytics.data));
  assert.equal(analytics.data.academicYear, academicContext.academicYear);
  assert.ok(analytics.data.semester);
  const yearLevels = ["1st Year", "2nd Year", "3rd Year", "4th Year", "Unassigned"];
  assert.deepEqual(
    analytics.data.studentsByYearLevel.map(({ yearLevel }) => yearLevel),
    yearLevels,
  );
  assert.deepEqual(
    analytics.data.approvedNotEnrolledByYearLevel.map(({ yearLevel }) => yearLevel),
    yearLevels,
  );
  assert.ok(analytics.data.studentsByYearLevel.every((item) => Number.isInteger(item.count)));
  assert.ok(
    analytics.data.approvedNotEnrolledByYearLevel.every((item) => Number.isInteger(item.count)),
  );

  const database = openTestDatabase();
  try {
    const sqlSummary = await dbGet(
      database,
      `WITH eligible_students AS (
         SELECT DISTINCT s.id, s.status
         FROM students s
         JOIN users u ON u.id = s.userId
         WHERE s.status IN ('approved', 'active')
           AND u.role = 'student' AND u.status = 'active'
       ),
       current_enrollment AS (
         SELECT studentId
         FROM (
           SELECT
             e.studentId,
             ROW_NUMBER() OVER (
               PARTITION BY e.studentId
               ORDER BY e.enrolledAt DESC, o.id DESC
             ) AS rowNumber
           FROM enrollments e
           JOIN subjectOfferings o ON o.id = e.subjectOfferingId
           WHERE e.status = 'enrolled'
             AND o.academicYearId = ?
             AND o.semesterId = ?
         )
         WHERE rowNumber = 1
       )
       SELECT
         COUNT(DISTINCT es.id) AS totalStudents,
         COUNT(DISTINCT CASE WHEN enrollment.studentId IS NOT NULL THEN es.id END) AS enrolled,
         COUNT(DISTINCT CASE
           WHEN es.status = 'approved' AND enrollment.studentId IS NULL THEN es.id
         END) AS approvedNotEnrolled,
         COUNT(DISTINCT CASE
           WHEN es.status = 'active' AND enrollment.studentId IS NULL THEN es.id
         END) AS activeNotEnrolled,
         (SELECT COUNT(DISTINCT s.id)
          FROM students s
          JOIN users u ON u.id = s.userId
          WHERE s.status = 'pending' AND u.role = 'student') AS pendingRegistrations
       FROM eligible_students es
       LEFT JOIN current_enrollment enrollment ON enrollment.studentId = es.id`,
      [academicContext.academicYearId, academicContext.semesterId],
    );
    const sqlYearLevelCounts = await dbAll(
      database,
      `WITH eligible_students AS (
         SELECT DISTINCT s.id, s.status
         FROM students s
         JOIN users u ON u.id = s.userId
         WHERE s.status IN ('approved', 'active')
           AND u.role = 'student' AND u.status = 'active'
       ),
       current_enrollment AS (
         SELECT studentId, yearLevel
         FROM (
           SELECT
             e.studentId,
             sec.yearLevel,
             ROW_NUMBER() OVER (
               PARTITION BY e.studentId
               ORDER BY e.enrolledAt DESC, o.id DESC
             ) AS rowNumber
           FROM enrollments e
           JOIN subjectOfferings o ON o.id = e.subjectOfferingId
           LEFT JOIN sections sec ON sec.id = o.sectionId
           WHERE e.status = 'enrolled'
             AND o.academicYearId = ?
             AND o.semesterId = ?
         )
         WHERE rowNumber = 1
       ),
       classified_students AS (
         SELECT
           es.id,
           CASE
             WHEN enrollment.studentId IS NOT NULL THEN 'enrolled'
             WHEN es.status = 'approved' THEN 'approvedNotEnrolled'
             ELSE 'activeNotEnrolled'
           END AS cohort,
           CASE
             WHEN enrollment.studentId IS NOT NULL THEN enrollment.yearLevel
             WHEN es.status = 'approved' THEN application.yearLevel
           END AS yearLevel
         FROM eligible_students es
         LEFT JOIN current_enrollment enrollment ON enrollment.studentId = es.id
         LEFT JOIN studentRegistrationApplications application
           ON application.studentId = es.id
           AND application.academicYearId = ?
           AND application.semesterId = ?
       )
       SELECT
         cohort,
         CASE WHEN yearLevel IN ('1st Year', '2nd Year', '3rd Year', '4th Year')
           THEN yearLevel ELSE 'Unassigned' END AS yearLevel,
         COUNT(DISTINCT id) AS count
       FROM classified_students
       WHERE cohort IN ('enrolled', 'approvedNotEnrolled')
       GROUP BY cohort, CASE
         WHEN yearLevel IN ('1st Year', '2nd Year', '3rd Year', '4th Year')
           THEN yearLevel ELSE 'Unassigned' END`,
      [
        academicContext.academicYearId,
        academicContext.semesterId,
        academicContext.academicYearId,
        academicContext.semesterId,
      ],
    );
    const expectedCountsFor = (cohort) =>
      yearLevels.map((yearLevel) => ({
        yearLevel,
        count:
          sqlYearLevelCounts.find(
            (entry) => entry.cohort === cohort && entry.yearLevel === yearLevel,
          )?.count ?? 0,
      }));

    assert.equal(analytics.data.totalStudents, sqlSummary.totalStudents);
    assert.deepEqual(analytics.data.studentEnrollmentSummary, {
      enrolled: sqlSummary.enrolled,
      approvedNotEnrolled: sqlSummary.approvedNotEnrolled,
      activeNotEnrolled: sqlSummary.activeNotEnrolled,
      pendingRegistrations: sqlSummary.pendingRegistrations,
    });
    assert.equal(
      analytics.data.studentsByYearLevel.reduce((sum, item) => sum + item.count, 0),
      sqlSummary.enrolled,
    );
    assert.equal(
      analytics.data.approvedNotEnrolledByYearLevel.reduce((sum, item) => sum + item.count, 0),
      sqlSummary.approvedNotEnrolled,
    );
    assert.deepEqual(analytics.data.studentsByYearLevel, expectedCountsFor("enrolled"));
    assert.deepEqual(
      analytics.data.approvedNotEnrolledByYearLevel,
      expectedCountsFor("approvedNotEnrolled"),
    );
    assert.equal(
      sqlSummary.enrolled + sqlSummary.approvedNotEnrolled + sqlSummary.activeNotEnrolled,
      sqlSummary.totalStudents,
    );
  } finally {
    await closeDatabase(database);
  }

  const unauthenticated = await request("GET", "/api/dashboard/analytics");
  assert.equal(unauthenticated.status, 401);
  const databaseForFaculty = openTestDatabase();
  let faculty;
  try {
    faculty = await dbGet(
      databaseForFaculty,
      "SELECT id FROM users WHERE role = 'faculty' AND status = 'active' LIMIT 1",
    );
  } finally {
    await closeDatabase(databaseForFaculty);
  }
  if (faculty) {
    const facultyToken = jwt.sign({ id: faculty.id, role: "faculty" }, jwtSecret);
    const deniedUsers = await request("GET", "/api/users?limit=all", undefined, facultyToken);
    const deniedAnalytics = await request(
      "GET",
      "/api/dashboard/analytics",
      undefined,
      facultyToken,
    );
    assert.equal(deniedUsers.status, 403);
    assert.equal(deniedAnalytics.status, 403);
  }
});
