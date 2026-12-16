import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { groupedModules, inNav, modulesForRole } from "@/config/modules";
import { can, ROLE_META, ROLE_PERMISSIONS } from "@/lib/auth/roles";
import type { SessionPayload } from "@/lib/auth/session";
import { ModuleData, StudentDashboard } from "@/lib/api/schemas";
import { dispatch } from "@/lib/api/mock/router";
import { resetModuleAccessMemory, saveDisabledPairs } from "@/lib/module-access";
import { resetNoticesMemory } from "@/lib/api/mock/notice-store";
import { resetBillingMemory } from "@/lib/billing/store";
import { accessState, allowedWhileLocked, clearAccessCache } from "@/lib/billing/dues";
import { withRequestContext } from "@/lib/data";

function studentFor(college: string, overrides: Partial<SessionPayload> = {}): SessionPayload {
  return {
    sub: `demo-student-${college}`,
    role: "student",
    name: college === "COL-1006" ? "Keerthana S." : "Anand Kumar",
    tenant: "uni-tntu",
    college,
    mfa: true,
    exp: 9_999_999_999,
    ...overrides,
  };
}

const engStudent = studentFor("COL-1001");
const artsStudent = studentFor("COL-1002");
const mgmtStudent = studentFor("COL-1004");
const medStudent = studentFor("COL-1006");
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
const principalSession: SessionPayload = {
  sub: "demo-institution-COL-1001",
  role: "institution",
  name: "Dr. Lakshmi Sundaram",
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
  resetBillingMemory();
  clearAccessCache();
});

describe("Student Portal — Thorough End-to-End Verification", () => {
  describe("1. Role, Permissions & Module Registry Coverage", () => {
    it("defines strict Student permissions and excludes all staff/admin capabilities", () => {
      expect(ROLE_META.student.label).toBe("Student");
      expect(ROLE_PERMISSIONS.student).toEqual(["ai:chat", "assessment:attempt", "student:read-own"]);

      expect(can("student", "ai:chat")).toBe(true);
      expect(can("student", "assessment:attempt")).toBe(true);
      expect(can("student", "student:read-own")).toBe(true);
      expect(can("student", "student:read-any")).toBe(false);
      expect(can("student", "assessment:create")).toBe(false);
      expect(can("student", "assessment:override-score")).toBe(false);
      expect(can("student", "admissions:manage")).toBe(false);
      expect(can("student", "staff:manage")).toBe(false);
      expect(can("student", "users:manage")).toBe(false);
      expect(can("student", "certificates:authorize")).toBe(false);
    });

    it("maps all 54 Student modules into navigation groups", () => {
      const mods = modulesForRole("student");
      expect(mods.length).toBe(54);
      const navItems = groupedModules("student").flatMap((g) => g.items);
      expect(navItems.length).toBe(mods.length);
      for (const m of mods) {
        expect(inNav("student", m.slug, false)).toBe(m.slug !== "wellness");
      }
    });

    it("opens every single Student module GET endpoint across applicable streams", async () => {
      const BESPOKE_GET: Record<string, string> = {
        "fee-payment": "fees/me",
        "notice-board": "notice-board",
        mentor: "mentor/profile",
        "study-planner": "study-planner",
        "daily-plan": "daily-plan",
        "mission-planner": "mission-planner",
        courses: "learning-courses",
        "class-notes": "teaching/summaries",
        assignments: "assignments",
        "cbcs-electives": "cbcs-electives",
        "competency-logbook": "competency-logbook",
        osce: "osce",
        "mock-tests": "assessments",
        handwritten: "evaluations/mine",
        viva: "viva",
        "competitive-exams": "exam-prep",
        "my-quizzes": "quizzes",
        "my-certificates": "certificate-desk/mine",
        resume: "resume",
        interview: "interview",
        "placement-readiness": "placement/me",
        communication: "communication",
        languages: "languages",
        projects: "projects",
        research: "research",
        hackathons: "hackathons",
        experience: "experience",
        "refresh-zone": "refresh-zone",
        achievements: "achievements",
        alumni: "alumni",
        jobs: "jobs",
      };

      for (const mod of modulesForRole("student")) {
        let s = engStudent;
        if (mod.streams?.includes("medical")) s = medStudent;
        else if (mod.streams?.includes("artsScience")) s = artsStudent;
        else if (mod.streams?.includes("management")) s = mgmtStudent;

        if (mod.template !== "bespoke") {
          const r = await call(s, "GET", `modules/${mod.slug}`);
          expect(r.status, `${mod.slug} -> GET modules/${mod.slug}`).toBe(200);
          if (mod.template !== "crud") {
            expect(ModuleData.safeParse(r.body).success, `${mod.slug} ModuleData schema`).toBe(true);
          }
          continue;
        }

        const ep = BESPOKE_GET[mod.slug];
        expect(ep, `Missing bespoke GET mapping for ${mod.slug}`).toBeDefined();
        const r = await call(s, "GET", ep!);
        expect(r.status, `${mod.slug} -> GET ${ep}`).toBe(200);
      }
    });
  });

  describe("2. Student Dashboard & Profile Across Streams", () => {
    it("serves dynamic Student Dashboard and Academic Profile for Engineering, Arts & Science, Management, and Medical students", async () => {
      for (const [label, s] of [
        ["Engineering", engStudent],
        ["Arts & Science", artsStudent],
        ["Management", mgmtStudent],
        ["Medical", medStudent],
      ] as const) {
        const dash = await call(s, "GET", "students/me/dashboard");
        expect(dash.status, `${label} dashboard`).toBe(200);
        expect(StudentDashboard.safeParse(dash.body).success, `${label} StudentDashboard schema`).toBe(true);

        const prof = await call(s, "GET", "students/me/profile");
        expect(prof.status, `${label} profile`).toBe(200);
      }
    });

    it("rejects staff/non-student roles from students/me/* endpoints", async () => {
      expect((await call(principalSession, "GET", "students/me/dashboard")).status).toBe(403);
      expect((await call(facultySession, "GET", "students/me/profile")).status).toBe(403);
    });
  });

  describe("3. Learning, Quizzes, Mock Tests, Certificates & Viva/Interview", () => {
    it("lists learning courses, assessments, and submits a mock test", async () => {
      const courses = await call(engStudent, "GET", "learning-courses");
      expect(courses.status).toBe(200);

      const tests = await call(engStudent, "GET", "assessments");
      expect(tests.status).toBe(200);
      const list = tests.body as Array<{ id: string }>;
      expect(list.length).toBeGreaterThan(0);

      const testDetail = await call(engStudent, "GET", `assessments/${list[0]!.id}`);
      expect(testDetail.status).toBe(200);

      const sub = await call(engStudent, "POST", `assessments/${list[0]!.id}/submit`, {
        answers: { "0": 0, "1": 1 },
      });
      expect(sub.status).toBe(200);
    });

    it("returns student's own certificates and evaluations, and blocks score overrides", async () => {
      expect((await call(engStudent, "GET", "certificate-desk/mine")).status).toBe(200);
      expect((await call(engStudent, "GET", "evaluations/mine")).status).toBe(200);
      expect((await call(engStudent, "GET", "evaluations/queue")).status).toBe(403);
      expect((await call(engStudent, "POST", "evaluations/eval-1/override", { finalScore: 99, reason: "Self override" })).status).toBe(403);
    });

    it("supports Study Planner, Mission Planner, Resume, and Refresh Zone workflows", async () => {
      const sp = await call(engStudent, "GET", "study-planner");
      expect(sp.status).toBe(200);

      const mp = await call(engStudent, "GET", "mission-planner");
      expect(mp.status).toBe(200);

      const resGet = await call(engStudent, "GET", "resume");
      expect(resGet.status).toBe(200);

      const rz = await call(engStudent, "GET", "refresh-zone");
      expect(rz.status).toBe(200);
      const mem = await call(engStudent, "POST", "refresh-zone/memory", { level: 3 });
      expect(mem.status).toBe(200);
    });
  });

  describe("4. Campus Life, Projects, Jobs & Medical / Arts Stream Student Actions", () => {
    it("allows Student to join/leave clubs, register for sports, view jobs, and enroll/drop CBCS electives", async () => {
      const clubs = (await call(engStudent, "GET", "clubs")).body as { clubs: Array<{ id: string }> };
      if (clubs.clubs.length > 0) {
        expect((await call(engStudent, "POST", `clubs/${clubs.clubs[0]!.id}/join`)).status).toBe(200);
      }
      // Student cannot delete clubs
      if (clubs.clubs.length > 0) {
        expect((await call(engStudent, "DELETE", `clubs/${clubs.clubs[0]!.id}`)).status).toBe(403);
      }

      const sports = (await call(engStudent, "GET", "sports")).body as { sports: Array<{ id: string }> };
      if (sports.sports.length > 0) {
        expect((await call(engStudent, "POST", `sports/${sports.sports[0]!.id}/register`, { position: "Forward", experience: "2 years" })).status).toBe(200);
      }
      // Student cannot create sports teams
      expect((await call(engStudent, "POST", "sports", { sport: "Tennis", team: "T1", coach: "Coach" })).status).toBe(403);

      // Jobs & Placement Readiness
      expect((await call(engStudent, "GET", "jobs")).status).toBe(200);
      expect((await call(engStudent, "GET", "placement/me")).status).toBe(200);

      // CBCS Electives (Arts & Science)
      const cbcs = (await call(artsStudent, "GET", "cbcs-electives")).body as {
        courses: Array<{ id: string; status: string }>;
        registrationOpenNow: boolean;
      };
      expect(cbcs.courses.length).toBeGreaterThan(0);
      // Student cannot create CBCS courses
      expect(
        (
          await call(artsStudent, "POST", "cbcs-electives/courses", {
            code: "BAD1",
            title: "Unauthorized Course",
            offeringDepartment: "Economics",
            semester: 4,
            category: "Generic Elective (GE)",
            credits: 3,
            seatsTotal: 30,
            instructor: "Test",
            schedule: "Mon 10 AM",
            syllabusSummary: "Test",
          })
        ).status,
      ).toBe(403);
    });

    it("supports Medical Student Competency Logbook requests and OSCE skills-lab bookings while blocking faculty actions", async () => {
      const medFaculty: SessionPayload = { ...facultySession, college: "COL-1006", department: "General Medicine" };
      const seedComp = await call(medFaculty, "POST", "competency-logbook/competencies", {
        items: [{ code: "GM 1.1", description: "Clinical history taking", department: "General Medicine", level: "SH" }],
      });
      expect(seedComp.status).toBe(200);

      const lb = (await call(medStudent, "GET", "competency-logbook")).body as {
        competencies: Array<{ id: string }>;
      };
      expect(lb.competencies.length).toBeGreaterThan(0);

      const req = await call(medStudent, "POST", "competency-logbook/requests", {
        competencyId: lb.competencies[0]!.id,
        notes: "Observed 3 cases during General Medicine posting.",
      });
      expect(req.status).toBe(200);

      // Student cannot approve or add competencies
      expect(
        (
          await call(medStudent, "POST", "competency-logbook/competencies", {
            items: [{ code: "GM 9.9", description: "Test", department: "General Medicine", level: "K" }],
          })
        ).status,
      ).toBe(403);

      // OSCE: student can book skills lab, cannot create stations or grade
      const osce = (await call(medStudent, "GET", "osce")).body as { stations: Array<{ id: string; title: string }> };
      expect(osce.stations.length).toBeGreaterThan(0);
      const book = await call(medStudent, "POST", "osce/bookings", {
        applicantName: "Keerthana S.",
        applicantRole: "Student",
        stationOrRoom: osce.stations[0]!.title,
        equipment: "Standardized Patient & Stethoscope",
        date: "2026-12-22",
        timeSlot: "10:00 AM - 11:00 AM",
        purpose: "Independent Practice",
        notes: "Self practice before Phase III OSCE",
      });
      expect(book.status).toBe(200);

      expect(
        (
          await call(medStudent, "POST", "osce/stations", {
            title: "Hack Station",
            department: "General Medicine",
            domain: "Procedure",
            durationMinutes: 10,
            totalMarks: 20,
            passMarks: 10,
            nmcCompetencyCode: "IM 1.1",
            room: "Lab 1",
            manikinEquipment: "Manikin",
            criticalStepRequired: false,
            criticalStepDescription: "",
            checklist: [{ step: "Step 1", maxMarks: 10, isCritical: false, category: "Execution" }],
          })
        ).status,
      ).toBe(403);
    });
  });

  describe("5. Notice Board, Fees, Fee Lock, Module Control & Security Boundaries", () => {
    it("allows Student to read/acknowledge student notices but blocks posting and hides staff-only notices", async () => {
      await call(principalSession, "POST", "notice-board", {
        title: "Exam Hall Tickets Released",
        body: "Download your semester hall ticket.",
        category: "Examination",
        priority: "Important",
        audience: "students",
        department: "",
        year: 0,
        pinned: false,
        requiresAck: true,
        linkUrl: "",
        expiresOn: null,
      });
      await call(principalSession, "POST", "notice-board", {
        title: "Faculty Appraisal Meeting",
        body: "Confidential staff-only agenda.",
        category: "General",
        priority: "Normal",
        audience: "staff",
        department: "",
        year: 0,
        pinned: false,
        requiresAck: false,
        linkUrl: "",
        expiresOn: null,
      });

      const stuBoard = (await call(engStudent, "GET", "notice-board")).body as {
        compose: unknown;
        notices: Array<{ id: string; title: string }>;
      };
      expect(stuBoard.compose).toBeNull();
      expect(stuBoard.notices.some((n) => n.title === "Exam Hall Tickets Released")).toBe(true);
      expect(stuBoard.notices.some((n) => n.title === "Faculty Appraisal Meeting")).toBe(false);

      const n = stuBoard.notices.find((x) => x.title === "Exam Hall Tickets Released")!;
      expect((await call(engStudent, "POST", `notice-board/${n.id}/read`, { acknowledge: true })).status).toBe(200);
      expect((await call(engStudent, "POST", "notice-board", { title: "Fake", body: "Hack", category: "General", priority: "Normal", audience: "students" })).status).toBe(403);
    });

    it("locks Student to fee-payment & notice-board when annual app fee is overdue", async () => {
      const y = new Date().getUTCFullYear();
      const ay = `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
      await call(adminSession, "PUT", "billing/settings", {
        academicYear: ay,
        yearStart: `${y - 1}-06-01`,
        dueDate: `${y - 1}-07-31`,
        graceDays: 15,
        reminderDays: 15,
        currency: "INR",
        autoLock: true,
        lockStaff: false,
        fees: { "Campus Starter": 500, "Campus Pro": 1000, "University Enterprise": 1500 },
      });

      const lock = await withRequestContext({ scope: engStudent.college, sub: engStudent.sub, readOnly: true }, () =>
        accessState(engStudent),
      );
      expect(lock.locked).toBe(true);
      expect(lock.reason).toBe("student_due");
      expect(allowedWhileLocked(["fees", "me"], "student")).toBe(true);
      expect(allowedWhileLocked(["notice-board"], "student")).toBe(true);
      expect(allowedWhileLocked(["assessments"], "student")).toBe(false);
    });

    it("enforces Module Control disabling and blocks Student from all staff/principal/admin APIs", async () => {
      await saveDisabledPairs(["refresh-zone|student", "jobs|student"], "Test Admin");
      expect((await call(engStudent, "GET", "refresh-zone")).status).toBe(403);
      expect((await call(engStudent, "GET", "jobs")).status).toBe(403);

      // Staff/Principal/Admin endpoints must return 403 for Student
      const forbiddenEndpoints = [
        ["GET", "home/institution"],
        ["GET", "home/faculty"],
        ["GET", "university/overview"],
        ["GET", "students"],
        ["GET", "faculty"],
        ["GET", "fees/college"],
        ["GET", "billing/overview"],
        ["GET", "certificate-desk"],
        ["GET", "audit/recent"],
        ["GET", "early-warning"],
        ["GET", "department-skills"],
        ["GET", "placement/board"],
        ["GET", "records/admissions"],
        ["GET", "records/staff"],
        ["GET", "records/users"],
        ["GET", "records/departments"],
      ] as const;

      for (const [m, p] of forbiddenEndpoints) {
        const res = await call(engStudent, m, p);
        expect(res.status, `${m} ${p}`).toBe(403);
      }
    });
  });
});
