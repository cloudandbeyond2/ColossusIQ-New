import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { dispatch } from "@/lib/api/mock/router";
import { todayIst } from "@/lib/api/mock/drives";
import { dynamicPlacementHome } from "@/lib/api/mock/placement-home";
import { createReport } from "@/lib/api/mock/reports";
import type { SessionPayload } from "@/lib/auth/session";

const officer: SessionPayload = {
  sub: "placement-qa", role: "placement", name: "Placement Office",
  tenant: "uni-tntu", college: "COL-1001", mfa: true, exp: 9e9,
};

const call = (session: SessionPayload, method: string, path: string, body?: unknown, query = "") =>
  dispatch(method, path.split("/"), body, session, new URLSearchParams(query));

describe("Placement Officer directory", () => {
  it.each(["COL-1001", "COL-1002"])("agrees with the board and report in %s", async (college) => {
    const session = { ...officer, college };
    const board = await call(session, "GET", "placement/board");
    expect(board.status).toBe(200);
    const rows = (board.body as { rows: { studentSub: string; total: number }[] }).rows;
    expect(rows.length).toBeGreaterThan(0);
    const result = await call(session, "GET", "students", undefined, "college=all");
    const directory = (result.body as { students: { id: string; readiness: number; collegeId: string }[] }).students;
    expect(directory).toHaveLength(rows.length);
    for (const row of rows) {
      expect(directory).toContainEqual(expect.objectContaining({ id: row.studentSub, readiness: row.total, collegeId: college }));
    }
    const filtered = await call(session, "GET", "students", undefined, "q=nonexistent-name");
    expect(filtered.body).toMatchObject({ total: 0 });
    const report = await createReport(session, {
      category: "Placement", report: "Placement QA", scope: "Institution", period: "",
      includeGrades: false, includeRisk: false, includePlacements: true,
    });
    expect(report.kpis).toContainEqual({ label: "Active students", value: String(rows.length) });
    expect(report.summary).toContain(rows.length + " active students");
  });

  it("does not substitute readiness profiles when placement is disabled", async () => {
    const session = { ...officer, college: "COL-1006" };
    expect((await call(session, "GET", "placement/board")).status).toBe(403);
    const directory = await call(session, "GET", "students");
    expect(directory.body).toMatchObject({ students: expect.arrayContaining([expect.objectContaining({ id: "STU-5101" })]) });
  });

  it.each([
    ["POST", "students"], ["POST", "students/import"],
    ["PUT", "students/STU-5101"], ["DELETE", "students/STU-5101"],
  ] as const)("denies %s %s before processing data", async (method, path) => {
    expect((await call({ ...officer, college: "COL-1006" }, method, path, {})).status).toBe(403);
  });

  it("retains write access for the principal", async () => {
    const principal = { ...officer, role: "institution" as const };
    const created = await call(principal, "POST", "students", { name: "QA Student", roll: "TEST100", section: "A", cgpa: 8, readiness: 75 });
    expect([200, 201]).toContain(created.status);
  });
});

describe("Placement dashboard metrics", () => {
  it("does not supply scores for a college without participation", async () => {
    const home = await dynamicPlacementHome({ ...officer, college: "COL-EMPTY" });
    expect(home.kpis.find(k => k.label === "Mock Interview Average")?.value).toBe("–");
  });

  it("counts only open drives and prices only completed drives", async () => {
    const session = { ...officer, college: "COL-1002" };
    const drive = { company: "Portal QA", role: "Engineer", type: "On-campus", date: todayIst(), packageMin: 5, packageMax: 9 };
    const saved = await call(session, "POST", "drives", { ...drive, status: "Draft" });
    expect(saved.status).toBe(201);
    const path = "drives/" + (saved.body as { id: string }).id;
    const check = async (open: string, average: string) => {
      const home = await dynamicPlacementHome(session);
      expect(home.kpis.find(k => k.label === "Active Campus Drives")?.value).toBe(open);
      expect(home.kpis.find(k => k.label === "Average Package")?.value).toBe(average);
    };
    await check("0", "–");
    expect((await call(session, "PUT", path, { ...drive, status: "Open" })).status).toBe(200);
    await check("1", "–");
    expect((await call(session, "PUT", path, { ...drive, status: "Completed", registered: 4, shortlisted: 2, offers: 1 })).status).toBe(200);
    await check("0", "₹7 LPA");
  });
});
