import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import {
  createSupabaseTestPool,
  expectedProjectRef,
  validateSupabaseTestConnectionString,
} from "../migration/supabase-test-project.mjs";

const validUrl =
  `postgresql://postgres.${expectedProjectRef}:test-password@` +
  "aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres";

test("accepts only the designated Supabase test project's session-pooler shape", () => {
  assert.deepEqual(validateSupabaseTestConnectionString(validUrl), {
    projectRef: expectedProjectRef,
    host: "aws-0-ap-southeast-1.pooler.supabase.com",
    port: 5432,
    database: "postgres",
    username: `postgres.${expectedProjectRef}`,
  });
});

test("refuses other projects, hosts, database names, and URI-controlled TLS modes", () => {
  for (const url of [
    validUrl.replace(expectedProjectRef, "anotherprojectref123"),
    validUrl.replace("pooler.supabase.com", "example.com"),
    validUrl.replace("/postgres", "/production"),
    `${validUrl}?sslmode=disable`,
    validUrl.replace("postgresql://", "https://"),
  ]) {
    assert.throws(
      () => validateSupabaseTestConnectionString(url),
      (error) => error.code === "SUPABASE_TEST_DESTINATION_REFUSED",
    );
  }
});

test("does not include credentials in a refused-destination error", () => {
  const secret = "never-echo-this-password";
  assert.throws(
    () =>
      validateSupabaseTestConnectionString(
        `postgresql://postgres.wrongproject:${secret}@example.com:5432/postgres`,
      ),
    (error) =>
      error.code === "SUPABASE_TEST_DESTINATION_REFUSED" && !error.message.includes(secret),
  );
});

test("requires a CA file outside the repository before creating a remote pool", () => {
  const previous = process.env.PIAT_SUPABASE_TEST_SSL_CA;
  try {
    delete process.env.PIAT_SUPABASE_TEST_SSL_CA;
    assert.throws(
      () => createSupabaseTestPool(validUrl),
      (error) => error.code === "SUPABASE_CA_REQUIRED",
    );

    process.env.PIAT_SUPABASE_TEST_SSL_CA = path.resolve("backend", "package.json");
    assert.throws(
      () => createSupabaseTestPool(validUrl),
      (error) => error.code === "SUPABASE_CA_PATH_REFUSED",
    );
  } finally {
    if (previous === undefined) delete process.env.PIAT_SUPABASE_TEST_SSL_CA;
    else process.env.PIAT_SUPABASE_TEST_SSL_CA = previous;
  }
});
