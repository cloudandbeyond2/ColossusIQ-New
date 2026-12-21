import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { groupedModules, inNav, modulesForRole } from "@/config/modules";
import { can, ROLE_META, ROLE_PERMISSIONS } from "@/lib/auth/roles";
import type { SessionPayload } from "@/lib/auth/session";
import type { RoleHome } from "@/lib/api/schemas";
import { dispatch } from "@/lib/api/mock/router";
import { resetModuleAccessMemory, saveDisabledPairs } from "@/lib/module-access";
import { resetNoticesMemory } from "@/lib/api/mock/notice-store";
import { resetAgentStoreMemory } from "@/lib/api/mock/agent-store";
import { resetBillingMemory } from "@/lib/billing/store";
import { allowedWhileLocked, accessState, clearAccessCache } from "@/lib/billing/dues";
import { withRequestContext } from "@/lib/data";

function sessionFor(college: string, overrides: Partial<SessionPayload> = {}): SessionPayload {
  return {
    sub: `demo-institution-${college}`,
    role: "institution",
    name: college === "COL-1006" ? "Dr. R. Meenakshi, MD" : "Dr. Lakshmi Sundaram",
    tenant: "uni-tntu",
    college,
    mfa: true,
    exp: 9_999_999_999,
    ...overrides,
  };
}

const engPrincipal = sessionFor("COL-1001");
const artsPrincipal = sessionFor("COL-1002");
const mgmtPrincipal = sessionFor("COL-1004");
const medPrincipal = sessionFor("COL-1006");
const adminSession: SessionPayload = {
  sub: "demo-admin",
  role: "admin",
  name: "Dr. R. Chandrasekar",
  tenant: "uni-tntu",
  college: "all",
  mfa: true,
  exp: 9_999_999_999,
};
const facultySession: SessionPayload = {
  sub: "demo-faculty-COL-1001",
  role: "faculty",
  name: "Dr. Meena Raghavan",
  tenant: "uni-tntu",
  college: "COL-1001",
  department: "Computer Science & Engineering",
  mfa: true,
  exp: 9_999_999_999,
};
const studentSession: SessionPayload = {
  sub: "demo-student-COL-1001",
  role: "student",
  name: "Anand Kumar",
  tenant: "uni-tntu",
  college: "COL-1001",
  mfa: true,
  exp: 9_999_999_999,
};

const call = (
  s: SessionPayload,
  method: string,
  path: string,
  body?: unknown,
  query: Record<string, string> = {},
) => dispatch(method, path.split("/"), body, s, new URLSearchParams(query));

afterEach(() => {
  resetModuleAccessMemory();
  resetNoticesMemory();
  resetAgentStoreMemory();
  resetBillingMemory();
  clearAccessCache();
});

describe("Principal Portal — Thorough End-to-End Verification", () => {
  describe("1. Role, Permissions & Module Registry Coverage", () => {
    it("defines Principal permissions accurately and excludes Super Admin platform-only powers", () => {
      expect(ROLE_META.institution.label).toBe("College Principal");
      const perms = ROLE_PERMISSIONS.institution;
      expect(perms).toContain("admissions:manage");
      expect(perms).toContain("staff:manage");
      expect(perms).toContain("users:manage");
      expect(perms).toContain("department:manage");
      expect(perms).toContain("courses:manage");
      expect(perms).toContain("certificates:authorize");
      expect(perms).toContain("knowledge:manage");
      expect(perms).toContain("website:manage");
      expect(perms).toContain("audit:read");
      expect(perms).toContain("institution:analytics");

      expect(can("institution", "colleges:manage")).toBe(false);
      expect(can("institution", "tenant:manage")).toBe(false);
      expect(can("institution", "ai:governance")).toBe(false);
      expect(can("institution", "billing:manage")).toBe(false);
    });

    it("maps all 46 Principal modules into navigation groups", () => {
      const mods = modulesForRole("institution");
      expect(mods.length).toBe(46);
      const navItems = groupedModules("institution").flatMap((g) => g.items);
      expect(navItems.length).toBe(mods.length);
      for (const m of mods) {
        expect(inNav("institution", m.slug, false)).toBe(true);
      }
    });

    it("opens every single Principal module GET endpoint across applicable streams", async () => {
      const MODULE_GET: Record<string, string> = {
        "student-fees": "fees/college",
        "notice-board": "notice-board",
        "course-management": "records/courses",
        "academic-calendar": "academic-calendar",
        "cbcs-electives": "cbcs-electives",
        "clinical-rotations": "records/rotations",
        osce: "osce",
        "hospital-dashboard": "hospital/overview",
        "nmc-compliance": "nmc-compliance",
        "exam-prep-studio": "prep-content",
        "current-affairs-desk": "current-affairs",
        "question-bank": "records/questions",
        "ai-course-studio": "learning-courses",
        "issued-certificates": "certificates",
        "certificate-authority": "certificate-desk",
        events: "modules/events",
        "event-generator": "event-plans",
        clubs: "clubs",
        sports: "sports",
        "course-roadmap": "course-roadmap",
        students: "students",
        "department-skills": "department-skills",
        "early-warning": "early-warning",
        "placement-board": "placement/board",
        "placement-analytics": "placement-analytics",
        admissions: "records/admissions",
        "admission-insights": "modules/admission-insights",
        "college-website": "modules/college-website",
        gallery: "records/gallery",
        staff: "modules/staff",
        "roles-permissions": "roles-permissions",
        departments: "records/departments",
        "bi-analytics": "analytics/bi",
        "knowledge-base": "knowledge/documents",
        "policy-assistant": "policy",
        reports: "reports",
        "naac-readiness": "modules/naac-readiness",
        "aicte-compliance": "aicte-compliance",
        branding: "modules/branding",
        "notifications-config": "modules/notifications-config",
        integrations: "integrations",
        curriculum: "curriculum",
        users: "records/users",
        "agent-store": "agents/store",
        "audit-log": "audit/recent",
        "security-settings": "modules/security-settings",
      };

      for (const mod of modulesForRole("institution")) {
        if (mod.slug === "college-website") continue; // served directly by /api/v1/website in route.ts
        const ep = MODULE_GET[mod.slug];
        expect(ep, `Missing endpoint mapping for ${mod.slug}`).toBeDefined();

        let s = engPrincipal;
        if (mod.streams?.includes("medical")) s = medPrincipal;
        else if (mod.streams?.includes("artsScience")) s = artsPrincipal;
        else if (mod.streams?.includes("management")) s = mgmtPrincipal;

        const res = await call(s, "GET", ep!);
        expect(res.status, `${mod.slug} -> GET ${ep}`).toBe(200);
      }
    });
  });

  describe("2. Dynamic Command Center (Home) Across Streams", () => {
    it("serves distinct stream-aware home dashboards for Engineering, Arts & Science, Management, and Medical colleges", async () => {
      for (const [label, s] of [
        ["Engineering", engPrincipal],
        ["Arts & Science", artsPrincipal],
        ["Management", mgmtPrincipal],
        ["Medical", medPrincipal],
      ] as const) {
        const res = await call(s, "GET", "home/institution");
        expect(res.status, label).toBe(200);
        const h = res.body as RoleHome;
        expect(h.greeting).toContain("Command Center");
        expect(h.college?.id).toBe(s.college);
        expect(h.kpis).toHaveLength(8);
        expect(h.charts).toHaveLength(2);
        expect(h.insights.length).toBeGreaterThan(0);
        expect(h.departments?.length).toBeGreaterThan(0);
      }
    });
  });

  describe("3. Core Institutional CRUD & Workflows", () => {
    it("manages Admissions lifecycle (create, list, update status, delete) scoped to college", async () => {
      const created = await call(engPrincipal, "POST", "records/admissions", {
        data: {
          fullName: "Praveen Kumar R",
          dob: "2007-05-14",
          gender: "Male",
          email: "praveen.r@example.com",
          phone: "9876543210",
          city: "Chennai",
          state: "Tamil Nadu",
          board: "State Board",
          hscPercent: 94.2,
          entranceScore: 191,
          program: "B.E. Computer Science & Engineering",
          quota: "Government",
          category: "BC",
          scholarship: true,
          hostel: false,
          guardianName: "Ramesh K",
          guardianPhone: "9840123456",
          guardianOccupation: "Teacher",
          status: "Applied",
          documents: ["10th mark sheet", "12th mark sheet"],
          notes: "Principal test entry",
        },
      });
      expect(created.status).toBe(201);
      const rec = created.body as { id: string; version: number; status: string };
      expect(rec.status).toBe("Applied");

      const updated = await call(engPrincipal, "PUT", `records/admissions/${rec.id}`, {
        data: {
          fullName: "Praveen Kumar R",
          dob: "2007-05-14",
          gender: "Male",
          email: "praveen.r@example.com",
          phone: "9876543210",
          city: "Chennai",
          state: "Tamil Nadu",
          board: "State Board",
          hscPercent: 94.2,
          entranceScore: 191,
          program: "B.E. Computer Science & Engineering",
          quota: "Government",
          category: "BC",
          scholarship: true,
          hostel: false,
          guardianName: "Ramesh K",
          guardianPhone: "9840123456",
          guardianOccupation: "Teacher",
          status: "Shortlisted",
          documents: ["10th mark sheet", "12th mark sheet"],
          notes: "Shortlisted by Principal",
        },
        version: rec.version,
      });
      expect(updated.status).toBe(200);
      expect((updated.body as { status: string }).status).toBe("Shortlisted");

      const del = await call(engPrincipal, "DELETE", `records/admissions/${rec.id}`);
      expect(del.status).toBe(200);
    });

    it("manages Staff via bespoke /modules/staff API (create, update, delete)", async () => {
      const created = await call(engPrincipal, "POST", "modules/staff", {
        name: "Dr. Kavitha Subramanian",
        role: "Faculty",
        department: "Computer Science & Engineering",
        email: "kavitha.s@ait.edu.in",
        phone: "9840112233",
        status: "Active",
        qualifications: "Ph.D. (CSE)",
      });
      expect(created.status).toBe(200);
      const staffRec = (created.body as { staff: { id: string } }).staff;
      expect(staffRec.id).toBeTruthy();

      const upd = await call(engPrincipal, "PUT", `modules/staff/${staffRec.id}`, {
        status: "On Leave",
        role: "HOD",
      });
      expect(upd.status).toBe(200);

      // Cross-college principal cannot delete or update COL-1001 staff
      expect((await call(artsPrincipal, "PUT", `modules/staff/${staffRec.id}`, { status: "Active" })).status).toBe(404);
      expect((await call(artsPrincipal, "DELETE", `modules/staff/${staffRec.id}`)).status).toBe(404);

      const del = await call(engPrincipal, "DELETE", `modules/staff/${staffRec.id}`);
      expect(del.status).toBe(200);
    });

    it("manages Users and prevents Principal from creating University Super Admin accounts", async () => {
      const list = await call(engPrincipal, "GET", "records/users", undefined, { pageSize: "20" });
      expect(list.status).toBe(200);

      const badGrant = await call(engPrincipal, "POST", "records/users", {
        data: {
          fullName: "Escalation Test",
          email: "esc@ait.edu.in",
          role: "University Super Admin",
          status: "Active",
          mfaRequired: true,
          ssoOnly: false,
        },
      });
      expect(badGrant.status).toBe(422);

      const okCreate = await call(engPrincipal, "POST", "records/users", {
        data: {
          fullName: "Test Dept Coordinator",
          email: "coord.principal.test@ait.edu.in",
          role: "Faculty",
          department: "Computer Science & Engineering",
          status: "Invited",
          mfaRequired: true,
          ssoOnly: false,
          notes: "Added by Principal",
        },
      });
      expect(okCreate.status).toBe(201);
      const userRec = okCreate.body as { id: string };
      expect((await call(engPrincipal, "DELETE", `records/users/${userRec.id}`)).status).toBe(200);
    });

    it("manages Events, Clubs, Sports, and Academic Calendar", async () => {
      // Events
      const ev = await call(engPrincipal, "POST", "modules/events", {
        title: "Principal Innovation Conclave",
        category: "Seminar",
        date: "2026-12-20",
        venue: "Main Auditorium",
        expectedAttendance: 300,
        status: "Draft",
      });
      expect(ev.status).toBe(201);
      const evId = (ev.body as { id: string }).id;
      expect((await call(engPrincipal, "PUT", `modules/events/${evId}`, { status: "Published" })).status).toBe(200);
      expect((await call(artsPrincipal, "DELETE", `modules/events/${evId}`)).status).toBe(404);
      expect((await call(engPrincipal, "DELETE", `modules/events/${evId}`)).status).toBe(200);

      // Clubs
      const club = await call(engPrincipal, "POST", "clubs", {
        name: "Quantum Computing Society",
        category: "Technical",
        lead: "Anand Kumar",
        facultyAdvisor: "Dr. Meena Raghavan",
        meetingSchedule: "Fridays 4 PM",
        description: "Student quantum algorithms club.",
      });
      expect(club.status).toBe(200);
      const newClub = club.body as { id: string; name: string };
      expect(newClub.name).toBe("Quantum Computing Society");
      expect((await call(engPrincipal, "PUT", `clubs/${newClub.id}`, { meetingSchedule: "Thursdays 4 PM" })).status).toBe(200);
      expect((await call(engPrincipal, "DELETE", `clubs/${newClub.id}`)).status).toBe(200);

      // Sports
      const sport = await call(engPrincipal, "POST", "sports", {
        sport: "Badminton",
        team: "AIT Shuttlers",
        coach: "Coach Murugan",
        captain: "Karthik Raja",
        event: "Inter-College Championship",
        venue: "Indoor Stadium",
        status: "Trials open",
      });
      expect(sport.status).toBe(200);
      const sportItem = sport.body as { id: string; team: string };
      expect(sportItem.team).toBe("AIT Shuttlers");
      expect((await call(engPrincipal, "DELETE", `sports/${sportItem.id}`)).status).toBe(200);

      // Academic Calendar
      const cal = await call(engPrincipal, "POST", "academic-calendar", {
        title: "Convocation Rehearsal",
        date: "2026-12-28",
        endDate: "2026-12-28",
        time: "10:00 AM",
        tag: "Milestone",
        department: "All Departments",
        venue: "Main Auditorium",
        description: "Mandatory for graduands",
        audience: "Students",
        notify: true,
      });
      expect(cal.status).toBe(200);
      const calItem = cal.body as { id: string; title: string };
      expect(calItem.title).toBe("Convocation Rehearsal");
      expect((await call(engPrincipal, "PUT", `academic-calendar/${calItem.id}`, { description: "Updated venue" })).status).toBe(200);
      expect((await call(engPrincipal, "DELETE", `academic-calendar/${calItem.id}`)).status).toBe(200);
      expect((await call(engPrincipal, "POST", "academic-calendar/sync-events")).status).toBe(200);
    });
  });

  describe("4. Certificate Authority, Notice Board & Student Fees", () => {
    it("allows Principal to update certificate design, issue awards, approve requests, and revoke", async () => {
      const desk = await call(engPrincipal, "GET", "certificate-desk");
      expect(desk.status).toBe(200);

      const designSave = await call(engPrincipal, "PUT", "certificate-desk/profile", {
        collegeName: "Anna Institute of Technology",
        affiliation: "Affiliated to Tamil Nadu Technical University",
        address: "Guindy, Chennai, Tamil Nadu",
        contact: "Phone 044-2235-7000",
        accreditation: "NAAC A+ · AICTE Approved",
        motto: "Excellence in Engineering",
        logoRef: "",
        sealRef: "",
        signatureRef: "",
        principalName: "Dr. Lakshmi Sundaram",
        principalDesignation: "Principal",
        theme: "royal",
      });
      expect(designSave.status).toBe(200);

      // Faculty submits a request; Principal approves it
      const reqRes = await call(facultySession, "POST", "certificate-desk/awards", {
        kind: "appreciation",
        recipientName: "Anand Kumar",
        recipientSub: null,
        recipientDetail: "Department of Computer Science & Engineering",
        reason: "Awarded for outstanding capstone project architecture and symposium coordination.",
        eventName: "Annual Tech Symposium 2026",
        eventDate: "2026-10-15",
      });
      expect(reqRes.status).toBe(201);
      const pendingId = (reqRes.body as { id: string; status: string }).id;
      expect((reqRes.body as { status: string }).status).toBe("Pending");

      const approve = await call(engPrincipal, "POST", `certificate-desk/awards/${pendingId}/approve`, {
        note: "Approved by Principal",
      });
      expect(approve.status).toBe(200);
      expect((approve.body as { status: string }).status).toBe("Issued");

      // Principal issues direct merit certificate and revokes it
      const direct = await call(engPrincipal, "POST", "certificate-desk/awards", {
        kind: "merit",
        recipientName: "Divya R",
        recipientSub: null,
        recipientDetail: "Department of Computer Science & Engineering",
        reason: "Secured First Rank in Semester 5 examinations across the entire CSE cohort.",
        eventName: "Academic Honors 2026",
        eventDate: "2026-10-20",
      });
      expect(direct.status).toBe(201);
      const issued = direct.body as { id: string; status: string };
      expect(issued.status).toBe("Issued");

      const revoke = await call(engPrincipal, "POST", `certificate-desk/awards/${issued.id}/revoke`, {
        note: "Issued to wrong roll number",
      });
      expect(revoke.status).toBe(200);
      expect((revoke.body as { status: string }).status).toBe("Revoked");
    });

    it("enforces Notice Board permissions and visibility for Principal", async () => {
      const post = await call(engPrincipal, "POST", "notice-board", {
        title: "Faculty Senate Meeting",
        body: "All HODs and Professors meet in Board Room at 3 PM.",
        category: "Academic",
        priority: "Important",
        audience: "staff",
        department: "",
        year: 0,
        pinned: true,
        requiresAck: true,
        linkUrl: "",
        expiresOn: null,
      });
      expect(post.status).toBe(201);
      const id = (post.body as { notices: Array<{ id: string }> }).notices[0]!.id;

      const facBoard = (await call(facultySession, "GET", "notice-board")).body as { notices: Array<{ id: string }> };
      expect(facBoard.notices.some((n) => n.id === id)).toBe(true);
      const stuBoard = (await call(studentSession, "GET", "notice-board")).body as { notices: Array<{ id: string }> };
      expect(stuBoard.notices.some((n) => n.id === id)).toBe(false);

      const artsBoard = (await call(artsPrincipal, "GET", "notice-board")).body as { notices: Array<{ id: string }> };
      expect(artsBoard.notices.some((n) => n.id === id)).toBe(false);

      expect((await call(engPrincipal, "DELETE", `notice-board/${id}`)).status).toBe(200);
    });

    it("allows Principal to view Student Fees and send reminders", async () => {
      const res = await call(engPrincipal, "GET", "fees/college");
      expect(res.status).toBe(200);
      const remind = await call(engPrincipal, "POST", "fees/college/remind", {
        students: [],
        message: "Please complete your annual app fee payment before the due date.",
      });
      // Either 200 (if due students exist) or 409 (if no due students have signed in yet)
      expect([200, 409]).toContain(remind.status);
    });
  });

  describe("5. Compliance, Accreditation, Early Warning, Reports & BI", () => {
    it("supports AICTE Compliance workflows for Engineering Principal", async () => {
      const ov = await call(engPrincipal, "GET", "aicte-compliance");
      expect(ov.status).toBe(200);

      const prof = await call(engPrincipal, "PUT", "aicte-compliance/profile", {
        pid: "1-9876543210",
      });
      expect(prof.status).toBe(200);

      const act = await call(engPrincipal, "POST", "aicte-compliance/actions", {
        title: "Fire NOC Annual Renewal",
        category: "Infrastructure & Safety",
        priority: "High",
        assignedTo: "Estate Officer",
        dueDate: "2026-12-31",
        notes: "Required before annual inspection",
      });
      expect(act.status).toBe(200);
      const created = act.body as { id: string; title: string };
      expect(created.title).toBe("Fire NOC Annual Renewal");

      expect((await call(engPrincipal, "PATCH", `aicte-compliance/actions/${created.id}`, { status: "Resolved" })).status).toBe(200);
      expect((await call(engPrincipal, "DELETE", `aicte-compliance/actions/${created.id}`)).status).toBe(200);
    });

    it("supports NAAC Readiness read and PATCH updates", async () => {
      const getRes = await call(engPrincipal, "GET", "modules/naac-readiness");
      expect(getRes.status).toBe(200);
      const data = getRes.body as {
        dimensions: Array<{ name: string; score: number; target: number }>;
      };
      expect(data.dimensions.length).toBeGreaterThan(0);

      const patched = await call(engPrincipal, "PATCH", "modules/naac-readiness", {
        dimensions: data.dimensions.map((d, idx) => (idx === 0 ? { ...d, score: Math.min(100, d.score + 1) } : d)),
        strengths: ["Strong outcome-based curriculum"],
      });
      expect(patched.status).toBe(200);
    });

    it("supports Early Warning & Department Skills interventions", async () => {
      const ew = await call(engPrincipal, "GET", "early-warning");
      expect(ew.status).toBe(200);
      const students = (ew.body as { students: Array<{ id: string; studentName: string }> }).students;
      if (students.length > 0) {
        const s = students[0]!;
        const rev = await call(engPrincipal, "PATCH", `early-warning/reviews/${s.id}`, {
          reviewStatus: "In progress",
          notes: "Principal flagged for mentor check-in",
        });
        expect(rev.status).toBe(200);

        const interv = await call(engPrincipal, "POST", "early-warning/interventions", {
          studentId: s.id,
          studentName: s.studentName,
          strategy: "Counselling Referral",
          facultyLead: "Dr. Lakshmi Sundaram",
          targetDate: "2026-12-25",
          notes: "Review semester attendance",
        });
        expect(interv.status).toBe(200);
      }

      const ds = await call(engPrincipal, "GET", "department-skills");
      expect(ds.status).toBe(200);
      const dsi = await call(engPrincipal, "POST", "department-skills/interventions", {
        title: "Cloud & System Design Bootcamp",
        department: "Computer Science & Engineering",
        batch: "2027",
        targetSkill: "System Design",
        facultyLead: "Dr. Meena Raghavan",
        duration: "4 weeks",
      });
      expect(dsi.status).toBe(200);
    });

    it("generates and schedules Institutional Reports and loads BI Analytics", async () => {
      const bi = await call(engPrincipal, "GET", "analytics/bi");
      expect(bi.status).toBe(200);

      const rep = await call(engPrincipal, "POST", "reports", {
        report: "Principal End-of-Term Audit",
        category: "Institution",
        scope: "Institution",
        period: "2026-27",
      });
      expect(rep.status).toBe(200);
      const created = rep.body as { id: string; report: string };
      expect(created.report).toBe("Principal End-of-Term Audit");
      expect((await call(engPrincipal, "DELETE", `reports/${created.id}`)).status).toBe(200);

      const sched = await call(engPrincipal, "POST", "reports/scheduled", {
        name: "Monthly Principal Digest",
        category: "Institution",
        scope: "Institution",
        frequency: "Monthly",
        recipients: "principal@ait.edu.in",
      });
      expect(sched.status).toBe(200);
      const schedItem = sched.body as { id: string; name: string };
      expect(schedItem.name).toBe("Monthly Principal Digest");
      expect((await call(engPrincipal, "POST", `reports/scheduled/${schedItem.id}/toggle`)).status).toBe(200);
      expect((await call(engPrincipal, "DELETE", `reports/scheduled/${schedItem.id}`)).status).toBe(200);
    });
  });

  describe("6. Medical & Arts/Science Stream-Specific Modules", () => {
    it("supports Medical stream desks (Teaching Hospital, OSCE, NMC Compliance, Logbook read-only)", async () => {
      const hosp = await call(medPrincipal, "GET", "hospital/overview");
      expect(hosp.status).toBe(200);
      const hospDepts = (hosp.body as { departments: Array<{ name: string }> }).departments;
      if (hospDepts.length > 0) {
        expect(
          (
            await call(medPrincipal, "POST", "hospital/census", {
              department: hospDepts[0]!.name,
              opd: 420,
              ipdAdmissions: 45,
              occupiedBeds: 120,
              surgeries: 12,
              deliveries: 6,
            })
          ).status,
        ).toBe(200);
      } else {
        const added = await call(medPrincipal, "POST", "hospital/departments", {
          name: "General Medicine",
          category: "Medicine & Allied",
          hod: "Dr. R. Prakash, MD",
          teachingBeds: 150,
          icuBeds: 20,
          cbmeTargetCases: 12,
          units: ["Unit I", "Unit II"],
        });
        expect(added.status).toBe(200);
      }

      const osce = await call(medPrincipal, "GET", "osce");
      expect(osce.status).toBe(200);
      const station = await call(medPrincipal, "POST", "osce/stations", {
        title: "Cranial Nerve Examination",
        department: "General Medicine",
        domain: "Physical Exam",
        durationMinutes: 10,
        totalMarks: 20,
        passMarks: 12,
        nmcCompetencyCode: "IM 1.1",
        room: "Skills Lab B",
        manikinEquipment: "Standardized Patient & Penlight",
        criticalStepRequired: true,
        criticalStepDescription: "Check pupillary light reflex safely",
        checklist: [
          { step: "Inspect facial symmetry", maxMarks: 5, isCritical: false, category: "Preparation" },
          { step: "Test pupillary light reflex", maxMarks: 10, isCritical: true, category: "Execution" },
          { step: "Explain findings clearly", maxMarks: 5, isCritical: false, category: "Communication" },
        ],
      });
      expect(station.status).toBe(200);

      expect((await call(medPrincipal, "GET", "nmc-compliance")).status).toBe(200);
      expect((await call(medPrincipal, "POST", "nmc-compliance/committees/seed")).status).toBe(200);

      expect((await call(medPrincipal, "GET", "competency-logbook")).status).toBe(200);
      expect(
        (
          await call(medPrincipal, "POST", "competency-logbook/competencies", {
            items: [{ code: "GM 1.1", description: "Test", department: "General Medicine", level: "K" }],
          })
        ).status,
      ).toBe(403);
    });

    it("supports Arts & Science stream CBCS Electives management", async () => {
      const cbcs = await call(artsPrincipal, "GET", "cbcs-electives");
      expect(cbcs.status).toBe(200);
      const created = await call(artsPrincipal, "POST", "cbcs-electives/courses", {
        code: "UOE499",
        title: "Environmental Sustainability & Policy",
        offeringDepartment: "Economics",
        semester: 4,
        category: "Generic Elective (GE)",
        credits: 3,
        seatsTotal: 60,
        instructor: "Dr. N. Bharathi",
        schedule: "Tue/Thu 2 PM",
        syllabusSummary: "Interdisciplinary sustainability policy elective.",
      });
      expect(created.status).toBe(200);
    });
  });

  describe("7. Knowledge Base, Policy Assistant, Branding, Security & Agents", () => {
    it("grounds Policy Assistant strictly in approved Knowledge Base documents", async () => {
      const doc = await call(engPrincipal, "POST", "knowledge/documents", {
        title: "Principal Attendance Circular 2026",
        type: "Regulation",
        owner: "Principal Office",
        scope: "Institution-wide",
        text: "Students must maintain 75% attendance. Medical condonation of 10% may be granted by the Principal.",
        approve: true,
      });
      expect(doc.status).toBe(201);

      const ask = await call(engPrincipal, "POST", "policy/ask", {
        question: "What is the medical condonation limit for attendance?",
      });
      expect(ask.status).toBe(200);
      const body = ask.body as { turn: { answer: string; citations: unknown[]; grounded: boolean } };
      expect(body.turn.answer.length).toBeGreaterThan(10);
      expect(body.turn.citations.length).toBeGreaterThan(0);
    });

    it("manages Branding, Security Settings, and Agent Store", async () => {
      const badColor = await call(engPrincipal, "PUT", "modules/branding", {
        values: { primary: "not-a-color" },
      });
      expect(badColor.status).toBe(422);

      const goodBrand = await call(engPrincipal, "PUT", "modules/branding", {
        values: { name: "Anna Institute of Technology", primary: "#1D4ED8", subdomain: "ait.colossusiq.edu.in" },
      });
      expect(goodBrand.status).toBe(200);
      expect((await call(engPrincipal, "POST", "branding/dns-verify", { domain: "ait.colossusiq.edu.in" })).status).toBe(200);
      expect((await call(engPrincipal, "POST", "branding/reset")).status).toBe(200);

      expect((await call(engPrincipal, "PUT", "modules/security-settings", { values: { session: "45 minutes", mfa: true } })).status).toBe(200);
      expect((await call(engPrincipal, "GET", "security/policy")).body).toEqual({ idleMinutes: 45 });
      expect((await call(engPrincipal, "POST", "security/scan")).status).toBe(200);
      expect((await call(engPrincipal, "POST", "security/revoke-sessions")).status).toBe(200);

      const store = (await call(engPrincipal, "GET", "agents/store")).body as {
        agents: Array<{ id: string; locked: boolean; enabled: boolean }>;
      };
      const nonCore = store.agents.find((a) => !a.locked);
      const core = store.agents.find((a) => a.locked);
      if (nonCore) {
        expect((await call(engPrincipal, "PUT", "agents/store", { agent: nonCore.id, enabled: false })).status).toBe(200);
        expect((await call(engPrincipal, "PUT", "agents/store", { agent: nonCore.id, enabled: true })).status).toBe(200);
      }
      if (core) {
        expect((await call(engPrincipal, "PUT", "agents/store", { agent: core.id, enabled: false })).status).toBe(400);
      }
    });
  });

  describe("8. Privilege Boundaries, Module Control & Academic-Year Fee Lock", () => {
    it("blocks Principal from Super Admin-only endpoints", async () => {
      expect((await call(engPrincipal, "GET", "university/overview")).status).toBe(403);
      expect((await call(engPrincipal, "GET", "platform-health")).status).toBe(403);
      expect((await call(engPrincipal, "GET", "billing/overview")).status).toBe(403);
      expect((await call(engPrincipal, "PUT", "module-control", { disabled: [] })).status).toBe(403);
      expect((await call(engPrincipal, "PUT", "ai-providers/gemini", { enabled: true })).status).toBe(403);
      expect((await call(engPrincipal, "PUT", "integrations/email", { provider: "smtp", enabled: false, values: {}, secrets: {}, clear: [] })).status).toBe(403);
      expect((await call(engPrincipal, "POST", "records/colleges", { data: { name: "Fake" } })).status).toBe(403);
    });

    it("enforces Module Control disabling for Principal", async () => {
      await saveDisabledPairs(["clubs|institution", "reports|institution"], "Test Admin");
      expect((await call(engPrincipal, "GET", "clubs")).status).toBe(403);
      expect((await call(engPrincipal, "GET", "modules/bi-analytics")).status).toBe(200);
    });

    it("applies academic-year fee lock to Principal when college is not cleared and lockStaff is enabled", async () => {
      const y = new Date().getUTCFullYear();
      const ay = `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
      const setRes = await call(adminSession, "PUT", "billing/settings", {
        academicYear: ay,
        yearStart: `${y - 1}-06-01`,
        dueDate: `${y - 1}-07-31`,
        graceDays: 15,
        reminderDays: 15,
        currency: "INR",
        autoLock: true,
        lockStaff: true,
        fees: { "Campus Starter": 500, "Campus Pro": 1000, "University Enterprise": 1500 },
      });
      expect(setRes.status).toBe(200);

      const lock = await withRequestContext({ scope: engPrincipal.college, sub: engPrincipal.sub, readOnly: true }, () =>
        accessState(engPrincipal),
      );
      expect(lock.locked).toBe(true);
      expect(lock.reason).toBe("college_uncleared");
      expect(allowedWhileLocked(["notice-board"], "institution")).toBe(true);
      expect(allowedWhileLocked(["admissions"], "institution")).toBe(false);
    });

    it("documents cross-college isolation check on PUT /students/:id (tenancy check)", async () => {
      // STU-5101 belongs to COL-1006 (Madurai Medical College).
      // COL-1001 Principal should NOT be able to mutate or delete STU-5101!
      const putRes = await call(engPrincipal, "PUT", "students/STU-5101", { name: "Tampered Name" });
      expect([403, 404]).toContain(putRes.status);
    });
  });
});
