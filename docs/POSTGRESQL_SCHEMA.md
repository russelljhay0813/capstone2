# PIAT SQLite-to-PostgreSQL Schema Mapping

## Status

This is the reviewed mapping for the prepared, unapplied schema in [`database/postgres/schema.sql`](../database/postgres/schema.sql). The target is PostgreSQL's `public` schema. Source table and column spelling is preserved with quoted identifiers; no SQLite data has been changed or loaded.

The mapping covers every table and column in the current `database/piat.db` catalog. It preserves all existing records, including rows marked as test/mock data. The live source has 29 tables and 15,322 rows. Current row counts and detailed foreign-key actions are in the [read-only migration audit](POSTGRESQL_MIGRATION_AUDIT.md).

## Naming policy

| SQLite source name | PostgreSQL destination name |
|---|---|
| Every table name | `public."sameExactName"` |
| Every column name | `"sameExactName"` within its table |

This retains camelCase names where present, including `academicYears`, `studentRegistrationApplications`, and `subjectOfferings`. PostgreSQL folds unquoted identifiers to lowercase, so Phase 3 must quote mixed-case table/column references and mixed-case result aliases. All backend SQL must be deliberately converted; a simple connection-string or placeholder-only change is not sufficient.

## Complete table and column type mapping

Each listed column maps to a PostgreSQL column with the **same exact quoted name**. The target type is shown by source type group. Columns not listed in a non-text group use `TEXT` in PostgreSQL.

| Source table → target | Source `TEXT` → PostgreSQL `TEXT` columns | Other type conversions |
|---|---|---|
| `academicRecords` → `public."academicRecords"` | `id, studentId, subjectOfferingId, academicYearId, semesterId, recordType, summary` | `createdAt INTEGER → BIGINT` |
| `academicYears` → `public."academicYears"` | `id, code, name, startDate, endDate, status` | `createdAt INTEGER → BIGINT` |
| `activityLogs` → `public."activityLogs"` | `id, actorId, actorName, action, details, role` | Declared `createdAt INTEGER`, but stored values are ISO-8601 text → `TIMESTAMPTZ` |
| `announcements` → `public."announcements"` | `id, title, body, category, audience, subjectId, authorName, authorRole, datePosted` | `pinned INTEGER → SMALLINT`; `createdAt INTEGER → BIGINT` |
| `attendance` → `public."attendance"` | `id, studentId, subjectOfferingId, date, time, status` | `updatedAt INTEGER → BIGINT` |
| `curriculum` → `public."curriculum"` | `id, programId, yearLevel, semester, subjectId` | — |
| `enrollments` → `public."enrollments"` | `id, studentId, subjectOfferingId, status` | `enrolledAt INTEGER → BIGINT` |
| `evaluation_answers` → `public."evaluation_answers"` | `id, responseId, questionId, comment` | `rating INTEGER → INTEGER` |
| `evaluation_criteria` → `public."evaluation_criteria"` | `id, name, description` | `displayOrder INTEGER → INTEGER`; `isActive INTEGER → SMALLINT` |
| `evaluation_participation` → `public."evaluation_participation"` | `id, evaluationId, studentId, subjectOfferingId` | `completedAt INTEGER → BIGINT` |
| `evaluation_period_categories` → `public."evaluation_period_categories"` | `evaluationId, criteriaId, categoryName, description` | `categoryOrder INTEGER → INTEGER` |
| `evaluation_period_questions` → `public."evaluation_period_questions"` | `evaluationId, questionId, criteriaId, categoryName, questionText, questionType` | `categoryOrder, questionOrder INTEGER → INTEGER`; `isRequired INTEGER → SMALLINT` |
| `evaluation_questionnaire_versions` → `public."evaluation_questionnaire_versions"` | `id, evaluationId, questionnaireJson` | `version INTEGER → INTEGER`; `publishedAt INTEGER → BIGINT` |
| `evaluation_questions` → `public."evaluation_questions"` | `id, criteriaId, questionText` | `isRequired, isActive INTEGER → SMALLINT`; `displayOrder INTEGER → INTEGER` |
| `evaluation_responses` → `public."evaluation_responses"` | `id, evaluationId, facultyId, subjectOfferingId, feedback, facultyStrengths, areasForImprovement, additionalComments` | — |
| `faculty` → `public."faculty"` | `id, userId, employeeId, firstName, lastName, middleName, email, department, designation, status` | `createdAt INTEGER → BIGINT` |
| `faculty_evaluations` → `public."faculty_evaluations"` | `id, title, academicYearId, semesterId, startDate, endDate, status, createdBy, ratingScale` | `createdAt INTEGER → BIGINT`; `questionnaireVersion, questionnaireDraftSaved INTEGER → INTEGER` |
| `grades` → `public."grades"` | `id, studentId, subjectOfferingId, remarks, period, type, component, status` | `grade REAL → DOUBLE PRECISION`; `submittedAt INTEGER → BIGINT` |
| `notifications` → `public."notifications"` | `id, userId, type, title, message, relatedId` | `read INTEGER → SMALLINT`; `createdAt INTEGER → BIGINT` |
| `programs` → `public."programs"` | `id, name, description, status` | `createdAt INTEGER → BIGINT` |
| `sections` → `public."sections"` | `id, code, name, programId, yearLevel, semesterId, academicYearId, status` | `capacity INTEGER → INTEGER`; `createdAt INTEGER → BIGINT` |
| `semesters` → `public."semesters"` | `id, code, name, academicYearId, status` | `sequence INTEGER → INTEGER`; `createdAt INTEGER → BIGINT` |
| `settings` → `public."settings"` | `id, key, value, type` | `updatedAt INTEGER → BIGINT` |
| `studentCreationBatches` → `public."studentCreationBatches"` | `idempotencyKey, payloadHash, studentIds, sectionDistribution, credentialKeyFingerprint, encryptedCredentials` | `recordCount INTEGER → INTEGER`; `createdAt INTEGER → BIGINT` |
| `studentRegistrationApplications` → `public."studentRegistrationApplications"` | `studentId, programId, yearLevel, semesterId, academicYearId` | `submittedAt INTEGER → BIGINT` |
| `students` → `public."students"` | `id, studentId, userId, firstName, lastName, middleName, suffix, email, password, gender, dob, civilStatus, nationality, religion, educationLevel, previousSchool, lastGrade, contactNumber, address, city, province, zip, fatherName, fatherOccupation, fatherContact, motherName, motherOccupation, motherContact, guardianName, guardianOccupation, guardianContact, guardianRelation, parentName, parentContact, parentAddress, emergencyName, emergencyContact, emergencyAddress, emergencyRelation, placeOfBirth, barangay, parentRelationship, status, reviewNote, region` | `submittedAt, reviewedAt, firstLoginAt, lastLoginAt INTEGER → BIGINT` |
| `subjectOfferings` → `public."subjectOfferings"` | `id, subjectId, academicYearId, semesterId, sectionId, facultyId, schedule, room, status` | `capacity INTEGER → INTEGER`; `createdAt INTEGER → BIGINT` |
| `subjects` → `public."subjects"` | `id, code, title, description` | `units INTEGER → INTEGER` |
| `users` → `public."users"` | `id, userId, username, email, password, firstName, lastName, middleName, role, status, temporaryPassword` | `createdAt, firstLoginAt, lastLoginAt INTEGER → BIGINT` |

`TEXT → TEXT` also applies to every source text field even where the target column has a check, unique, primary-key, or foreign-key constraint. `INTEGER → INTEGER` preserves ordinary integer values; source-constrained 0/1 flags use `SMALLINT` plus their source checks, while `faculty_evaluations.questionnaireDraftSaved` remains `INTEGER` because it has no source check; epoch-millisecond values use `BIGINT`. `activityLogs.createdAt` is the exception: despite its SQLite `INTEGER` declaration, its stored values and application writes are ISO-8601 strings, so PostgreSQL uses `TIMESTAMPTZ`. No source field is mapped to an identity/serial column.

## Keys, constraints, indexes, defaults, and nullability

- The prepared DDL retains each source primary key, foreign key, delete action, unique constraint, named index, check constraint, and declared default. The exact relationship and index inventory is recorded in the [audit](POSTGRESQL_MIGRATION_AUDIT.md); the SQL file expresses them as PostgreSQL constraints/indexes.
- All source unique rules are represented, including nullable columns in `grades(studentId, subjectOfferingId, period, type)`. PostgreSQL's normal unique behavior with NULLs is compatible with SQLite's unique-index behavior; confirm with integration tests.
- All source foreign keys have matching delete behavior. `studentRegistrationApplications.programId`, `.semesterId`, and `.academicYearId` use `NO ACTION`, matching SQLite's default behavior.
- A PostgreSQL primary key implies `NOT NULL`, even though SQLite reports `notnull=0` for some single-column `TEXT PRIMARY KEY` fields. The current source was checked read-only and has no null primary-key values.
- Nullable non-key fields remain nullable. Defaults are preserved without turning nullable columns into required columns. In particular, `announcements.pinned` remains nullable with default 0.
- The source has no autoincrement/serial columns or ID sequences. IDs are text and are supplied by the application; there are no sequences to synchronize after import.
- The live index `idx_evaluation_participation_student` is `(evaluationId, studentId)`, while `backend/db.js` declares `(studentId, evaluationId)`. Reviewed query predicates support keeping the live order: all lookups filter by `evaluationId`, including one evaluation-only predicate. The prepared DDL follows the live order; confirm with representative PostgreSQL query plans before deployment.
- The live `evaluation_period_questions.questionType` column has default `rating` but no CHECK constraint. The current `backend/db.js` initializer declares a rating-only check, while its additive column migration does not add one. Application validation and writes are rating-only, and all 49 live values are `rating`; the validation report recommends adding the check deliberately to the final PostgreSQL DDL. The prepared DDL remains faithful to the live catalog pending review of that correction.
- See the [PostgreSQL schema validation report](POSTGRESQL_SCHEMA_VALIDATION_REPORT.md) for isolated DDL execution results, discrepancy analysis, and remaining compatibility risks.
- The duplicate evaluation response indexes and lookup indexes that duplicate unique indexes are retained in the draft DDL so no source index is silently omitted.

## Sensitive and zero-row table handling

`studentCreationBatches` is included although the live table has zero rows and no foreign keys or non-primary-key indexes. Its source columns are:

`idempotencyKey TEXT PRIMARY KEY`, `payloadHash TEXT NOT NULL`, `studentIds TEXT NOT NULL`, `sectionDistribution TEXT NOT NULL`, `recordCount INTEGER NOT NULL`, `createdAt INTEGER NOT NULL`, `credentialKeyFingerprint TEXT`, and `encryptedCredentials TEXT`.

The encrypted credential field is copied byte-for-byte as text by a future importer. It must not be decrypted, logged, or exposed in migration previews. All other zero-row source tables are also present in the DDL and in the planned import.

## Type and runtime compatibility risks

1. **Quoted camelCase identifiers:** PostgreSQL folds unquoted identifiers to lowercase. Backend queries must quote existing mixed-case names (and mixed-case `AS` aliases); otherwise they will fail or change API response keys.
2. **SQLite affinity vs PostgreSQL types:** SQLite can hold values of differing storage classes in a column. PostgreSQL enforces target types. A migration preflight must check actual values for conversion errors before any import. Preserve epoch-millisecond values as `BIGINT`; validate and parse `activityLogs.createdAt` ISO-8601 strings as `TIMESTAMPTZ`. See the [activity log timestamp compatibility report](ACTIVITY_LOG_TIMESTAMP_COMPATIBILITY_REPORT.md).
3. **Epoch values:** Timestamps are currently epoch milliseconds, not SQL timestamps. Mapping to `BIGINT` preserves application behavior but keeps date arithmetic in application logic.
4. **Numbers:** `REAL` grades map to `DOUBLE PRECISION`. PostgreSQL `BIGINT` and aggregate `COUNT(*)` values may arrive from `pg` as strings; epoch-millisecond fields and API count fields need safe, explicit conversion back to the existing JSON number shape.
5. **Booleans:** Source-constrained integer flags remain numeric `SMALLINT`; `questionnaireDraftSaved` remains `INTEGER` because it has no source check. Switching flags to PostgreSQL `BOOLEAN` would alter query operators and JSON response types.
6. **Strings and collation:** `COLLATE NOCASE` is SQLite-specific; matching and ordering behavior can differ. The relevant queries need an explicit PostgreSQL-compatible expression/collation and behavior tests.
7. **SQL syntax and parameter binding:** `?`, `PRAGMA`, `INSERT OR IGNORE`, and SQLite startup/schema-management behavior need deliberate Phase 3 conversion. Existing upserts must be checked against their PostgreSQL conflict targets.
8. **Transactions:** All statements inside a transaction must use one checked-out `pg` client, not separate pool queries.

## ID preservation and data strategy

- Preserve all source text IDs verbatim; do not generate replacements or derive sequences.
- Preserve `users.password` and `students.password` hash strings unchanged; do not reset or re-hash passwords.
- Preserve every record from all 29 tables, including the marked mock/test rows. The source currently contains the test dataset described in the audit; no filters are part of this approved scope.
- Preserve NULLs, defaults already materialized in source rows, statuses, timestamps, JSON-like text, attendance values, and academic history.
- Do not overwrite or delete destination data. A future importer must preview source counts and target conflicts, stop if destination conflicts exist, and require explicit approval before insert.

## Required Phase 3 backend changes

No application code was changed in this preparation. Phase 3 will need changes in:

- `backend/db.js`: replace SQLite connection/helpers with `pg.Pool`; add parameterized query functions, client-bound transactions, health check, graceful shutdown, and migrations separated from startup data generation/reconciliation.
- `backend/index.js`: convert route queries to quoted PostgreSQL identifiers and `$n` placeholders; review `COLLATE NOCASE`, string matching, conflict statements, aggregate result types, and response aliases; keep JWT, authorization, and API responses intact.
- `backend/faculty-evaluations.js`: convert evaluation SQL, transaction handling, and `INSERT OR IGNORE` behavior while retaining privacy and eligibility rules.
- `backend/grades/finalization.js`: update generated SQL to PostgreSQL identifiers/placeholders.
- `backend/seed-test-data.mjs` and `backend/audit-test-data.mjs`: decide whether to retain SQLite-only fixtures or adapt their helpers; never run seed scripts as part of data migration.
- `backend/tests/*.test.mjs`: keep current isolated SQLite tests as appropriate and add PostgreSQL integration tests against an isolated test database. Replace SQLite-only PRAGMA assertions with PostgreSQL catalog/integrity checks in PostgreSQL tests.
- `backend/package.json` and `backend/.env.example`: add/document `pg` and server-only `DATABASE_URL` after implementation approval. Keep database credentials out of frontend/mobile environment variables.

The web and mobile applications should continue using the same Express API. Their local/offline attendance SQLite store remains unchanged.
