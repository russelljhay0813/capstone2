# Registrar Reports 949 Count Fix

## Result summary

- **PASS** — Report total now counts distinct eligible students, with subject
  enrollment rows shown separately.
- **PASS** — Academic year, semester, program, and enrollment-status filters
  are validated and applied to every count and breakdown.
- **PASS** — No-filter requests default to the configured current academic year
  and semester, rather than silently combining terms.
- **PASS** — Regression-focused report tests, frontend type-check, production
  build, and PostgreSQL integration tests completed successfully.
- **FAIL** — Full backend test suite: 54 passed, 3 failed in the separate
  SQLite-to-PostgreSQL migration tests due to the existing source-row-count
  discrepancy.
- **BLOCKED** — Repository-wide lint did not finish after several minutes and
  was stopped. Targeted lint passed with the existing explicit-`any` rule
  violations suppressed; normal targeted lint still reports those existing
  violations.
- **NOT TESTED** — The report route itself was not exercised against PGlite;
  its API integration tests use an isolated SQLite copy.

## Root cause addressed

The original [enrollment report endpoint](./backend/index.js) selected one row
per enrolled student-subject-offering record and assigned
`enrollments.length` to `totalEnrolled`. A student taking multiple subjects was
therefore counted multiple times.

The [Registrar Reports UI](./frontend/src/routes/dashboard/registrar.reports.tsx)
displayed that value as **Total Enrolled**.

## Old and new counting logic

- **Old:** `totalEnrolled = enrollments.length`, with only
  `e.status = 'enrolled'` and no academic-year, semester, or program predicate.
- **New:** `COUNT(DISTINCT e.studentId)` for the student metric and
  `COUNT(DISTINCT e.id)` for **Subject Enrollments**. Both metrics and each
  breakdown use the same validated filters and valid student-profile criteria.

The existing `totalEnrolled` response property remains for compatibility, but
now means distinct students. The response adds `subjectEnrollments`.
Breakdowns also count distinct students within their groups; semester
breakdown keys include academic year to keep same-named semesters distinct.

## Filter behavior

- If neither academic-year nor semester filter is supplied, the API uses the
  configured current context from `getCurrentAcademicContext()`.
- Selectors allow an explicit academic year, semester, program, and status.
  Selecting **All academic years** / **All semesters** is an explicit choice
  to broaden the period; historical periods are not included implicitly.
- Semester IDs are checked against the selected academic year. Academic year,
  semester, and active program IDs are validated; invalid or repeated filter
  values receive HTTP 400.
- Enrollment status defaults to `enrolled`. The API accepts only the schema's
  `enrolled`, `dropped`, and `completed` statuses, or explicit `all` (which
  still restricts rows to those valid statuses).
- Counts exclude student profiles outside the existing eligible statuses
  (`approved`/`active`) and users that are not active students.
- Empty results return numeric zero counts and empty breakdown maps.
- UI labels adapt to the selected status; for the default status the metrics
  are **Enrolled Students** and **Subject Enrollments**.

## API and files changed

1. [backend/index.js](./backend/index.js)
   - Adds current academic context to existing academic metadata.
   - Adds query filters to `GET /api/reports/enrollment`, validates them, and
     returns distinct-student and subject-record counts.
2. [frontend/src/lib/api.ts](./frontend/src/lib/api.ts)
   - Adds typed report filters/results and serializes selected filters into
     the API request.
   - Extends academic metadata typing with the current context.
3. [frontend/src/routes/dashboard/registrar.reports.tsx](./frontend/src/routes/dashboard/registrar.reports.tsx)
   - Adds academic-year, semester, program, and status selectors.
   - Displays distinct students separately from subject enrollments and
     exposes request errors.
4. [backend/tests/registrar-enrollment-report.test.mjs](./backend/tests/registrar-enrollment-report.test.mjs)
   - Adds isolated fixtures and API tests for duplicate subjects, multiple
     students, each filter, combined filters, empty results, current-term
     defaults, authorization, other report routes, and dashboard counts.
5. This report.

No schema, migration, or dashboard calculation was changed.

## Validation results

| Check | Result | Details |
|---|---|---|
| Focused enrollment-report tests | **PASS** | 7 passed, 0 failed |
| Full backend suite (`npm --prefix backend test`) | **FAIL** | 54 passed, 3 failed. All failures are in `sqlite-to-postgres-migration.test.mjs`: tests expect 15,322 source rows but current workspace data reports 15,348. Migration tests and expected counts were not changed. |
| PostgreSQL suite (`npm --prefix backend run test:postgres`) | **PASS** | 7 passed, 0 failed; local PGlite integration |
| Frontend type-check | **PASS** | `npx tsc --noEmit -p frontend/tsconfig.json` |
| Production build | **PASS** | `npm run build`; Vite completed client and server builds |
| Targeted changed-file lint | **PASS** | ESLint passes with the existing `@typescript-eslint/no-explicit-any` rule disabled |
| Normal targeted lint | **FAIL** | 22 existing explicit-`any` diagnostics in the touched frontend files |
| Repository-wide lint (`npm run lint`) | **BLOCKED** | Did not finish after several minutes; stopped. |
| Other report/dashboard regression checks | **PASS** | Students and curriculum report routes, Admin/Registrar dashboards, and Admin Analytics were exercised by the isolated integration test. |
| Faculty Load report smoke check | **FAIL — pre-existing** | Its existing endpoint raises `SQLITE_ERROR: no such column: units` in the fixture database. This unrelated endpoint/schema issue was not changed. |

## Database and deployment safeguards

- No application, workspace, or production database records were changed.
  Integration fixtures were written only to a temporary copy of the workspace
  database and the temporary directory was removed after testing.
- The workspace `database/piat.db` was already marked modified before this
  implementation; it was not written by this task.
- No migration was run, no production or Supabase data/settings were changed,
  and nothing was deployed.

## Remaining limitations

- Production database counts remain unverified; the fix changes query logic
  only and does not claim a production count.
- The report endpoint's direct PostgreSQL behavior was not separately tested,
  although the existing PostgreSQL integration suite passed.
- Repository-wide lint remains unverified because its command did not finish;
  targeted lint is affected by existing `any` usages in the report component
  and API client.
- The full backend suite remains red due to the independently identified
  migration row-count discrepancy. The existing faculty-load endpoint issue
  is also outside this correction.
