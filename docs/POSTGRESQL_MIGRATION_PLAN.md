# PIAT PostgreSQL Data Migration Plan

## Status and safety boundary

The approved migration engine is implemented and validated locally; see [the migration engine report](POSTGRESQL_MIGRATION_ENGINE_REPORT.md) for results. This document records the approved data-preservation and safety requirements. `database/postgres/schema.sql` remains a separately prepared schema and must be applied only to an explicitly selected isolated destination. No Supabase connection has been made, and the original SQLite source remains untouched.

The approved scope is all existing data from the verified `database/piat.db`, including marked test/mock records and every row/column in `studentCreationBatches`. The migration utility must not call `initDb`, run seed scripts, synthesize data, delete destination rows, or perform an automatic production cutover.

## Proposed command behavior

- Dry-run/preview is the default.
- Preview is the default in both the library and CLI. A data-writing CLI run requires `--execute` plus `--approve-source-sha256` whose value exactly matches `--source-sha256`; the importer also verifies the source digest before and after scanning. No production credential or approval value is stored in source control.
- Require the source file path explicitly at execution time; print and record its canonical path, file size, and cryptographic digest in the preview. Open SQLite read-only and refuse to proceed if the file, schema inventory, or digest changes after approval.
- Use a consistent read-only SQLite snapshot. If the source is live or may have a WAL, create a verified SQLite online-backup snapshot first; do not make a raw copy of an actively written database.
- Connect to PostgreSQL only using server-side `DATABASE_URL`. Do not send database secrets or row contents to logs.
- Never provide a “reset destination,” delete, truncate, replace, or upsert mode. If target records or primary-key conflicts are found, stop and require an operator to resolve the target separately.

## Preview / dry-run

Before any import, produce a preview with one line per source table:

| Field | Required report |
|---|---|
| Source | Exact SQLite table name, source row count, source column count |
| Destination | `public` schema and exact quoted PostgreSQL table name |
| Expected import | Row count to insert; must equal source count for every table |
| Destination state | Existing row count, primary-key collisions, unique-key conflicts |
| Integrity | Source FK summary and any detected source FK violations |
| Conversion | Values requiring conversion, out-of-range values, or rejected type values |
| Scope | Explicitly state that all 29 tables and all source rows are included; no mock/test filtering |

The preview may report only aggregate counts, key-conflict counts, and non-sensitive error locations. It must not print password hashes, student PII, setting values, questionnaire response text, or `studentCreationBatches.encryptedCredentials`.

The current SQLite file has 29 tables and 15,322 rows, but those figures are an audit snapshot, not permanent constants. The preview must re-read and recalculate them at execution time.

## Import algorithm

1. Reopen the approved source snapshot in read-only mode. Verify the digest and full table/column inventory against the approved preview.
2. Connect to the specifically approved PostgreSQL target and verify its server/database/schema identity without printing credentials.
3. Check that the exact target schema matches the reviewed migration. Do not apply DDL implicitly from the data importer.
4. Require the destination tables to be empty for a first import. If any table contains rows, or any PK/unique conflict exists, stop before writes; do not skip conflicts with `ON CONFLICT DO NOTHING`.
5. Start one PostgreSQL transaction. Insert every row using an explicit column list and parameterized values. Preserve source IDs and all source columns, including nullable values and already-stored defaults.
6. Load parent tables before dependent tables, maintaining active FK constraints. Use `studentCreationBatches` as a normal in-scope table, including its zero-row state; do not inspect or decrypt its encrypted field.
7. Verify per-table counts, keys, foreign keys, and canonical data checksums inside the transaction. Commit only when all checks pass; otherwise rollback the transaction and report the failure.
8. After commit, run an independent read-only reconciliation and persist a report containing table counts, differences, checksums, FK violations, conflicts, source digest, destination identity, and tool version.

The engine derives a deterministic topological order from SQLite's live FK graph, sorting tables that are ready at the same dependency level. For the verified source it imports:

1. `academicYears`, `announcements`, `evaluation_criteria`, `programs`, `settings`, `studentCreationBatches`, `subjects`, `users`
2. `activityLogs`, `curriculum`, `evaluation_questions`, `faculty`, `notifications`, `semesters`, `students`
3. `faculty_evaluations`, `sections`, `studentRegistrationApplications`
4. `evaluation_period_categories`, `evaluation_period_questions`, `evaluation_questionnaire_versions`, `subjectOfferings`
5. `academicRecords`, `attendance`, `enrollments`, `evaluation_participation`, `evaluation_responses`, `grades`
6. `evaluation_answers`

The order must remain derived/checked against the finalized FK graph in the implementation; it must not rely on disabling constraints. The target schema has no auto-increment IDs or sequences. All IDs are imported unchanged, so sequence synchronization is not applicable to the current schema.

## Value conversion and preservation

- `TEXT` values remain text; case, whitespace, IDs, empty strings, and NULLs are not normalized.
- Source `INTEGER` epoch-millisecond fields are bound as 64-bit integers (`BIGINT`); regular counts/order/capacity values remain integers. `activityLogs.createdAt` is an exception: its live values are ISO-8601 text and it is validated then bound as `TIMESTAMPTZ`.
- Source-constrained 0/1 numeric columns are stored as `SMALLINT` without changing their JSON-facing numeric form. `faculty_evaluations.questionnaireDraftSaved` remains `INTEGER` because the live source has no range check. Keep `CHECK` constraints only where SQLite has them.
- SQLite `REAL` grade values map to PostgreSQL `DOUBLE PRECISION`. Do not round or add a new grade range.
- Text dates, times, JSON snapshots, IDs, passwords/hashes, and serialized batch fields are copied as stored. The `activityLogs.createdAt` ISO timestamp is validated with its explicit timezone and supplied unchanged to PostgreSQL for `TIMESTAMPTZ` parsing, preserving the represented instant.
- `studentCreationBatches.encryptedCredentials` is copied as opaque text. The importer must not decrypt, print, or transform it.
- Include all existing test/mock data without filters. The source currently has marked test data; the importer must not create additional synthetic rows.

The preview must identify dynamic-type or numeric-range values that PostgreSQL cannot store under the approved target type. It must fail closed instead of silently coercing, dropping, clipping, or rewriting them.

## Conflict, rollback, and recovery

- Primary-key and unique-key collisions are preview failures, not ignorable insert conflicts.
- The importer must not delete existing target data and must not automatically retry with replacement semantics.
- Before commit, any insert, constraint, count, or checksum error rolls back the transaction and produces a failure report.
- If the connection is lost during commit or the transaction outcome is uncertain, halt and inspect/reconcile the destination before any retry. Do not assume rollback and do not rerun blindly.
- After commit, do not implement automatic compensating deletes. Recovery uses a verified destination backup or a separately approved restore procedure; keep the original SQLite source and its backups untouched.
- Production traffic cutover is a separate approval and deployment step, never part of the importer.

## Acceptance checks

The migration is not successful unless all of the following hold:

- Every one of the 29 SQLite tables maps to exactly one `public` PostgreSQL table.
- Source and destination row counts match for every table, including zero-row tables.
- Every source primary key and unique tuple is present exactly once.
- No source values are omitted; canonical per-row/table checksums reconcile after the approved type mapping.
- PostgreSQL reports no FK violations.
- Password/hash strings, IDs, academic history, grades, attendance, evaluation snapshots, timestamps, statuses, NULLs, and opaque batch values match the source.
- The test/mock data is present at the approved counts; no newly generated records were added.
- Backend PostgreSQL integration tests pass before production deployment or traffic cutover.

## Phase 3 backend work implied by this design

The importer is separate from application runtime. Phase 3 still needs the backend changes listed in [the schema mapping document](POSTGRESQL_SCHEMA.md): a `pg.Pool` adapter, transaction-scoped client handling, query and identifier conversion, SQLite-specific SQL replacement, startup initialization separation, aggregate/API response compatibility, and PostgreSQL integration tests. The importer must not be used as a substitute for application testing.
