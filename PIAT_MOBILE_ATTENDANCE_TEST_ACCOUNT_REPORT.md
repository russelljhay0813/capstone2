# PIAT Mobile Attendance Test Account Report

## Environment and scope

- **Result: PASS** — Account created only in the isolated local SQLite copy at `C:\Users\Lenovo\.copilot\session-state\88804cc4-6ad2-4b10-903d-f4963ad98eed\files\piat-mobile-attendance-local-test.db`.
- The backend was started with `PIAT_DB_PATH` explicitly set to that copy and `DATABASE_URL` empty. The hosted Render API was not contacted. No production or Supabase database was used.
- **PASS** — The temporary local backend was stopped after verification; no listener remained on its test port.
- The source workspace database at `C:\capstone2-main\database\piat.db` was opened read-only for verification. The new account is absent there; its aggregate counts matched the isolated copy's pre-test counts.
- The user approved a **login-only** account after inspection found that all 336 mock offerings with enrolled mock students were already assigned. No existing assignment was overwritten or duplicated.

## Test account

| Field | Value |
|---|---|
| Name | Mobile Attendance Test Faculty |
| Role / status | faculty / active |
| Account ID | `bb00fed1-73e9-4af7-8952-170223a65fd6` |
| Staff ID | `2026-6525` |
| Email | `mobileattendancetest.faculty@piat.edu.ph` |

The temporary password was generated using a cryptographically secure random generator and is **not included in this report or command output**. It is stored in [the restricted credentials file](</C:/Users/Lenovo/.copilot/session-state/88804cc4-6ad2-4b10-903d-f4963ad98eed/files/piat-mobile-attendance-test-credentials.txt>). The file has a non-inherited Windows ACL granting Full Control only to the current Windows user. These credentials are for the isolated local API only; do not use them against the hosted Render service.

## Offerings and student associations

- **PASS** — The new faculty user and linked faculty profile were created.
- **BLOCKED** — No offerings were assigned to the test account. The selected login-only scope does not permit changing existing faculty assignments.
- **BLOCKED** — No students are associated with this test faculty account and no class roster can be retrieved through an assigned class. No student accounts or enrollment records were created or changed.
- There are zero assigned offerings and therefore no per-subject roster counts for this account. No student names or other personal information were collected for this report.

## Verification results

| Check | Result | Evidence |
|---|---|---|
| Local backend health | **PASS** | `/health` returned `status: ok` on the isolated local service. |
| Faculty login API | **PASS** | `POST /api/users/login` accepted the new credentials and returned the matching active `faculty` identity. The token and password were not logged. |
| Assigned offerings | **PASS** | `GET /api/faculty/offerings` returned an empty list, consistent with login-only scope. |
| Unassigned-offering roster protection | **PASS** | Requesting the roster for an existing offering assigned to another faculty member returned HTTP 403. No roster information was exposed. |
| Attendance submission | **BLOCKED** | There is no assigned offering to use for a valid attendance submission. No attendance write was attempted. |
| Attendance status persistence/idempotency | **NOT TESTED** | No authorized class was available for a legitimate attendance operation. |
| Physical mobile-app login and class workflow | **NOT TESTED** | Verification used the local API, not a physical device. The mobile app's configured endpoint remains the hosted service and was not changed. |
| Offline queue and synchronization | **NOT TESTED** | No device/offline session or attendance synchronization was performed. |
| Faculty RBAC | **PASS** | The account could not retrieve a roster for an offering it did not own (HTTP 403). |

## Database integrity and changes

Aggregate counts in the isolated copy, before → after account creation:

| Aggregate | Before | After |
|---|---:|---:|
| Faculty users | 21 | 22 |
| Faculty profiles | 21 | 22 |
| Subject offerings | 1,130 | 1,130 |
| Assigned offerings | 891 | 891 |
| Enrolled subject records | 949 | 949 |
| Attendance rows | 2,040 | 2,040 |

- **PASS** — Exactly one faculty user and one linked faculty profile were added to the isolated copy.
- **PASS** — Offering, faculty-assignment, enrollment, and attendance counts did not change.
- **PASS** — The source workspace database still has 21 faculty users/profiles, 1,130 offerings, 891 assigned offerings, 949 enrolled subject records, and 2,040 attendance rows; the test account is absent.
- No source code, mobile configuration, production settings, or deployment targets were changed. No migrations, resets, seeds, deletes, or bulk updates were run.
- Files created: this report; the ACL-restricted temporary credentials file outside the repository. The isolated test database copy contains the test account and linked faculty profile.

## Remaining limitations

This verifies account creation, API login, an empty assigned-offerings response, and rejection of an unassigned roster request. It does **not** verify an assigned roster, attendance marking/saving, duplicate-submission behavior, a physical mobile-device flow, or offline synchronization. Those checks require a separately approved test offering/account assignment and mobile client configuration targeting the local test service.
