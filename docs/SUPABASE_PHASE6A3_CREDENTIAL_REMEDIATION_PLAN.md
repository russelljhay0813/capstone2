# Supabase Phase 6A-3 — Test-Only Credential Remediation Plan

## Executive summary

**Plan prepared; no remediation executed.** The original SQLite database's SHA-256 matched the recorded baseline before and after the aggregate count verification. No SQLite or Supabase data was changed, no production configuration was changed, and no records were imported.

The proposed test-only batch covers **196 accounts**: 180 student test fixtures, 15 faculty test fixtures, and one administrator using the documented demo credential. The five remaining faculty accounts are unclassified and are explicitly excluded from the batch pending manual review. Four of those five overlap with the 19 faculty accounts that use the shared test credential.

No new passwords or password hashes were generated or included in this plan.

## Verified counts and overlap

The read-only investigation was rerun against the original SQLite database. The source baseline matched both before and after. Aggregate account counts were 204 users, 180 student profiles, 20 faculty profiles, and 3 registrar accounts; all 204 user accounts were active.

| Cohort                                        | Accounts | Classification/evidence                                                                                                                                                                                                                                | Proposed treatment                                                                              |
| --------------------------------------------- | -------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Students using the shared test credential     |      180 | All 180 linked user IDs match the test seeder's `MOCK` convention; all 180 user hashes verify against its configured test credential; all 180 student-profile password hashes equal their linked user hashes. The seeder creates 180 student fixtures. | Include as fixture-generated test accounts; assign a distinct test-only credential per account. |
| Faculty using the shared test credential      |       19 | All 19 user hashes verify against the seeder's configured test credential; all 19 have a matching non-hash temporary-password value.                                                                                                                   | Split by identity evidence below.                                                               |
| - Marked fixture faculty within the 19        |       15 | All 15 linked user IDs match the seeder's `MOCK` convention and all 15 match the fixture credential.                                                                                                                                                   | Include as fixture-generated test accounts; assign distinct test-only credentials.              |
| - Unclassified faculty within the 19          |        4 | No checked marker on the linked user identity fields, despite the shared test credential.                                                                                                                                                              | Preserve unchanged for manual review; exclude from automatic reset.                             |
| Administrator with documented demo credential |        1 | Separate active administrator account; its unrecognized password value matches its temporary-password value and the documented demo credential. No fixture marker.                                                                                     | Rotate only in an explicitly isolated test environment, preserving account identity and role.   |
| Unclassified faculty, total                   |        5 | Five of 20 faculty-linked user accounts have no configured marker. Four overlap with the shared-credential faculty cohort; one has a recognized scrypt hash that does not match the test fixture credential and no temporary-password value.           | Preserve all five unchanged for manual identity review.                                         |
| Registrar accounts                            |        3 | Active accounts, recognized scrypt formats, and no match to the one known test credential.                                                                                                                                                             | Out of scope; preserve unchanged.                                                               |

### Overlap reconciliation

- The 19 shared-credential faculty accounts comprise 15 marker-matched fixtures plus 4 unclassified faculty accounts.
- The 5 unclassified faculty accounts comprise those 4 shared-credential accounts plus 1 faculty account without the shared test credential.
- The 180 student accounts, the faculty accounts, and the administrator are distinct cohorts.
- The union of the named student, shared-faculty, administrator, and unclassified-faculty groups is 201 distinct accounts: `180 + 19 + 1 + 5 - 4`.
- The proposed fixture/admin test-only batch is 196 distinct accounts: `180 + 15 + 1`. The 5 unclassified faculty accounts are excluded, including the 4 that overlap with shared-credential use.

The account markers and seeder matches establish strong fixture provenance for the 180 students and 15 faculty fixture accounts. They do not prove that no real person or personal information is represented. Treat all account data as sensitive; do not use absence of markers to label the remaining faculty accounts synthetic.

## Proposed test-only remediation

This section is a future execution plan, not authorization to run it.

1. **Target only an isolated disposable test database.** Recheck its identity and inventory immediately before work. Never use the original SQLite file, production, or the existing Supabase project for this plan. A later request to operate on Supabase would require separate explicit authorization.
2. **Revalidate the exact allowlist from source aggregates.** Include only 180 linked student fixture accounts, 15 `MOCK`-marked faculty fixture accounts, and the one demo-credential administrator. Abort if counts, roles, markers, linkage, or credential-match aggregates differ from this report.
3. **Generate unique random credentials for the 196 included accounts.** Generate each value independently using a cryptographically secure random source (for example, `crypto.randomBytes(32)`). Do not reuse the shared test credential, use `Math.random()`, or include generated values in logs, reports, commits, fixtures, or persistent plaintext columns.
4. **Use the existing Express `hashPassword` mechanism.** It generates a fresh 16-byte salt, derives a 64-byte scrypt value, and stores the established `scrypt$<salt>$<derived-value>` representation. Reuse that function directly; do not create a second hash format or store plaintext. Since the helper is currently local to `backend/index.js`, any future runner must call it from an authorized application/test context or make a separately reviewed shared-helper change before execution.
5. **Keep student login credentials synchronized.** For each of the 180 students, store the same generated scrypt result in both the linked `users.password` and `students.password` fields in one transaction. This preserves current `/api/users/login` and `/api/students/login` behavior. For the 15 faculty fixtures and the administrator, update only `users.password`.
6. **Clear temporary-password fields for included accounts.** Set `users.temporaryPassword` to `NULL`; never put a raw credential or a password hash in that field. Keep raw one-time test credentials only in ephemeral test-process memory if tests require them. Discard them after verification.
7. **Verify without exposing secrets.** In the disposable database, confirm aggregate counts, account-to-profile links, password-format counts, student dual-column equality, and successful/failed login behavior using the generated values inside the test process. Report only totals and pass/fail results. Roll back or discard the disposable database after tests.
8. **Handle the administrator separately.** Rotate its credential only in the isolated test environment; preserve its account, role, and status. Do not treat this credential finding as proof that the administrator identity is synthetic.

## Accounts explicitly preserved for manual review

Do not change the five unclassified faculty accounts or their passwords, temporary-password fields, profile data, status, or role in the planned batch. Four currently use the shared test credential, but that credential match alone does not establish that the account is synthetic. Keep all five out of any enabled authentication/import path until an authorized reviewer establishes identity provenance and approves any later action.

The three registrar accounts are also outside scope. A scrypt format and no match to the known test credential do not establish password strength, uniqueness, or identity provenance.

## Existing implementation constraints

- Staff/admin login checks `users.password`; student login checks `students.password`. Password verification is performed in Express, so PostgreSQL `TEXT` columns can preserve the existing scrypt representation.
- The current admin password-reset route updates only `users.password` for student accounts, leaving `students.password` unchanged. It also writes the hash into `temporaryPassword` and returns that field. Do not use this route for the proposed batch.
- Other admin-only user status/profile routes return `temporaryPassword`, and user creation returns the initial password. These responses should be corrected and reviewed before any real reset workflow is introduced.
- Temporary-password generation currently uses `Math.random()`. Do not use it for credential remediation.
- PostgreSQL-backed Express authentication passed in the isolated PGlite integration test for an scrypt login. This did not test a credential reset workflow or authorize any hosted-database operation.

## Validation and authorization gate

Before any later execution, require separate explicit approval and a fresh review of:

- The destination being an isolated test-only database, not production or the original SQLite database.
- The exact allowlist and counts, including the 4-account overlap between shared-credential faculty and unclassified faculty.
- The approved credential-delivery/test-harness handling and log-scrubbing behavior.
- The corrected student dual-password update and the removal of plaintext/hash values from API responses.
- A disposable-database rollback/discard procedure and aggregate-only post-run verification.

## Final disposition

**Counts and overlaps: VERIFIED. Proposed test-only batch: 196 accounts (180 students, 15 faculty fixtures, 1 administrator). Unclassified faculty preserved: 5, including 4 shared-credential overlaps. Registrar accounts: unchanged/out of scope. Credential generation, hashing, resets, SQLite changes, Supabase changes, production changes, and imports: NONE.**

Stop here. This plan does not authorize credential generation, account resets, imports, or database writes. Wait for explicit approval before taking any follow-up action.
