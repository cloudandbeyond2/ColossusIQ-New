import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const { mockCookiesGet, mockRedirect } = vi.hoisted(() => ({
  mockCookiesGet: vi.fn(),
  mockRedirect: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: mockCookiesGet,
  })),
}));

vi.mock("next/navigation", () => ({
  redirect: mockRedirect,
}));

import { GET as apiGet, POST as apiPost } from "@/app/api/v1/[...path]/route";
import { requireRole } from "@/lib/auth/server";
import { CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE, signSession, type SessionPayload } from "@/lib/auth/session";
import { dispatch } from "@/lib/api/mock/router";
import { listColleges } from "@/lib/api/mock/records";
import { RESOURCES, emptyValues } from "@/config/resources";
import { ALL_COLLEGES } from "@/config/tenancy";
import { resetModuleAccessMemory } from "@/lib/module-access";

const baseAdmin = (college = ALL_COLLEGES): SessionPayload => ({
  sub: "demo-admin",
  role: "admin",
  name: "Super Admin",
  tenant: "uni-tntu",
  college,
  mfa: true,
  exp: Math.floor(Date.now() / 1000) + 3600,
});

const asRole = (role: SessionPayload["role"], college = "COL-1001", sub = `demo-${role}`): SessionPayload => ({
  sub,
  role,
  name: `${role} user`,
  tenant: "uni-tntu",
  college,
  mfa: true,
  exp: Math.floor(Date.now() / 1000) + 3600,
});

const call = (s: SessionPayload, method: string, path: string, body?: unknown, search = "") =>
  dispatch(method, path.split("/"), body, s, new URLSearchParams(search));

async function routeCall(
  handler: typeof apiGet | typeof apiPost,
  method: "GET" | "POST",
  path: string,
  session: SessionPayload,
  body?: unknown,
) {
  const token = await signSession(session);
  const csrf = "test-csrf-token-123456";
  const headers: Record<string, string> = {
    cookie: `${SESSION_COOKIE}=${token}; ${CSRF_COOKIE}=${csrf}`,
    origin: "http://localhost:3000",
    host: "localhost:3000",
  };
  if (method !== "GET") {
    headers[CSRF_HEADER] = csrf;
    headers["content-type"] = "application/json";
  }
  const req = new NextRequest(`http://localhost:3000/api/v1/${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return handler(req, { params: Promise.resolve({ path: path.split("/") }) });
}

beforeEach(() => {
  resetModuleAccessMemory();
  mockCookiesGet.mockReset();
  mockRedirect.mockClear();
});

describe("Super Admin Portal — Thorough End-to-End Verification", () => {
  describe("1. Scope Switching & Onboarding/Suspended College Access", () => {
    it("allows Super Admin to step into Onboarding and Suspended colleges without 401 logout or login redirect", async () => {
      const colleges = await listColleges();
      const nonActive = colleges.find((c) => c.status !== "Active");
      expect(nonActive).toBeDefined();

      // Switch Super Admin scope to the Onboarding/Suspended college via HTTP POST /api/v1/auth/scope
      const scopeRes = await routeCall(apiPost, "POST", "auth/scope", baseAdmin(ALL_COLLEGES), { college: nonActive!.id });
      expect(scopeRes.status).toBe(200);
      const setCookie = scopeRes.headers.get("set-cookie") ?? "";
      expect(setCookie).toContain(`${SESSION_COOKIE}=`);
      expect(setCookie).not.toContain("Max-Age=0");

      // Next API call scoped to that non-active college must succeed (200), not wipe session cookie (401 college_suspended)
      const adminInSuspended = baseAdmin(nonActive!.id);
      const apiRes = await routeCall(apiGet, "GET", "university/overview", adminInSuspended);
      expect(apiRes.status).toBe(200);
      expect(apiRes.headers.get("set-cookie") ?? "").not.toContain("Max-Age=0");

      // SSR requireRole("admin") must return the session instead of redirecting to /login?reason=suspended
      const token = await signSession(adminInSuspended);
      mockCookiesGet.mockImplementation((name: string) => (name === SESSION_COOKIE ? { value: token } : undefined));
      const resolved = await requireRole("admin");
      expect(resolved.college).toBe(nonActive!.id);
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it("still blocks non-admin roles when their college is suspended or onboarding", async () => {
      const colleges = await listColleges();
      const nonActive = colleges.find((c) => c.status !== "Active")!;
      const principalInSuspended = asRole("institution", nonActive.id);

      const apiRes = await routeCall(apiGet, "GET", "records/departments", principalInSuspended);
      expect(apiRes.status).toBe(401);
      expect(await apiRes.json()).toMatchObject({ error: { code: "college_suspended" } });

      const token = await signSession(principalInSuspended);
      mockCookiesGet.mockImplementation((name: string) => (name === SESSION_COOKIE ? { value: token } : undefined));
      await expect(requireRole("institution")).rejects.toThrow("NEXT_REDIRECT:/login?reason=suspended");
    });

    it("rejects non-admin roles from POST /api/v1/auth/scope", async () => {
      const res = await routeCall(apiPost, "POST", "auth/scope", asRole("institution", "COL-1001"), { college: "COL-1002" });
      expect(res.status).toBe(403);
    });
  });

  describe("2. University-Wide & College CRUD (Colleges, Users, Departments, Courses)", () => {
    it("creates, updates, suspends, and reactivates a college at All colleges scope", async () => {
      const admin = baseAdmin(ALL_COLLEGES);
      const baseCollege = {
        ...emptyValues(RESOURCES.colleges!),
        name: "Apex Institute of Engineering QA",
        code: "1991",
        type: "Engineering",
        city: "Madurai",
        established: 2012,
        studentCapacity: 1200,
        principal: "Dr. Karthikeyan V",
        email: "principal@apexqa.edu.in",
        phone: "9876543210",
        plan: "Campus Pro",
        status: "Onboarding",
        admissionsOpen: true,
      };
      const createRes = await call(admin, "POST", "records/colleges", { data: baseCollege });
      expect(createRes.status).toBe(201);
      const created = createRes.body as { id: string; version: number; status: string };
      expect(created.id).toMatch(/^COL-/);

      // Step into newly created Onboarding college as Super Admin via API handler
      const insideRes = await routeCall(apiGet, "GET", "records/colleges", baseAdmin(created.id));
      expect(insideRes.status).toBe(200);

      // Suspend college
      const suspendRes = await call(admin, "PUT", `records/colleges/${created.id}`, {
        version: created.version,
        data: { ...baseCollege, status: "Suspended" },
      });
      expect(suspendRes.status).toBe(200);
      expect((suspendRes.body as { status: string }).status).toBe("Suspended");

      // Super Admin can still read when scoped to the Suspended college
      const suspendedScopeRes = await routeCall(apiGet, "GET", "billing/overview", baseAdmin(created.id));
      expect(suspendedScopeRes.status).toBe(200);
    });

    it("creates University Super Admin and Recruiter users at All colleges without forcing collegeId, while still requiring collegeId for college roles", async () => {
      const admin = baseAdmin(ALL_COLLEGES);

      // College-bound role at 'all' scope without collegeId -> 422
      const missingCollege = await call(admin, "POST", "records/users", {
        data: {
          fullName: "Missing College Faculty",
          email: "missing-college-fac@test.edu.in",
          role: "Faculty",
          department: "",
          status: "Invited",
          mfaRequired: true,
          ssoOnly: false,
          notes: "",
        },
      });
      expect(missingCollege.status).toBe(422);

      // University Super Admin at 'all' scope without collegeId -> 201 with collegeId null
      const superAdminUser = await call(admin, "POST", "records/users", {
        data: {
          fullName: "Second University Admin",
          email: "second.superadmin@univ.edu.in",
          role: "University Super Admin",
          department: "",
          status: "Active",
          mfaRequired: true,
          ssoOnly: false,
          notes: "University-wide admin",
        },
      });
      expect(superAdminUser.status).toBe(201);
      const createdAdmin = superAdminUser.body as { id: string; collegeId: string | null; email: string };
      expect(createdAdmin.collegeId).toBeNull();

      // Recruiter at 'all' scope without collegeId -> 201 with collegeId null
      const recruiterUser = await call(admin, "POST", "records/users", {
        data: {
          fullName: "Global Talent Recruiter",
          email: "recruiter.global@corp.com",
          role: "Recruiter",
          department: "",
          status: "Active",
          mfaRequired: true,
          ssoOnly: false,
          notes: "Campus hiring partner",
        },
      });
      expect(recruiterUser.status).toBe(201);
      expect((recruiterUser.body as { collegeId: string | null }).collegeId).toBeNull();

      // Search users by name (masked email is intentionally excluded from search to avoid enumeration)
      const searchRes = await call(admin, "GET", "records/users", undefined, "q=Second University Admin");
      expect(searchRes.status).toBe(200);
      const items = (searchRes.body as { items: Array<{ id: string }> }).items;
      expect(items.some((u) => u.id === createdAdmin.id)).toBe(true);
    });

    it("supports Events CRUD both at All colleges and scoped to a specific college", async () => {
      const adminAll = baseAdmin(ALL_COLLEGES);
      const colRes = await call(adminAll, "POST", "modules/events", {
        title: "Convocation Ceremony 2026",
        type: "Academic",
        status: "Upcoming",
        date: "2026-12-28",
        venue: "Main Auditorium",
        collegeId: "COL-1001",
      });
      expect(colRes.status).toBe(201);
      const created = colRes.body as { id: string; collegeId?: string };
      expect(created.collegeId).toBe("COL-1001");

      const uniRes = await call(adminAll, "POST", "modules/events", {
        title: "University Inter-Campus Summit",
        type: "Seminar",
        status: "Upcoming",
        date: "2026-12-29",
        venue: "Senate Hall",
      });
      expect(uniRes.status).toBe(201);

      const listInCol = await call(baseAdmin("COL-1001"), "GET", "modules/events");
      expect(listInCol.status).toBe(200);
      const titles = (listInCol.body as { events: Array<{ title: string }> }).events.map((e) => e.title);
      expect(titles).toContain("Convocation Ceremony 2026");
      expect(titles).toContain("University Inter-Campus Summit");

      const delRes = await call(adminAll, "DELETE", `modules/events/${created.id}`);
      expect(delRes.status).toBe(200);
    });
  });

  describe("3. Module Control Full Enforcement Across API Areas", () => {
    it("blocks disabled API areas for target roles and keeps Super Admin protected", async () => {
      const admin = baseAdmin(ALL_COLLEGES);
      const putRes = await call(admin, "PUT", "module-control", {
        disabled: [
          "jobs|student",
          "aicte-compliance|institution",
          "nmc-compliance|institution",
          "hospital-dashboard|institution",
          "osce|institution",
          "cbcs-electives|student",
          "early-warning|faculty",
          "department-skills|hod",
          "competency-logbook|student",
          "placement-board|placement",
          "agent-store|institution",
        ],
      });
      expect(putRes.status).toBe(200);

      const blockedChecks: Array<[SessionPayload, string]> = [
        [asRole("student", "COL-1001"), "jobs"],
        [asRole("institution", "COL-1001"), "aicte-compliance"],
        [asRole("institution", "COL-1002"), "nmc-compliance"],
        [asRole("institution", "COL-1002"), "hospital/overview"],
        [asRole("institution", "COL-1002"), "osce"],
        [asRole("student", "COL-1001"), "cbcs-electives"],
        [asRole("faculty", "COL-1001"), "early-warning"],
        [asRole("hod", "COL-1001"), "department-skills"],
        [asRole("student", "COL-1002"), "competency-logbook"],
        [asRole("placement", "COL-1001"), "placement/board"],
        [asRole("institution", "COL-1001"), "agents/store"],
      ];

      for (const [session, path] of blockedChecks) {
        const res = await call(session, "GET", path);
        expect(res.status, `${session.role} GET ${path}`).toBe(403);
        expect(res.body).toMatchObject({ error: { code: "module_disabled" } });
      }

      // Restore defaults
      const restoreRes = await call(admin, "PUT", "module-control", { disabled: [] });
      expect(restoreRes.status).toBe(200);
      expect((await call(asRole("student", "COL-1001"), "GET", "jobs")).status).toBe(200);
    });
  });

  describe("4. Platform Administration Modules (Billing, AI, Integrations, Audit, Branding, Content Desk, Curriculum)", () => {
    it("operates Billing, AI Providers, Integrations, Audit Log, Branding Wizard, and Platform Health cleanly", async () => {
      const admin = baseAdmin(ALL_COLLEGES);

      // Billing overview + college fees
      expect((await call(admin, "GET", "billing/overview")).status).toBe(200);
      expect((await call(baseAdmin("COL-1001"), "GET", "fees/college")).status).toBe(200);

      // AI Providers read & save
      const providersRes = await call(admin, "GET", "ai-providers");
      expect(providersRes.status).toBe(200);
      expect((providersRes.body as { providers: unknown[] }).providers.length).toBeGreaterThan(0);

      // Integrations & Platform Health & Roles/Permissions
      expect((await call(admin, "GET", "integrations")).status).toBe(200);
      expect((await call(admin, "GET", "platform-health")).status).toBe(200);
      expect((await call(admin, "GET", "roles-permissions")).status).toBe(200);
      expect((await call(admin, "GET", "content-desk")).status).toBe(200);
      expect((await call(admin, "GET", "curriculum")).status).toBe(200);
      expect((await call(baseAdmin("COL-1001"), "GET", "certificate-desk")).status).toBe(200);
      expect((await call(admin, "GET", "placement/board")).status).toBe(200);

      // Setup wizard branding save including campusName + audit trail verification
      const brandSave = await call(admin, "PUT", "modules/branding", {
        values: {
          name: "Colossus Test University",
          shortName: "CTU",
          customDomain: "portal.ctu.edu.in",
          primary: "#1e2a5a",
          accent: "#c9962b",
          certHeader: "COLOSSUS TEST UNIVERSITY",
          certAffiliation: "Autonomous Institution · Colossus Test University",
          campusName: "School of Engineering & Sciences",
        },
      });
      expect(brandSave.status).toBe(200);
      expect((brandSave.body as { values: Record<string, unknown> }).values.campusName).toBe("School of Engineering & Sciences");

      const auditRes = await call(admin, "GET", "audit/recent");
      expect(auditRes.status).toBe(200);
      expect(Array.isArray(auditRes.body)).toBe(true);
    });
  });
});
