import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";
import { hashPassword, verifyPassword } from "../password-auth.js";

test("Express password hashing and verification preserve scrypt and legacy behavior", () => {
  const password = crypto.randomBytes(24).toString("hex");
  const storedPassword = hashPassword(password);

  assert.match(storedPassword, /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
  assert.equal(verifyPassword(password, storedPassword), true);
  assert.equal(verifyPassword(crypto.randomBytes(24).toString("hex"), storedPassword), false);
  assert.notEqual(hashPassword(password), storedPassword);
  assert.equal(verifyPassword("legacy-value", "legacy-value"), true);
  assert.equal(verifyPassword("", storedPassword), false);
  assert.equal(verifyPassword(password, ""), false);
});
