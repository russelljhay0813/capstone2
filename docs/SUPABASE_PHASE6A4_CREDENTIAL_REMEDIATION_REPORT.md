# Supabase Phase 6A-4 — Test-Only Credential Remediation Report

## Executive result

**PASS — 196 authorized credentials were remediated and verified in a newly created isolated SQLite copy.** The original `database/piat.db` was not modified. No Supabase connection or write, production/deployment change, or data import occurred.

The 180 student fixtures, 15 marked faculty fixtures, and one documented demo administrator received distinct random test credentials. Their stored values use the existing Express scrypt hash/verification implementation. All five unclassified faculty accounts were preserved unchanged, including the four that overlap with the shared-credential faculty group.

Generated plaintext credentials existed only in the remediation process memory. They were not logged, reported, or persisted. Only the resulting scrypt hashes are in the isolated copy. The plaintext credentials are not recoverable from this report.

## Database identity and file hashes

The following are **physical SQLite database-file SHA-256 digests**, not password hashes:

| Database file               | Before remediation                                                 | After remediation                                                  |
| --------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Original `database/piat.db` | `fdbb6eb43cc43150f601e18a878f9ad6de08284e1e2109c5fb71a1fc941c677d` | `fdbb6eb43cc43150f601e18a878f9ad6de08284e1e2109c5fb71a1fc941c677d` |
| Isolated migration copy     | `cde13955263491899e55bacabdcc366268bfa071b9ad3eb000f077afd4bd4a0a` | `90247ffcd8eb01048bdbe04bf91569c9a72fb7ddb1600392e9ac843cbb592839` |

The original digest matched the recorded baseline before and after the operation. The isolated copy was created by the verified SQLite online-backup utility and passed the original inventory check before remediation. The different physical file digests for source and copy are expected for an SQLite online backup.

**Retained isolated copy:** `C:\Users\Lenovo\AppData\Local\Temp\piat-phase6a4-3325c63590404b1d990ace00ddbc12c2\piat-remediated.sqlite`

The copy contains personal information and should be handled as sensitive data. It is outside the repository and was not connected to Supabase.

## Authorized scope and overlap

| Group                           | Updated | Preserved | Verification                                                                                                                  |
| ------------------------------- | ------: | --------: | ----------------------------------------------------------------------------------------------------------------------------- |
| Student fixture accounts        |     180 |         0 | All 180 linked user and student-profile credential pairs updated together.                                                    |
| Marked faculty fixture accounts |      15 |         0 | User credentials updated.                                                                                                     |
| Documented demo administrator   |       1 |         0 | User credential updated; role and account identity retained.                                                                  |
| Unclassified faculty accounts   |       0 |         5 | All five full user records remained unchanged. Four overlap with the 19 faculty accounts that had the shared test credential. |
| Registrar accounts              |       0 |         3 | Out of scope and unchanged.                                                                                                   |
| **Total updated accounts**      | **196** |           | **180 students + 15 marked faculty + 1 administrator.**                                                                       |

The 19 faculty accounts previously using the shared test credential consisted of 15 marked fixture accounts and 4 unclassified faculty accounts. Only the 15 marked fixture accounts were updated. The fifth unclassified faculty account had no match to the shared test credential and was also left unchanged.

All five unclassified faculty accounts retain their existing credentials and temporary-password state. Four still have the prior shared temporary-password value in the copy because preserving their existing records and credentials was required. Do not enable or import these five accounts pending manual identity review.

## Remediation and verification results

| Check                                                  | Result                                                                                                                                                                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unique random credentials generated                    | **PASS — 196 distinct values**, generated independently with a cryptographically secure random source.                                                                                                              |
| Existing Express hash implementation                   | **PASS** — the existing `hashPassword` and `verifyPassword` functions were extracted without changing their behavior into a shared helper used by Express and the isolated remediation runner.                      |
| Stored scrypt hashes                                   | **PASS — 196 distinct hashes**; no password hashes are reproduced.                                                                                                                                                  |
| Correct credential accepted by the existing verifier   | **PASS — 196/196**                                                                                                                                                                                                  |
| Incorrect credential rejected by the existing verifier | **PASS — 196/196**                                                                                                                                                                                                  |
| Student profile credential verification                | **PASS — 180/180** profile values match their linked user hash and verify with the same credential.                                                                                                                 |
| Temporary-password state for updated accounts          | **PASS — all 196 are NULL**; 16 previously populated target fields were cleared.                                                                                                                                    |
| Unclassified faculty preserved                         | **PASS — 5/5 full account rows unchanged.**                                                                                                                                                                         |
| Other accounts and data                                | **PASS** — all noncredential fields on target rows and all other rows matched the before snapshot. Of 15,322 total rows, 376 account/profile rows had credential fields in scope; 14,946 other rows were unchanged. |
| Row/table/column inventory                             | **PASS** — 29 tables, 259 columns, 15,322 rows before and after; no records inserted or deleted.                                                                                                                    |
| SQLite integrity / foreign keys                        | **PASS** — integrity check `ok`; zero foreign-key violations.                                                                                                                                                       |
| Original database                                      | **PASS** — unchanged SHA-256 before and after.                                                                                                                                                                      |
| Supabase / production / import boundary                | **PASS** — no connection, write, configuration change, deployment, or import.                                                                                                                                       |

The 196 generated plaintext credentials were discarded when the remediation process exited. They are not available in logs, reports, source files, or a plaintext database column. The isolated copy contains the hashes only; a future test requiring account login would need a separately authorized credential-generation step.

## Authentication implementation and tests

The hashing and verification functions were moved from their local definitions in `backend/index.js` to `backend/password-auth.js`; Express imports and uses those same functions. The implementation and legacy comparison behavior were preserved. The isolated runner called the same verifier for each of the 196 new user credentials and all 180 corresponding student-profile values.

The current password-reset route was not used. Its existing behavior can leave linked student password fields inconsistent and can return a hash through `temporaryPassword`. The remediation runner instead changed only the authorized credential fields in one SQLite transaction and cleared `temporaryPassword` for the updated accounts.

Focused validation passed:

- Password-auth helper test: **PASS**
- PostgreSQL integration and SQL adapter tests: **PASS — 7/7**
- JavaScript syntax and focused ESLint checks: **PASS**
- Final persisted-copy aggregate audit: **PASS**

The PostgreSQL tests used an isolated in-memory PGlite database only; they did not contact Supabase.

## Execution notes

Four earlier disposable copies were removed after runner-only result-assembly errors. The successful remediation was then performed from a new verified online backup. Only the final remediated copy listed above was retained. The original source remained unchanged throughout.

## Final disposition

**Authorized test-only remediation: PASS.** The 196 authorized accounts were updated and verified; the five unclassified faculty accounts and all out-of-scope records were preserved. No Supabase import or other follow-up action was performed. Stop here and wait for further authorization.
