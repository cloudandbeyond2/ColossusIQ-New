import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { dispatch } from "@/lib/api/mock/router";
import type { DailyPlanOverview } from "@/lib/api/daily-plan-schemas";
import type { SessionPayload } from "@/lib/auth/session";

const q = new URLSearchParams();
const student: SessionPayload = {
  sub: "student-dp-1",
  role: "student",
  name: "Asha Rao",
  tenant: "uni-tntu",
  college: "COL-1001",
  mfa: true,
  exp: 9e9,
};
const otherStudent: SessionPayload = { ...student, sub: "student-dp-2", name: "Ravi Kumar" };
const faculty: SessionPayload = { ...student, sub: "faculty-COL-1001", role: "faculty", name: "Dr. Meena" };
const hod: SessionPayload = { ...student, sub: "hod-COL-1001", role: "hod", name: "HOD" };

const getPlan = (s: SessionPayload) => dispatch("GET", ["daily-plan"], undefined, s, q);
const toggle = (s: SessionPayload, body: unknown) => dispatch("PATCH", ["daily-plan", "toggle"], body, s, q);
const addBlock = (s: SessionPayload, body: unknown) => dispatch("POST", ["daily-plan", "blocks"], body, s, q);
const editBlock = (s: SessionPayload, body: unknown) => dispatch("PATCH", ["daily-plan", "blocks"], body, s, q);
const removeBlock = (s: SessionPayload, body: unknown) => dispatch("DELETE", ["daily-plan", "blocks"], body, s, q);
const savePrefs = (s: SessionPayload, body: unknown) => dispatch("PUT", ["daily-plan", "preferences"], body, s, q);
const resetDay = (s: SessionPayload, date: string) => dispatch("POST", ["daily-plan", "reset-day"], { date }, s, q);

describe("Daily Routine (daily-plan)", () => {
  beforeEach(async () => {
    await dispatch("DELETE", ["study-planner", "plan"], undefined, student, q);
    await savePrefs(student, {
      wakeTime: "06:30",
      sleepTime: "22:30",
      studyGoalHours: 3,
      includeWellness: true,
      includeCareer: true,
    });
  });

  it("restricts daily-plan endpoints to students", async () => {
    expect((await getPlan(faculty)).status).toBe(403);
    expect((await toggle(faculty, { date: "2026-12-15", blockId: "x", done: true })).status).toBe(403);
  });

  it("generates a 7-day routine from student profile and synced sources", async () => {
    const res = await getPlan(student);
    expect(res.status).toBe(200);
    const data = res.body as DailyPlanOverview;

    expect(data.days).toHaveLength(7);
    expect(data.days[0]?.date).toBe(data.todayDate);
    expect(data.days[0]?.items.length).toBeGreaterThan(0);
    expect(data.summary.sourcesSynced).toContain("Department Courses");
    expect(data.days.some((d) => d.isWeekend)).toBe(true);
  });

  it("supports creating, editing, completing, and deleting custom routine blocks per student", async () => {
    const initial = (await getPlan(student)).body as DailyPlanOverview;
    const today = initial.todayDate;

    const created = await addBlock(student, {
      date: today,
      time: "18:15",
      durationMin: 45,
      title: "Practice Graph Algorithms",
      subtitle: "BFS & Shortest Path",
      category: "Study",
    });
    expect(created.status).toBe(201);
    const afterAdd = created.body as DailyPlanOverview;
    const added = afterAdd.days[0]!.items.find((b) => b.title === "Practice Graph Algorithms");
    expect(added).toBeDefined();
    expect(added?.custom).toBe(true);
    expect(added?.endTime).toBe("19:00");

    // Isolated from another student
    const otherView = (await getPlan(otherStudent)).body as DailyPlanOverview;
    expect(otherView.days[0]!.items.some((b) => b.title === "Practice Graph Algorithms")).toBe(false);

    // Edit custom block
    const edited = await editBlock(student, {
      date: today,
      id: added!.id,
      title: "Practice Dynamic Programming",
      durationMin: 60,
    });
    expect(edited.status).toBe(200);
    const afterEdit = (edited.body as DailyPlanOverview).days[0]!.items.find((b) => b.id === added!.id);
    expect(afterEdit?.title).toBe("Practice Dynamic Programming");
    expect(afterEdit?.durationMin).toBe(60);

    // Toggle done
    const toggled = await toggle(student, { date: today, blockId: added!.id, done: true });
    expect(toggled.status).toBe(200);
    const afterToggle = (toggled.body as DailyPlanOverview).days[0]!.items.find((b) => b.id === added!.id);
    expect(afterToggle?.done).toBe(true);

    // Delete custom block
    const deleted = await removeBlock(student, { date: today, blockId: added!.id, custom: true });
    expect(deleted.status).toBe(200);
    expect((deleted.body as DailyPlanOverview).days[0]!.items.some((b) => b.id === added!.id)).toBe(false);
  });

  it("dismisses and restores generated blocks, and respects preferences", async () => {
    const initial = (await getPlan(student)).body as DailyPlanOverview;
    const today = initial.todayDate;
    const firstGenerated = initial.days[0]!.items.find((b) => !b.custom)!;

    const dismissed = await removeBlock(student, { date: today, blockId: firstGenerated.id, custom: false });
    expect(dismissed.status).toBe(200);
    expect((dismissed.body as DailyPlanOverview).days[0]!.items.some((b) => b.id === firstGenerated.id)).toBe(false);

    const restored = await resetDay(student, today);
    expect(restored.status).toBe(200);
    expect((restored.body as DailyPlanOverview).days[0]!.items.some((b) => b.id === firstGenerated.id)).toBe(true);

    const prefsRes = await savePrefs(student, {
      wakeTime: "07:00",
      sleepTime: "23:00",
      studyGoalHours: 4,
      includeWellness: false,
      includeCareer: false,
    });
    expect(prefsRes.status).toBe(200);
    const prefsData = prefsRes.body as DailyPlanOverview;
    expect(prefsData.preferences.wakeTime).toBe("07:00");
    expect(prefsData.days[0]!.items.some((b) => b.source === "wellness" && b.tag === "Wellness")).toBe(false);
    expect(prefsData.days[0]!.items.some((b) => b.source === "career")).toBe(false);
  });

  it("syncs AI Study Planner tasks and mirrors completion back to Study Planner", async () => {
    const today = ((await getPlan(student)).body as DailyPlanOverview).todayDate;
    const plannerOverview = (await dispatch("GET", ["study-planner"], undefined, student, q)).body as {
      subjects: Array<{ name: string }>;
    };
    const subNames = plannerOverview.subjects.map((s) => s.name);

    const createdPlan = await dispatch(
      "POST",
      ["study-planner", "plan"],
      { days: 5, hours: 2, mode: "Exam", subjects: subNames, startDate: today },
      student,
      q,
    );
    expect(createdPlan.status).toBe(201);

    const daily = (await getPlan(student)).body as DailyPlanOverview;
    const syncedBlock = daily.days[0]!.items.find((b) => b.source === "study-plan" && Boolean(b.studyTaskId));
    expect(syncedBlock).toBeDefined();
    expect(daily.summary.sourcesSynced).toContain("AI Study Planner");

    // Check off in Daily Routine -> reflects in Study Planner
    await toggle(student, {
      date: today,
      blockId: syncedBlock!.id,
      done: true,
      studyTaskId: syncedBlock!.studyTaskId,
    });

    const spAfter = (await dispatch("GET", ["study-planner"], undefined, student, q)).body as {
      plan: { tasks: Array<{ id: string; done: boolean }> } | null;
    };
    expect(spAfter.plan?.tasks.find((t) => t.id === syncedBlock!.studyTaskId)?.done).toBe(true);
  });

  it("reflects Academic Calendar holidays and keeps module endpoint compatible", async () => {
    const initial = (await getPlan(student)).body as DailyPlanOverview;
    const targetDay = initial.days.find((d) => !d.isWeekend) ?? initial.days[0]!;

    const calRes = await dispatch(
      "POST",
      ["academic-calendar"],
      {
        title: "Pongal Campus Holiday",
        tag: "Holiday",
        date: targetDay.date,
        time: "Full day",
        department: "All Departments",
        audience: "All",
        notify: false,
      },
      hod,
      q,
    );
    expect([200, 201]).toContain(calRes.status);

    const updated = (await getPlan(student)).body as DailyPlanOverview;
    const updatedDay = updated.days.find((d) => d.date === targetDay.date)!;
    expect(updatedDay.isHoliday).toBe(true);
    expect(updatedDay.holidayName).toBe("Pongal Campus Holiday");
    expect(updatedDay.items.some((b) => b.tag === "Class" || b.tag === "Lab")).toBe(false);

    const modRes = await dispatch("GET", ["modules", "daily-plan"], undefined, student, q);
    expect(modRes.status).toBe(200);
    expect((modRes.body as { template: string; days: unknown[] }).template).toBe("calendar");
  });
});
