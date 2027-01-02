import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/* Attendance rules against a real PostgreSQL database. Skipped unless TEST_DATABASE_URL names a THROWAWAY database (see postgres.integration.test.ts). */
const url = process.env.TEST_DATABASE_URL;
if (url) {
  process.env.DATA_BACKEND = "postgres";
  process.env.DATABASE_URL = url;
}

type Session = import("@/lib/auth/session").SessionPayload;
const SECTION = `PG-ATT-${Date.now()}`;

describe.skipIf(!url)("attendance on PostgreSQL", { timeout: 30_000 }, () => {
  let call: (email: string, role: Session["role"], college: string, method: string, path: string, body?: unknown, query?: string) => Promise<{ status: number; body: unknown }>;
  let prisma: typeof import("@/lib/data/postgres/db").prisma;
  const body = (over: Record<string, unknown> = {}) => ({
    sectionId: SECTION, section: SECTION, courseCode: "CS101", date: "2026-12-01", period: 4, topicTaught: "Indexing",
    records: [{ rollNo: "1", name: "One", status: "Present" }, { rollNo: "2", name: "Two", status: "Absent" }], ...over,
  });
  const asFaculty = (method: string, path: string, b?: unknown, q?: string) => call("faculty@ait.edu.in", "faculty", "COL-1001", method, path, b, q);
  const asOther = (method: string, path: string, b?: unknown, q?: string) => call("faculty@kaveri.ac.in", "faculty", "COL-1002", method, path, b, q);
  const stored = () => prisma().attendanceSession.findMany({ where: { sectionId: SECTION } });

  beforeAll(async () => {
    const [{ dispatch }, { withRequestContext }, dbm] = await Promise.all([import("@/lib/api/mock/router"), import("@/lib/data"), import("@/lib/data/postgres/db")]);
    prisma = dbm.prisma;
    call = async (email, role, college, method, path, b, q = "") => {
      const sub = (await prisma().user.findUniqueOrThrow({ where: { email }, select: { id: true } })).id;
      const s: Session = { sub, role, name: `Test ${role}`, tenant: "uni-tntu", college, mfa: true, exp: 9e9 };
      return withRequestContext({ scope: college, sub }, () => dispatch(method, path.split("/"), b, s, new URLSearchParams(q)));
    };
  }, 60_000);
  afterAll(async () => {
    await prisma().attendanceSession.deleteMany({ where: { sectionId: SECTION } });
    await prisma().$disconnect();
  });

  it("keeps one register when two saves race, and stores the derived values", async () => {
    const res = await Promise.all([1, 2, 3].map(() => asFaculty("POST", "faculty/attendance", body({ attendancePercent: 900 }))));
    expect(res.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ timeSlot: "13:15 - 14:15", totalStudents: 2, presentCount: 1, absentCount: 1 });
    expect(Number(rows[0]!.attendancePercent)).toBe(50);
  });

  it("lets another college record the same class, date and period", async () => {
    expect((await asOther("POST", "faculty/attendance", body())).status).toBe(200);
  });

  it("answers 400, not 500, for a bad date", async () => {
    expect((await asFaculty("POST", "faculty/attendance", body({ date: "garbage" }))).status).toBe(400);
  });

  it("deletes the chosen section in the caller's college only", async () => {
    const res = await asFaculty("DELETE", "faculty/attendance", undefined, `section=${SECTION.toLowerCase()}`);
    expect(res.body).toMatchObject({ count: 1 });
    expect(await stored()).toHaveLength(1);
  });
});
