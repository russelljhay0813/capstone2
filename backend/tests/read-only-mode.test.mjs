import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { copyFile, mkdtemp, rm, stat, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import jwt from "jsonwebtoken";
import sqlite3 from "sqlite3";
import { after, before, test } from "node:test";

const here = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(here, "..");
const sourceDatabase = path.resolve(backendDir, "..", "database", "piat.db");
const jwtSecret = "piat_read_only_mode_test_secret_for_isolated_database";
let tempDir;
let databasePath;
let baseUrl;
let serverProcess;
let adminToken;
let initialHash;
let initialModifiedAt;
let expectedStudentCount;

function dbGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => (error ? reject(error) : resolve(row)));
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

async function waitForBackend() {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (serverProcess.exitCode !== null) {
      throw new Error(`Read-only backend exited before readiness (code ${serverProcess.exitCode})`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/users`);
      if (response.status === 401) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Read-only backend did not become ready");
}

async function request(method, route, body) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      Authorization: `Bearer ${adminToken}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: await response.json() };
}

before(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), "piat-read-only-mode-"));
  databasePath = path.join(tempDir, "piat-read-only.db");
  await copyFile(sourceDatabase, databasePath);

  const database = new sqlite3.Database(databasePath);
  const admin = await dbGet(database, "SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  assert.ok(admin, "isolated test database must contain an administrator");
  const studentCount = await dbGet(
    database,
    "SELECT COUNT(*) AS count FROM users WHERE role = 'student'",
  );
  expectedStudentCount = studentCount.count;
  await closeDatabase(database);
  adminToken = jwt.sign({ id: admin.id, role: "admin" }, jwtSecret);
  initialHash = createHash("sha256")
    .update(await readFile(databasePath))
    .digest("hex");
  initialModifiedAt = (await stat(databasePath)).mtimeMs;

  const port = await findFreePort();
  baseUrl = `http://127.0.0.1:${port}`;
  serverProcess = spawn(process.execPath, ["index.js"], {
    cwd: backendDir,
    env: {
      ...process.env,
      JWT_SECRET: jwtSecret,
      PIAT_DB_PATH: databasePath,
      PIAT_DB_READ_ONLY: "true",
      PORT: String(port),
    },
    stdio: "ignore",
  });
  await waitForBackend();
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

test("read-only mode serves student data, rejects writes, and leaves the database unchanged", async () => {
  const users = await request("GET", "/api/users?role=student&limit=all");
  assert.equal(users.status, 200);
  assert.equal(users.data.total, expectedStudentCount);
  assert.equal(users.data.total, users.data.data.length);

  const deniedWrite = await request("PUT", "/api/settings", { academicYear: "invalid" });
  assert.equal(deniedWrite.status, 403);

  assert.equal(
    createHash("sha256")
      .update(await readFile(databasePath))
      .digest("hex"),
    initialHash,
    "read-only API process must not modify database contents",
  );
  assert.equal((await stat(databasePath)).mtimeMs, initialModifiedAt);
});
