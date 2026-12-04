import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { dispatch } from "@/lib/api/mock/router";
import type { SessionPayload } from "@/lib/auth/session";

const admin = (college: string): SessionPayload => ({
  sub: "demo-admin",
  role: "admin",
  name: "Super Admin",
  tenant: "uni-tntu",
  college,
  mfa: true,
  exp: 9e9,
});

const emptyQuery = new URLSearchParams();

describe("Super Admin portal bugfix regressions", () => {
  it("blocks SMS and WhatsApp test dispatches by default before settings are saved", async () => {
    const s = admin("all");
    for (const channel of ["sms", "whatsapp"] as const) {
      const res = await dispatch(
        "POST",
        ["notifications", "test"],
        { title: "Default rule check", body: "Testing default channel", channel, role: "all" },
        s,
        emptyQuery,
      );
      expect(res.status).toBe(200);
      expect((res.body as { delivered: boolean; status: string }).delivered).toBe(false);
      expect((res.body as { status: string }).status).toBe("Blocked");
    }
  });

  it("routes broadcast ('all') test notifications dynamically to the Super Admin portal instead of /institution", async () => {
    const s = admin("all");
    const testRes = await dispatch(
      "POST",
      ["notifications", "test"],
      { title: "Broadcast test QA", body: "Check admin href", channel: "email", role: "all" },
      s,
      emptyQuery,
    );
    expect(testRes.status).toBe(200);
    expect((testRes.body as { delivered: boolean }).delivered).toBe(true);

    const listRes = await dispatch("GET", ["notifications"], undefined, s, emptyQuery);
    expect(listRes.status).toBe(200);
    const items = listRes.body as Array<{ title: string; href?: string }>;
    const created = items.find((n) => n.title === "Broadcast test QA");
    expect(created).toBeDefined();
    expect(created?.href).toBeDefined();
    expect(created?.href).not.toMatch(/^\/institution/);
    expect(created?.href).toMatch(/^\/admin/);
  });

  it("inherits university-wide security settings in POST /api/v1/security/scan when scoped to a college", async () => {
    const allAdmin = admin("all");
    const colAdmin = admin("COL-1001");

    // Save security setting on 'all' scope
    const saveRes = await dispatch(
      "PUT",
      ["modules", "security-settings"],
      { values: { mfa: true, training: true } },
      allAdmin,
      emptyQuery,
    );
    expect(saveRes.status).toBe(200);

    const scanRes = await dispatch("POST", ["security", "scan"], {}, colAdmin, emptyQuery);
    expect(scanRes.status).toBe(200);
    const findings = (scanRes.body as { findings: string[] }).findings;
    expect(findings.some((f) => f.includes("Tenant data is allowed for model fine-tuning"))).toBe(true);

    // Restore default training=false
    await dispatch("PUT", ["modules", "security-settings"], { values: { mfa: true, training: false } }, allAdmin, emptyQuery);
  });

  it("persists role and Inactive status updates via PUT /api/v1/modules/staff/:id and requires collegeId at 'all' scope", async () => {
    const allAdmin = admin("all");
    const colAdmin = admin("COL-1001");

    const missingCollege = await dispatch(
      "POST",
      ["modules", "staff"],
      { name: "No College Staff", role: "Faculty", department: "CSE" },
      allAdmin,
      emptyQuery,
    );
    expect(missingCollege.status).toBe(422);

    const created = await dispatch(
      "POST",
      ["modules", "staff"],
      {
        name: "QA Regression Staff",
        role: "Admin Staff",
        department: "CSE",
        status: "Active",
        collegeId: "COL-1001",
      },
      allAdmin,
      emptyQuery,
    );
    expect(created.status).toBe(200);
    const id = (created.body as { staff: { id: string } }).staff.id;

    const updated = await dispatch(
      "PUT",
      ["modules", "staff", id],
      { name: "QA Regression Staff", role: "HOD", department: "CSE", status: "Inactive" },
      colAdmin,
      emptyQuery,
    );
    expect(updated.status).toBe(200);

    const list = await dispatch("GET", ["modules", "staff"], undefined, colAdmin, emptyQuery);
    expect(list.status).toBe(200);
    const found = (list.body as { staff: Array<{ id: string; role: string; status: string }> }).staff.find((r) => r.id === id);
    expect(found).toBeDefined();
    expect(found?.role).toBe("HOD");
    expect(found?.status).toBe("Inactive");

    const deleted = await dispatch("DELETE", ["modules", "staff", id], undefined, colAdmin, emptyQuery);
    expect(deleted.status).toBe(200);
  });

  it("scopes GET /api/v1/students to active session college when admin is stepped into a college without ?college=", async () => {
    const col1006Admin = admin("COL-1006");
    const res1006 = await dispatch("GET", ["students"], undefined, col1006Admin, emptyQuery);
    expect(res1006.status).toBe(200);
    const stu1006 = (res1006.body as { students: Array<{ collegeId?: string }> }).students;
    expect(stu1006.length).toBeGreaterThan(0);
    for (const stu of stu1006) {
      expect(stu.collegeId).toBe("COL-1006");
    }

    const col1001Admin = admin("COL-1001");
    const res1001 = await dispatch("GET", ["students"], undefined, col1001Admin, emptyQuery);
    expect(res1001.status).toBe(200);
    const stu1001 = (res1001.body as { students: Array<{ collegeId?: string }> }).students;
    expect(stu1001.some((s) => s.collegeId === "COL-1006")).toBe(false);
  });

  it("creates courses scoped to chosen college when top-level collegeId is passed from 'all' scope", async () => {
    const allAdmin = admin("all");
    const created = await dispatch(
      "POST",
      ["records", "courses"],
      {
        collegeId: "COL-1001",
        data: {
          code: "QA998",
          title: "QA Course Scope Check",
          department: "Computer Science & Engineering",
          semester: "1",
          credits: 3,
          courseType: "Theory",
          faculty: "Dr. QA",
          createdBy: "Super Admin",
          status: "Active",
          description: "Testing top-level collegeId persistence",
        },
      },
      allAdmin,
      emptyQuery,
    );
    expect(created.status).toBe(201);
    const record = (created.body as { id: string; collegeId?: string });
    expect(record.collegeId).toBe("COL-1001");

    const deleted = await dispatch("DELETE", ["records", "courses", record.id], undefined, allAdmin, emptyQuery);
    expect(deleted.status).toBe(200);
  });
});
