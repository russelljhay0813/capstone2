# PIAT PostgreSQL Backend Adapter Report

## Scope and safety

The Express backend can now use PostgreSQL through `DATABASE_URL`, while retaining its SQLite mode and the mobile app's existing API/local-SQLite boundary. No production or Supabase database was contacted. No SQLite records were imported, changed, or deleted; no production settings were changed; and nothing was deployed.

The final DDL in `database/postgres/schema.sql` includes the approved rating-only `questionType` check and the participation index order `(evaluationId, studentId)`. It was re-executed in isolated PGlite 0.6.1 (PostgreSQL 19.0) and validated through the new integration test: 29 tables, 259 columns, 47 foreign keys, 27 checks, and 31 named indexes. No ID sequences are needed because IDs are application-provided text.

## Files changed

- `backend/db.js` — PostgreSQL pool, query helpers, transaction support, schema/health checks, and shutdown.
- `backend/postgres-sql.js` — SQL placeholder and identifier conversion.
- `backend/index.js` — database health endpoint, startup checks, PostgreSQL-compatible nullable role filter, and graceful shutdown.
- `backend/faculty-evaluations.js` — cross-driver constraint handling and conflict behavior.
- `backend/seed-test-data.mjs` — portable conflict syntax and a guard against seeding a PostgreSQL target.
- `backend/.env.example` — server-only database configuration guidance.
- `backend/package.json` and `backend/package-lock.json` — `pg`, isolated PGlite test dependencies, and the PostgreSQL test script.
- `backend/tests/postgres-sql.test.mjs` and `backend/tests/postgres-integration.test.mjs` — translator, DDL, adapter, transaction, concurrency, health, and authorization tests.
- `database/postgres/schema.sql` — approved final schema corrections.
- `docs/POSTGRESQL_SCHEMA_VALIDATION_REPORT.md` — final DDL validation results.
- `docs/POSTGRESQL_MIGRATION_AUDIT.md`, `docs/POSTGRESQL_MIGRATION_PLAN.md`, and `docs/POSTGRESQL_SCHEMA.md` — the preceding audit and schema deliverables.

## Adapter architecture

- PostgreSQL mode is selected when `DATABASE_URL` is set and `PIAT_DB_PATH` is not. An explicit `PIAT_DB_PATH` continues to force SQLite, protecting existing isolated SQLite tests and local workflows.
- PostgreSQL uses a `pg.Pool` (maximum 10 clients). `run`, `get`, and `all` retain the existing call pattern while binding positional parameters through `pg`.
- `withTransaction` checks out one client for the full transaction, releases it in `finally`, and uses savepoints for nested transactions. Existing callback-based route code can continue using the shared database helpers.
- `BIGINT` values are converted to JavaScript numbers only when safe integers; larger values remain strings. `NUMERIC` values are converted to finite JavaScript numbers to preserve existing API shapes, so any future precision-critical numeric fields will need explicit review.
- PostgreSQL startup validates the pre-applied schema and database connectivity. It does not create tables, seed, reconcile, or import records. The SQLite initializer remains on the SQLite-only branch.
- `/health` performs a database health check and returns `503` if it fails. `SIGINT` and `SIGTERM` close the HTTP server and database pool gracefully.

## SQL conversion summary

`preparePostgresSql` converts legacy `?` placeholders to `$1`, `$2`, etc. and quotes schema identifiers and mixed-case aliases while leaving string literals, quoted identifiers, comments, and dollar-quoted bodies intact. This keeps the existing query call sites usable without changing API response key casing.

Other compatibility changes:

- Replaced SQLite `INSERT OR IGNORE` statements with `ON CONFLICT DO NOTHING`, which is supported by both SQLite and PostgreSQL for these call sites.
- Changed the `/api/users` nullable role predicate to `CAST(? AS TEXT) IS NULL`; PostgreSQL cannot infer a type for an otherwise unconstrained null parameter.
- Replaced SQLite case-insensitive ordering with `LOWER(...)`.
- Added shared handling for SQLite constraint codes and PostgreSQL SQLSTATE class `23`.
- The test-data seeder refuses to run when PostgreSQL mode is selected, preventing accidental mock-data insertion into a configured remote database.

No `last_insert_rowid()`, `INSERT OR REPLACE`, SQLite date-function, or `COLLATE NOCASE` statements remain in backend application SQL. `PRAGMA` remains only in the SQLite initialization path and SQLite-specific tests.

## Configuration

- `DATABASE_URL` — server-side PostgreSQL connection string.
- `JWT_SECRET` — server-side signing secret; the backend requires at least 32 characters.
- `PIAT_DB_PATH` — optional explicit SQLite path; when set, it takes precedence over `DATABASE_URL`.

Keep `DATABASE_URL` and any database/service-role credentials out of Vercel frontend variables, `VITE_*`, and Expo `EXPO_PUBLIC_*` variables. Mobile continues to call the Express API and its local SQLite storage is unchanged.

## Validation results

| Validation | Result |
| --- | --- |
| Backend regression suite | Passed: 31 tests |
| PostgreSQL adapter/integration suite | Passed: 7 tests |
| Focused ESLint on changed backend JavaScript | Passed |
| Frontend TypeScript check | Passed |
| Frontend production build | Passed |
| Mobile TypeScript check | Passed |
| Mobile Expo export (web, Android, iOS) | Passed |
| Production/Supabase connection or data import | Not performed |

The PostgreSQL integration suite executes the final schema in an in-memory PGlite database exposed over the PostgreSQL wire protocol. It validates schema catalog counts and index order; adapter parameter binding and result types; transaction rollback; concurrent adapter writes; database health; admin login; and role authorization. API startup was also checked not to seed program records.

## Remaining SQLite dependencies and known issues

- SQLite remains the default when `DATABASE_URL` is unset, and the existing SQLite schema initializer, `PRAGMA` operations, and SQLite regression tests remain in place.
- The mobile app intentionally continues using its local SQLite database.
- PostgreSQL startup requires `database/postgres/schema.sql` to have already been applied. Schema creation and production migration are separate, unimplemented steps.
- PGlite is an embedded PostgreSQL-compatible engine, not a Supabase test project. The socket server queues database work; its concurrency test covers concurrent requests/writes but does not measure parallel execution on a production PostgreSQL server.
- The integration test exercises selected PostgreSQL-backed routes (health, login, and user authorization). The broader feature regression suite still runs against isolated SQLite databases; every route has not yet been individually exercised against PostgreSQL or Supabase.
- Supabase-specific roles, extensions, row-level security, networking, TLS configuration, and connection limits were not tested. No source-value conversion preflight or record migration has been performed.

## Rollback

No data migration or deployment has occurred, so rollback requires only stopping the local backend and unsetting `DATABASE_URL` (and clearing `PIAT_DB_PATH` unless a specific SQLite file is intended), then restarting the backend in its existing SQLite mode. Do not delete the source SQLite database. The isolated PGlite test database is in memory and is discarded when the test process exits.

**Phase 3 stops here.** Do not import SQLite or production records, configure production Supabase, or deploy until the migration is separately approved.
