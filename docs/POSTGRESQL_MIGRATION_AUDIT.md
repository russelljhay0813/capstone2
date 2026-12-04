# PIAT SQLite-to-PostgreSQL Migration Audit

## Status and scope

This is the read-only Phase 1 audit for a proposed move of the central PIAT database to Supabase PostgreSQL. It was prepared on 2026-12-03. No application code, database file, deployment setting, or production data was changed. No Supabase connection or destination database was available, so no migration or PostgreSQL test has been performed.

The schema and counts below were read directly from `database/piat.db` with SQLite read-only access. The existing [database dictionary](PIAT_DATABASE_DICTIONARY.md), [16-table inventory](PIAT_16_TABLE_INVENTORY.md), and [ERD](PIAT_ERD.dbml) predate the current live schema: they describe 18 tables, while the current database has 29. This audit supersedes their table-count statements for migration planning.

## Active SQLite source

| Candidate | Finding |
|---|---|
| `PIAT_DB_PATH` | Not set in the current process or `backend/.env`. |
| `backend/piat.db` | Absent. |
| `database/piat.db` | Selected by `backend/db.js` fallback logic; 8,028,160 bytes. This is the active source inspected. |
| `database/data.db` | Zero-byte file; not a usable SQLite database. |
| Other files in `database/` | Reset/insertion backups exist. They were not opened or used as migration sources. |

`backend/db.js` uses `PIAT_DB_PATH` when set, otherwise it prefers an existing `backend/piat.db` and then falls back to `database/piat.db`. The active source should be explicitly pinned and reverified for any later migration run.

## SQLite integrity and data-scope findings

- 29 application tables and 15,322 total table rows.
- `PRAGMA integrity_check` returned `ok`.
- `PRAGMA foreign_key_check` returned no violations.
- No user-defined triggers were found.
- No null primary-key values were found in the 29 tables.
- The database uses text identifiers rather than autoincrementing integer IDs.
- The source contains an existing system-test dataset: 180 students marked `[MOCK-DATA:PIAT-SYSTEM-TEST]`, 180 `MOCK-STD2026-*` user accounts, 15 `MOCK-FAC2026-*` accounts, and 150 `MOCK-*` sections. All 4,286 enrollments, 3,411 grades, 2,040 attendance rows, and 3,337 academic records are associated with the marked students. These rows already exist in SQLite; this audit did not create them.
- The user has approved preserving this existing test dataset in the destination. Do not generate, delete, or filter records. The migration preview must include these rows in its source/destination counts.

### Current table and column inventory

`!` means SQLite declares `NOT NULL`; `PK` marks primary-key columns. SQLite's `PRAGMA table_info` reports many single-column `TEXT PRIMARY KEY` columns with `notnull=0`. PostgreSQL primary keys are always non-null. The current source was checked and has no null primary-key values.

| SQLite table | Rows | Column inventory (`name type`) |
|---|---:|---|
| `academicRecords` | 3,337 | `id TEXT PK`, `studentId TEXT!`, `subjectOfferingId TEXT`, `academicYearId TEXT`, `semesterId TEXT`, `recordType TEXT!`, `summary TEXT`, `createdAt INTEGER!` |
| `academicYears` | 4 | `id TEXT PK`, `code TEXT!`, `name TEXT!`, `startDate TEXT`, `endDate TEXT`, `status TEXT!`, `createdAt INTEGER!` |
| `activityLogs` | 11 | `id TEXT PK`, `actorId TEXT!`, `actorName TEXT!`, `action TEXT!`, `details TEXT!`, `role TEXT!`, `createdAt INTEGER!` |
| `announcements` | 1 | `id TEXT PK`, `title TEXT!`, `body TEXT!`, `category TEXT`, `audience TEXT`, `subjectId TEXT`, `pinned INTEGER`, `authorName TEXT`, `authorRole TEXT`, `createdAt INTEGER!`, `datePosted TEXT` |
| `attendance` | 2,040 | `id TEXT PK`, `studentId TEXT!`, `subjectOfferingId TEXT!`, `date TEXT!`, `time TEXT`, `status TEXT!`, `updatedAt INTEGER!` |
| `curriculum` | 223 | `id TEXT PK`, `programId TEXT!`, `yearLevel TEXT!`, `semester TEXT!`, `subjectId TEXT!` |
| `enrollments` | 4,286 | `id TEXT PK`, `studentId TEXT!`, `subjectOfferingId TEXT!`, `status TEXT!`, `enrolledAt INTEGER!` |
| `evaluation_answers` | 0 | `id TEXT PK`, `responseId TEXT!`, `questionId TEXT!`, `rating INTEGER!`, `comment TEXT` |
| `evaluation_criteria` | 9 | `id TEXT PK`, `name TEXT!`, `description TEXT`, `displayOrder INTEGER!`, `isActive INTEGER!` |
| `evaluation_participation` | 0 | `id TEXT PK`, `evaluationId TEXT!`, `studentId TEXT!`, `subjectOfferingId TEXT!`, `completedAt INTEGER!` |
| `evaluation_period_categories` | 6 | `evaluationId TEXT PK!`, `criteriaId TEXT PK!`, `categoryName TEXT!`, `description TEXT`, `categoryOrder INTEGER!` |
| `evaluation_period_questions` | 49 | `evaluationId TEXT PK!`, `questionId TEXT PK!`, `criteriaId TEXT!`, `categoryName TEXT!`, `categoryOrder INTEGER!`, `questionText TEXT!`, `questionOrder INTEGER!`, `isRequired INTEGER!`, `questionType TEXT!` |
| `evaluation_questionnaire_versions` | 3 | `id TEXT PK`, `evaluationId TEXT!`, `version INTEGER!`, `questionnaireJson TEXT!`, `publishedAt INTEGER!` |
| `evaluation_questions` | 31 | `id TEXT PK`, `criteriaId TEXT!`, `questionText TEXT!`, `isRequired INTEGER!`, `displayOrder INTEGER!`, `isActive INTEGER!` |
| `evaluation_responses` | 0 | `id TEXT PK`, `evaluationId TEXT!`, `facultyId TEXT!`, `subjectOfferingId TEXT!`, `feedback TEXT`, `facultyStrengths TEXT`, `areasForImprovement TEXT`, `additionalComments TEXT` |
| `faculty` | 20 | `id TEXT PK`, `userId TEXT!`, `employeeId TEXT`, `firstName TEXT!`, `lastName TEXT!`, `middleName TEXT`, `email TEXT!`, `department TEXT`, `designation TEXT`, `status TEXT!`, `createdAt INTEGER!` |
| `faculty_evaluations` | 3 | `id TEXT PK`, `title TEXT!`, `academicYearId TEXT!`, `semesterId TEXT!`, `startDate TEXT!`, `endDate TEXT!`, `status TEXT!`, `createdBy TEXT!`, `createdAt INTEGER!`, `ratingScale TEXT!`, `questionnaireVersion INTEGER!`, `questionnaireDraftSaved INTEGER!` |
| `grades` | 3,411 | `id TEXT PK`, `studentId TEXT!`, `subjectOfferingId TEXT!`, `grade REAL`, `remarks TEXT`, `period TEXT`, `type TEXT`, `component TEXT`, `status TEXT!`, `submittedAt INTEGER!` |
| `notifications` | 24 | `id TEXT PK`, `userId TEXT!`, `type TEXT!`, `title TEXT!`, `message TEXT!`, `read INTEGER!`, `createdAt INTEGER!`, `relatedId TEXT` |
| `programs` | 5 | `id TEXT PK`, `name TEXT!`, `description TEXT`, `status TEXT!`, `createdAt INTEGER!` |
| `sections` | 193 | `id TEXT PK`, `code TEXT!`, `name TEXT!`, `programId TEXT`, `yearLevel TEXT`, `semesterId TEXT`, `academicYearId TEXT`, `capacity INTEGER`, `status TEXT!`, `createdAt INTEGER!` |
| `semesters` | 12 | `id TEXT PK`, `code TEXT!`, `name TEXT!`, `sequence INTEGER!`, `academicYearId TEXT`, `status TEXT!`, `createdAt INTEGER!` |
| `settings` | 7 | `id TEXT PK`, `key TEXT!`, `value TEXT!`, `type TEXT!`, `updatedAt INTEGER!` |
| `studentCreationBatches` | 0 | `idempotencyKey TEXT PK`, `payloadHash TEXT!`, `studentIds TEXT!`, `sectionDistribution TEXT!`, `recordCount INTEGER!`, `createdAt INTEGER!`, `credentialKeyFingerprint TEXT`, `encryptedCredentials TEXT` |
| `studentRegistrationApplications` | 0 | `studentId TEXT PK`, `programId TEXT!`, `yearLevel TEXT!`, `semesterId TEXT!`, `academicYearId TEXT!`, `submittedAt INTEGER!` |
| `students` | 180 | `id TEXT PK`, `studentId TEXT!`, `userId TEXT`, `firstName TEXT!`, `lastName TEXT!`, `middleName TEXT`, `suffix TEXT`, `email TEXT`, `password TEXT!`, `gender TEXT`, `dob TEXT`, `civilStatus TEXT`, `nationality TEXT`, `religion TEXT`, `educationLevel TEXT!`, `previousSchool TEXT`, `lastGrade TEXT`, `contactNumber TEXT`, `address TEXT`, `city TEXT`, `province TEXT`, `zip TEXT`, `fatherName TEXT`, `fatherOccupation TEXT`, `fatherContact TEXT`, `motherName TEXT`, `motherOccupation TEXT`, `motherContact TEXT`, `guardianName TEXT`, `guardianOccupation TEXT`, `guardianContact TEXT`, `guardianRelation TEXT`, `parentName TEXT`, `parentContact TEXT`, `parentAddress TEXT`, `emergencyName TEXT`, `emergencyContact TEXT`, `emergencyAddress TEXT`, `emergencyRelation TEXT`, `placeOfBirth TEXT`, `barangay TEXT`, `parentRelationship TEXT`, `status TEXT`, `submittedAt INTEGER`, `reviewedAt INTEGER`, `reviewNote TEXT`, `firstLoginAt INTEGER`, `lastLoginAt INTEGER`, `region TEXT` |
| `subjectOfferings` | 1,130 | `id TEXT PK`, `subjectId TEXT!`, `academicYearId TEXT!`, `semesterId TEXT!`, `sectionId TEXT!`, `facultyId TEXT`, `schedule TEXT`, `room TEXT`, `capacity INTEGER`, `status TEXT!`, `createdAt INTEGER!` |
| `subjects` | 133 | `id TEXT PK`, `code TEXT!`, `title TEXT!`, `units INTEGER!`, `description TEXT` |
| `users` | 204 | `id TEXT PK`, `userId TEXT!`, `username TEXT!`, `email TEXT!`, `password TEXT!`, `firstName TEXT!`, `lastName TEXT!`, `middleName TEXT`, `role TEXT!`, `status TEXT!`, `createdAt INTEGER!`, `temporaryPassword TEXT`, `firstLoginAt INTEGER`, `lastLoginAt INTEGER` |

### Relationships

All relationships below were read from SQLite foreign-key metadata. Delete actions are part of the current contract and must be retained unless a separately approved application change says otherwise.

| Child table and column | Parent | On delete |
|---|---|---|
| `academicRecords.studentId` | `students.id` | CASCADE |
| `academicRecords.subjectOfferingId`, `.academicYearId`, `.semesterId` | `subjectOfferings.id`, `academicYears.id`, `semesters.id` | SET NULL |
| `activityLogs.actorId` | `users.id` | CASCADE |
| `attendance.studentId`, `.subjectOfferingId` | `students.id`, `subjectOfferings.id` | CASCADE |
| `curriculum.programId`, `.subjectId` | `programs.id`, `subjects.id` | CASCADE |
| `enrollments.studentId`, `.subjectOfferingId` | `students.id`, `subjectOfferings.id` | CASCADE |
| `evaluation_answers.responseId` | `evaluation_responses.id` | CASCADE |
| `evaluation_answers.questionId` | `evaluation_questions.id` | RESTRICT |
| `evaluation_criteria` | — | No foreign keys |
| `evaluation_participation.evaluationId`, `.studentId` | `faculty_evaluations.id`, `students.id` | CASCADE |
| `evaluation_participation.subjectOfferingId` | `subjectOfferings.id` | RESTRICT |
| `evaluation_period_categories.evaluationId` | `faculty_evaluations.id` | CASCADE |
| `evaluation_period_categories.criteriaId` | `evaluation_criteria.id` | RESTRICT |
| `evaluation_period_questions.evaluationId` | `faculty_evaluations.id` | CASCADE |
| `evaluation_period_questions.questionId`, `.criteriaId` | `evaluation_questions.id`, `evaluation_criteria.id` | RESTRICT |
| `evaluation_questionnaire_versions.evaluationId` | `faculty_evaluations.id` | CASCADE |
| `evaluation_questions.criteriaId` | `evaluation_criteria.id` | RESTRICT |
| `evaluation_responses.evaluationId` | `faculty_evaluations.id` | CASCADE |
| `evaluation_responses.facultyId`, `.subjectOfferingId` | `faculty.id`, `subjectOfferings.id` | RESTRICT |
| `faculty.userId` | `users.id` | CASCADE |
| `faculty_evaluations.academicYearId`, `.semesterId`, `.createdBy` | `academicYears.id`, `semesters.id`, `users.id` | RESTRICT |
| `grades.studentId`, `.subjectOfferingId` | `students.id`, `subjectOfferings.id` | CASCADE |
| `notifications.userId` | `users.id` | CASCADE |
| `sections.programId`, `.semesterId`, `.academicYearId` | `programs.id`, `semesters.id`, `academicYears.id` | SET NULL |
| `semesters.academicYearId` | `academicYears.id` | SET NULL |
| `studentRegistrationApplications.studentId` | `students.id` | CASCADE |
| `studentRegistrationApplications.programId`, `.semesterId`, `.academicYearId` | `programs.id`, `semesters.id`, `academicYears.id` | NO ACTION |
| `students.userId` | `users.id` | SET NULL |
| `subjectOfferings.subjectId`, `.academicYearId`, `.semesterId`, `.sectionId` | `subjects.id`, `academicYears.id`, `semesters.id`, `sections.id` | CASCADE |
| `subjectOfferings.facultyId` | `faculty.id` | SET NULL |
| `announcements`, `programs`, `settings`, `studentCreationBatches`, `subjects`, `users` | — | No foreign keys |

### Unique constraints and indexes

Unique constraints/indexes observed:

- Primary keys: all tables have a primary key. Composite keys are used by `evaluation_period_categories(evaluationId, criteriaId)` and `evaluation_period_questions(evaluationId, questionId)`; `studentRegistrationApplications.studentId` and `studentCreationBatches.idempotencyKey` are their respective single-column primary keys.
- Unique single columns: `academicYears.code`; `evaluation_criteria.name`; `faculty.userId`, `faculty.employeeId`, `faculty.email`; `programs.name`; `sections.code`; `semesters.code`; `settings.key`; `students.studentId`, `students.userId`, `students.email`; `subjects.code`; `users.userId`, `users.username`, `users.email`.
- Unique composites: `attendance(studentId, subjectOfferingId, date)`; `curriculum(programId, yearLevel, semester, subjectId)`; `enrollments(studentId, subjectOfferingId)`; `evaluation_answers(responseId, questionId)`; `evaluation_participation(evaluationId, studentId, subjectOfferingId)`; `evaluation_questionnaire_versions(evaluationId, version)`; `evaluation_questions(criteriaId, questionText)`; `faculty_evaluations(academicYearId, semesterId)`; `grades(studentId, subjectOfferingId, period, type)`; `subjectOfferings(subjectId, academicYearId, semesterId, sectionId)`.
- Named non-unique indexes and their live SQLite columns:
  - `idx_academicRecords_offeringId` (`academicRecords.subjectOfferingId`); `idx_academicRecords_studentId` (`academicRecords.studentId`)
  - `idx_activityLogs_actorId` (`activityLogs.actorId`)
  - `idx_attendance_date` (`attendance.date`); `idx_attendance_offeringId` (`attendance.subjectOfferingId`); `idx_attendance_studentId` (`attendance.studentId`)
  - `idx_curriculum_programId` (`curriculum.programId`); `idx_curriculum_subjectId` (`curriculum.subjectId`)
  - `idx_enrollments_offeringId` (`enrollments.subjectOfferingId`); `idx_enrollments_studentId` (`enrollments.studentId`)
  - `idx_evaluation_answers_question` (`evaluation_answers.questionId, responseId`); `idx_evaluation_answers_response` (`evaluation_answers.responseId`)
  - `idx_evaluation_participation_student` (`evaluation_participation.evaluationId, studentId`)
  - `idx_evaluation_responses_offering` and `idx_evaluation_responses_period_offering` (both `evaluation_responses.evaluationId, subjectOfferingId, facultyId`)
  - `idx_questionnaire_versions_evaluation` (`evaluation_questionnaire_versions.evaluationId, version`)
  - `idx_faculty_userId` (`faculty.userId`)
  - `idx_grades_offeringId` (`grades.subjectOfferingId`); `idx_grades_studentId` (`grades.studentId`)
  - `idx_notifications_userId` (`notifications.userId`)
  - `idx_sections_academicYearId` (`sections.academicYearId`); `idx_sections_programId` (`sections.programId`); `idx_sections_semesterId` (`sections.semesterId`)
  - `idx_semesters_academicYearId` (`semesters.academicYearId`); `idx_students_userId` (`students.userId`)
  - `idx_subjectOfferings_academicYearId` (`subjectOfferings.academicYearId`); `idx_subjectOfferings_facultyId` (`subjectOfferings.facultyId`); `idx_subjectOfferings_sectionId` (`subjectOfferings.sectionId`); `idx_subjectOfferings_semesterId` (`subjectOfferings.semesterId`); `idx_subjectOfferings_subjectId` (`subjectOfferings.subjectId`)
- `idx_evaluation_responses_offering` and `idx_evaluation_responses_period_offering` have identical live columns. `faculty.userId` and `students.userId` also have a non-unique lookup index alongside a unique index. Treat these as review candidates only; do not omit them from a migration without query-plan evidence and approval.
- Schema drift: the live `idx_evaluation_participation_student` column order is `(evaluationId, studentId)`, while the current `backend/db.js` initializer declares `(studentId, evaluationId)`. Record this as a source-schema discrepancy; choose the intended order only after checking query plans and the affected query predicates.

### Checks and defaults

- Checks: `users.role` is `admin|faculty|registrar|student`; `users.status`, `faculty.status`, `academicYears.status`, `semesters.status`, and `sections.status` are `active|inactive`; `students.gender` is `Male|Female|Other`; `students.status` is `active|inactive|graduated|transferred|pending|approved|rejected`; `programs.status` is `active|archived`; `subjectOfferings.status` is `active|inactive|closed`; `enrollments.status` is `enrolled|dropped|completed`; `grades.period` is `prelim|midterm|final|overall`, `grades.type` is `activity|quiz|exam|overall`, and `grades.status` is `draft|submitted|finalized`; `attendance.status` is `present|absent|late|excused`; `faculty_evaluations.status` is `draft|active|closed`; `academicRecords.recordType` is `summary|transcript|certificate`; `announcements.category` is `general|academic|event|urgent` and `audience` is `all|student|faculty`.
- Additional checks: `announcements.pinned`, `notifications.read`, `evaluation_criteria.isActive`, `evaluation_questions.isRequired`, `evaluation_questions.isActive`, and `evaluation_period_questions.isRequired` are constrained to 0/1; `evaluation_answers.rating` is between 1 and 5.
- The live `evaluation_period_questions.questionType` column is `TEXT NOT NULL DEFAULT 'rating'` without a table CHECK. The current `backend/db.js` initializer declares a `CHECK(questionType IN ('rating'))`, but this check is absent from the live table definition; the prepared PostgreSQL schema follows the live source and does not add it.
- Defaults by column: `academicRecords.recordType='summary'`; `academicYears.status='active'`; `announcements.pinned=0`; `enrollments.status='enrolled'`; `evaluation_criteria.displayOrder=0,isActive=1`; `evaluation_period_questions.questionType='rating'`; `evaluation_questions.isRequired=1,displayOrder=0,isActive=1`; `faculty.status='active'`; `faculty_evaluations.status='draft',ratingScale` is the serialized five-point scale, `questionnaireVersion=0,questionnaireDraftSaved=0`; `grades.status='draft'`; `notifications.read=0`; `programs.status='active'`; `sections.status='active'`; `semesters.status='active'`; `settings.type='string'`; `subjectOfferings.status='active'`; `users.status='active'`.
- No autoincrement columns, SQLite triggers, or SQLite `AUTOINCREMENT` sequence were found.

## SQLite-specific implementation findings

### Database layer and startup

- `backend/db.js` exposes `openDb`, `run`, `get`, `all`, `withTransaction`, and `initDb`; it uses `sqlite3`.
- Startup in `backend/index.js` opens the database and runs `initDb` unless read-only mode is enabled.
- `initDb` uses `PRAGMA`, `CREATE TABLE IF NOT EXISTS`, `ALTER TABLE` checks, and startup-time data changes: it reconciles approved students, creates missing sections/offerings, seeds initial academic structure when empty, seeds evaluation templates, and backfills questionnaire versions. These operations must not be blindly carried into a production PostgreSQL connection or rerun during an import.
- `withTransaction` operates on a shared SQLite connection. PostgreSQL transactions must pin one acquired client for every statement in the transaction; the current callback closes over the shared `db` object and is not sufficient for a `pg.Pool` transaction.

### SQL and behavioral conversion inventory

Source search found:

- `?` positional parameters throughout backend queries; `pg` requires `$1`, `$2`, etc.
- `PRAGMA table_info`, `PRAGMA foreign_keys`, and SQLite-only integrity checks.
- `INSERT OR IGNORE` in evaluation initialization and test-data seeding.
- Existing `ON CONFLICT ... DO UPDATE` upserts for registration/attendance; these are conceptually portable but must be checked against PostgreSQL constraint and return-value behavior.
- `COLLATE NOCASE` in roster ordering.
- SQLite `||` concatenation, `LIKE`, and dynamic typing in queries; concatenation exists in PostgreSQL, but collation/case behavior and parameter types need explicit verification.
- SQLite test helpers assert `PRAGMA integrity_check` and `PRAGMA foreign_key_check`, and must use PostgreSQL equivalents in PostgreSQL-specific tests.
- `COUNT(*)` and other aggregates may be returned by `node-postgres` as strings; existing API code often converts counts with `Number`, but every response needs review.
- SQL uses quoted string literals, `COALESCE`, joins, `CASE`, subqueries, `LIMIT`, and conflict handling; review statements rather than assuming a placeholder-only rewrite is sufficient.

### Data/API compatibility

- `createdAt`, `updatedAt`, `submittedAt`, `enrolledAt`, `reviewedAt`, `firstLoginAt`, `lastLoginAt`, `publishedAt`, and similar `INTEGER` values are generally written as JavaScript `Date.now()` epoch milliseconds and should remain `BIGINT`. `activityLogs.createdAt` is an exception: current code writes ISO-8601 strings and the live rows store text despite the declared SQLite `INTEGER` affinity; it maps to PostgreSQL `TIMESTAMPTZ`. See the [activity log timestamp compatibility report](ACTIVITY_LOG_TIMESTAMP_COMPATIBILITY_REPORT.md).
- SQLite `REAL` grades are floating point. A `DOUBLE PRECISION` mapping most closely preserves existing semantics; do not impose new scale/range constraints without product approval.
- Attendance dates, birth dates, academic-year date strings, evaluation start/end dates, posting dates, and times are stored as text. Validate all source strings before any type normalization.
- JSON-like evaluation snapshots and batch fields are currently text. The application stores/parses JSON strings; retaining `TEXT` initially avoids changing return shapes or serialization semantics.
- IDs are text and include application-controlled values; use PostgreSQL `TEXT`, not UUID, even where current generated IDs look like UUIDs.
- The frontend and Expo mobile client call the Express API. The mobile app also has a separate local SQLite queue. Neither client should connect directly to Supabase, and the mobile local database is out of scope.
- Current frontend/mobile API bases are `VITE_API_BASE` and `EXPO_PUBLIC_API_BASE`; those are API URLs, not database credentials. Existing JWT authentication and role checks should remain in Express.

## Audit conclusions and blockers

1. The source path is identified and the current SQLite database passes SQLite integrity and FK checks.
2. The current live schema is larger than the existing 18-table documentation. It has 29 tables; 11 are absent from those documents: nine faculty-evaluation tables plus `studentRegistrationApplications` and `studentCreationBatches`.
3. `studentCreationBatches` exists in the live DB but was not found in the current backend source/schema initializer. The user has approved including it. It has eight columns, one primary-key index, no foreign keys or other indexes, and zero rows. Treat the encrypted-credential metadata columns as sensitive.
4. The checked-in source contains a marked system-test dataset. The user has approved preserving every existing row, including those records; migration tooling must not invent additional data.
5. No Supabase URL, database credentials, PostgreSQL destination state, or live PostgreSQL test environment was supplied or inspected. Production compatibility, data reconciliation, and deployability are therefore **NOT TESTED**.
6. No migration utility, application adapter, or deployment configuration has been changed.

## Proposed implementation plan

1. **Review the prepared mapping and DDL.** The user has approved preserving all source rows, including test/mock rows; including `studentCreationBatches`; using `public`; and preserving names wherever practical. Resolve the live-vs-initializer check/index discrepancies against runtime behavior before finalizing implementation.
2. **Approve an application target for schema validation.** Test the prepared schema for all 29 tables, constraints, and indexes in an isolated PostgreSQL database before applying it to any shared/production Supabase project.
3. **Implement a PostgreSQL query/transaction layer.** Use `pg` with environment-only `DATABASE_URL`, a bounded pool, explicit error handling, health/shutdown handling, and transaction-scoped clients. Convert all query syntax and preserve Express response shapes.
4. **Add isolated PostgreSQL integration tests.** Cover auth/authorization, registrar and enrollment transactions, grades, attendance upserts and sync, evaluations, reports, rollback, and concurrent requests; preserve the SQLite tests until behavior parity is demonstrated.
5. **Build a preview-first migration utility.** Read only from a verified SQLite snapshot; report every table's source count, target count, duplicate/conflict detection, FK validation, and approved exclusions. Never delete or replace destination rows. Require explicit human approval before an import run.
6. **Run an isolated migration and reconcile.** Compare per-table counts, primary/unique keys, FK relationships, and critical workflows. Keep the original SQLite file and backups untouched.
7. **Deploy without cutover.** Test the Render-to-Supabase connection and frontend/mobile API compatibility. Switch production traffic only after a separate explicit authorization and verified rollback plan.

### Prepared artifacts and remaining work

`database/postgres/schema.sql` is now prepared but unapplied. The mapping is in [POSTGRESQL_SCHEMA.md](POSTGRESQL_SCHEMA.md), and the data importer workflow is in [POSTGRESQL_MIGRATION_PLAN.md](POSTGRESQL_MIGRATION_PLAN.md). Versioned deployment migrations, an importer implementation, runtime application changes, and a final migration report remain deferred. No database or production cutover has occurred.
