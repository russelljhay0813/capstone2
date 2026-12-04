# PIAT PostgreSQL Migration Engine Report

## Result

**PASS — complete local import and reconciliation tested in disposable PGlite.**

No Supabase, remote PostgreSQL, or production destination was contacted. The original SQLite database was not modified. This report does not authorize or perform a production migration.

## Source and environment

| Check | Result | Evidence |
|---|---|---|
| Verified source copy | **PASS** | Tests copied `database/piat.db` to a temporary directory, recorded SHA-256 `fdbb6eb43cc43150f601e18a878f9ad6de08284e1e2109c5fb71a1fc941c677d`, and verified SQLite integrity and foreign keys before import. |
| Source inventory | **PASS** | 29 tables, 259 columns, and 15,322 rows, including zero-row tables, test/mock records, and `studentCreationBatches`. |
| Original database integrity | **PASS** | The test suite checked the original database's SHA-256 before and after the migration tests; it remained unchanged. The importer refuses the original path and opens the approved copy read-only. |
| Destination isolation | **PASS** | Complete imports ran only in disposable in-memory PGlite databases; the `pg` pool test used PGlite's loopback-only socket adapter. |
| Real PostgreSQL/Supabase service | **NOT TESTED** | PGlite is a local PostgreSQL-compatible engine, not a hosted PostgreSQL or Supabase service. |

## Implementation

| Component | Result | Details |
|---|---|---|
| Migration engine | **PASS** | `backend/migration/sqlite-to-postgres.mjs` verifies the explicit source SHA-256, rejects the original SQLite file, opens the source read-only, checks integrity/FKs/unique groups, validates schema and every value conversion, and derives parent-first import order from the live foreign-key graph. |
| CLI | **PASS** | `backend/migration/import-sqlite-to-postgres.mjs` requires explicit source, digest, and named destination environment variable. It accepts loopback PostgreSQL URLs only. Preview is the default; writes require `--execute` and `--approve-source-sha256` matching `--source-sha256` exactly. |
| Destination schema | **PASS** | The reviewed `public` schema is a prerequisite. The importer validates it but does not apply or modify DDL. |
| Insert behavior | **PASS** | Explicit column lists and parameterized batches of up to 100 rows; no upsert, conflict skipping, deletion, truncation, or overwrite. A non-empty destination is accepted only when it already reconciles exactly; otherwise the import stops. |
| Transaction/recovery | **PASS** | Import and pre-commit reconciliation use one transaction on a pinned client. Failures roll back. An uncertain commit is reported as unknown and requires reconciliation before retry. |
| Value handling | **PASS** | Integer conversion uses validated decimal strings and `BigInt` range checks; real values are finite-checked; text/nulls are preserved; `activityLogs.createdAt` is validated and converted to `TIMESTAMPTZ`. |
| Sensitive output | **PASS** | Reports and errors contain aggregate counts and safe locations/codes only, not row contents, student identifiers, password hashes, setting values, response text, or encrypted credentials. |
| Sequence handling | **PASS** | No identity/serial columns or sequences exist in this schema; source IDs are preserved directly. |

### Dependency order used

1. `academicYears`, `announcements`, `evaluation_criteria`, `programs`, `settings`, `studentCreationBatches`, `subjects`, `users`
2. `activityLogs`, `curriculum`, `evaluation_questions`, `faculty`, `notifications`, `semesters`, `students`
3. `faculty_evaluations`, `sections`, `studentRegistrationApplications`
4. `evaluation_period_categories`, `evaluation_period_questions`, `evaluation_questionnaire_versions`, `subjectOfferings`
5. `academicRecords`, `attendance`, `enrollments`, `evaluation_participation`, `evaluation_responses`, `grades`
6. `evaluation_answers`

## Full reconciliation

The successful import reconciled every source row against its destination row by primary key and all source columns. That includes exact IDs, stored password/hash fields, academic relationships, and timestamp values; only aggregate results were recorded. All 29 tables reported matching counts, keys, and values; 15,322 rows were inserted. The table counts below are from the verified source; for every row, the tested destination count matched the source count and key/value mismatch counts were zero.

| Table | Source rows | Destination rows | Result |
|---|---:|---:|---|
| `academicRecords` | 3,337 | 3,337 | **PASS** |
| `academicYears` | 4 | 4 | **PASS** |
| `activityLogs` | 11 | 11 | **PASS** |
| `announcements` | 1 | 1 | **PASS** |
| `attendance` | 2,040 | 2,040 | **PASS** |
| `curriculum` | 223 | 223 | **PASS** |
| `enrollments` | 4,286 | 4,286 | **PASS** |
| `evaluation_answers` | 0 | 0 | **PASS** |
| `evaluation_criteria` | 9 | 9 | **PASS** |
| `evaluation_participation` | 0 | 0 | **PASS** |
| `evaluation_period_categories` | 6 | 6 | **PASS** |
| `evaluation_period_questions` | 49 | 49 | **PASS** |
| `evaluation_questionnaire_versions` | 3 | 3 | **PASS** |
| `evaluation_questions` | 31 | 31 | **PASS** |
| `evaluation_responses` | 0 | 0 | **PASS** |
| `faculty` | 20 | 20 | **PASS** |
| `faculty_evaluations` | 3 | 3 | **PASS** |
| `grades` | 3,411 | 3,411 | **PASS** |
| `notifications` | 24 | 24 | **PASS** |
| `programs` | 5 | 5 | **PASS** |
| `sections` | 193 | 193 | **PASS** |
| `semesters` | 12 | 12 | **PASS** |
| `settings` | 7 | 7 | **PASS** |
| `studentCreationBatches` | 0 | 0 | **PASS** |
| `studentRegistrationApplications` | 0 | 0 | **PASS** |
| `students` | 180 | 180 | **PASS** |
| `subjectOfferings` | 1,130 | 1,130 | **PASS** |
| `subjects` | 133 | 133 | **PASS** |
| `users` | 204 | 204 | **PASS** |
| **Total** | **15,322** | **15,322** | **PASS** |

### Schema and constraints

| Check | Result | Evidence |
|---|---|---|
| Tables and columns | **PASS** | 29/29 tables and 259/259 columns validated against the PostgreSQL catalog. |
| Primary keys | **PASS** | All keys and ordered key columns matched; reconciliation confirmed every key was preserved. |
| Foreign keys | **PASS** | 47/47 definitions matched. Source FK preflight found no violations; the full import succeeded with PostgreSQL FK enforcement active. |
| Unique enforcers | **PASS** | All 55 definitions matched by table and ordered columns. Source duplicate groups were checked; duplicate/unique violations were exercised in isolated tests. |
| Checks | **PASS** | 26 SQLite checks and the approved rating-only `questionType` check were represented by 27 PostgreSQL checks. Final DDL and representative invalid-check behavior were tested separately; the full import satisfied the constraints. |
| Named indexes | **PASS** | All 31 matched by name, table, uniqueness, and column order, including `(evaluationId, studentId)` for participation. |
| Defaults | **PASS** | All 23 definitions validated against source and destination schema. Imported source values were explicitly supplied rather than replaced by defaults. |
| Exhaustive negative test for every check/default | **NOT TESTED** | The migration verifies definitions and imports valid existing values; it does not attempt every possible invalid input or every omitted-column default case. |

## Tests and results

| Test | Result |
|---|---|
| Complete import of all 29 tables / 15,322 rows, with per-table counts, primary keys, and all values reconciled | **PASS** |
| Preview by default, with no destination writes | **PASS** |
| CLI refuses write mode without approval or with a non-matching digest; matching digest permits the isolated test import | **PASS** |
| Exact identical rerun creates no duplicate rows; partial or conflicting destination is rejected without overwrite | **PASS** |
| Duplicate/unique constraint failure rolls back and allows a clean retry | **PASS** |
| Cooperative interruption rolls back; a later retry succeeds | **PASS** |
| Simulated lost commit acknowledgement is reported as unknown; retry reconciles exact committed data without reinserting | **PASS** |
| Invalid source FK and invalid timestamp are rejected before writes; sensitive values are not echoed | **PASS** |
| Database-level unique and FK constraint violations are rejected | **PASS** |
| Local PostgreSQL pool uses one pinned connection for transaction; loopback host guard rejects remote URLs | **PASS** |
| Backend test suite: 45 passed, 0 failed | **PASS** |
| Migration-specific suite: 11 passed, 0 failed | **PASS** |
| Focused ESLint, JavaScript syntax checks, and `git diff --check` | **PASS** |
| Unannounced process termination or real network failure during import | **NOT TESTED** |

## Remaining limitations and readiness

- **Encrypted batch values:** `studentCreationBatches` is included and reconciled, but it contains zero source rows. Transfer of a non-empty `encryptedCredentials` value was therefore **NOT TESTED**; the engine treats such values as opaque text and does not decrypt or log them.
- **External PostgreSQL/Supabase:** SSL, hosted connection poolers, server roles, quotas, RLS, extensions, and Supabase-specific behavior are **NOT TESTED**. This implementation must not be described as Supabase-validated.
- **Source snapshot consistency:** The CLI requires an explicit verified file and digest. Operators must provide a consistent SQLite snapshot/backup and verify its digest; the importer does not make an online backup itself.
- **After-commit recovery:** The engine never compensates by deleting imported rows. If post-commit reconciliation fails, recovery requires inspecting the destination and an independently verified backup/restore procedure.
- **Production migration and cutover:** **BLOCKED** pending separate explicit approval, destination-specific testing, backup planning, and operational review. No production migration or deployment occurred.

## Files created or updated for the migration engine

- `backend/migration/sqlite-to-postgres.mjs`
- `backend/migration/import-sqlite-to-postgres.mjs`
- `backend/tests/sqlite-to-postgres-migration.test.mjs`
- `backend/package.json` (`migrate:postgres` script)
- `docs/POSTGRESQL_MIGRATION_PLAN.md` (approval-gated execution semantics)
- `docs/POSTGRESQL_MIGRATION_ENGINE_REPORT.md` (this report)

**Disposition: local migration engine and complete PGlite import validation PASS. External database validation and production migration remain NOT TESTED/BLOCKED.**
