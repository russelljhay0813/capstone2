# PIAT PostgreSQL Schema Validation Report

## Scope and environment

The final approved DDL in `database/postgres/schema.sql` was executed in an isolated, in-memory PGlite database and again through the PostgreSQL wire-protocol integration test. PGlite 0.6.1 reported PostgreSQL server version 19.0. This validates PostgreSQL DDL and catalog behavior without connecting to Supabase or importing application records. Small synthetic rows used for adapter/constraint checks were discarded when the in-memory database closed.

The source SQLite database was inspected read-only. No SQLite records were modified, imported, or filtered. No application code, authentication, production settings, or deployment was changed.

## Results

Schema execution completed without DDL errors. PostgreSQL accepted all declared column types, defaults, keys, constraints, and indexes.

| Validation | Result |
| --- | --- |
| Tables / columns | 29 tables and 259 columns created; matches the SQLite catalog |
| Foreign keys | 47 created; a synthetic row with a missing parent failed with SQLSTATE `23503` |
| Primary keys | 29 created; duplicate primary key failed with SQLSTATE `23505` |
| Unique enforcement | 25 unique constraints, 29 primary keys, and one explicit unique index; duplicate username failed with SQLSTATE `23505` (55 source unique enforcers represented) |
| Check constraints | 27 created, including the approved rating-only `questionType` check; invalid values fail with SQLSTATE `23514` |
| Defaults | 23 column defaults present; omitting `users.status` produced `active` |
| Named indexes | All 31 created |
| Sequences | None created or required; IDs are application-provided text |

The created `idx_evaluation_participation_student` is `(evaluationId, studentId)`, matching the live SQLite catalog and approved DDL. The final DDL adds `CHECK ("questionType" IN ('rating'))` to `evaluation_period_questions`; the schema was re-executed and the catalog confirmed the constraint is present.

## Discrepancy investigations

### `evaluation_period_questions.questionType`

- The live SQLite table has no `CHECK` on `questionType`; it contains 49 rows and all currently store `rating`.
- `backend/db.js` includes `CHECK(questionType IN ('rating'))` when creating a new table. However, its additive `addColumnIfMissing` path adds `questionType TEXT NOT NULL DEFAULT 'rating'` without a check, explaining why the live table differs.
- Application behavior is rating-only: draft validation rejects supplied question types other than `rating`, draft inserts write `rating`, publishing rejects unsupported stored types, and answer validation enforces the published question type.

**Approved PostgreSQL equivalent:** `TEXT NOT NULL DEFAULT 'rating' CHECK ("questionType" IN ('rating'))`. This intentionally enforces the application’s existing rating-only behavior more strictly than the live SQLite table. Historical live SQLite values were all `rating`; future migration preflight must still verify every source value before import.

### `idx_evaluation_participation_student` column order

- The live SQLite index is `(evaluationId, studentId)`. `backend/db.js` declares `(studentId, evaluationId)`.
- Reviewed participation lookups constrain `evaluationId`; the other lookups also constrain `studentId` and `subjectOfferingId`. The evaluation deletion check filters by `evaluationId` alone. No student-only lookup was found.
- Either order can serve queries constraining both indexed columns by equality, but `evaluationId` first also supports the observed evaluation-only predicate. The participation table currently has zero rows, so this review is based on query predicates rather than measured production query plans.

**Approved PostgreSQL equivalent:** Keep `(evaluationId, studentId)` in PostgreSQL. Reassess with representative data and `EXPLAIN` after migration testing; the SQLite initializer now uses the same order for newly created databases.

## Application compatibility review

The DDL itself produced no PostgreSQL compatibility errors. The following observations were made during the initial schema review; Phase 3 implementation details and test coverage are recorded in `POSTGRESQL_BACKEND_ADAPTER_REPORT.md`:

- SQLite `?` placeholders must become PostgreSQL `$1`, `$2`, etc. Mixed-case table and column names are quoted in the schema and must also be quoted in queries.
- Unquoted mixed-case aliases fold to lowercase in PostgreSQL. Aliases used as API keys (for example `evaluationId` and `subjectOfferingId`) need quoted aliases or explicit result mapping.
- SQLite-only `PRAGMA` schema/foreign-key operations must be replaced with PostgreSQL catalog queries and PostgreSQL connection configuration.
- `INSERT OR IGNORE` needs a deliberate `ON CONFLICT ... DO NOTHING` equivalent with the correct conflict target.
- `COLLATE NOCASE` is SQLite-specific. Case-insensitive ordering and matching need explicit PostgreSQL-compatible behavior tests.
- `pg` returns `BIGINT` and `COUNT(*)` values as strings by default; convert safely where the existing API returns JSON numbers. Preserve the numeric `SMALLINT` flag behavior rather than changing those fields to booleans without an API review.
- PostgreSQL enforces declared types more strictly than SQLite affinity. Validate all source values during migration preflight; preserve epoch-millisecond values as `BIGINT`. A later review found `activityLogs.createdAt` stores ISO timestamp text despite the SQLite `INTEGER` declaration; the corrected PostgreSQL type is `TIMESTAMPTZ`. See the [activity log timestamp compatibility report](ACTIVITY_LOG_TIMESTAMP_COMPATIBILITY_REPORT.md).
- Transactions must use one checked-out `pg` client for all statements in the transaction.

Existing `||` concatenation, window functions, and the reviewed aggregate syntax have PostgreSQL equivalents, but query behavior and response shapes still need integration tests against the Phase 3 adapter.

## Recommended corrections and remaining risks

1. Before migration, validate the final DDL against an isolated PostgreSQL instance matching the intended Supabase PostgreSQL major version. PGlite is an embedded in-memory PostgreSQL engine, not a Supabase server; Supabase roles, extensions, RLS, network configuration, and service behavior were not tested.
2. Run a read-only conversion preflight for all 15,322 SQLite rows before any future import. This validation imported no source data and does not establish that every stored value converts successfully.

No PostgreSQL DDL errors were observed in the isolated execution. Phase 3 integration testing subsequently exercised the adapter and selected API queries against this isolated PostgreSQL-compatible engine; it does not certify every production route against Supabase.
