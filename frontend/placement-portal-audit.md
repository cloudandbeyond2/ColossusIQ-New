# Placement Officer portal test report

## Retest on 28 December 2026

All four original findings were addressed. The 14 selected Vitest suites passed all 232 tests across the main run and a separate rerun of the principal suite. Its branding test needed a longer timeout for a DNS lookup. Ten new regression tests are in `tests/placement-portal.test.ts`.

| Finding | Change and verification |
| --- | --- |
| Student writes | Placement Officers can view and export the directory. Chrome showed no import, create, edit or delete controls. All four write operations returned 403 in API tests. The principal creation test passed. |
| Missing data | The dashboard displays a dash when completed drives lack package data or no interviews were recorded. A completed ₹5–9 LPA drive produced a ₹7 LPA average based on the package midpoint. |
| Active drives | The dashboard counts drives with Open status. The draft, open and completed states produced 0, 1 and 0 respectively. A draft still appears in the upcoming schedule. |
| Demo roster | The placement directory and reports use the same memory cohort as the board. Tests compared student IDs and scores for COL-1001 and COL-1002 and verified that COL-1006 retains its directory when Placement is disabled. Missing demo section and CGPA values display as dashes. |

In Chrome, the dashboard and ten modules fit 1280 and 390 pixel widths. The directory and board each exported 14 rows, the filtered shortlist exported three, and the placement report counted 14 active students. Drive and employer creation, editing, deletion and CSV exports passed. Job posting, report compilation and download, analytics export, and target persistence after reload passed. Alumni, certificates and notices received page-load and layout checks.

Run the selected suites with `npm test -- tests/placement tests/drives tests/employers tests/jobs tests/alumni tests/learning tests/mock-api tests/portal-fixes-regression tests/role-badge tests/notice-board tests/principal-portal-thorough tests/records-api --maxWorkers=2 --minWorkers=1 --testTimeout=180000`.

The retest used an isolated Next.js development server and in-memory data. No disposable PostgreSQL database was configured. The remaining coverage limits below still apply.

## Original audit on 24 December 2026

The initial test used a temporary copy of the frontend, Next.js development mode, Chrome, and the memory backend for COL-1001. The configured network database was left untouched.

### Original findings

1. **Review student write permissions before release.** Sign in as Placement Officer and open Students. Import and Add Student are visible. In `src/lib/auth/roles.ts:94` the role has student read access and placement management. In `src/lib/api/mock/router.ts:2544–2632` the student handler accepts read access as sufficient for import, create, update and delete. Confirm the intended permissions and enforce a distinct write check if these actions are restricted. This finding comes from UI and source review. Student writes were not attempted.
2. **Average Package can display a value without completed drives.** Start with no completed drives and open Home. The card showed ₹7.4 LPA with a median benchmark caption. In `src/lib/api/mock/placement-home.ts:69` a missing average falls back to the highest package or a fixed figure. Show an unavailable state and label benchmarks separately. The interview average also has a fixed fallback of 68 when participation is zero, observed in source only.
3. **A draft counts as active.** Schedule one future draft with no open drives. Home showed 1 Active Campus Drive and 0 open for registration. The card uses the upcoming count in `src/lib/api/mock/placement-home.ts:76`. Label the metric Upcoming or use the open count.
4. **Demo student counts disagree.** The readiness board showed 14 students, including 3 ready. Students and a newly generated placement report showed zero. The memory directory in `src/lib/api/mock/students-store.ts` seeds only COL-1006. Recheck against a populated test database before drawing conclusions about production.

### Original checks

| Area | Result |
| --- | --- |
| Automated tests | 180 passed across 10 suites, including shared portal tests. The placement home, analytics, drives, employers and jobs suites contributed 32 tests. |
| Access | Placement Officer login and demo MFA succeeded. Anonymous drive access redirected to login and the API returned 401. Sign-out restored 401. Missing placement module returned 404. Admin access showed Access denied on repeat after a development proxy 500 during first compilation. |
| Layout | Home and all ten linked modules opened at 1280×720 and were resized to 390×844. No document-level horizontal overflow. |
| Drives and employers | Empty submissions blocked. Created, reloaded, exported, edited and deleted synthetic records. Both CSVs contained the saved row. The draft showed 14 eligible students. |
| Job Matching | Published Test Engineer, ₹5–8 LPA, SQL and Python. The listing showed 3 eligible students. |
| Readiness | CSV had 14 data rows before filtering and 3 after selecting Placement ready. |
| Analytics | Exported CSV, changed average package target from 10.5 to 11.5 LPA and verified after reload. |
| Reports | Generated a placement report for AY 2026–27 and downloaded a nonempty CSV. |
| Other modules | Opened Students, Notice Board, Alumni Network and Issued Certificates. Coverage here was limited to page loading and displayed content. |

### Original automated checks

`npm test -- tests/placement tests/drives tests/employers tests/jobs tests/alumni tests/learning tests/mock-api tests/portal-fixes-regression tests/role-badge --maxWorkers=2 --minWorkers=1`

## Remaining coverage

Use an isolated PostgreSQL test database for persistence, student records and cross-role workflows. Browser checks did not cover every action, including live MFA, notice delivery, report scheduling, PDF output, student imports, alumni requests and certificate verification. Mobile checks used viewport resizing only. Other browsers and production performance were not tested. Google Fonts were unavailable during this run, so layout checks used fallback fonts.
