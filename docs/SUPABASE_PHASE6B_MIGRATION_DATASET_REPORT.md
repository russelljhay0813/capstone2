# Supabase Phase 6B — Migration Dataset Preparation Report

## Result

**PASS — A new, isolated migration-ready SQLite copy was created and validated.**
The original SQLite database and the Phase 6A-4 source copy remain unchanged.
No Supabase connection, import, production change, or deployment occurred.

Migration-ready copy (contains sensitive student and staff data; handle securely):
`C:\Users\Lenovo\AppData\Local\Temp\piat-phase6b-d2a0947f5fc14059b245a7ffdfcc24a6\piat-migration-ready.sqlite`

## Database identity and file hashes

These are physical SQLite database-file SHA-256 digests, not password hashes.

| Database | SHA-256 before | SHA-256 after |
|---|---|---|
| Original `database/piat.db` | `fdbb6eb43cc43150f601e18a878f9ad6de08284e1e2109c5fb71a1fc941c677d` | `fdbb6eb43cc43150f601e18a878f9ad6de08284e1e2109c5fb71a1fc941c677d` |
| Phase 6A-4 remediated source | `90247ffcd8eb01048bdbe04bf91569c9a72fb7ddb1600392e9ac843cbb592839` | `90247ffcd8eb01048bdbe04bf91569c9a72fb7ddb1600392e9ac843cbb592839` |
| New Phase 6B migration copy | `0358332db6e5cd66bc65879f2c4dec6d77d62a00cb6e3319d02c83a8365d1f52` (fresh backup) | `3e33945a16dd4a982506106a714ed204358f9ed5656fbdd425ed832c942e47ae` |

Both source hashes matched their recorded values before and after preparation.
The new output is a distinct file created from the retained Phase 6A-4 copy.

## Account inclusion and registrar investigation

| Account group | Source | Output | Authentication disposition |
|---|---:|---:|---|
| Student fixtures | 180 | 180 | Included; fresh unique test-only credentials verified |
| Marked faculty fixtures | 15 | 15 | Included; fresh unique test-only credentials verified |
| Administrator | 1 | 1 | Included; fresh unique test-only credential verified |
| Unclassified faculty | 5 | 0 | Excluded from the dataset; preserved in the Phase 6A-4 source |
| Registrar accounts | 3 | 3 | Preserved; inactive in the new copy; credentials unchanged |
| **Users** | **204** | **199** | **196 active verified accounts; 3 inactive registrars** |

The registrar check found **zero** test-marker matches, **zero** matches to the
built-in registrar fixture metadata, and **zero** matches to its shared
creation timestamp. The database has no account-creation audit/history table;
the account's `createdAt` value is not enough to establish fixture provenance.
The three accounts therefore could not be confirmed synthetic. In accordance
with the authorization, none was reset. Their identity, password, and other
account fields are preserved, but their `users.status` is set to `inactive` in
this copy so the existing Express login path rejects them. The original and
Phase 6A-4 copies retain their original status and credentials.

The five unclassified faculty users and their five faculty profiles were
removed from the migration copy. Four overlap with the previously identified
shared-credential faculty cohort. All 186 subject-offering rows assigned to
those profiles remain present, with only `facultyId` set to `NULL` to preserve
referential integrity. The three faculty-evaluation records are retained.

## Per-table row counts

| Table | Source | Migration copy |
|---|---:|---:|
| `academicRecords` | 3,337 | 3,337 |
| `academicYears` | 4 | 4 |
| `activityLogs` | 11 | 11 |
| `announcements` | 1 | 1 |
| `attendance` | 2,040 | 2,040 |
| `curriculum` | 223 | 223 |
| `enrollments` | 4,286 | 4,286 |
| `evaluation_answers` | 0 | 0 |
| `evaluation_criteria` | 9 | 9 |
| `evaluation_participation` | 0 | 0 |
| `evaluation_period_categories` | 6 | 6 |
| `evaluation_period_questions` | 49 | 49 |
| `evaluation_questionnaire_versions` | 3 | 3 |
| `evaluation_questions` | 31 | 31 |
| `evaluation_responses` | 0 | 0 |
| `faculty` | 20 | 15 |
| `faculty_evaluations` | 3 | 3 |
| `grades` | 3,411 | 3,411 |
| `notifications` | 24 | 24 |
| `programs` | 5 | 5 |
| `sections` | 193 | 193 |
| `semesters` | 12 | 12 |
| `settings` | 7 | 7 |
| `studentCreationBatches` | 0 | 0 |
| `studentRegistrationApplications` | 0 | 0 |
| `students` | 180 | 180 |
| `subjectOfferings` | 1,130 | 1,130 |
| `subjects` | 133 | 133 |
| `users` | 204 | 199 |
| **Total rows** | **15,322** | **15,312** |

All rows outside the explicitly authorized account and offering-link changes
were compared against the source snapshot and matched. No academic table rows
were deleted.

## Authentication and credential handling

- **196/196** fresh unique credentials were accepted by the existing Express
  `verifyPassword` implementation; **196/196** independently generated wrong
  credentials were rejected.
- Student account and student-profile hashes remained synchronized and passed
  verification for **180/180** students.
- Credential hashes use the existing Express `hashPassword` implementation.
  The 196 plaintext test credentials existed only in process memory, were
  discarded, and were not printed or persisted in plaintext.
- All three unconfirmed registrar accounts are inactive; a focused existing
  security-regression test passed and confirms inactive accounts cannot log in.
- The five unclassified faculty accounts are absent from the output.

The generated credentials are not available for delivery. If users later need
to log in to this test dataset, perform a separately authorized credential
generation and delivery step.

## Integrity and schema validation

| Check | Result |
|---|---|
| Tables / columns | **PASS — 29 tables, 259 columns** |
| SQLite integrity check | **PASS — `ok`** |
| Foreign-key violations | **PASS — 0** |
| Required-field NULL violations | **PASS — 0** |
| Unique indexes | **PASS — 55 checked; SQLite integrity check passed** |
| Table/index/trigger definitions | **PASS — unchanged from source** |
| Excluded faculty dependencies | **PASS — 5 profiles cascaded; 186 offering links nulled; all offering rows retained** |
| Source and original database hashes | **PASS — unchanged** |
| Inactive-account login behavior | **PASS — focused security-regression test passed** |
| Password hashing/verifier helper | **PASS — focused Express password-auth test passed** |

## Final disposition

**Phase 6B dataset preparation: PASS.** The new copy contains the 196 named
verified accounts, retains all three registrar records with authentication
disabled, excludes the five unclassified faculty accounts, and preserves
unrelated academic and faculty-evaluation rows. No data has been imported into
Supabase. Stop here and wait for further authorization.
