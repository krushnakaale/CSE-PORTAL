# TGPCET CSE demonstration dataset

The generator defaults to a dry run. The write target is the dedicated cse_portal_demo database. Its loopback connection is independent of the portal connection and can be overridden with DEMO_MONGODB_URI. All accounts are fictional and use example.com. The snapshot date is December 7, 2026.

| Records | Full | Small |
| --- | ---: | ---: |
| Accounts | 380 | 38 |
| Student master | 360 | 30 |
| Semester history | 300 | 20 |
| Subjects | 48 | 24 |
| Teaching allocations and weekly timetable slots | 96 each | 48 each |
| Class and batch coordinators | 36 | 18 |
| Subject enrollments | 2,520 | 210 |
| Attendance | 18,360 | 420 |
| Assignments and submissions | 72 / 1,272 | 18 / 78 |
| Examination results | 1,500 | 120 |
| CMS drafts and revisions | 295 each | 61 each |
| Notifications, feedback and enquiries | 150 / 40 / 15 | 24 / 6 / 4 |
| Event registrations | 60 | 8 |
| Import history and audit entries | 3 each | 3 each |
| Appearance preferences | 380 | 38 |

Both profiles include two academic years, six semesters, two divisions and three designations. The full profile contains 30 different students per semester and division. Current odd cohorts use 2026–27. Completed even cohorts retain 2025–26 schedules and records, with the 2026–27 even-semester configurations marked upcoming. The small profile uses six current odd-semester groups. Lunch is the unscheduled 13:00–14:00 period. Attendance uses the supported present, absent and authorized leave values.

Full-profile content includes 20 events, 20 achievements, 12 research records, 25 notices, 24 projects, 30 gallery illustrations, 60 fictional practice-placement records, 20 downloads, six infrastructure records, 18 fictional faculty profiles, and 60 study-material records in Downloads. Academic course codes and credits are illustrative. The existing portal uses Downloads for study materials, so these entries link to a bundled sample rubric with subject metadata. Grades use the portal's demonstration scale. Verified institutional GPA, mark sheets, attendance-late status and returned submissions require application support.

## Execution

~~~powershell
& backend/.venv/Scripts/python.exe backend/seed_demo_data.py --dry-run
& backend/.venv/Scripts/python.exe backend/seed_demo_data.py --profile full --apply --confirm
& backend/.venv/Scripts/python.exe backend/seed_demo_data.py --profile full --verify
~~~

Batch IDs are tgpcet-2026-27-v2-full and tgpcet-2026-27-v2-small. On first apply, enter the demo password in the hidden terminal prompt or supply DEMO_SEED_PASSWORD through the process environment. Pending accounts require the application's OTP flow, and Admin and HOD must enroll MFA. The seed sends no messages or OTPs.

Full-profile usernames include demo_admin, demo_hod, faculty AT000001 through AT000018, and students TBCS26001 through TBCS26360. The first faculty account and the first student in each cohort are active examples. AT000018 is pending activation.

New accounts use 6–8 digit passwords with at least four different digits. The portal rejects sequential samples. Passwords already set on an earlier demo batch still work.

Reset one batch using the selected profile and --reset-demo --confirm. Cleanup matches both the demo-origin tag and batch ID in the dedicated database. User-created demo records stay outside the selector and can still reference removed seed records. Remote demo access requires --confirm-atlas and a URI for the same dedicated database.

## Excel fixtures

[Six Excel workbooks](demo-excel/) include three normal imports and three deliberate validation cases. They use frozen styled headers, text-formatted identifiers and a separate Instructions sheet. Normal registration rows use IDs outside the seeded ranges. Teaching allocation rows reference actual seeded faculty and subjects.

## Verification

Both profiles passed offline validation of schemas, unique account and cohort identifiers, subject and faculty relationships, timetable conflicts, attendance dates, assignment and submission ownership, result ownership and grades, and local file references. All six Excel files passed a round-trip through the portal spreadsheet parser. The initial dedicated local database check found zero collections.

After approval, the full profile populated 26,294 tagged records. Live database verification passed and a second apply inserted zero records. Against the seeded configuration, the workbook validators accepted all 6 student, 3 faculty and 7 allocation rows. Each validation-test file produced one accepted row, one duplicate and one invalid row. This check performed no Excel imports.

Read-only queries against the generated dataset verified Divisions A and B separately. Each tested student received seven matching timetable slots, four published assignments, four personal published results and seven calculated attendance summaries. The faculty query rejected submissions for a different instructor's assignment. Admin and HOD analytics returned the same database-derived 380 accounts and 18,360 attendance entries. These checks used the application query functions. Browser authentication was exercised in disposable test fixtures separately.

The separate local demo server is available at [Demo sign-in](http://127.0.0.1:8001/login). The Docker-style FastAPI static entry point serves the current frontend build and uses the dedicated local demo database. The original localhost development server continues to use its original database. CMS records were applied as drafts.
