import assert from "node:assert/strict";
import { test } from "node:test";
import { preparePostgresSql } from "../postgres-sql.js";

test("translates placeholders and quotes schema identifiers and mixed-case aliases", () => {
  assert.equal(
    preparePostgresSql(
      "SELECT studentId, displayOrder AS itemOrder FROM subjectOfferings WHERE id = ? AND status = ?",
    ),
    'SELECT "studentId", "displayOrder" AS "itemOrder" FROM "subjectOfferings" WHERE "id" = $1 AND "status" = $2',
  );
});

test("does not rewrite question marks or identifiers inside literals and comments", () => {
  assert.equal(
    preparePostgresSql("SELECT 'studentId ?' AS note FROM users -- ? studentId\nWHERE id = ?"),
    `SELECT 'studentId ?' AS note FROM "users" -- ? studentId\nWHERE "id" = $1`,
  );
});

test("preserves quoted identifiers and dollar-quoted strings", () => {
  assert.equal(
    preparePostgresSql('SELECT "studentId", $$studentId ?$$ AS message FROM students WHERE id = ?'),
    'SELECT "studentId", $$studentId ?$$ AS "message" FROM "students" WHERE "id" = $1',
  );
});
