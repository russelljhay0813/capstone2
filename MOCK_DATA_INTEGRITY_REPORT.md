# Mock Data Integrity Report

- Audit date: 2026-12-01T16:18:42.905Z
- Dataset marker: `[MOCK-DATA:PIAT-SYSTEM-TEST]`
- Scope: marked mock students and their related mock sections/offerings

## Counts

- Students: 180
- Student accounts: 180
- Curriculum records: 223
- Subject offerings: 891
- Enrollments: 4286
- Grades: 3411
- Attendance: 2040
- Academic records: 3337

## Subject Offering Calculation

Expected offerings from actual curriculum-to-section matches: 891.
The expected value is computed as the count of each section's program/year/semester curriculum subjects, across the existing academic-year and semester-linked sections. Duplicate offering groups: 0. Invalid offering-to-curriculum links: 0.

## Integrity Checks

- [PASS] Duplicate subject offerings: 0
- [PASS] Invalid offering curriculum links: 0
- [PASS] Duplicate enrollments: 0
- [PASS] Invalid enrollments: 0
- [PASS] Invalid grades: 0
- [PASS] Grades without enrollment: 0
- [PASS] Duplicate grades: 0
- [PASS] Invalid attendance: 0
- [PASS] Duplicate attendance: 0
- [PASS] Orphan academic records: 0
- [PASS] Unassigned offerings: 0
- [PASS] Offerings without students: 0
- [PASS] Students without subjects: 0

Faculty without mock assignments: 0
Students with no grades: 1
Pending incomplete students without subjects (expected scenario): 10

## Application and UI Findings

## Application and UI Findings

- [PASS] Backend startup: helper imports resolve and the Express API starts on port 4000.
- [PASS] API smoke tests: programs, students, academic structure, offerings, enrollments, grades, attendance, faculty assignments, and faculty class lists returned responses.
- [ISSUE UI-001] Student dashboard subject summary displays 0 offerings / 0 units for a valid approved enrolled student. Direct SQLite shows 8 current enrollments for the tested student, while the frontend requests the default paginated subject-offerings response and does not filter it to the student's current term. This is an application/frontend data-loading issue, not a seed relationship issue.
- [PASS] After clearing stale browser storage and logging in again, the approved mock student reached /dashboard/student.


## Grade Workflow

- draft: 16
- finalized: 3371
- submitted: 24

## Breakdown

| Program | Year level | Semester | Section | Students | Average subjects/student | Enrollments |
|---|---|---|---|---:|---:|---:|
| Diploma in Hospitality Services and Technology | 1st Year | First Semester | A | 2 | 8.00 | 16 |
| Diploma in Hospitality Services and Technology | 1st Year | First Semester | A | 9 | 8.00 | 72 |
| Diploma in Hospitality Services and Technology | 1st Year | First Semester | B | 3 | 8.00 | 24 |
| Diploma in Hospitality Services and Technology | 1st Year | First Semester | B | 9 | 8.00 | 72 |
| Diploma in Hospitality Services and Technology | 1st Year | First Semester | C | 8 | 8.00 | 64 |
| Diploma in Hospitality Services and Technology | 1st Year | First Semester | C | 3 | 8.00 | 24 |
| Diploma in Hospitality Services and Technology | 1st Year | Second Semester | A | 9 | 8.00 | 72 |
| Diploma in Hospitality Services and Technology | 1st Year | Second Semester | B | 9 | 8.00 | 72 |
| Diploma in Hospitality Services and Technology | 1st Year | Second Semester | C | 8 | 8.00 | 64 |
| Diploma in Hospitality Services and Technology | 2nd Year | First Semester | A | 3 | 7.00 | 21 |
| Diploma in Hospitality Services and Technology | 2nd Year | First Semester | A | 6 | 7.00 | 42 |
| Diploma in Hospitality Services and Technology | 2nd Year | First Semester | B | 3 | 7.00 | 21 |
| Diploma in Hospitality Services and Technology | 2nd Year | First Semester | B | 6 | 7.00 | 42 |
| Diploma in Hospitality Services and Technology | 2nd Year | First Semester | C | 6 | 7.00 | 42 |
| Diploma in Hospitality Services and Technology | 2nd Year | First Semester | C | 2 | 7.00 | 14 |
| Diploma in Hospitality Services and Technology | 2nd Year | Second Semester | A | 6 | 7.00 | 42 |
| Diploma in Hospitality Services and Technology | 2nd Year | Second Semester | B | 6 | 7.00 | 42 |
| Diploma in Hospitality Services and Technology | 2nd Year | Second Semester | C | 6 | 7.00 | 42 |
| Diploma in Hospitality Services and Technology | 3rd Year | First Semester | A | 3 | 6.00 | 18 |
| Diploma in Hospitality Services and Technology | 3rd Year | First Semester | A | 3 | 6.00 | 18 |
| Diploma in Hospitality Services and Technology | 3rd Year | First Semester | B | 3 | 6.00 | 18 |
| Diploma in Hospitality Services and Technology | 3rd Year | First Semester | B | 3 | 6.00 | 18 |
| Diploma in Hospitality Services and Technology | 3rd Year | First Semester | C | 3 | 6.00 | 18 |
| Diploma in Hospitality Services and Technology | 3rd Year | First Semester | C | 3 | 6.00 | 18 |
| Diploma in Hospitality Services and Technology | 3rd Year | Second Semester | A | 3 | 6.00 | 18 |
| Diploma in Hospitality Services and Technology | 3rd Year | Second Semester | B | 3 | 6.00 | 18 |
| Diploma in Hospitality Services and Technology | 3rd Year | Second Semester | C | 3 | 6.00 | 18 |
| Diploma in Hospitality Services and Technology | 4th Year | First Semester | A | 3 | 4.00 | 12 |
| Diploma in Hospitality Services and Technology | 4th Year | First Semester | B | 3 | 4.00 | 12 |
| Diploma in Hospitality Services and Technology | 4th Year | First Semester | C | 3 | 4.00 | 12 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 1st Year | First Semester | A | 3 | 7.00 | 21 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 1st Year | First Semester | A | 8 | 7.00 | 56 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 1st Year | First Semester | B | 8 | 7.00 | 56 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 1st Year | First Semester | B | 3 | 7.00 | 21 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 1st Year | First Semester | C | 9 | 7.00 | 63 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 1st Year | First Semester | C | 3 | 7.00 | 21 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 1st Year | Second Semester | A | 8 | 7.00 | 56 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 1st Year | Second Semester | B | 8 | 7.00 | 56 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 1st Year | Second Semester | C | 9 | 7.00 | 63 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 2nd Year | First Semester | A | 5 | 6.00 | 30 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 2nd Year | First Semester | A | 3 | 6.00 | 18 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 2nd Year | First Semester | B | 2 | 6.00 | 12 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 2nd Year | First Semester | B | 6 | 6.00 | 36 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 2nd Year | First Semester | C | 3 | 6.00 | 18 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 2nd Year | First Semester | C | 6 | 6.00 | 36 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 2nd Year | Second Semester | A | 5 | 6.00 | 30 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 2nd Year | Second Semester | B | 6 | 6.00 | 36 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 2nd Year | Second Semester | C | 6 | 6.00 | 36 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 3rd Year | First Semester | A | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 3rd Year | First Semester | A | 2 | 5.00 | 10 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 3rd Year | First Semester | B | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 3rd Year | First Semester | B | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 3rd Year | First Semester | C | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 3rd Year | First Semester | C | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 3rd Year | Second Semester | A | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 3rd Year | Second Semester | B | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 3rd Year | Second Semester | C | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 4th Year | First Semester | A | 3 | 4.00 | 12 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 4th Year | First Semester | B | 3 | 4.00 | 12 |
| Diploma in Industrial Education (Major in Hotel and Restaurant Services) | 4th Year | First Semester | C | 3 | 4.00 | 12 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 1st Year | First Semester | A | 9 | 7.00 | 63 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 1st Year | First Semester | A | 3 | 7.00 | 21 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 1st Year | First Semester | B | 3 | 7.00 | 21 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 1st Year | First Semester | B | 8 | 7.00 | 56 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 1st Year | First Semester | C | 3 | 7.00 | 21 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 1st Year | First Semester | C | 8 | 7.00 | 56 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 1st Year | Second Semester | A | 9 | 6.00 | 54 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 1st Year | Second Semester | B | 8 | 6.00 | 48 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 1st Year | Second Semester | C | 8 | 6.00 | 48 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 2nd Year | First Semester | A | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 2nd Year | First Semester | A | 6 | 5.00 | 30 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 2nd Year | First Semester | B | 5 | 5.00 | 25 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 2nd Year | First Semester | B | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 2nd Year | First Semester | C | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 2nd Year | First Semester | C | 5 | 5.00 | 25 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 2nd Year | Second Semester | A | 6 | 5.00 | 30 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 2nd Year | Second Semester | B | 5 | 5.00 | 25 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 2nd Year | Second Semester | C | 5 | 5.00 | 25 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 3rd Year | First Semester | A | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 3rd Year | First Semester | A | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 3rd Year | First Semester | B | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 3rd Year | First Semester | B | 2 | 5.00 | 10 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 3rd Year | First Semester | C | 2 | 5.00 | 10 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 3rd Year | First Semester | C | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 3rd Year | Second Semester | A | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 3rd Year | Second Semester | B | 2 | 5.00 | 10 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 3rd Year | Second Semester | C | 3 | 5.00 | 15 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 4th Year | First Semester | A | 3 | 4.00 | 12 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 4th Year | First Semester | B | 2 | 4.00 | 8 |
| Diploma in Industrial Education (Major in Multimedia Arts and Design) | 4th Year | First Semester | C | 3 | 4.00 | 12 |
| Diploma in Multimedia Arts and Design | 1st Year | First Semester | A | 8 | 8.00 | 64 |
| Diploma in Multimedia Arts and Design | 1st Year | First Semester | A | 3 | 8.00 | 24 |
| Diploma in Multimedia Arts and Design | 1st Year | First Semester | B | 3 | 8.00 | 24 |
| Diploma in Multimedia Arts and Design | 1st Year | First Semester | B | 9 | 8.00 | 72 |
| Diploma in Multimedia Arts and Design | 1st Year | First Semester | C | 2 | 8.00 | 16 |
| Diploma in Multimedia Arts and Design | 1st Year | First Semester | C | 9 | 8.00 | 72 |
| Diploma in Multimedia Arts and Design | 1st Year | Second Semester | A | 8 | 7.00 | 56 |
| Diploma in Multimedia Arts and Design | 1st Year | Second Semester | B | 9 | 7.00 | 63 |
| Diploma in Multimedia Arts and Design | 1st Year | Second Semester | C | 9 | 7.00 | 63 |
| Diploma in Multimedia Arts and Design | 2nd Year | First Semester | A | 3 | 6.00 | 18 |
| Diploma in Multimedia Arts and Design | 2nd Year | First Semester | A | 5 | 6.00 | 30 |
| Diploma in Multimedia Arts and Design | 2nd Year | First Semester | B | 6 | 6.00 | 36 |
| Diploma in Multimedia Arts and Design | 2nd Year | First Semester | B | 3 | 6.00 | 18 |
| Diploma in Multimedia Arts and Design | 2nd Year | First Semester | C | 3 | 6.00 | 18 |
| Diploma in Multimedia Arts and Design | 2nd Year | First Semester | C | 6 | 6.00 | 36 |
| Diploma in Multimedia Arts and Design | 2nd Year | Second Semester | A | 5 | 6.00 | 30 |
| Diploma in Multimedia Arts and Design | 2nd Year | Second Semester | B | 6 | 6.00 | 36 |
| Diploma in Multimedia Arts and Design | 2nd Year | Second Semester | C | 6 | 6.00 | 36 |
| Diploma in Multimedia Arts and Design | 3rd Year | First Semester | A | 2 | 6.00 | 12 |
| Diploma in Multimedia Arts and Design | 3rd Year | First Semester | A | 3 | 6.00 | 18 |
| Diploma in Multimedia Arts and Design | 3rd Year | First Semester | B | 3 | 6.00 | 18 |
| Diploma in Multimedia Arts and Design | 3rd Year | First Semester | B | 3 | 6.00 | 18 |
| Diploma in Multimedia Arts and Design | 3rd Year | First Semester | C | 3 | 6.00 | 18 |
| Diploma in Multimedia Arts and Design | 3rd Year | First Semester | C | 3 | 6.00 | 18 |
| Diploma in Multimedia Arts and Design | 3rd Year | Second Semester | A | 2 | 5.00 | 10 |
| Diploma in Multimedia Arts and Design | 3rd Year | Second Semester | B | 3 | 5.00 | 15 |
| Diploma in Multimedia Arts and Design | 3rd Year | Second Semester | C | 3 | 5.00 | 15 |
| Diploma in Multimedia Arts and Design | 4th Year | First Semester | A | 2 | 3.00 | 6 |
| Diploma in Multimedia Arts and Design | 4th Year | First Semester | B | 3 | 3.00 | 9 |
| Diploma in Multimedia Arts and Design | 4th Year | First Semester | C | 3 | 3.00 | 9 |
| Diploma in Tourism and Travel Services | 1st Year | First Semester | A | 8 | 7.00 | 56 |
| Diploma in Tourism and Travel Services | 1st Year | First Semester | A | 3 | 7.00 | 21 |
| Diploma in Tourism and Travel Services | 1st Year | First Semester | B | 2 | 7.00 | 14 |
| Diploma in Tourism and Travel Services | 1st Year | First Semester | B | 9 | 7.00 | 63 |
| Diploma in Tourism and Travel Services | 1st Year | First Semester | C | 3 | 7.00 | 21 |
| Diploma in Tourism and Travel Services | 1st Year | First Semester | C | 9 | 7.00 | 63 |
| Diploma in Tourism and Travel Services | 1st Year | Second Semester | A | 8 | 7.00 | 56 |
| Diploma in Tourism and Travel Services | 1st Year | Second Semester | B | 9 | 7.00 | 63 |
| Diploma in Tourism and Travel Services | 1st Year | Second Semester | C | 9 | 7.00 | 63 |
| Diploma in Tourism and Travel Services | 2nd Year | First Semester | A | 6 | 6.00 | 36 |
| Diploma in Tourism and Travel Services | 2nd Year | First Semester | A | 2 | 6.00 | 12 |
| Diploma in Tourism and Travel Services | 2nd Year | First Semester | B | 6 | 6.00 | 36 |
| Diploma in Tourism and Travel Services | 2nd Year | First Semester | B | 3 | 6.00 | 18 |
| Diploma in Tourism and Travel Services | 2nd Year | First Semester | C | 3 | 6.00 | 18 |
| Diploma in Tourism and Travel Services | 2nd Year | First Semester | C | 6 | 6.00 | 36 |
| Diploma in Tourism and Travel Services | 2nd Year | Second Semester | A | 6 | 6.00 | 36 |
| Diploma in Tourism and Travel Services | 2nd Year | Second Semester | B | 6 | 6.00 | 36 |
| Diploma in Tourism and Travel Services | 2nd Year | Second Semester | C | 6 | 6.00 | 36 |
| Diploma in Tourism and Travel Services | 3rd Year | First Semester | A | 3 | 5.00 | 15 |
| Diploma in Tourism and Travel Services | 3rd Year | First Semester | A | 3 | 5.00 | 15 |
| Diploma in Tourism and Travel Services | 3rd Year | First Semester | B | 3 | 5.00 | 15 |
| Diploma in Tourism and Travel Services | 3rd Year | First Semester | B | 3 | 5.00 | 15 |
| Diploma in Tourism and Travel Services | 3rd Year | First Semester | C | 3 | 5.00 | 15 |
| Diploma in Tourism and Travel Services | 3rd Year | First Semester | C | 3 | 5.00 | 15 |
| Diploma in Tourism and Travel Services | 3rd Year | Second Semester | A | 3 | 5.00 | 15 |
| Diploma in Tourism and Travel Services | 3rd Year | Second Semester | B | 3 | 5.00 | 15 |
| Diploma in Tourism and Travel Services | 3rd Year | Second Semester | C | 3 | 5.00 | 15 |
| Diploma in Tourism and Travel Services | 4th Year | First Semester | A | 3 | 3.00 | 9 |
| Diploma in Tourism and Travel Services | 4th Year | First Semester | B | 3 | 3.00 | 9 |
| Diploma in Tourism and Travel Services | 4th Year | First Semester | C | 3 | 3.00 | 9 |

## Faculty Relationship Check

| Faculty | Assigned mock offerings | Enrolled students | Grades | Attendance |
|---|---:|---:|---:|---:|
| Ana Bautista | 41 | 59 | 105 | 0 |
| Arthur Ocampo | 39 | 17 | 224 | 0 |
| Benjamin Salazar | 38 | 18 | 246 | 0 |
| Daniel Tan | 38 | 18 | 240 | 0 |
| Grace Navarro | 36 | 17 | 216 | 0 |
| Jennifer Lim | 36 | 16 | 204 | 0 |
| Jerome Obcemea | 96 | 170 | 248 | 680 |
| Jhay Villamor | 77 | 156 | 134 | 0 |
| Jose Reyes | 45 | 96 | 72 | 0 |
| Justin Gomez | 98 | 170 | 238 | 680 |
| Katrina Mendoza | 24 | 11 | 139 | 0 |
| Loraine Cas | 86 | 170 | 208 | 680 |
| Maria Santos | 80 | 135 | 215 | 0 |
| Mary Rivera | 30 | 14 | 212 | 0 |
| Michael Villanueva | 10 | 6 | 60 | 0 |
| Paolo Mercado | 37 | 18 | 237 | 0 |
| Ramon Garcia | 17 | 19 | 33 | 0 |
| Rosalie Dizon | 27 | 11 | 156 | 0 |
| Sophia Garcia | 36 | 17 | 224 | 0 |

## Interpretation

A non-zero integrity issue is a seed/data problem and should be fixed in the seed. Pending students without subjects are intentional incomplete-registration edge cases. Backend startup or route failures are application/backend problems. Browser rendering or interaction failures are frontend/UI problems. This report does not hide failures behind dashboard values; all counts come from direct SQLite joins.
