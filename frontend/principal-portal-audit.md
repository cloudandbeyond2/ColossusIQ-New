# Principal portal audit

All five findings have been addressed. After the fixes, the dashboard and all 46 registered modules passed the [render tests](tests/principal-render.test.ts). The original Chrome audit covered all 41 modules available to the engineering principal. Follow-up browser checks focused on the affected pages.

## Fixes and verification

1. **Placement Analytics** now uses college readiness and drive records for the [report](src/lib/api/mock/placement-analytics-store.ts) and [CSV](src/components/portal/bespoke/placement-analytics.tsx). All five tabs opened in Chrome. The college showed one ready student out of seven and 46 offers across drives. Offers do not establish the number of unique students placed or their accepted salaries. Department filters apply to readiness. Drive totals are college-wide.
2. **User Management** uses [role assignment IDs](src/lib/data/postgres/records.ts) for distinct rows and actions. Both USR-1003 links opened their respective roles in Chrome. The [adapter test](tests/principal-assignments.test.ts) uses a simulated database client. Account fields remain shared across roles.
3. **Security Settings** now [revokes college sessions](src/lib/auth/college-sessions.ts) including the principal's own session on the next protected request. University admin sessions remain active. The [isolated API test](tests/principal-fixes.test.ts) verified rejection of the old cookie, fresh sign-in eligibility and isolation between colleges. The live control was inspected without triggering it.
4. **Dashboard** links all eight [cards](src/components/portal/institution-home.tsx) independently of Quick Access, subject to module permissions. All eight engineering destinations were present in Chrome and the dashboard render test.
5. **Course Management and Clinical Rotations** [load all pages](src/lib/api/record-pages.ts) for totals, search and exports. Both loaders passed tests with 101 records over three pages. The live engineering portal showed 16 courses, 15 active.

## Coverage

The browser column records the original signed-in route checks. “Opened” means Chrome displayed the page without an obvious page-level error. The follow-up render tests used signed test sessions, the app's GET handler and in-memory data. They check initial loading and rendering. Individual forms, actions and exports need separate testing.

| Module | Route | Browser | Finding |
|---|---|---|---|
| Student Fees | `/institution/student-fees` | Opened | — |
| Notice Board | `/institution/notice-board` | Opened | — |
| Course Management | `/institution/course-management` | Opened | Fixed (5) |
| Academic Calendar | `/institution/academic-calendar` | Opened | — |
| CBCS & Electives | `/institution/cbcs-electives` | Test data only | — |
| Clinical Rotations | `/institution/clinical-rotations` | Test data only | Fixed (5) |
| OSCE & Skills Lab | `/institution/osce` | Test data only | — |
| Teaching Hospital | `/institution/hospital-dashboard` | Test data only | — |
| NMC / Council Compliance | `/institution/nmc-compliance` | Test data only | — |
| Exam Prep Studio | `/institution/exam-prep-studio` | Opened | — |
| Current Affairs Desk | `/institution/current-affairs-desk` | Opened | — |
| Question Bank | `/institution/question-bank` | Opened | — |
| AI Course Studio | `/institution/ai-course-studio` | Opened | — |
| Issued Certificates | `/institution/issued-certificates` | Opened | — |
| Certificate Authority | `/institution/certificate-authority` | Opened | — |
| Campus Events | `/institution/events` | Opened | — |
| AI Event Generator | `/institution/event-generator` | Opened | — |
| Clubs | `/institution/clubs` | Opened | — |
| Sports | `/institution/sports` | Opened | — |
| Course Roadmap | `/institution/course-roadmap` | Opened | — |
| Students | `/institution/students` | Opened | — |
| Skill Intelligence | `/institution/department-skills` | Opened | — |
| Student Success & Early Warning | `/institution/early-warning` | Opened | — |
| Placement Readiness Board | `/institution/placement-board` | Opened | — |
| Placement Analytics | `/institution/placement-analytics` | Opened | Fixed (1) |
| Student Admissions | `/institution/admissions` | Opened | — |
| Admission Insights | `/institution/admission-insights` | Opened | — |
| College Website | `/institution/college-website` | Opened | — |
| Photo Gallery | `/institution/gallery` | Opened | — |
| Staff Management | `/institution/staff` | Opened | — |
| Roles & Permissions | `/institution/roles-permissions` | Opened | — |
| Departments | `/institution/departments` | Opened | — |
| Analytics & BI | `/institution/bi-analytics` | Opened | — |
| Institutional Knowledge (RAG) | `/institution/knowledge-base` | Opened | — |
| Policy Assistant | `/institution/policy-assistant` | Opened | — |
| Reports | `/institution/reports` | Opened | — |
| NAAC Accreditation Readiness | `/institution/naac-readiness` | Opened | — |
| AICTE Compliance | `/institution/aicte-compliance` | Opened | — |
| Branding & White Label | `/institution/branding` | Opened | — |
| Notification Rules | `/institution/notifications-config` | Opened | — |
| Integrations & Setup | `/institution/integrations` | Opened | — |
| Curriculum Studio | `/institution/curriculum` | Opened | — |
| User Management | `/institution/users` | Opened | Fixed (2) |
| Agent Store | `/institution/agent-store` | Opened | — |
| Audit Log | `/institution/audit-log` | Opened | — |
| Security Settings | `/institution/security-settings` | Opened | Fixed (3) |

CBCS & Electives is available to Arts & Science and Management. The engineering account correctly received a 404. Clinical Rotations, OSCE, Teaching Hospital and NMC Compliance require a medical stream.

## Test evidence and limits

- Final regression run passed 1,015 tests with zero failures. The 16 PostgreSQL CRUD and integration tests were skipped because no disposable database was configured for the run.
- All 69 focused checks passed. TypeScript and git diff whitespace checks passed. The four updated portal components have lint warnings but no lint errors. Existing explicit-any lint errors remain in the shared API router and mock API tests.
- Live checks used read-only navigation. No live submissions, deletions, messages, payments or session revocations were performed. Navigation may update recent pages. PostgreSQL write tests require a disposable database.
