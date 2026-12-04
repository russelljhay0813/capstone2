# PIAT Activity Log Timestamp Compatibility Report

## Summary

The `activityLogs.createdAt` mismatch is resolved in the prepared PostgreSQL schema. The source column is declared `INTEGER` by SQLite, but all 11 stored values are valid ISO-8601 UTC strings and the application writes `new Date().toISOString()`. PostgreSQL now uses `TIMESTAMPTZ`; no Unix timestamp conversion is performed.

The investigation used a temporary online-backup copy created from the original database opened read-only. The copy passed `PRAGMA integrity_check` and had zero foreign-key violations. The original `database/piat.db` was not modified. No Supabase project was contacted and no data was transferred externally.

## Source value inspection

All source values are shown below without associated activity details, actor identifiers, or other record data.

| # | `createdAt` |
|---:|---|
| 1 | `2026-09-28T14:24:21.349Z` |
| 2 | `2026-10-13T04:56:37.699Z` |
| 3 | `2026-10-13T04:56:44.305Z` |
| 4 | `2026-10-13T05:00:59.088Z` |
| 5 | `2026-10-31T01:12:59.119Z` |
| 6 | `2026-10-31T11:07:44.321Z` |
| 7 | `2026-12-02T12:59:26.796Z` |
| 8 | `2026-12-02T12:59:29.632Z` |
| 9 | `2026-12-02T23:20:40.855Z` |
| 10 | `2026-12-02T23:20:44.005Z` |
| 11 | `2026-12-02T23:20:46.620Z` |

| Check | Result |
|---|---:|
| Rows inspected | 11 |
| SQLite storage class | `TEXT` for all 11 |
| NULL timestamps | 0 |
| Invalid timestamps | 0 |
| Inconsistent formats | 0 |
| Explicit timezone present | 11 (`Z`) |
| Non-UTC offsets present | 0 |
| Fractional-second precision | 3 digits (milliseconds) for all 11 |

Each value parsed successfully as a timezone-aware timestamp. Since each ends in `Z`, its interpretation is explicitly UTC; no local-time assumption or offset inference is required.

## Application compatibility

The activity-log writer in `backend/index.js` sets `createdAt` to `new Date().toISOString()` and inserts that string. The SQLite initializer declares the column `INTEGER NOT NULL`, but SQLite's dynamic typing stored the ISO strings as text.

The backend reads activity logs with `ORDER BY createdAt DESC` in `GET /api/activity-logs`. Its recent-activity query also sorts by `createdAt` and converts the returned value using `new Date(...).toISOString()`. There are no activity-log timestamp filters. The frontend `ActivityLogEntry` type expects a string and displays it with `new Date(log.createdAt).toLocaleDateString()`.

With PostgreSQL `TIMESTAMPTZ`, `node-postgres` returns a JavaScript `Date`, which Express serializes as an ISO UTC string. This preserves the existing API string shape and frontend parsing/display behavior. Sorting is performed on timestamp instants rather than text. The application writer's existing ISO string is accepted by the PostgreSQL column without changing its behavior.

## Schema and conversion decision

- Final target: `public."activityLogs"."createdAt" TIMESTAMPTZ NOT NULL`.
- The source-to-target mapping is documented in `docs/POSTGRESQL_SCHEMA.md`.
- The migration validator/converter is `backend/migration/activity-log-timestamp.mjs`. It requires an explicit timezone, validates calendar/time/offset fields, permits up to PostgreSQL's microsecond precision, rejects invalid or ambiguous values without echoing the value, and returns a valid string unchanged for a parameterized PostgreSQL insert.
- The local dry-run tool uses that same validator and reports invalid and NULL counts without printing source values.
- The repository does not yet contain a full SQLite-to-PostgreSQL importer. Any future importer must call the converter and bind its returned timestamp string to the `TIMESTAMPTZ` destination column; it must not convert this field to epoch milliseconds.

## Isolated validation

Tests ran against local PGlite only. The final DDL reports the `activityLogs.createdAt` type as `timestamp with time zone`.

| Validation | Result |
|---|---|
| All 11 source timestamp values passed the migration validator | Pass |
| All 11 values inserted into a temporary in-memory PGlite timestamp table | Pass; 11 inserted, 11 returned |
| Epoch-millisecond instant comparison before/after PostgreSQL conversion | Pass for all 11 |
| Chronological ordering after `ORDER BY TIMESTAMPTZ` | Pass |
| UTC and `+05:30` equivalent-instant test | Pass; returned UTC representation matches the same instant |
| Invalid date, missing timezone, excessive fractional precision, unsupported offset, and NULL rejection | Pass; error messages do not include the input value |
| PostgreSQL-backed Express `GET /api/activity-logs` ordering and JSON timestamp strings | Pass |
| PostgreSQL integration suite | 7 passed |
| Focused timestamp tests with the verified source copy | 4 passed |
| Focused ESLint, JavaScript syntax checks, and `git diff --check` | Pass |

The source conversion test ran within an in-memory PGlite database using a temporary table. It did not import the source database or other records, modify SQLite, connect to Supabase, or persist the test timestamps.

## Remaining boundaries

This resolves the local schema and timestamp-compatibility blocker only. It does not validate Supabase SSL, pooler behavior, connection limits, permissions, production configuration, or destination conflicts. No full data migration or deployment occurred. Supabase compatibility and production migration readiness remain unverified and require separate authorization.
