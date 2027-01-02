import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// The demo stores write JSON files next to the app; keep them out of the working copy.
vi.hoisted(() => {
  const dir = process.getBuiltinModule("node:fs").mkdtempSync(process.getBuiltinModule("node:path").join(process.getBuiltinModule("node:os").tmpdir(), "ciq-att-"));
  process.cwd = () => dir;
});

import { ATTENDANCE_PERIODS, istToday, newRegister, periodTime } from "@/lib/attendance";
import { setAttendanceStore, type AttendanceSessionRecord } from "@/lib/api/mock/faculty-allocation";
import { dispatch } from "@/lib/api/mock/router";
import type { SessionPayload } from "@/lib/auth/session";

const faculty: SessionPayload = { sub: "att-f", role: "faculty", name: "Dr F", tenant: "TNTU", college: "COL-1001", mfa: true, exp: 9999999999 };
const call = (method: string, path: string, body?: unknown, query = "") =>
  dispatch(method, path.split("/"), body, faculty, new URLSearchParams(query));
const mark = (rollNo: string, status = "Present") => ({ studentId: `s-${rollNo}`, rollNo, name: `Student ${rollNo}`, status });
const register = (over: Record<string, unknown> = {}) => ({
  sectionId: "sec-T1", section: "CSE-A", courseCode: "CS101", courseTitle: "DBMS", date: "2026-12-01", period: 1, topicTaught: "3NF",
  records: [mark("1"), mark("2"), mark("3", "Absent"), mark("4", "Late")], ...over,
});
const save = (over?: Record<string, unknown>) => call("POST", "faculty/attendance", register(over));
const sessions = async () => ((await call("GET", "faculty/attendance")).body as { sessions: AttendanceSessionRecord[] }).sessions;

beforeEach(() => setAttendanceStore([]));

describe("attendance register helpers", () => {
  it("gives every period its own time", () => {
    expect(ATTENDANCE_PERIODS.map((p) => p.time)).toEqual(["09:00 - 10:00", "10:00 - 11:00", "11:15 - 12:15", "13:15 - 14:15", "14:15 - 15:15"]);
    expect(periodTime(5)).toBe("14:15 - 15:15");
    expect(periodTime(6)).toBeUndefined();
  });

  it("opens a new register with everyone present, whatever the last class recorded", () => {
    const roster = [{ id: "a", status: "Absent" }, { id: "b", status: "Late" }, { id: "c", status: "Present" }];
    expect(newRegister(roster)).toEqual({ a: "Present", b: "Present", c: "Present" });
  });

  it("uses the Indian calendar day before 05:30", () => {
    expect(istToday(Date.parse("2026-12-01T20:00:00Z"))).toBe("2026-12-02");
  });
});

describe("saving attendance", () => {
  it("works out the counts, percentage and time itself", async () => {
    const res = await save({ period: 5, timeSlot: "11:15 - 12:15", totalStudents: 3, presentCount: 50, attendancePercent: 900, absentRolls: ["9"] });
    expect(res.status).toBe(200);
    expect((await sessions())[0]).toMatchObject({
      period: 5, timeSlot: "14:15 - 15:15", totalStudents: 4, presentCount: 2, absentCount: 1, lateCount: 1, odCount: 0, attendancePercent: 75, absentRolls: ["3"],
    });
  });

  it.each([
    ["a date that is not a date", { date: "garbage" }],
    ["a day that does not exist", { date: "2026-02-30" }],
    ["a future date", { date: "2099-01-01" }],
    ["an unknown period", { period: 9 }],
    ["an unknown status", { records: [mark("1", "Sleeping")] }],
    ["no students", { records: [] }],
    ["the same student twice", { records: [mark("1"), mark("1", "Absent")] }],
    ["no section", { sectionId: "" }],
  ])("refuses %s", async (_name, over) => {
    const res = await save(over);
    expect(res.status).toBe(400);
    expect((res.body as { error: { message: string } }).error.message).not.toBe("");
    expect(await sessions()).toHaveLength(0);
  });

  it.each([
    [{ date: undefined }, "Choose the class date."],
    [{ sectionId: undefined }, "Choose a class section."],
    [{ records: undefined }, "There are no students to mark in this section."],
    [{ records: [mark("1", "Sleeping")] }, "Mark each student Present, Absent, Late or OD."],
  ])("explains what is wrong: %j", async (over, message) => {
    expect((await save(over)).body).toMatchObject({ error: { message } });
  });

  it("refuses a second register for the same class, date and period", async () => {
    expect((await save()).status).toBe(200);
    expect((await save({ topicTaught: "Again" })).status).toBe(409);
    expect(await sessions()).toHaveLength(1);
    expect((await save({ period: 2 })).status).toBe(200);
    expect((await save({ date: "2026-12-02" })).status).toBe(200);
    expect((await save({ sectionId: "sec-T2" })).status).toBe(200);
  });
});

describe("deleting attendance", () => {
  it("deletes only the chosen section", async () => {
    await save();
    await save({ sectionId: "sec-T2", section: "CSE-B" });
    expect((await call("DELETE", "faculty/attendance", undefined, "section=cse-a")).body).toMatchObject({ count: 1 });
    expect((await sessions()).map((s) => s.section)).toEqual(["CSE-B"]);
  });
});
