# Supabase Phase 6D Controlled Import Report

## Final status

**PASS — the approved migration completed and post-import reconciliation
passed.** All 15,312 source rows across 29 tables were imported into the
isolated Supabase test project. The migration engine committed its transaction,
then verified row counts, primary keys, and values. A separate read-only
post-import reconciliation confirmed the complete dataset and account rules.

No production connection, application integration, deployment configuration,
or Phase 7 work was performed.

## Source, destination, and import window

| Item | Result |
|---|---|
| Approved source | `piat-migration-ready.sqlite` |
| Source SHA-256 | `3e33945a16dd4a982506106a714ed204358f9ed5656fbdd425ed832c942e47ae` |
| Source inventory | 29 tables, 259 columns, 15,312 rows |
| Destination project reference | `cmtzbfysfpltjmzdpvmy` |
| Destination database | `postgres` in the isolated test project |
| TLS verification | PASS; encrypted, certificate-authorized connection |
| Import start | `2026-12-04T10:13:34.2461087+08:00` |
| Import completion | `2026-12-04T10:13:51.0409274+08:00` |
| Import command result | `PASS — IMPORTED` |
| Importer reconciliation | PASS |
| Migration errors | None |

Immediately before execution, the Phase 6C-3 PASS report was confirmed present;
the source hash was reverified; and guarded checks confirmed the expected
project reference, TLS verification, expected schema, and zero rows in all 29
destination tables. Execution used the approved migration CLI with explicit
`--execute`, exact source-hash approval, and project-reference confirmation.

The source dataset, original `database/piat.db`, and Phase 6A-4 copy retained
their approved hashes before and after verification:

| File | SHA-256 | Result |
|---|---|---|
| Migration-ready dataset | `3e33945a16dd4a982506106a714ed204358f9ed5656fbdd425ed832c942e47ae` | Unchanged |
| Original SQLite database | `fdbb6eb43cc43150f601e18a878f9ad6de08284e1e2109c5fb71a1fc941c677d` | Unchanged |
| Phase 6A-4 remediated copy | `90247ffcd8eb01048bdbe04bf91569c9a72fb7ddb1600392e9ac843cbb592839` | Unchanged |

## Per-table reconciliation

The destination counts below were queried after commit. The migration engine's
post-import reconciliation also found matching counts, primary keys, and values
for every table, with zero missing keys, extra keys, or value mismatches.

| Table | Expected rows | Inserted rows | Actual rows | Count / keys / values |
|---|---:|---:|---:|---|
| `academicRecords` | 3,337 | 3,337 | 3,337 | PASS / PASS / PASS |
| `academicYears` | 4 | 4 | 4 | PASS / PASS / PASS |
| `activityLogs` | 11 | 11 | 11 | PASS / PASS / PASS |
| `announcements` | 1 | 1 | 1 | PASS / PASS / PASS |
| `attendance` | 2,040 | 2,040 | 2,040 | PASS / PASS / PASS |
| `curriculum` | 223 | 223 | 223 | PASS / PASS / PASS |
| `enrollments` | 4,286 | 4,286 | 4,286 | PASS / PASS / PASS |
| `evaluation_answers` | 0 | 0 | 0 | PASS / PASS / PASS |
| `evaluation_criteria` | 9 | 9 | 9 | PASS / PASS / PASS |
| `evaluation_participation` | 0 | 0 | 0 | PASS / PASS / PASS |
| `evaluation_period_categories` | 6 | 6 | 6 | PASS / PASS / PASS |
| `evaluation_period_questions` | 49 | 49 | 49 | PASS / PASS / PASS |
| `evaluation_questionnaire_versions` | 3 | 3 | 3 | PASS / PASS / PASS |
| `evaluation_questions` | 31 | 31 | 31 | PASS / PASS / PASS |
| `evaluation_responses` | 0 | 0 | 0 | PASS / PASS / PASS |
| `faculty` | 15 | 15 | 15 | PASS / PASS / PASS |
| `faculty_evaluations` | 3 | 3 | 3 | PASS / PASS / PASS |
| `grades` | 3,411 | 3,411 | 3,411 | PASS / PASS / PASS |
| `notifications` | 24 | 24 | 24 | PASS / PASS / PASS |
| `programs` | 5 | 5 | 5 | PASS / PASS / PASS |
| `sections` | 193 | 193 | 193 | PASS / PASS / PASS |
| `semesters` | 12 | 12 | 12 | PASS / PASS / PASS |
| `settings` | 7 | 7 | 7 | PASS / PASS / PASS |
| `studentCreationBatches` | 0 | 0 | 0 | PASS / PASS / PASS |
| `studentRegistrationApplications` | 0 | 0 | 0 | PASS / PASS / PASS |
| `students` | 180 | 180 | 180 | PASS / PASS / PASS |
| `subjectOfferings` | 1,130 | 1,130 | 1,130 | PASS / PASS / PASS |
| `subjects` | 133 | 133 | 133 | PASS / PASS / PASS |
| `users` | 199 | 199 | 199 | PASS / PASS / PASS |
| **Total** | **15,312** | **15,312** | **15,312** | **PASS** |

## Schema and constraint validation

| Schema item | Expected | Actual / reconciled | Result |
|---|---:|---:|---|
| Tables | 29 | 29 | PASS |
| Columns | 259 | 259 | PASS |
| Primary keys | 29 | 29 | PASS |
| Foreign keys | 47 | 47 | PASS |
| Unique enforcers | 55 | 55 | PASS |
| Check constraints | 27 | 27 | PASS |
| Named indexes | 31 | 31 | PASS |
| Defaults | 23 | 23 | PASS |
| Source integrity | `ok` | `ok` | PASS |
| Source foreign-key violations | 0 | 0 | PASS |
| Source unique-violation groups | 0 | 0 | PASS |
| Missing / extra primary keys after import | 0 / 0 | 0 / 0 | PASS |
| Value mismatches after import | 0 | 0 | PASS |

The engine reports 26 source checks and 27 PostgreSQL checks because the
approved PostgreSQL schema adds one rating-only constraint to
`evaluation_period_questions.questionType`.

## Account, exclusion, and offering verification

Fresh aggregate queries against the destination and a source re-verification
confirmed:

| Check | Expected | Actual | Result |
|---|---:|---:|---|
| Active accounts | 196 | 196 | PASS |
| Active students | 180 | 180 | PASS |
| Active faculty | 15 | 15 | PASS |
| Active administrators | 1 | 1 | PASS |
| Registrar accounts | 3 | 3 | PASS |
| Inactive Registrar accounts | 3 | 3 | PASS |
| Active Registrar accounts | 0 | 0 | PASS |
| Unclassified faculty included | 0 | 0 | PASS |
| NULL-faculty subject offerings | 425 | 425 | PASS |
| NULL-faculty offerings with invalid required references | 0 | 0 | PASS |

All five unclassified faculty accounts remain excluded. The 186 offerings
affected by that exclusion remain present with NULL faculty assignments; the
destination retains all 425 total NULL-faculty offerings, and all have valid
subject, academic-year, semester, and section references. Full source-to-
destination value reconciliation passed for `subjectOfferings`.

The source re-verification also confirmed 196 distinct scrypt-formatted active
hashes, cleared temporary-password fields, and 180 synchronized student
profile hashes. Phase 6B's recorded Express verifier checks remain the
credential evidence; this report contains no plaintext credentials, password
hashes, personal information, or secrets.

## Transaction, rollback, and tests

- The importer executed the complete migration in its existing transaction
  and committed successfully after in-transaction reconciliation passed.
- **Rollback:** not triggered; no import error or constraint violation
  occurred. Existing migration tests verify rollback behavior for failed and
  interrupted imports.
- A post-commit read-only migration-engine reconciliation returned an
  identical-source result with all counts, keys, and values matching.
- Migration and destination-guard tests: **15 passed, 0 failed** after import.
- No automatic repair, retry, or destructive operation was performed.

## Warnings, deviations, and stop disposition

**Warnings or deviations: none.** No production database, frontend/backend
connection, Render/Vercel environment variable, deployment setting, or Phase 7
work was touched.

**Final status: PASS.** Phase 6D is complete. Stop here and wait for separate
authorization before application integration or production migration.
