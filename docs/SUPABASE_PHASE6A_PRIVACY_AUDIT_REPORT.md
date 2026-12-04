# Supabase Phase 6A — Read-Only Data Privacy Audit

## Executive result

**BLOCKED — Do not import the source records yet.** The source database and verified snapshot passed integrity and inventory checks, and the audit examined all 15,322 rows without outputting record values. However, the available evidence cannot establish whether the unmarked student and staff profiles are synthetic or real, and it found stored credential values whose formats could not be recognized. Resolve these issues and obtain separate explicit authorization before any import.

No Supabase connection or write, source import, or SQLite modification was performed during this audit. The existing Supabase test schema was left untouched.

## Scope and results

| Audit area | Result | Aggregate finding |
|---|---|---|
| Original SQLite identity | **PASS** | The original database SHA-256 matched the previously recorded baseline before snapshot creation. No digest is reproduced in this report. |
| Snapshot integrity and coverage | **PASS** | The verified read-only snapshot contained 29 tables, 259 columns, and 15,322 rows; SQLite integrity check was `ok`, with zero foreign-key violations. The snapshot digest was verified before scanning and is not reproduced here. |
| Source preservation | **PASS** | The original database was opened read-only. No source records were modified, filtered, or deleted. |
| Destination project reference | **PASS** | Configuration-only inspection confirmed project reference `cmtzbfysfpltjmzdpvmy`, matching the designated test project. No database connection was made to confirm it. |
| Destination and import boundary | **PASS** | No Supabase connection, write, schema change, or data import occurred in Phase 6A. |
| Student/staff synthetic classification | **BLOCKED** | No student profiles (0/180) or faculty profiles (0/20) matched the configured markers. This does not prove they are real or synthetic. |
| User synthetic classification | **BLOCKED** | 195/204 user records matched a broad marker in the `userId` field; none matched in the other checked identity fields. Nine did not match. These substring-based matches are not proof of test data. |
| Personal information exposure | **PASS — audit handling** | Populated personal-information fields were counted without printing values. See the PII findings below. This is not a finding that the records contain no personal information. |
| Password format and ownership | **FAIL — remediation/review required** | One user password value and all 20 nonempty temporary-password values did not match recognized password-hash formats. No credential values or hashes are included here. |
| Known credential/token pattern scan | **PASS — detector-limited** | Zero matches for the configured JWT, bearer, private-key, AWS, Supabase, provider API, GitHub, Slack, and Google credential patterns. This scan cannot establish that no unrecognized secret exists. |
| `studentCreationBatches` sensitive fields | **PASS** | The table had zero rows; its checked credential-related fields had zero nonempty values. |
| Settings secret-name scan | **PASS** | No settings key matched the configured secret-name patterns with a nonempty value. |
| PostgreSQL check-count discrepancy | **PASS — explained** | SQLite has 26 CHECK expressions. The reviewed PostgreSQL schema has 27 because it adds the approved rating-only `evaluation_period_questions.questionType` check. |
| Migration readiness | **BLOCKED** | Do not import pending classification of unmarked profiles and investigation/remediation of unrecognized credentials. |

## Account and personal-information findings

The scanned account tables contain 204 user accounts: 1 admin, 20 faculty, 3 registrar, and 180 student accounts. The database also contains 180 student profiles and 20 faculty profiles.

Personal information is populated in all 180 student profiles, including names, student identifiers, email, date of birth, contact details, addresses, and parent/guardian/emergency-contact fields. Faculty profiles have names, employee identifiers, and email populated in all 20 profiles; some optional profile fields are populated in 15. User identity fields, including usernames and email, are populated for all 204 accounts. These counts establish that the database contains sensitive personal information; the audit does not determine whether each value belongs to a real person.

The marker heuristic checked identifiers, usernames, email, and names. The 195 user matches came only from `userId`. Since the heuristic is substring-based, these hits must not be interpreted as evidence that those records are synthetic. Student and faculty profiles had no marker hits and no placeholder email domains were detected, but absence of these markers is not proof of real identity either. Treat all account records as potentially real unless independently and safely established otherwise.

## Credential ownership and format

- All 204 nonempty `users.password` values and all 180 nonempty `students.password` values belonged to rows with account primary keys. No duplicate stored credential values were detected within either table.
- All 180 student profiles link to users, all 20 faculty profiles link to users, and no unmatched links were found.
- The 180 student profile password values matched the corresponding linked user password values.
- Of the 204 user password values, 203 matched the recognized `scrypt` format. The single unrecognized value belonged to the admin-role account. All 180 student profile password values matched `scrypt`.
- There are 20 nonempty `users.temporaryPassword` values, none matching the recognized password-hash formats. The audit cannot determine from format alone whether these values are plaintext, temporary credentials, or another representation. Review the application’s issuance, storage, and expiration behavior; treat them as exposed credentials until resolved.
- No password or temporary-password values, partial values, or password-hash digests were emitted or included in this report.

## Secrets and token scan

The aggregate scan found zero matching cells for each configured pattern class: JWT-like values, bearer-token-like values, private-key PEM blocks, AWS access keys, Supabase keys, provider API keys, GitHub tokens, Slack tokens, and Google credentials. No settings with secret-like names and populated values were found. Pattern scans are not exhaustive; manual review, if required, must preserve the same no-value-disclosure boundary.

`studentCreationBatches` contains zero records. Its `payloadHash`, `credentialKeyFingerprint`, and `encryptedCredentials` fields had no nonempty values. No row data was excluded from the audit.

## SQLite versus PostgreSQL check counts

The source SQLite database contains 26 CHECK expressions. The approved PostgreSQL schema contains 27 because it includes one additional constraint on `evaluation_period_questions.questionType`, limiting it to `rating`. This check was intentionally added during schema design: the SQLite initializer already applies that restriction for newly created tables, while the live SQLite table predates that constraint. The schema review documented 49 existing question-type rows, all `rating`. The additional PostgreSQL check therefore explains the 26-versus-27 count; it is not evidence of a missing source check.

## Required actions before any future import

1. Establish whether the unmarked student and faculty profiles are real or synthetic through an authorized, privacy-preserving source review. Do not treat marker hits as proof either way.
2. Determine how the single unrecognized user password and the 20 unrecognized temporary-password values are used. If any are plaintext or active temporary credentials, expire or reset them through the application’s established security process before migration.
3. Re-run a fresh, verified read-only snapshot and preflight before a future migration. The snapshot audited here was temporary and has been removed; its digest should not be reused.
4. Obtain explicit authorization for any future data import. This report does not authorize one.

## Final disposition

**Read-only audit: PASS. Source integrity and original-database preservation: PASS. Supabase write/import: NONE. Credential review: FAIL pending remediation. Synthetic-versus-real classification and migration readiness: BLOCKED.**

No further migration action was taken; the process stops here pending the user's explicit direction.
