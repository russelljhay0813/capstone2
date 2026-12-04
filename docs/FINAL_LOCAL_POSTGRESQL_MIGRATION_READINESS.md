# PIAT Final Local PostgreSQL Migration Readiness Audit

## Executive result

**BLOCKED for data migration.** The prepared PostgreSQL schema, local source preflight, timestamp conversion, and backend/PostgreSQL test suites passed. The repository has no full SQLite-to-PostgreSQL importer, so actual data loading, destination reconciliation, migration repeatability, and migration rollback cannot be validated. No Supabase or other external database was contacted.

No `FAIL` result was observed within the tests performed. `BLOCKED` and `NOT TESTED` items below are outstanding readiness requirements, not successful migration evidence.

## Scope and safety

- The original `database/piat.db` was opened read-only for inventory/integrity inspection and to create a temporary online-backup copy. The copy passed integrity and FK checks and was removed after testing.
- The source SHA-256 before and after the audit matched. The original source still has 29 tables and 15,322 records, with `integrity_check=ok` and zero FK violations.
- `DATABASE_URL` was unset during the audit. The PostgreSQL suites use in-memory PGlite or its local loopback test socket. No external database, Supabase project, production setting, deployment, or persistent destination was used.
- Test writes were limited to temporary SQLite copies and ephemeral PGlite databases. No record was inserted, updated, or deleted in the original SQLite database; no complete source table was imported.
- The dry-run requires an explicit source path, rejects the original SQLite path, refuses to run with a non-empty `DATABASE_URL`, and reports aggregate/type information rather than source row contents. Activity timestamp tests disclose only timestamp values, not associated identities or activity details.

## Readiness results

| Area | Result | Evidence |
|---|---|---|
| Original source integrity | **PASS** | `PRAGMA integrity_check` returned `ok`; `foreign_key_check` returned 0 violations. SHA-256 before/after matched. |
| Verified source snapshot | **PASS** | Read-only online backup: 29 tables, 259 columns, 15,322 rows; integrity `ok`; 0 FK violations. Temporary copy removed after audit. |
| Table and column inventory | **PASS** | 29/29 source tables and 259/259 columns map to the prepared `public` schema. |
| Source row inventory | **PASS** | All per-table counts were rescanned; the total is 15,322, including empty tables and existing test/mock rows. No filtering is configured. |
| PostgreSQL DDL execution | **PASS** | Final schema executed in isolated PGlite; catalog reports 29 tables and 259 columns. The schema remains local and unapplied externally. |
| Primary keys | **PASS** | 29/29 table primary keys and ordered key columns match; source primary-key NULL count is zero. |
| Foreign keys | **PASS** | 47/47 mappings, referenced columns, and delete/update actions match; source FK violation count is zero. |
| Unique constraints and indexes | **PASS** | 55/55 unique enforcers match by table, primary-key status, and ordered columns; zero duplicate groups. All 31 named indexes match by name, table, uniqueness, and column order. |
| Check constraint inventory | **PASS** | 26 source checks map by table; final DDL has 27, with only the approved additional rating-only `questionType` check. Per-table check counts match that expected addition. All 49 source question types satisfy it. |
| Check behavior for every possible invalid input | **NOT TESTED** | The DDL is accepted and representative constraint behavior is covered by prior isolated schema tests and the backend suite; this audit did not attempt a negative case for every individual check expression. |
| Defaults and nullability | **PASS** | 23/23 defaults match by column. Source scan found no target `NOT NULL` violations or primary-key NULLs. |
| ID sequences | **PASS** | No serial/identity columns or sequences are defined; IDs are application-provided text. |
| Stored-value compatibility preflight | **PASS** | All source columns were scanned by SQLite storage class against the final PostgreSQL type mapping. No unsupported storage classes, target-range violations, or target-null violations were found. No number-to-text coercions were found. |
| `activityLogs.createdAt` conversion | **PASS** | All 11 UTC ISO timestamps passed the strict converter and converted in PGlite with the same epoch-millisecond instants and chronological order. |
| Conversion of all other source rows into PostgreSQL | **NOT TESTED** | The dry run evaluates storage classes and ranges but does not insert or reconcile the 15,322 records. No importer exists. |
| PostgreSQL transaction rollback | **PASS** | The local adapter integration test forced a transaction error and verified its inserted test row was rolled back. |
| Migration rollback/recovery | **BLOCKED** | No migration importer or persistent isolated destination exists, so migration-level rollback, uncertain-commit recovery, and restore procedures cannot be exercised. |
| Dry-run repeatability | **PASS** | Two runs against the same verified snapshot generated byte-for-byte identical reports. |
| Import repeatability/idempotency | **BLOCKED** | Cannot be tested until an importer and explicit duplicate/conflict policy exist. |
| Original-source path guard | **PASS** | Invoking the dry-run with `database/piat.db` is rejected before it reads the database. |
| Supabase connectivity and service behavior | **NOT TESTED** | No Supabase project was contacted. SSL, pooler, roles, connection limits, RLS, and recovery remain unverified. |
| Destination counts/conflicts and reconciliation | **NOT TESTED** | There is no destination. Counts, pre-existing conflicts, row-by-row parity, and password-hash preservation at a destination are unknown. |

## Test execution

- `npm --prefix backend test`: **34 passed, 0 failed**. This includes the PostgreSQL/PGlite adapter and SQL tests, API authorization, transaction rollback, source-copy safety tests, and existing backend behavior tests.
- `node --test backend/tests/activity-log-timestamp.test.mjs` with the verified source-copy path: **4 passed, 0 failed**, including conversion of all 11 actual source timestamps.
- Local migration dry-run: passed with 29 tables, 259 columns, 15,322 rows, matching key/index/default mappings, and no detected source/type blockers; repeated output was identical.
- Focused ESLint, JavaScript syntax checks, and `git diff --check`: **PASS**.

Backend SQLite tests use temporary database copies or newly created temporary databases. The PostgreSQL tests use disposable in-memory PGlite and localhost-only test plumbing; they do not depend on a remote database.

## Remaining blockers and disposition

1. Implement and review a complete importer before any data migration. It must preserve IDs and values, call the timestamp converter, use parameterized inserts, and fail rather than overwrite or skip conflicts.
2. Add importer-level transaction, rollback, repeatability, and interrupted-commit recovery tests using a disposable local destination.
3. Perform destination identity/access preflight and full count/key/value reconciliation only after a separately approved isolated destination is available.
4. Validate Supabase-specific connectivity and API workflows separately; this local audit does not certify Supabase compatibility.

**Final classification: BLOCKED for migration execution; local schema and adapter preparation PASS.** This report does not authorize migration or deployment. Stop here pending explicit approval.
