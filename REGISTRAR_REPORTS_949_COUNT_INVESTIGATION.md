# Registrar Reports: Investigation of the 949 Count

## Summary

The Enrollment Report's **Total Enrolled** value is the number of matching
enrollment rows, not the number of individual students. The backend loads one
row per student-subject-offering enrollment and assigns `enrollments.length` to
`totalEnrolled`. In the workspace database, those 949 rows represent **170
distinct students**.

The endpoint also does not constrain results to the configured academic year
and semester or to a program. In this database, the configured context is
**2025-2026 / 1st Semester**, while all 949 rows counted by the report belong to
**2026-2027 / First Semester**. The current-term distinct enrollment count for
the configured context is therefore zero. No student-level or other personal
information was read or included in this report.

## Frontend and API path

- [Registrar Reports component](./frontend/src/routes/dashboard/registrar.reports.tsx)
  defaults to the Enrollment Report and calls `fetchReportEnrollment()` without
  filter arguments. It displays `enrollmentData.totalEnrolled` as **Total
  Enrolled** and exports the same value.
- [Report API client](./frontend/src/lib/api.ts) calls
  `GET /api/reports/enrollment` without query parameters.
- [Backend endpoint](./backend/index.js#L4716) accepts no filters (`_req`) and
  builds the report from the enrollment table.

## Affected query and counting behavior

The endpoint's effective query is:

```sql
SELECT e.studentId, p.name AS program, sec.yearLevel, sem.name AS semester
FROM enrollments e
JOIN subjectOfferings o ON o.id = e.subjectOfferingId
LEFT JOIN sections sec ON sec.id = o.sectionId
LEFT JOIN programs p ON p.id = sec.programId
LEFT JOIN semesters sem ON sem.id = o.semesterId
WHERE e.status = 'enrolled'
```

It then sets `totalEnrolled` to `enrollments.length` and increments each
program/year/semester bucket once per returned row. Since a student can have an
enrollment for each subject offering, the same student contributes multiple
times. These breakdowns are consequently enrollment-record counts as well.
`By Semester` groups on semester name only, not academic year.

The query has no predicate for `o.academicYearId`, `o.semesterId`, or
`sec.programId`; these fields are used only for grouping/display. It also does
not join `students` or `users` to validate profile status.

## Read-only aggregate verification

Aggregates below were queried from the workspace's `database/piat.db` using a
read-only SQLite connection. They contain no individual student identifiers.

| Measure | Records | Distinct students |
| --- | ---: | ---: |
| Rows returned by the report query (`status = 'enrolled'`) | 949 | 170 |
| Enrolled rows in configured context, 2025-2026 / 1st Semester | 0 | 0 |
| Completed enrollment rows across all periods | 3,345 | 129 |
| Eligible active student profiles in the dashboard's total-student definition | — | 170 |

All 949 `enrolled` rows in this database are in **2026-2027 / First Semester**.
The settings row selects **2025-2026 / 1st Semester**. All 170 students
represented by the 949 rows also meet the dashboard's eligible-profile
condition (`students.status` is `approved` or `active`, and the linked user is
an active student).

The enrollment status values present in this database are `enrolled` and
`completed`: 949 and 3,345 records respectively. There are no `dropped` or
`cancelled` status rows in this data. The schema allows `dropped`, but not
`cancelled` ([enrollment schema](./backend/db.js#L856)). The report's
`e.status = 'enrolled'` predicate excludes completed and dropped rows; it does
not include other statuses merely because they are historical. However, it
includes any `enrolled` row from any academic period, including periods other
than the configured one. `inactive` is a student/user profile state, not an
enrollment status; the endpoint does not filter profile states, although the
170 students counted here all pass the dashboard eligibility check.

## Dashboard comparison

- The [Admin Dashboard endpoint](./backend/index.js#L4653) and
  [Registrar Dashboard endpoint](./backend/index.js#L4608) use the shared
  `getCoreDashboardCounts()` logic for total/active students: distinct student
  profiles with eligible student and user statuses. This is **170**, not an
  enrollment-row count. Registrar's separate approved-student count is also
  170 in this database; its eligible-for-re-enrollment count uses existence of
  any `enrolled` row and is not constrained to a term.
- The [Admin Analytics endpoint](./backend/index.js#L4671) calculates
  `studentEnrollmentSummary.enrolled` with distinct student IDs and the
  configured academic-year/semester context. For this database that count is
  **0**, because no `enrolled` rows belong to 2025-2026 / 1st Semester. Its
  overall `totalStudents` remains **170**.

Thus, 949 does not match the Admin or Registrar dashboard student totals. The
dashboard figures happen to match the report's distinct-student count (170),
while the Analytics current-term enrollment figure is zero under the configured
filters.

## Root cause and filter assessment

**Root cause:** `GET /api/reports/enrollment` counts the returned enrollment
records with `enrollments.length` and labels the result **Total Enrolled**.
The 949 is the exact number of `enrolled` subject-offering records in the
workspace database, representing 170 distinct students.

- **Unique students:** No. Repeated student IDs are counted once per enrolled
  subject offering.
- **Academic year / semester:** Not filtered. The report includes all
  enrollment rows with `status = 'enrolled'`; the local data's 949 rows happen
  to be from one period, which differs from the configured period.
- **Program:** Not filtered. Program is only a grouping dimension.
- **Enrollment status:** The query correctly restricts records to the literal
  status `enrolled`, excluding `completed` and (if present) `dropped` rows.
- **Student/user profile status:** Not filtered by the report. In this dataset,
  this does not change the distinct-student result because all 170 pass the
  dashboard's profile eligibility rule.

## Recommended counting logic

If **Enrolled Students** means individual students for the selected academic
filters, count distinct `e.studentId`, retain `e.status = 'enrolled'`, and
constrain the joined offering to the selected academic-year and semester IDs.
Join `students` and `users` and apply the existing eligibility rule
(`students.status IN ('approved', 'active')`, `users.role = 'student'`, and
`users.status = 'active'`). Apply a program predicate only when a program is
selected; otherwise leave the program unrestricted. Use the same filtered
student set for the breakdowns so their semantics match the total.

The report currently has no filter controls or request parameters. Until
user-selectable filters are introduced, it should use the configured context
provided by `getCurrentAcademicContext()` and make that period visible in the
report. The precise distinct-student total for that context in the inspected
workspace database is **0**, not 180.

## Scope and limitation

This was an investigation only. No source code, database records, migrations,
or settings were changed. Database reads were aggregate-only and read-only.
The counts above describe the workspace `database/piat.db`; backend
configuration can instead select a `PIAT_DB_PATH` or a `DATABASE_URL`, so the
workspace counts should not be treated as independently verified counts for a
separately configured production database.
