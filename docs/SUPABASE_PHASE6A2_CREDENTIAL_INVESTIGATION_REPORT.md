# Supabase Phase 6A-2 — Read-Only Credential and Account Investigation

## Executive result

**BLOCKED — Do not enable authentication for an import of these records until controlled resets are completed.** The original SQLite database matched its recorded baseline before and after the read-only investigation. No SQLite or Supabase data was changed, and no records were imported.

The investigation found:

- 19 active faculty accounts and all 180 active student accounts have password hashes that verify against the same source-controlled test-data credential. This is strong evidence that the test-data seeder set these accounts' passwords; it does not prove that the account holders or any personal information are synthetic.
- The same test credential is stored as a non-hash temporary-password value for those 19 faculty accounts.
- One active administrator has an unrecognized password value that matches both its temporary-password value and the repository's documented demo credential. The current authentication code accepts non-scrypt values by direct string comparison.
- Five faculty accounts have no configured marker in the checked user identity fields. Four of those five nevertheless have the shared test-data password; the fifth has a recognized scrypt hash and no populated temporary-password value. Their identities cannot be classified from this evidence.

The report contains aggregate counts and repository-code references only. It does not disclose password values, password hashes, personal information, or secrets.

## Source integrity and safety boundary

| Check | Result | Evidence |
|---|---|---|
| Original SQLite baseline | **PASS** | SHA-256 matched the recorded baseline both before and after the read-only scan. The digest is intentionally not reproduced. |
| Read-only handling | **PASS** | The source was opened with SQLite read-only mode and `query_only` enabled. |
| Source preservation | **PASS** | No SQLite data or production configuration was changed. |
| Supabase boundary | **PASS** | No Supabase connection, schema change, write, or import was made. |
| Credential-value handling | **PASS** | Analysis ran in memory and emitted only aggregate statistics. No password, hash, identity value, or partial value was emitted. |

The aggregate scope covered 204 user accounts, 180 student profiles, and 20 faculty profiles. All 204 user accounts were marked active in SQLite.

## Temporary-password investigation

The database contains 20 nonempty `users.temporaryPassword` values:

| Finding | Count |
|---|---:|
| Active faculty accounts with a populated value | 19 |
| Active administrator accounts with a populated value | 1 |
| Values matching a recognized password-hash format | 0 |
| Distinct values | 2 |
| Duplicate values beyond one copy of each distinct value | 18 |
| Printable ASCII values with no whitespace | 20 |
| Values equal to the repository test-data credential | 19 |
| Values equal to the owning account's `users.password` value | 1 |

The test-data seeder defines one fixed test credential and writes it to `temporaryPassword` while storing its scrypt hash in `users.password` for faculty accounts it assigns. The 19 faculty values match that configured value exactly; this supports classifying those database fields as plaintext copies of the shared test credential, not hashes. The seeder also creates student accounts with the same credential, but does not populate their `temporaryPassword` field.

The remaining value belongs to the administrator account. It is the same as that account's unrecognized `users.password` value and matches the documented demo credential in the database initializer. These code/data matches are strong evidence of a stored default/demo credential, not evidence that the account holder is synthetic.

`temporaryPassword` is not used by either login verifier: staff login checks `users.password`, and student login checks `students.password`. Thus these 20 values are not an alternate authentication path in the current routes. They are still sensitive plaintext copies and are exposed by some admin-only API responses, described below.

## Unrecognized user password

Exactly one `users.password` value did not match the recognized scrypt, bcrypt, Argon2, PBKDF2, or fixed-length SHA-256/SHA-512 formats. It belongs to the active administrator account, falls in the 1-8 character length bucket, equals that account's temporary-password field, and matches the demo credential documented in `backend/db.js`.

The existing verifier in `backend/index.js` has a legacy fallback: if the stored value does not begin with `scrypt$`, it compares the submitted password directly with the stored string using `timingSafeEqual` after checking equal byte lengths. The verifier does not validate bcrypt, Argon2, PBKDF2, or SHA hashes. Therefore, this administrator's current value is accepted as a direct password by the present Express code; it is not merely an unknown but safely rejected hash.

**Classification: known default/demo credential stored as a direct-comparison value; controlled reset required.** The actual value is not disclosed here.

## Unmarked student and staff accounts

The earlier marker scan returned no hits on student or faculty profile fields themselves. Linking the profiles to their user accounts and comparing against the repository's test-data generator gives additional evidence:

### Students

- All 180 student profile rows were unmarked by the profile-field heuristic.
- All 180 link to a user account whose `userId` matches the test seeder's `MOCK` marker convention.
- All 180 linked user password hashes verify against the seeder's fixed test credential.
- All 180 student profile password values equal their linked `users.password` values.
- The seeder inserts exactly 180 student fixtures, generates `MOCK`-marked user identifiers for them, and assigns the same test credential.

**Classification:** strong evidence that these 180 account records were generated by the repository's test-data seeder. This is a classification of the database records' likely provenance, not proof that no real person or personal information is represented. Continue treating all profile data as sensitive and potentially real.

### Faculty

- All 20 faculty profile rows were unmarked by the profile-field heuristic and link to user accounts.
- 15/20 linked users match the seeder's `MOCK` identifier convention and all 15 have the shared test-data password.
- The remaining 5/20 linked user accounts do not match the checked marker fields. Four of those five nevertheless have the shared test-data password; the fifth has a scrypt-formatted password that does not match the seeder credential and no nonempty temporary-password value.
- The seeder creates marked faculty fixtures and separately updates active faculty assigned to subject offerings with its shared credential. Therefore, a test-credential match alone does not establish that an existing faculty identity is synthetic.

**Classification:** 15 faculty records have strong fixture-generation evidence. The other five remain identity-unclassified and must be treated as potentially real. Four of the five have test-seeder credential evidence but not synthetic-identity proof; the fifth has no direct credential indicator of compromise from this scan.

### Other user roles

Three active registrar accounts had no configured marker hits, had recognized scrypt password formats, and did not match the test-data credential. This only establishes format and lack of a match to that one known test credential; it does not establish password strength, uniqueness, or identity provenance.

## Controlled password-reset candidates

| Candidate group | Count | Reason |
|---|---:|---|
| Student accounts | 180 | Active accounts use a shared, source-controlled test-data credential. |
| Faculty accounts | 19 | Active accounts use the same shared test credential; four are among the five faculty accounts without marker hits. |
| Administrator account | 1 | Active account uses the documented demo credential as a direct-comparison value. |
| **Priority reset candidates** | **200** | The groups above are disjoint. |
| Remaining faculty accounts | 1 | Active scrypt hash does not match the known test credential; no temporary-password value. No direct reset trigger established by this investigation. |
| Registrar accounts | 3 | Active scrypt hashes do not match the known test credential. This scan cannot assess their strength or uniqueness. |

Reset the 200 priority accounts through a controlled process before any imported accounts are enabled for use. Do not use the current password-reset endpoint for a batch operation until its response and storage behavior are corrected and reviewed: it writes the new scrypt hash into both `password` and `temporaryPassword`, then returns the selected `temporaryPassword` field. For student accounts it updates only `users.password`, not the linked `students.password`, which can leave the staff-style login and student-specific login with different credentials.

The generated account-creation temporary password also uses `Math.random()` rather than a cryptographically secure random generator. A future reset flow should use a cryptographically secure one-time credential, deliver it out of band, require a change at first use, clear temporary credential state, synchronize both student password columns where applicable, and never return a password or hash in a routine profile/status response. These are findings and recommendations only; no code was changed.

## Express authentication and PostgreSQL compatibility

### Current behavior

- Staff/admin/registrar login queries `users.password` and verifies it in Node.js. Student login queries `students.password` and also verifies it in Node.js.
- `scrypt$<salt>$<derived-value>` is recognized and checked with Node's scrypt function. Both password columns are PostgreSQL `TEXT`, so the schema can preserve the serialized scrypt representation unchanged.
- Non-scrypt values use direct string comparison rather than a legacy hash verifier. The observed admin value is therefore accepted by the current fallback. The faculty and student fixture accounts use recognized scrypt hashes but a shared known test credential.
- Student-specific login upgrades a successfully verified non-scrypt student profile value to scrypt. Staff login does not perform an equivalent upgrade. Neither path makes the current default/shared credentials safe.
- Authentication responses use the sanitizer to omit `password` and `temporaryPassword`, and the ordinary `/api/users` list also sanitizes rows. However, the admin-only create route returns its initial temporary password; status/profile update routes select and return `temporaryPassword`; and the password-reset route returns the new hash through that field. These response paths need remediation before using them for controlled resets.

### PostgreSQL evidence and limits

The PostgreSQL schema declares `users.password`, `users.temporaryPassword`, and `students.password` as `TEXT`. The existing adapter rewrites SQLite-style parameter placeholders and quotes mixed-case schema identifiers. Password verification itself is database-independent JavaScript applied to the string returned by the adapter.

The isolated PostgreSQL integration suite passed **7/7 tests**, including a PostgreSQL-backed Express login with an scrypt-formatted administrator password and role authorization. This supports compatibility for the normal scrypt login path. It does **not** test the legacy direct-comparison fallback, the observed demo credential, student-specific login against PostgreSQL, password upgrade behavior, or the reset endpoint's security behavior. No test connected to Supabase.

## Evidence references

- `backend/seed-test-data.mjs`: the shared test credential, faculty credential update, marked faculty identifiers, and the 180 student fixture creation (`ensureFacultyCredentials`, `ensureFacultyRecords`, and student insertion).
- `backend/db.js`: demo administrator initialization and the default credential behavior.
- `backend/index.js`: `verifyPassword`, `sanitizeUserRecord`, temporary-password generation, staff login, student login, user creation, and admin user password/status/profile routes.
- `backend/migration/credential-investigation.mjs`: the hash-guarded, read-only aggregate utility used for this investigation; it emits no account or credential values.
- `database/postgres/schema.sql`: password and temporary-password columns are text.
- `backend/tests/postgres-integration.test.mjs`: isolated PostgreSQL-backed Express authentication test.

## Final disposition

**Original source baseline: PASS. Read-only/no-write boundary: PASS. Test-fixture credential exposure: CONFIRMED. Controlled reset candidates: 200 active accounts. Identity classification: strong fixture evidence for 180 students and 15 faculty, but the remaining five faculty accounts are unclassified and must be treated as potentially real. PostgreSQL scrypt login: PASS in the isolated integration test; legacy fallback and reset security: NOT TESTED / NOT SAFE TO RELY ON.**

The investigation stops here. No reset, import, Supabase operation, application-code change, or production-configuration change was performed. A separate read-only audit utility was added to produce the aggregate results. Wait for explicit approval before taking any follow-up action.
