# PIAT Supabase Phase 6 Integration Report

## Executive result

**BLOCKED — schema and read-only preflight passed in the isolated Supabase test project; data migration and application testing stopped pending explicit import authorization.**

The designated Supabase test project was connected over its Session Pooler with TLS certificate verification. The reviewed schema was applied only after confirming the `public` schema had no relations. The migration engine's dry-run passed against the verified SQLite snapshot. No source rows were imported. The user explicitly declined authorization to import the snapshot and requested that the integration stop.

No production database was contacted or changed. No deployment, source modification, or production configuration change occurred.

## Execution and safety boundary

- The destination connection was accepted only for the exact Supabase test project's configured pooler host, database, and project-scoped username.
- TLS was initially refused with `SELF_SIGNED_CERT_IN_CHAIN`; no insecure TLS fallback was used. The user supplied a local Supabase root certificate path outside the repository. TLS certificate validation then succeeded.
- The database URI and password were read only from `PIAT_SUPABASE_TEST_DATABASE_URL`. Credentials and certificate contents were not logged, added to repository files, or exposed to frontend/mobile variables.
- Before applying DDL, the setup script verified that the `public` schema contained zero relations. It refuses to apply the schema when relations already exist.
- The SQLite source was opened read-only by SQLite's online backup API. The verified temporary snapshot was removed after the user declined import authorization.
- The original `database/piat.db` was not changed. Its SHA-256 after the work was `fdbb6eb43cc43150f601e18a878f9ad6de08284e1e2109c5fb71a1fc941c677d`.
- No import, seed, reset, delete, deployment, or API mutation was performed against Supabase.
- A database URI/password had been shared earlier in the conversation. The user reported resetting the password before the successful connection. No previously shared value was reused. Rotate credentials again if there is any uncertainty.

## Results

| Area | Result | Evidence |
|---|---|---|
| Dedicated Supabase test project identity | **PASS** | Connection URL guard matched the configured test project; read-only query confirmed database `postgres` and PostgreSQL 17.12. |
| SSL/TLS | **PASS** | TLS socket was encrypted and certificate-authorized using the supplied project root certificate. |
| Connection pooling | **PASS — basic** | The migration utility used a `pg.Pool` configured with maximum 3 connections; the read-only dry-run completed through the pool. |
| Connection limits / saturation | **NOT TESTED** | No load or connection-exhaustion test was run. |
| Schema DDL transaction | **PASS** | The reviewed DDL's transaction completed successfully through the Supabase Session Pooler. |
| Application transaction rollback / recovery | **NOT TESTED** | No API writes or rollback tests were run against Supabase. |
| Connection error handling | **PASS — scoped checks** | The untrusted-certificate attempt was rejected; the corrected trusted-CA connection succeeded. No credential or connection string was printed. |
| Graceful pool shutdown | **PASS — utility process** | Verification and schema utility processes completed and closed the `pg.Pool`. Backend-server shutdown against Supabase was not tested. |
| Express `/health` endpoint | **NOT TESTED** | The Express server was not started against the test project. |
| Empty destination precondition | **PASS** | `public` had zero relations before schema application; dry-run later showed zero rows in all 29 tables. |
| Schema deployment | **PASS** | Final reviewed DDL applied to the designated test project only. |
| Table / column count | **PASS** | 29 tables and 259 columns. |
| Foreign keys | **PASS** | 47 foreign keys. |
| Check constraints | **PASS** | 27 PostgreSQL checks: the 26 source checks plus the approved additional rating-only `questionType` check. |
| Named indexes | **PASS** | 31 named indexes. |
| Defaults | **PASS** | 23 defaults. |
| Full source-to-destination schema validation | **PASS** | The migration-engine dry-run validated all source/destination table and column mappings, key/constraint definitions, index ordering, defaults, and stored-value conversions. |
| Verified source snapshot | **PASS** | SQLite online backup: 29 tables, 259 columns, 15,322 rows, `integrity_check=ok`, zero FK violations. Snapshot SHA-256: `cde13955263491899e55bacabdcc366268bfa071b9ad3eb000f077afd4bd4a0a`. |
| Migration dry-run | **PASS** | Required source digest and designated project reference supplied; all 15,322 source rows were assessed. No data was written. |
| Destination row counts at preflight | **PASS** | All destination table counts were zero before any import. |
| Data migration | **BLOCKED** | User declined the requested exact-digest import authorization. No records were transferred. |
| Post-import count/key/value reconciliation | **NOT TESTED** | No import occurred. |
| Password-hash preservation at destination | **NOT TESTED** | No user records were imported. |
| API tests: all four roles and major workflows | **NOT TESTED** | Backend was not started against Supabase. |
| Production isolation | **PASS** | No production URL, database, configuration, or deployment target was accessed. |
| Original SQLite integrity | **PASS** | Original file SHA-256 remained unchanged; only a verified temporary snapshot was created and later removed. |

## Schema deployment detail

The schema apply tool was guarded to:

1. Require `PIAT_SUPABASE_TEST_DATABASE_URL`.
2. Refuse any URL not matching the designated test project's Session Pooler parameters.
3. Require an external project certificate and verify the TLS peer.
4. Confirm the connection's database identity.
5. Refuse schema application if `public` already contains relations.
6. Apply only `database/postgres/schema.sql`.
7. Verify catalog counts after commit.

Verified counts were 29 tables, 259 columns, 47 foreign keys, 27 checks, 31 named indexes, and 23 defaults. The extra PostgreSQL check is intentional and approved; it constrains `evaluation_period_questions.questionType` to `rating`.

## Migration preflight

The migration preview reported:

- 29 tables, 259 columns, and 15,322 source rows.
- Zero source foreign-key violations and zero duplicate groups under source unique indexes.
- Exact schema compatibility with the deployed Supabase DDL.
- Successful conversion preflight, including the 11 `activityLogs.createdAt` timestamps.
- Destination row count of zero in every table.
- **No data import performed.**

The source copy was removed after the user declined the import. Any future import must first create and verify a fresh online backup and use its new digest; the digest above identifies the removed snapshot and should not be reused for a different file.

## Tests

| Test | Result |
|---|---|
| Supabase destination guard unit tests | **PASS** — 4 passed, 0 failed |
| Focused ESLint on new Supabase utilities | **PASS** |
| JavaScript syntax checks and `git diff --check` | **PASS** |
| Previous local backend suite | **PASS** — 45 tests passed in the preceding local validation phase; not rerun against Supabase in this phase |
| Previous local migration suite | **PASS** — 11 tests passed in the preceding local validation phase; not rerun against Supabase in this phase |
| Supabase-specific Express/API suite | **NOT TESTED** |
| Supabase migration execution and reconciliation | **NOT TESTED** |

## Security findings and remaining risks

- The test-project URL was strictly pinned to the designated pooler endpoint/project identity; TLS peer verification is required. The utilities refuse URL-controlled `sslmode` values and require the separate CA file outside the repository.
- One earlier credential was shared in conversation. The user reported rotating it before the successful connection. Keep the replacement private, and rotate again if exposure is suspected.
- The root certificate remains a local file at the path provided by the user; its contents were not read into the report or source control. The `PIAT_SUPABASE_TEST_SSL_CA` variable is required when invoking the guarded test utilities.
- Supabase role limits, connection saturation, hosted API behavior, application-server transactions, and all four-role workflows remain unverified.
- Data migration is not authorized. The current Supabase test project has the schema but no imported PIAT source records.
- No production migration is authorized or recommended based on this partial Phase 6 validation.

## Files created or updated

- `backend/migration/supabase-test-project.mjs` — exact project/host guard, TLS CA enforcement, pool creation, identity verification, and schema application.
- `backend/migration/prepare-supabase-test-project.mjs` — explicit verify-only and schema-apply modes.
- `backend/migration/import-sqlite-to-supabase-test.mjs` — preview-by-default, project-ref confirmation, source-digest approval, and explicit execute mode.
- `backend/migration/create-verified-sqlite-copy.mjs` — read-only SQLite online backup and integrity/inventory verification.
- `backend/tests/supabase-test-project.test.mjs` — URL/project and CA-path guard tests.
- `backend/package.json` — guarded Supabase test commands.
- `docs/SUPABASE_PHASE6_INTEGRATION_REPORT.md` — this report.

## Final disposition

**Schema integration: PASS. Read-only migration preflight: PASS. Data migration: BLOCKED pending explicit user authorization. API integration and post-import reconciliation: NOT TESTED.**

The operation stopped at the user's request. Production migration requires separate explicit approval.
