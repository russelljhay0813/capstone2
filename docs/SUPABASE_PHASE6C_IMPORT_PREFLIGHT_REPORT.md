# Supabase Phase 6C Import Preflight Report

## Final result

**PASS — Phase 6C-2 live, read-only preflight completed.** The source dataset
matches its approved SHA-256, strict TLS verified the isolated test project,
the live PostgreSQL schema matches the approved schema, and all 29 destination
tables are empty. No import was performed. Stop here; do not begin Phase 6D
without separate explicit authorization.

## CA and connection verification

| Check | Result |
|---|---|
| Approved CA file | **PASS** — the exact user-provided file exists, is readable, and contains a PEM certificate |
| `PIAT_SUPABASE_TEST_SSL_CA` | **PASS** — set for the preflight process and persisted at local User scope only |
| TLS verification | **PASS** — peer connection is encrypted and certificate-authorized (`rejectUnauthorized: true`) |
| TLS bypass | **NONE** |
| Connected project reference | **PASS** — `cmtzbfysfpltjmzdpvmy` |
| Connected database | **PASS** — `postgres` |
| PostgreSQL version | `17.12` |
| Connection string, password, and certificate contents | Not displayed |

No Machine-scope, production, deployment, or unrelated environment settings
were changed.

## Live PostgreSQL schema

All catalog counts below were freshly queried in the live test project and
matched the expected schema. The migration engine's read-only preview also
validated table/column mappings, data types, nullable/default behavior, primary
and foreign keys, unique definitions, checks, indexes, and source value
conversions.

| Schema item | Expected | Live actual | Result |
|---|---:|---:|---|
| Tables | 29 | 29 | PASS |
| Columns | 259 | 259 | PASS |
| Primary keys | 29 | 29 | PASS |
| Foreign keys | 47 | 47 | PASS |
| Unique enforcers | 55 | 55 | PASS |
| Check constraints | 27 | 27 | PASS |
| Named indexes | 31 | 31 | PASS |
| Defaults | 23 | 23 | PASS |
| Extra public tables | 0 | 0 | PASS |
| Missing source tables | 0 | 0 | PASS |

The migration engine reports **26 source checks** and **27 PostgreSQL checks**:
the PostgreSQL schema intentionally adds one constraint for
`evaluation_period_questions.questionType = 'rating'`. This accounts for the
difference from the earlier local validation of 26; the live catalog confirms
the expected total of 27.

## Source verification

| Check | Result |
|---|---|
| Migration dataset | `piat-migration-ready.sqlite` |
| Expected and verified SHA-256 | `3e33945a16dd4a982506106a714ed204358f9ed5656fbdd425ed832c942e47ae` |
| Tables / rows | **PASS** — 29 / 15,312 |
| SQLite integrity | **PASS** — `ok` |
| Source foreign-key violations | **PASS** — 0 |
| Original `database/piat.db` SHA-256 | `fdbb6eb43cc43150f601e18a878f9ad6de08284e1e2109c5fb71a1fc941c677d` — unchanged |
| Phase 6A-4 copy SHA-256 | `90247ffcd8eb01048bdbe04bf91569c9a72fb7ddb1600392e9ac843cbb592839` — unchanged |
| Dataset, original, and Phase 6A-4 hashes before/after live checks | **PASS** — unchanged |

Account and offering checks were re-run locally against the same verified
dataset hash:

- **196 active accounts:** 180 students, 15 marked faculty, and 1 administrator.
- **3 Registrar accounts:** all inactive.
- **5 unclassified faculty accounts:** excluded; none present in the dataset.
- **186 affected offerings:** preserved with NULL faculty assignment. There
  are 425 total offerings with NULL `facultyId`; all retain valid subject,
  academic-year, semester, and section references.
- **Credentials:** the dataset contains 196 distinct scrypt-formatted active
  hashes, cleared temporary-password fields, and 180 synchronized student
  profile hashes. Phase 6B recorded successful Express verifier checks for
  196/196 approved credentials and rejection of 196/196 incorrect credentials;
  plaintext credentials were not retained or re-tested in this preflight.

## Fresh live destination row counts

The migration preview was read-only. Current live counts are all zero. The
expected destination count column is the source count that would result from
a later authorized import; no such import occurred.

| Table | Source rows | Live destination rows | Expected after authorized import |
|---|---:|---:|---:|
| `academicRecords` | 3,337 | 0 | 3,337 |
| `academicYears` | 4 | 0 | 4 |
| `activityLogs` | 11 | 0 | 11 |
| `announcements` | 1 | 0 | 1 |
| `attendance` | 2,040 | 0 | 2,040 |
| `curriculum` | 223 | 0 | 223 |
| `enrollments` | 4,286 | 0 | 4,286 |
| `evaluation_answers` | 0 | 0 | 0 |
| `evaluation_criteria` | 9 | 0 | 9 |
| `evaluation_participation` | 0 | 0 | 0 |
| `evaluation_period_categories` | 6 | 0 | 6 |
| `evaluation_period_questions` | 49 | 0 | 49 |
| `evaluation_questionnaire_versions` | 3 | 0 | 3 |
| `evaluation_questions` | 31 | 0 | 31 |
| `evaluation_responses` | 0 | 0 | 0 |
| `faculty` | 15 | 0 | 15 |
| `faculty_evaluations` | 3 | 0 | 3 |
| `grades` | 3,411 | 0 | 3,411 |
| `notifications` | 24 | 0 | 24 |
| `programs` | 5 | 0 | 5 |
| `sections` | 193 | 0 | 193 |
| `semesters` | 12 | 0 | 12 |
| `settings` | 7 | 0 | 7 |
| `studentCreationBatches` | 0 | 0 | 0 |
| `studentRegistrationApplications` | 0 | 0 | 0 |
| `students` | 180 | 0 | 180 |
| `subjectOfferings` | 1,130 | 0 | 1,130 |
| `subjects` | 133 | 0 | 133 |
| `users` | 199 | 0 | 199 |
| **Total** | **15,312** | **0** | **15,312** |

**Destination emptiness: PASS.** All source tables are present, there are no
extra public tables, and no rows were found in any of the 29 migration tables.

## Read-only safeguards and disposition

- Destination identity was checked through the guarded test-project pool.
- Catalog and row counts were read in a PostgreSQL `BEGIN READ ONLY` transaction.
- The migration engine ran with `dryRun: true` and `execute: false` inside a
  separate `BEGIN READ ONLY` transaction, then rolled that transaction back.
- Its preview returned `DRY_RUN`, validated all 29 tables / 259 columns and the
  full schema mapping, and reported the approved source digest.
- No `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, DDL, import, or other database
  write was performed. No Supabase schema or records were modified.
- The original SQLite database, Phase 6A-4 copy, and migration dataset were
  preserved. No production configuration was changed.

**Final status: PASS for Phase 6C preflight only. No import was performed.**
Stop and wait for separate explicit authorization before Phase 6D.
