# Principal portal audit

All five findings have been addressed. After the fixes, the dashboard and all 46 registered modules passed the [render tests](tests/principal-render.test.ts). Browser checks covered all 46 module entry pages across engineering, medical and arts principal accounts. Interaction coverage is partial.

## Fixes and verification

1. **Placement Analytics** now uses college readiness and drive records for the [report](src/lib/api/mock/placement-analytics-store.ts) and [CSV](src/components/portal/bespoke/placement-analytics.tsx). All five tabs opened in Chrome. The college showed one ready student out of seven and 46 offers across drives. Offers do not establish the number of unique students placed or their accepted salaries. Department filters apply to readiness. Drive totals are college-wide.
2. **User Management** uses [role assignment IDs](src/lib/data/postgres/records.ts) for distinct rows and actions. Both USR-1003 links opened their respective roles in Chrome. The [adapter test](tests/principal-assignments.test.ts) uses a simulated database client. Account fields remain shared across roles.
3. **Security Settings** now [revokes college sessions](src/lib/auth/college-sessions.ts) including the principal's own session on the next protected request. University admin sessions remain active. The [isolated API test](tests/principal-fixes.test.ts) verified rejection of the old cookie, fresh sign-in eligibility and isolation between colleges. The live control was inspected without triggering it.
4. **Dashboard** links all eight [cards](src/components/portal/institution-home.tsx) independently of Quick Access, subject to module permissions. All eight engineering destinations were present in Chrome and the dashboard render test.
5. **Course Management and Clinical Rotations** [load all pages](src/lib/api/record-pages.ts) for totals, search and exports. Both loaders passed tests with 101 records over three pages. The live engineering portal showed 16 courses, 15 active.
6. **Course hours** previously accepted a custom value that disappeared on reload. The form now displays the calculated duration as read-only and explains the calculation. A four-credit lab showed 120 hours after saving and reopening.

## Coverage

Each row records the browser checks performed with demo data. Forms listed without a save result were opened for inspection. All eight dashboard cards reached the expected URLs and page headings. The four section links pointed to existing sections.

| Module | Route | Browser checks | Finding |
|---|---|---|---|
| Student Fees | `/institution/student-fees` | Empty state. University fee collection closed | — |
| Notice Board | `/institution/notice-board` | Inbox and sent filters, notice composer | — |
| Course Management | `/institution/course-management` | Search, create, edit, credit-based hours after reload | Fixed (5) |
| Academic Calendar | `/institution/academic-calendar` | Month, list, date controls, filters, event save | — |
| CBCS & Electives | `/institution/cbcs-electives` | Four tabs, category filters, registration window, elective form | — |
| Clinical Rotations | `/institution/clinical-rotations` | Four tabs, case form, new rotation validation | Fixed (5) |
| OSCE & Skills Lab | `/institution/osce` | Five tabs, refresh, station, grading and booking forms | — |
| Teaching Hospital | `/institution/hospital-dashboard` | Tabs, facilities, required fields, saved ward and census, filters, edit, reload | — |
| NMC / Council Compliance | `/institution/nmc-compliance` | Five tabs and action form | — |
| Exam Prep Studio | `/institution/exam-prep-studio` | Question sets, notes, list, grid, new set form | — |
| Current Affairs Desk | `/institution/current-affairs-desk` | Publication filters and new item editor | — |
| Question Bank | `/institution/question-bank` | Refresh, folders and manual question editor | — |
| AI Course Studio | `/institution/ai-course-studio` | New course, existing course details, lessons, assessment and publish screen | — |
| Issued Certificates | `/institution/issued-certificates` | Grade filters on empty register | — |
| Certificate Authority | `/institution/certificate-authority` | Requests, register, design, six types, two recipient modes | — |
| Campus Events | `/institution/events` | List, grid, status filters and create form | — |
| AI Event Generator | `/institution/event-generator` | Five event presets | — |
| Clubs | `/institution/clubs` | Start a club form | — |
| Sports | `/institution/sports` | Registration form | — |
| Course Roadmap | `/institution/course-roadmap` | Empty state. No teaching plans | — |
| Students | `/institution/students` | Required fields, created student and verified row | — |
| Skill Intelligence | `/institution/department-skills` | Tabs, sync and bridge course form | — |
| Student Success & Early Warning | `/institution/early-warning` | Students, analytics, support plans, refresh and plan form | — |
| Placement Readiness Board | `/institution/placement-board` | Refresh and five sort controls | — |
| Placement Analytics | `/institution/placement-analytics` | Five tabs and targets control | Fixed (1) |
| Student Admissions | `/institution/admissions` | Status filters, preview, new, detail, edit, saved note and reopened | — |
| Admission Insights | `/institution/admission-insights` | Refresh and seven funnel stages | — |
| College Website | `/institution/college-website` | Banner, about, contact and campus library | — |
| Photo Gallery | `/institution/gallery` | Status filters, table, new, detail and edit | — |
| Staff Management | `/institution/staff` | Status filters and add staff form | — |
| Roles & Permissions | `/institution/roles-permissions` | Refresh and eight role panels | — |
| Departments | `/institution/departments` | New, detail and edit | — |
| Analytics & BI | `/institution/bi-analytics` | Refresh and four views | — |
| Institutional Knowledge (RAG) | `/institution/knowledge-base` | Three tabs and upload form | — |
| Policy Assistant | `/institution/policy-assistant` | Six topic filters | — |
| Reports | `/institution/reports` | Category filters, generated reports, schedules and both forms | — |
| NAAC Accreditation Readiness | `/institution/naac-readiness` | Saved strength and verified after reload | — |
| AICTE Compliance | `/institution/aicte-compliance` | Refresh, four tabs and action form | — |
| Branding & White Label | `/institution/branding` | Six settings tabs | — |
| Notification Rules | `/institution/notifications-config` | Five tabs including live test screen | — |
| Integrations & Setup | `/institution/integrations` | Eleven provider panels without credentials | — |
| Curriculum Studio | `/institution/curriculum` | Empty state. No published curriculum | — |
| User Management | `/institution/users` | New, detail and edit | Fixed (2) |
| Agent Store | `/institution/agent-store` | Five audience filters | — |
| Audit Log | `/institution/audit-log` | Refresh clicked. No visible change established | — |
| Security Settings | `/institution/security-settings` | Diagnostics returned four passes | Fixed (3) |

CBCS & Electives is available to Arts & Science and Management. The engineering account correctly received a 404. Clinical Rotations, OSCE, Teaching Hospital and NMC Compliance require a medical stream.

## Test evidence and limits

- The combined regression run passed 1,033 tests with zero failures and zero skips. It included 47 page render checks, 23 principal workflow checks, [6 PostgreSQL CRUD tests](tests/postgres-crud.test.ts) and [10 PostgreSQL integration tests](tests/postgres.integration.test.ts).
- After the cleanup, TypeScript passed and ESLint reported zero errors and zero warnings across 649 files. The full suite above ran after the fixes.
- The PostgreSQL tests used a separate local cluster, a fresh database, 35 migrations and test records. The [database constraint tests](db/tests/constraints.sql) also passed on a fresh seed. They run inside a transaction and roll back their data. The temporary cluster was stopped and removed after testing.
- The database tests exposed a certificate verification bug. Verification now uses the original signed student name, so a later profile change cannot invalidate an issued certificate.
- Browser writes used an isolated demo copy. Coverage excludes some nested records, validation paths, exports, uploads, destructive actions, session revocation, live messages, payments, AI generation and external provider calls. Empty states limited the available workflows. These results cannot establish that every control works.
