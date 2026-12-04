# PIAT Local-Only SQLite Migration Dry-Run Report

> Historical pre-correction dry run. The `activityLogs.createdAt` type blocker recorded below was resolved by changing the prepared PostgreSQL column to `TIMESTAMPTZ`; see [the activity log timestamp compatibility report](ACTIVITY_LOG_TIMESTAMP_COMPATIBILITY_REPORT.md) for the value inspection and post-correction validation. Supabase remains untested.

## Status and safety boundary

**BLOCKED — resolve listed source/schema issues before any import**

This report was generated from a verified, isolated SQLite backup. The original `database/piat.db` was opened only to create that backup, and the dry-run tool opened only the supplied copy in read-only mode. The PostgreSQL DDL was executed only in an in-memory PGlite database. No connection to Supabase or any other remote database was attempted; no source rows were copied into PostgreSQL; no records were filtered; and no source, production, or destination data was changed.

Destination state and conflicts against a real Supabase project are **unknown**. Expected destination counts below assume an empty, correctly initialized `public` schema and a successful full insert; they are not observed destination counts.

## Source and schema summary

| Check | Result |
|---|---:|
| SQLite integrity | ok |
| Source tables | 29 |
| Source columns | 259 |
| Source rows | 15322 |
| Source foreign-key violations | 0 |
| Source primary-key NULL values | 0 |
| Duplicate groups under source unique indexes | 0 |
| Unique indexes not inspected by the dry-run | 0 |
| Source / DDL primary-key columns | 29 tables / 29 constraints |
| Source / DDL foreign-key columns | 47 / 47 |
| Source / DDL unique enforcers | 55 / 55 |
| Source / DDL defaults | 23 / 23 |
| Source / DDL checks | 26 / 27 |
| PostgreSQL DDL tables / columns | 29 / 259 |
| PostgreSQL DDL foreign keys / checks | 47 / 27 |
| PostgreSQL DDL named indexes / defaults | 31 / 23 |

## Table mapping and expected counts

Every source table maps to the identically named table in PostgreSQL `public`. Expected destination rows equal source rows only for a clean, empty destination; the destination has not been queried.

| Source table → destination | Source rows | Expected inserted rows | Source columns | Mapping |
|---|---:|---:|---:|---|
| `academicRecords` | 3337 | 3337 | 8 | matched |
| `academicYears` | 4 | 4 | 7 | matched |
| `activityLogs` | 11 | 11 | 7 | matched |
| `announcements` | 1 | 1 | 11 | matched |
| `attendance` | 2040 | 2040 | 7 | matched |
| `curriculum` | 223 | 223 | 5 | matched |
| `enrollments` | 4286 | 4286 | 5 | matched |
| `evaluation_answers` | 0 | 0 | 5 | matched |
| `evaluation_criteria` | 9 | 9 | 5 | matched |
| `evaluation_participation` | 0 | 0 | 5 | matched |
| `evaluation_period_categories` | 6 | 6 | 5 | matched |
| `evaluation_period_questions` | 49 | 49 | 9 | matched |
| `evaluation_questionnaire_versions` | 3 | 3 | 5 | matched |
| `evaluation_questions` | 31 | 31 | 6 | matched |
| `evaluation_responses` | 0 | 0 | 8 | matched |
| `faculty` | 20 | 20 | 11 | matched |
| `faculty_evaluations` | 3 | 3 | 12 | matched |
| `grades` | 3411 | 3411 | 10 | matched |
| `notifications` | 24 | 24 | 8 | matched |
| `programs` | 5 | 5 | 5 | matched |
| `sections` | 193 | 193 | 10 | matched |
| `semesters` | 12 | 12 | 7 | matched |
| `settings` | 7 | 7 | 5 | matched |
| `studentCreationBatches` | 0 | 0 | 8 | matched |
| `studentRegistrationApplications` | 0 | 0 | 6 | matched |
| `students` | 180 | 180 | 49 | matched |
| `subjectOfferings` | 1130 | 1130 | 11 | matched |
| `subjects` | 133 | 133 | 5 | matched |
| `users` | 204 | 204 | 14 | matched |
| **Total** | **15322** | **15322** | **259** | **all tables/columns matched** |

## IDs, relationships, constraints, and conflict assessment

- Source primary-key columns and values remain the source of truth; an approved importer must copy the same IDs without generating replacements. The source scan found 0 NULL values in primary-key columns.
- Source primary-key definitions match the DDL.
- Source foreign-key check found 0 violations. Source/DDL FK definitions differ by 0 missing target columns and 0 extra target columns. Destination-side relationships have not been tested against Supabase.
- Source unique indexes produced 0 duplicate groups. All source unique indexes were inspected.
- Source and DDL named index definitions match by name, table, uniqueness, and column order.
- Source default definitions match the DDL by column.
- Destination primary-key/unique conflicts cannot be assessed offline; the target project was not contacted. A future importer must stop on any destination conflict and must not overwrite, delete, or skip rows.
- PostgreSQL schema defaults and checks were accepted in the isolated DDL run. DDL defaults are not used to replace source values; a future importer must insert all source columns and preserve NULLs and stored values.

## Storage classes and conversion risks

The scanner reports SQLite storage-class counts per source column without exposing row values. PostgreSQL type mapping is taken from the executed prepared DDL.

| Column | PostgreSQL type | SQLite stored-value classes (class:count) |
|---|---|---|
| `academicRecords.id` | text | text:3337 |
| `academicRecords.studentId` | text | text:3337 |
| `academicRecords.subjectOfferingId` | text | text:3337 |
| `academicRecords.academicYearId` | text | text:3337 |
| `academicRecords.semesterId` | text | text:3337 |
| `academicRecords.recordType` | text | text:3337 |
| `academicRecords.summary` | text | text:3337 |
| `academicRecords.createdAt` | bigint | integer:3337 |
| `academicYears.id` | text | text:4 |
| `academicYears.code` | text | text:4 |
| `academicYears.name` | text | text:4 |
| `academicYears.startDate` | text | text:4 |
| `academicYears.endDate` | text | text:4 |
| `academicYears.status` | text | text:4 |
| `academicYears.createdAt` | bigint | integer:4 |
| `activityLogs.id` | text | text:11 |
| `activityLogs.actorId` | text | text:11 |
| `activityLogs.actorName` | text | text:11 |
| `activityLogs.action` | text | text:11 |
| `activityLogs.details` | text | text:11 |
| `activityLogs.role` | text | text:11 |
| `activityLogs.createdAt` | bigint | text:11 |
| `announcements.id` | text | text:1 |
| `announcements.title` | text | text:1 |
| `announcements.body` | text | text:1 |
| `announcements.category` | text | text:1 |
| `announcements.audience` | text | text:1 |
| `announcements.subjectId` | text | null:1 |
| `announcements.pinned` | smallint | integer:1 |
| `announcements.authorName` | text | text:1 |
| `announcements.authorRole` | text | text:1 |
| `announcements.createdAt` | bigint | integer:1 |
| `announcements.datePosted` | text | text:1 |
| `attendance.id` | text | text:2040 |
| `attendance.studentId` | text | text:2040 |
| `attendance.subjectOfferingId` | text | text:2040 |
| `attendance.date` | text | text:2040 |
| `attendance.time` | text | text:2040 |
| `attendance.status` | text | text:2040 |
| `attendance.updatedAt` | bigint | integer:2040 |
| `curriculum.id` | text | text:223 |
| `curriculum.programId` | text | text:223 |
| `curriculum.yearLevel` | text | text:223 |
| `curriculum.semester` | text | text:223 |
| `curriculum.subjectId` | text | text:223 |
| `enrollments.id` | text | text:4286 |
| `enrollments.studentId` | text | text:4286 |
| `enrollments.subjectOfferingId` | text | text:4286 |
| `enrollments.status` | text | text:4286 |
| `enrollments.enrolledAt` | bigint | integer:4286 |
| `evaluation_answers.id` | text | empty |
| `evaluation_answers.responseId` | text | empty |
| `evaluation_answers.questionId` | text | empty |
| `evaluation_answers.rating` | integer | empty |
| `evaluation_answers.comment` | text | empty |
| `evaluation_criteria.id` | text | text:9 |
| `evaluation_criteria.name` | text | text:9 |
| `evaluation_criteria.description` | text | text:9 |
| `evaluation_criteria.displayOrder` | integer | integer:9 |
| `evaluation_criteria.isActive` | smallint | integer:9 |
| `evaluation_participation.id` | text | empty |
| `evaluation_participation.evaluationId` | text | empty |
| `evaluation_participation.studentId` | text | empty |
| `evaluation_participation.subjectOfferingId` | text | empty |
| `evaluation_participation.completedAt` | bigint | empty |
| `evaluation_period_categories.evaluationId` | text | text:6 |
| `evaluation_period_categories.criteriaId` | text | text:6 |
| `evaluation_period_categories.categoryName` | text | text:6 |
| `evaluation_period_categories.description` | text | text:6 |
| `evaluation_period_categories.categoryOrder` | integer | integer:6 |
| `evaluation_period_questions.evaluationId` | text | text:49 |
| `evaluation_period_questions.questionId` | text | text:49 |
| `evaluation_period_questions.criteriaId` | text | text:49 |
| `evaluation_period_questions.categoryName` | text | text:49 |
| `evaluation_period_questions.categoryOrder` | integer | integer:49 |
| `evaluation_period_questions.questionText` | text | text:49 |
| `evaluation_period_questions.questionOrder` | integer | integer:49 |
| `evaluation_period_questions.isRequired` | smallint | integer:49 |
| `evaluation_period_questions.questionType` | text | text:49 |
| `evaluation_questionnaire_versions.id` | text | text:3 |
| `evaluation_questionnaire_versions.evaluationId` | text | text:3 |
| `evaluation_questionnaire_versions.version` | integer | integer:3 |
| `evaluation_questionnaire_versions.questionnaireJson` | text | text:3 |
| `evaluation_questionnaire_versions.publishedAt` | bigint | integer:3 |
| `evaluation_questions.id` | text | text:31 |
| `evaluation_questions.criteriaId` | text | text:31 |
| `evaluation_questions.questionText` | text | text:31 |
| `evaluation_questions.isRequired` | smallint | integer:31 |
| `evaluation_questions.displayOrder` | integer | integer:31 |
| `evaluation_questions.isActive` | smallint | integer:31 |
| `evaluation_responses.id` | text | empty |
| `evaluation_responses.evaluationId` | text | empty |
| `evaluation_responses.facultyId` | text | empty |
| `evaluation_responses.subjectOfferingId` | text | empty |
| `evaluation_responses.feedback` | text | empty |
| `evaluation_responses.facultyStrengths` | text | empty |
| `evaluation_responses.areasForImprovement` | text | empty |
| `evaluation_responses.additionalComments` | text | empty |
| `faculty.id` | text | text:20 |
| `faculty.userId` | text | text:20 |
| `faculty.employeeId` | text | text:20 |
| `faculty.firstName` | text | text:20 |
| `faculty.lastName` | text | text:20 |
| `faculty.middleName` | text | null:5, text:15 |
| `faculty.email` | text | text:20 |
| `faculty.department` | text | null:5, text:15 |
| `faculty.designation` | text | null:5, text:15 |
| `faculty.status` | text | text:20 |
| `faculty.createdAt` | bigint | integer:20 |
| `faculty_evaluations.id` | text | text:3 |
| `faculty_evaluations.title` | text | text:3 |
| `faculty_evaluations.academicYearId` | text | text:3 |
| `faculty_evaluations.semesterId` | text | text:3 |
| `faculty_evaluations.startDate` | text | text:3 |
| `faculty_evaluations.endDate` | text | text:3 |
| `faculty_evaluations.status` | text | text:3 |
| `faculty_evaluations.createdBy` | text | text:3 |
| `faculty_evaluations.createdAt` | bigint | integer:3 |
| `faculty_evaluations.ratingScale` | text | text:3 |
| `faculty_evaluations.questionnaireVersion` | integer | integer:3 |
| `faculty_evaluations.questionnaireDraftSaved` | integer | integer:3 |
| `grades.id` | text | text:3411 |
| `grades.studentId` | text | text:3411 |
| `grades.subjectOfferingId` | text | text:3411 |
| `grades.grade` | double precision | real:3411 |
| `grades.remarks` | text | text:3411 |
| `grades.period` | text | text:3411 |
| `grades.type` | text | text:3411 |
| `grades.component` | text | text:3411 |
| `grades.status` | text | text:3411 |
| `grades.submittedAt` | bigint | integer:3411 |
| `notifications.id` | text | text:24 |
| `notifications.userId` | text | text:24 |
| `notifications.type` | text | text:24 |
| `notifications.title` | text | text:24 |
| `notifications.message` | text | text:24 |
| `notifications.read` | smallint | integer:24 |
| `notifications.createdAt` | bigint | integer:24 |
| `notifications.relatedId` | text | text:24 |
| `programs.id` | text | text:5 |
| `programs.name` | text | text:5 |
| `programs.description` | text | text:5 |
| `programs.status` | text | text:5 |
| `programs.createdAt` | bigint | integer:5 |
| `sections.id` | text | text:193 |
| `sections.code` | text | text:193 |
| `sections.name` | text | text:193 |
| `sections.programId` | text | text:193 |
| `sections.yearLevel` | text | text:193 |
| `sections.semesterId` | text | text:193 |
| `sections.academicYearId` | text | text:193 |
| `sections.capacity` | integer | integer:150, null:43 |
| `sections.status` | text | text:193 |
| `sections.createdAt` | bigint | integer:193 |
| `semesters.id` | text | text:12 |
| `semesters.code` | text | text:12 |
| `semesters.name` | text | text:12 |
| `semesters.sequence` | integer | integer:12 |
| `semesters.academicYearId` | text | text:12 |
| `semesters.status` | text | text:12 |
| `semesters.createdAt` | bigint | integer:12 |
| `settings.id` | text | text:7 |
| `settings.key` | text | text:7 |
| `settings.value` | text | text:7 |
| `settings.type` | text | text:7 |
| `settings.updatedAt` | bigint | integer:7 |
| `studentCreationBatches.idempotencyKey` | text | empty |
| `studentCreationBatches.payloadHash` | text | empty |
| `studentCreationBatches.studentIds` | text | empty |
| `studentCreationBatches.sectionDistribution` | text | empty |
| `studentCreationBatches.recordCount` | integer | empty |
| `studentCreationBatches.createdAt` | bigint | empty |
| `studentCreationBatches.credentialKeyFingerprint` | text | empty |
| `studentCreationBatches.encryptedCredentials` | text | empty |
| `studentRegistrationApplications.studentId` | text | empty |
| `studentRegistrationApplications.programId` | text | empty |
| `studentRegistrationApplications.yearLevel` | text | empty |
| `studentRegistrationApplications.semesterId` | text | empty |
| `studentRegistrationApplications.academicYearId` | text | empty |
| `studentRegistrationApplications.submittedAt` | bigint | empty |
| `students.id` | text | text:180 |
| `students.studentId` | text | text:180 |
| `students.userId` | text | text:180 |
| `students.firstName` | text | text:180 |
| `students.lastName` | text | text:180 |
| `students.middleName` | text | text:180 |
| `students.suffix` | text | null:180 |
| `students.email` | text | text:180 |
| `students.password` | text | text:180 |
| `students.gender` | text | text:180 |
| `students.dob` | text | text:180 |
| `students.civilStatus` | text | text:180 |
| `students.nationality` | text | text:180 |
| `students.religion` | text | null:180 |
| `students.educationLevel` | text | text:180 |
| `students.previousSchool` | text | text:180 |
| `students.lastGrade` | text | text:180 |
| `students.contactNumber` | text | text:180 |
| `students.address` | text | text:180 |
| `students.city` | text | text:180 |
| `students.province` | text | text:180 |
| `students.zip` | text | text:180 |
| `students.fatherName` | text | text:180 |
| `students.fatherOccupation` | text | text:180 |
| `students.fatherContact` | text | text:180 |
| `students.motherName` | text | text:180 |
| `students.motherOccupation` | text | text:180 |
| `students.motherContact` | text | text:180 |
| `students.guardianName` | text | text:180 |
| `students.guardianOccupation` | text | text:180 |
| `students.guardianContact` | text | text:180 |
| `students.guardianRelation` | text | text:180 |
| `students.parentName` | text | text:180 |
| `students.parentContact` | text | text:180 |
| `students.parentAddress` | text | text:180 |
| `students.emergencyName` | text | text:180 |
| `students.emergencyContact` | text | text:180 |
| `students.emergencyAddress` | text | text:180 |
| `students.emergencyRelation` | text | text:180 |
| `students.placeOfBirth` | text | text:180 |
| `students.barangay` | text | text:180 |
| `students.parentRelationship` | text | text:180 |
| `students.status` | text | text:180 |
| `students.submittedAt` | bigint | integer:180 |
| `students.reviewedAt` | bigint | integer:170, null:10 |
| `students.reviewNote` | text | text:180 |
| `students.firstLoginAt` | bigint | null:180 |
| `students.lastLoginAt` | bigint | null:180 |
| `students.region` | text | null:180 |
| `subjectOfferings.id` | text | text:1130 |
| `subjectOfferings.subjectId` | text | text:1130 |
| `subjectOfferings.academicYearId` | text | text:1130 |
| `subjectOfferings.semesterId` | text | text:1130 |
| `subjectOfferings.sectionId` | text | text:1130 |
| `subjectOfferings.facultyId` | text | null:239, text:891 |
| `subjectOfferings.schedule` | text | text:1130 |
| `subjectOfferings.room` | text | text:1130 |
| `subjectOfferings.capacity` | integer | integer:891, null:239 |
| `subjectOfferings.status` | text | text:1130 |
| `subjectOfferings.createdAt` | bigint | integer:1130 |
| `subjects.id` | text | text:133 |
| `subjects.code` | text | text:133 |
| `subjects.title` | text | text:133 |
| `subjects.units` | integer | integer:133 |
| `subjects.description` | text | null:133 |
| `users.id` | text | text:204 |
| `users.userId` | text | text:204 |
| `users.username` | text | text:204 |
| `users.email` | text | text:204 |
| `users.password` | text | text:204 |
| `users.firstName` | text | text:204 |
| `users.lastName` | text | text:204 |
| `users.middleName` | text | null:9, text:195 |
| `users.role` | text | text:204 |
| `users.status` | text | text:204 |
| `users.createdAt` | bigint | integer:204 |
| `users.temporaryPassword` | text | null:184, text:20 |
| `users.firstLoginAt` | bigint | null:204 |
| `users.lastLoginAt` | bigint | null:204 |

### Findings

**Potential blockers:**
- `activityLogs.createdAt`: unsupported storage classes text; out-of-range 0; required-null violations 0.

No SQLite integer/real values were found in PostgreSQL TEXT columns requiring text conversion.

The approved PostgreSQL schema adds a rating-only check on `evaluation_period_questions.questionType`, which is stricter than the live SQLite catalog. The scan found 0 NULL or non-`rating` values for this additional constraint.

### Activity log timestamp compatibility

The source contains 11 text values in `activityLogs.createdAt`, while the PostgreSQL DDL declares that column as `bigint`. The current `createActivityLog` implementation writes `new Date().toISOString()`; SQLite's INTEGER affinity allowed those text values, but PostgreSQL's declared type will not accept ISO timestamp strings. This is a confirmed migration and runtime compatibility blocker, not a conversion performed by this dry run. Decide and test a consistent representation across the schema, importer, and application before proceeding; do not cast or rewrite these values without an approved behavior-preservation rule.

## Migration errors and actions

The offline dry run found one or more blockers. Do not import until every listed issue is resolved and this report is regenerated.

Source table/column names match the prepared DDL.

1. Keep the verified source snapshot read-only and retain it as the migration recovery source.
2. Before any future import, run a separate destination preflight against the explicitly approved isolated project to verify project identity, SSL, connection limits, empty-table state, and PK/unique conflicts.
3. Execute an explicitly approved import only after the external destination preflight; this dry-run does not authorize or perform that import.
4. Reconcile every source/destination table count, primary key, FK, unique rule, value checksum, and sensitive account/hash value in a controlled environment. Do not include raw values or password hashes in reports.

## Supabase integration and API route testing

No Supabase project was selected or contacted, and no credentials were used. Connection, SSL, pooler behavior, connection limits, transaction behavior, recovery, and health checks are **not tested**. No API route was run against Supabase; the previously reported PGlite adapter tests are not evidence of Supabase compatibility. Destination row counts, conflicts, and reconciled values are **unknown**.

The source contains 15322 rows across 29 tables; the expected inserted count is 15322 only under the stated empty-destination assumption. No rows were imported. No API tests against a migrated destination or role/workflow end-to-end tests were performed. No test accounts or generated data were inserted into the source database.

## Backup and rollback

The source inventory was run against a temporary SQLite online-backup copy opened read-only. Its integrity check passed and it had zero FK violations. The original `database/piat.db` was not modified. The temporary copy is only a validation input and is not a durable migration backup; create and verify a separately retained backup before any authorized migration. Since no destination was contacted and no import occurred, there is nothing to roll back. For any future isolated import, the rollback boundary must be that disposable test project, using an explicitly approved restore/recreate procedure; never overwrite or delete destination records as an implicit fallback.

**Production migration readiness: NOT READY.** The Supabase project identity/access has not been verified, destination conflicts are unknown, migration execution and reconciliation have not occurred, and role/workflow route tests against a migrated destination remain outstanding. Production migration and deployment require separate explicit authorization.
