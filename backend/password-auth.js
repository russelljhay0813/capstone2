import crypto from "node:crypto";

function safeCompare(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, storedPassword) {
  if (!password || !storedPassword) return false;
  const stored = String(storedPassword);
  if (!stored.startsWith("scrypt$")) {
    return safeCompare(password, stored);
  }

  const [, salt, expectedHash] = stored.split("$");
  if (!salt || !expectedHash) return false;

  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  const expected = Buffer.from(expectedHash, "hex");
  const actual = Buffer.from(derived, "hex");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}
