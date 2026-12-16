import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { SessionPayload } from "@/lib/auth/session";
import type { AcademicCalendarItem, CalendarData, Tone } from "@/lib/api/schemas";
import { dataBackend } from "@/lib/data";
import { postgresListProjects } from "@/lib/data/postgres/projects";
import { cleanText } from "@/lib/security/sanitize";
import {
  CreateCustomBlockBody,
  DailyBlockCategory,
  DailyPlanPreferences,
  RemoveBlockBody,
  ToggleDailyBlockBody,
  UpdateCustomBlockBody,
  type DailyBlockSource,
  type DailyPlanOverview,
  type DailyRoutineBlock,
  type DailyRoutineDay,
} from "@/lib/api/daily-plan-schemas";
import { visibleCalendarItems } from "./academic-calendar";
import { assignmentStore } from "./assignment-store";
import { clubsData } from "./clubs-data";
import { listColleges } from "./records";
import { sportsData } from "./sports-data";
import { studyPlanStore } from "./study-plan-store";
import { studentStateStore } from "./student-state-store";
import { generateDynamicStudentDashboard, getStudentAcademicProfile } from "./student-profile";
import type { MockResult } from "./router";

const STATE_KEY = "daily-plan";
const IST_ZONE = "Asia/Kolkata";
const DAY_MS = 86_400_000;

const ok = (body: unknown, status = 200): MockResult => ({ status, body });
const err = (status: number, code: string, message: string, fields?: Record<string, string>): MockResult => ({
  status,
  body: { error: { code, message, ...(fields ? { fields } : {}) } },
});

const CustomStoredBlock = z.object({
  id: z.string(),
  time: z.string(),
  durationMin: z.number().int(),
  title: z.string(),
  subtitle: z.string().optional(),
  category: DailyBlockCategory,
});
type CustomStoredBlock = z.infer<typeof CustomStoredBlock>;

const StoredDailyState = z.object({
  completions: z.record(z.string(), z.array(z.string())).default({}),
  customBlocks: z.record(z.string(), z.array(CustomStoredBlock)).default({}),
  hiddenIds: z.record(z.string(), z.array(z.string())).default({}),
  preferences: DailyPlanPreferences.default({
    wakeTime: "06:30",
    sleepTime: "22:30",
    studyGoalHours: 3,
    includeWellness: true,
    includeCareer: true,
  }),
});
type StoredDailyState = z.infer<typeof StoredDailyState>;

const DEFAULT_PREFS: DailyPlanPreferences = {
  wakeTime: "06:30",
  sleepTime: "22:30",
  studyGoalHours: 3,
  includeWellness: true,
  includeCareer: true,
};

const CATEGORY_TONE: Record<DailyBlockCategory, Tone> = {
  Class: "brand",
  Lab: "sky",
  Study: "brand",
  Revision: "teal",
  Assignment: "amber",
  Project: "gold",
  Exam: "rose",
  Club: "gold",
  Sports: "teal",
  Career: "amber",
  Wellness: "teal",
  Break: "neutral",
  Event: "sky",
  Custom: "brand",
};

function istNowParts(): { date: string; time: string } {
  const now = new Date();
  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (parts: Intl.DateTimeFormatPart[], type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const hour = get(timeParts, "hour");
  return {
    date: `${get(dateParts, "year")}-${get(dateParts, "month")}-${get(dateParts, "day")}`,
    time: `${hour === "24" ? "00" : hour}:${get(timeParts, "minute")}`,
  };
}

function formatIndianTime(hhmm: string): string {
  const [hRaw = 0, mRaw = 0] = hhmm.split(":").map(Number);
  const period = hRaw >= 12 ? "pm" : "am";
  const h12 = hRaw % 12 || 12;
  return `${h12}:${String(mRaw).padStart(2, "0")} ${period}`;
}

function addIstDays(baseIso: string, offset: number): string {
  const ms = Date.parse(`${baseIso}T00:00:00Z`) + offset * DAY_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

function diffDays(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / DAY_MS);
}

function toMinutes(hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function fromMinutes(total: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, total));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function addMinutesToTime(hhmm: string, durationMin: number): string {
  return fromMinutes(toMinutes(hhmm) + durationMin);
}

function parseLeadingTime(label: string): string | null {
  const match = /\b([01]?\d|2[0-3]):([0-5]\d)\s*(am|pm)?\b/i.exec(label);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2]!;
  const meridiem = match[3]?.toLowerCase();
  if (meridiem === "pm" && hour < 12) hour += 12;
  else if (meridiem === "am" && hour === 12) hour = 0;
  return `${String(hour).padStart(2, "0")}:${minute}`;
}

function formatDayHeading(iso: string, offset: number): { label: string; shortLabel: string } {
  const d = new Date(`${iso}T00:00:00Z`);
  const formatted = d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  if (offset === 0) return { label: `Today · ${formatted}`, shortLabel: "Today" };
  if (offset === 1) return { label: `Tomorrow · ${formatted}`, shortLabel: "Tomorrow" };
  const shortWeekday = d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  return { label: formatted, shortLabel: shortWeekday };
}

function weekdayOf(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0=Sun..6=Sat
}

const WEEKDAY_PATTERNS: Array<{ dow: number; re: RegExp }> = [
  { dow: 0, re: /\b(sun|sunday|sundays)\b/i },
  { dow: 1, re: /\b(mon|monday|mondays)\b/i },
  { dow: 2, re: /\b(tue|tues|tuesday|tuesdays)\b/i },
  { dow: 3, re: /\b(wed|wednesday|wednesdays)\b/i },
  { dow: 4, re: /\b(thu|thur|thurs|thursday|thursdays)\b/i },
  { dow: 5, re: /\b(fri|friday|fridays)\b/i },
  { dow: 6, re: /\b(sat|saturday|saturdays)\b/i },
];

function clubMatchesWeekday(schedule: string, dow: number, offset: number): boolean {
  const matchedDays = WEEKDAY_PATTERNS.filter((p) => p.re.test(schedule)).map((p) => p.dow);
  if (matchedDays.length > 0) return matchedDays.includes(dow);
  return offset === 0 || offset % 2 === 0;
}

async function resolveCollegeScope(session: SessionPayload): Promise<string> {
  if (session.college && session.college !== "all") return session.college;
  const colleges = await listColleges();
  return colleges[0]?.id ?? "all";
}

function pruneOldDates(state: StoredDailyState, todayIso: string): StoredDailyState {
  const cutoff = addIstDays(todayIso, -14);
  const keepRecent = <T>(record: Record<string, T>) => {
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(record)) {
      if (k >= cutoff) out[k] = v;
    }
    return out;
  };
  return {
    ...state,
    completions: keepRecent(state.completions),
    customBlocks: keepRecent(state.customBlocks),
    hiddenIds: keepRecent(state.hiddenIds),
  };
}

async function loadDailyState(userId: string): Promise<StoredDailyState> {
  const raw = await studentStateStore().get(userId, STATE_KEY);
  const parsed = StoredDailyState.safeParse(raw ?? {});
  return parsed.success
    ? parsed.data
    : { completions: {}, customBlocks: {}, hiddenIds: {}, preferences: { ...DEFAULT_PREFS } };
}

async function saveDailyState(session: SessionPayload, state: StoredDailyState, todayIso: string): Promise<void> {
  const pruned = pruneOldDates(state, todayIso);
  await studentStateStore().save(session.college, session.sub, STATE_KEY, pruned);
}

function makeBlock(
  id: string,
  time: string,
  durationMin: number,
  title: string,
  tag: DailyBlockCategory,
  source: DailyBlockSource,
  opts?: { subtitle?: string; href?: string; studyTaskId?: string; tone?: Tone; custom?: boolean },
): DailyRoutineBlock {
  return {
    id,
    time,
    endTime: addMinutesToTime(time, durationMin),
    durationMin,
    title,
    ...(opts?.subtitle ? { subtitle: opts.subtitle } : {}),
    tag,
    tone: opts?.tone ?? CATEGORY_TONE[tag],
    source,
    done: false,
    custom: Boolean(opts?.custom),
    ...(opts?.href ? { href: opts.href } : {}),
    ...(opts?.studyTaskId ? { studyTaskId: opts.studyTaskId } : {}),
  };
}

function calendarCoversDate(item: AcademicCalendarItem, date: string): boolean {
  const end = item.endDate ?? item.date;
  return item.date <= date && date <= end;
}

/** Builds the live, synchronized 7-day Daily Routine from all student & college records. */
export async function buildDailyPlanOverview(session: SessionPayload): Promise<DailyPlanOverview> {
  const { date: todayDate, time: nowTime } = istNowParts();
  const college = await resolveCollegeScope(session);

  // Run DB-backed queries sequentially because PostgreSQL runs inside one Prisma transaction per request.
  const profile = await getStudentAcademicProfile(session);
  const dash = await generateDynamicStudentDashboard(session);
  const state = await loadDailyState(session.sub);

  let calendarItems: AcademicCalendarItem[] = [];
  try {
    calendarItems = await visibleCalendarItems(session);
  } catch {
    calendarItems = [];
  }

  let studyPlan = null;
  try {
    studyPlan = (await studyPlanStore().get(session.sub)) ?? null;
  } catch {
    studyPlan = null;
  }

  let pendingAssignments: Array<{ id: string; title: string; course: string; dueAt: string | null; due: string }> = [];
  try {
    const aStore = assignmentStore();
    const published = await aStore.list(session, true);
    const mine = await aStore.mine(session, published.map((r) => r.id));
    pendingAssignments = published
      .filter((r) => r.status === "Open" && !mine.get(r.id))
      .map((r) => ({ id: r.id, title: r.title, course: r.course, dueAt: r.dueAt, due: r.due }))
      .sort((a, b) => (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999"));
  } catch {
    pendingAssignments = [];
  }

  let joinedClubs: Array<{ id: string; name: string; meetingSchedule: string; venue: string }> = [];
  try {
    if (college !== "all") {
      const cStore = clubsData();
      const clubs = await cStore.clubs(college);
      const joinedIds = await cStore.joined(college, session.sub);
      const joinedSet = new Set(joinedIds);
      joinedClubs = clubs
        .filter((c) => joinedSet.has(c.id) && c.status !== "Inactive")
        .map((c) => ({ id: c.id, name: c.name, meetingSchedule: c.meetingSchedule, venue: c.venue }));
    }
  } catch {
    joinedClubs = [];
  }

  let registeredSports: Array<{ id: string; name: string; coach: string; venue: string; event: string }> = [];
  try {
    if (college !== "all") {
      const sStore = sportsData();
      const sports = await sStore.sports(college);
      const regIds = await sStore.registered(college, session.sub);
      const regSet = new Set(regIds);
      registeredSports = sports
        .filter((s) => regSet.has(s.id))
        .map((s) => ({
          id: s.id,
          name: s.team ? `${s.sport} (${s.team})` : s.sport,
          coach: s.coach,
          venue: s.venue,
          event: s.event,
        }));
    }
  } catch {
    registeredSports = [];
  }

  let activeProject: { title: string; stage: string; progress: number } | null = null;
  try {
    const projects =
      dataBackend() === "postgres"
        ? await postgresListProjects({ college, sub: session.sub, role: session.role, name: session.name })
        : [];
    const firstName = profile.name.trim().toLowerCase();
    const mine =
      projects.find((p) => p.team.some((m) => m.toLowerCase().includes(firstName))) ??
      projects.find((p) => p.status === "Active") ??
      null;
    if (mine) activeProject = { title: mine.title, stage: mine.stage, progress: mine.progress };
    else if (dash.project?.name) activeProject = { title: dash.project.name, stage: "Active", progress: dash.project.progress };
  } catch {
    if (dash.project?.name) activeProject = { title: dash.project.name, stage: "Active", progress: dash.project.progress };
  }

  const subjects = profile.enrolledSubjects;
  const weakTopics = dash.weakTopics ?? [];
  const prefs = state.preferences;

  const upcomingExams = calendarItems
    .filter((it) => (it.tag === "Assessment" || it.tag === "Exam cell") && (it.endDate ?? it.date) >= todayDate)
    .sort((a, b) => a.date.localeCompare(b.date));

  const nextCalendarExam = upcomingExams[0];
  const nextExam = nextCalendarExam
    ? {
        title: nextCalendarExam.title,
        daysAway: Math.max(0, diffDays(todayDate, nextCalendarExam.date)),
        date: nextCalendarExam.date,
      }
    : dash.examCountdown
      ? {
          title: dash.examCountdown.exam,
          daysAway: Math.max(0, dash.examCountdown.days),
          date: addIstDays(todayDate, Math.max(0, dash.examCountdown.days)),
        }
      : null;

  const days: DailyRoutineDay[] = [];

  for (let offset = 0; offset < 7; offset += 1) {
    const date = addIstDays(todayDate, offset);
    const dow = weekdayOf(date); // 0=Sun, 6=Sat
    const isWeekend = dow === 0 || dow === 6;
    const { label, shortLabel } = formatDayHeading(date, offset);

    const dayCalItems = calendarItems.filter((it) => calendarCoversDate(it, date));
    const holidayItem = dayCalItems.find((it) => it.tag === "Holiday");
    const isHoliday = Boolean(holidayItem);
    const examItem = dayCalItems.find((it) => it.tag === "Assessment" || it.tag === "Exam cell");
    const eventItems = dayCalItems.filter((it) => it.tag === "Event" || it.tag === "Milestone");

    const blocks: DailyRoutineBlock[] = [];

    // 1. Morning Wellness (if enabled)
    if (prefs.includeWellness) {
      blocks.push(
        makeBlock(
          `wellness-${date}`,
          prefs.wakeTime,
          40,
          isWeekend || isHoliday ? "Morning walk, stretching & hydration" : "Morning fitness & mindfulness warm-up",
          "Wellness",
          "wellness",
          { subtitle: "Light movement before academics" },
        ),
      );
    }

    // 2. Calendar Exams / Assessments on this date
    if (examItem) {
      const slotTime = parseLeadingTime(examItem.time) ?? "09:30";
      blocks.push(
        makeBlock(`cal-exam-${examItem.id}-${date}`, slotTime, 120, examItem.title, "Exam", "calendar", {
          subtitle: [examItem.tag, examItem.venue].filter(Boolean).join(" · ") || "Academic Calendar",
          href: `/${session.role}/academic-calendar`,
        }),
      );
    }

    // 3. Department Class & Lab Rotation (skipped on Sunday & Holidays; lighter seminar on Saturday)
    if (!isHoliday && dow !== 0 && subjects.length > 0) {
      if (dow === 6) {
        const satSub = subjects[(offset + 1) % subjects.length]!;
        blocks.push(
          makeBlock(
            `class-sat-${satSub.code}-${date}`,
            "09:30",
            90,
            `${satSub.shortName} — Tutorial & Problem Solving`,
            "Class",
            "timetable",
            {
              subtitle: `${satSub.title} · ${satSub.facultyName}`,
              href: `/${session.role}/courses`,
            },
          ),
        );
      } else {
        const idx1 = (dow - 1) % subjects.length;
        const idx2 = dow % subjects.length;
        const idx3 = (dow + 1) % subjects.length;
        const sub1 = subjects[idx1]!;
        const sub2 = subjects[idx2]!;
        const sub3 = subjects[idx3]!;
        const unit1 = sub1.units[dow % Math.max(1, sub1.units.length)];
        const unit2 = sub2.units[(dow + 1) % Math.max(1, sub2.units.length)];

        if (!examItem) {
          blocks.push(
            makeBlock(
              `class-1-${sub1.code}-${date}`,
              "09:00",
              60,
              `${sub1.shortName} — ${unit1?.title ?? "Core Lecture"}`,
              "Class",
              "timetable",
              {
                subtitle: `${sub1.title} · ${sub1.facultyName}`,
                href: `/${session.role}/courses`,
              },
            ),
          );
          blocks.push(
            makeBlock(
              `class-2-${sub2.code}-${date}`,
              "11:00",
              60,
              `${sub2.shortName} — ${unit2?.title ?? "Applied Concepts"}`,
              "Class",
              "timetable",
              {
                subtitle: `${sub2.title} · ${sub2.facultyName}`,
                href: `/${session.role}/courses`,
              },
            ),
          );
        }

        blocks.push(
          makeBlock("break-lunch-" + date, "13:00", 45, "Lunch & midday reset", "Break", "wellness"),
        );

        blocks.push(
          makeBlock(
            `lab-${sub3.code}-${date}`,
            "14:00",
            90,
            `${sub3.shortName} — Practical Lab & Implementation`,
            "Lab",
            "timetable",
            {
              subtitle: `${sub3.title} · Hands-on session`,
              href: `/${session.role}/courses`,
            },
          ),
        );
      }
    } else if (isHoliday || dow === 0) {
      blocks.push(
        makeBlock("break-lunch-" + date, "13:00", 60, "Lunch & family / rest break", "Break", "wellness", {
          subtitle: isHoliday ? `Holiday: ${holidayItem?.title}` : "Weekend recharge",
        }),
      );
    }

    // 4. Campus Events / Milestones from Academic Calendar
    for (const ev of eventItems.slice(0, 2)) {
      const evTime = parseLeadingTime(ev.time) ?? (dow === 0 || isHoliday ? "11:00" : "15:45");
      blocks.push(
        makeBlock(`cal-evt-${ev.id}-${date}`, evTime, 60, ev.title, "Event", "event", {
          subtitle: [ev.venue, ev.time].filter(Boolean).join(" · ") || "Campus Calendar",
          href: `/${session.role}/academic-calendar`,
        }),
      );
    }

    // 5. AI Study Planner Synced Tasks for this exact date
    const studyBlocksToday: DailyRoutineBlock[] = [];
    if (studyPlan) {
      const planDayNum = diffDays(studyPlan.startDate, date) + 1;
      if (planDayNum >= 1 && planDayNum <= studyPlan.days) {
        const dayTasks = studyPlan.tasks.filter((t) => t.day === planDayNum);
        let cursorMin = isHoliday || isWeekend ? toMinutes("10:00") : toMinutes("18:30");
        for (const task of dayTasks.slice(0, 3)) {
          const cat: DailyBlockCategory =
            task.kind === "revision" ? "Revision" : task.kind === "mock" ? "Exam" : "Study";
          const block = makeBlock(
            `sp-${task.id}-${date}`,
            fromMinutes(cursorMin),
            Math.min(120, task.minutes),
            `${task.subject}: ${task.title}`,
            cat,
            "study-plan",
            {
              subtitle: `Synced from AI Study Planner · ${task.minutes} min`,
              href: `/${session.role}/study-planner`,
              studyTaskId: task.id,
            },
          );
          block.done = task.done;
          studyBlocksToday.push(block);
          blocks.push(block);
          cursorMin += Math.min(120, task.minutes) + 15;
        }
      }
    }

    // 6. Pending Assignment Deadlines (scheduled near due date or as Today/Tomorrow prep)
    const relevantAssignment =
      pendingAssignments.find((a) => a.dueAt?.slice(0, 10) === date) ??
      (offset <= 1 ? pendingAssignments[offset] : pendingAssignments[offset % Math.max(1, pendingAssignments.length)]);
    if (relevantAssignment && (offset <= 2 || relevantAssignment.dueAt?.slice(0, 10) === date)) {
      const dueSameDay = relevantAssignment.dueAt?.slice(0, 10) === date;
      blocks.push(
        makeBlock(
          `assign-${relevantAssignment.id}-${date}`,
          isHoliday || isWeekend ? "15:00" : "16:00",
          50,
          `Assignment: ${relevantAssignment.title}`,
          "Assignment",
          "assignment",
          {
            subtitle: `${relevantAssignment.course} · ${dueSameDay ? "Due today" : `Due ${relevantAssignment.due}`}`,
            href: `/${session.role}/assignments`,
            tone: dueSameDay ? "rose" : "amber",
          },
        ),
      );
    }

    // 7. Joined Clubs & Registered Sports (matched to actual club schedule days)
    const matchingClub = joinedClubs.find((c) => clubMatchesWeekday(c.meetingSchedule, dow, offset));
    if (matchingClub) {
      const clubTime = parseLeadingTime(matchingClub.meetingSchedule) ?? "17:00";
      blocks.push(
        makeBlock(`club-${matchingClub.id}-${date}`, clubTime, 60, `${matchingClub.name}`, "Club", "club", {
          subtitle: [matchingClub.meetingSchedule, matchingClub.venue].filter(Boolean).join(" · ") || "Joined campus club",
          href: `/${session.role}/clubs`,
        }),
      );
    } else if (activeProject && (offset === 1 || offset === 3 || offset === 5)) {
      blocks.push(
        makeBlock(
          `proj-${date}`,
          "17:00",
          60,
          `Project Sprint: ${activeProject.title}`,
          "Project",
          "project",
          {
            subtitle: `Current stage: ${activeProject.stage} (${activeProject.progress}%)`,
            href: `/${session.role}/projects`,
          },
        ),
      );
    }

    if (registeredSports.length > 0 && (offset === 1 || offset === 4 || dow === 6)) {
      const sport = registeredSports[offset % registeredSports.length]!;
      blocks.push(
        makeBlock(
          `sport-${sport.id}-${date}`,
          "17:15",
          60,
          `${sport.name} Practice / Trial`,
          "Sports",
          "sport",
          {
            subtitle: [sport.venue, sport.coach].filter(Boolean).join(" · ") || "Registered sports squad",
            href: `/${session.role}/sports`,
          },
        ),
      );
    }

    // 8. Career Drill (if enabled and not overflowing evening study plan)
    if (prefs.includeCareer && studyBlocksToday.length < 2 && offset % 2 === 0) {
      blocks.push(
        makeBlock(
          `career-${date}`,
          isHoliday || isWeekend ? "17:30" : "18:45",
          40,
          offset === 0 ? "Placement Aptitude & Coding Drill" : "Mock Interview & Resume Skill Check",
          "Career",
          "career",
          {
            subtitle: "Daily career readiness habit",
            href: `/${session.role}/interview`,
          },
        ),
      );
    }

    // 9. Weakest-Topic Spaced Revision (uses actual weakest topics when no Study Planner revision already covers evening)
    const hasStudyRevision = studyBlocksToday.some((b) => b.tag === "Revision");
    if (!hasStudyRevision) {
      const weak = weakTopics[offset % Math.max(1, weakTopics.length)];
      const fallbackSub = subjects[offset % Math.max(1, subjects.length)];
      const revTitle = weak
        ? `Spaced Revision: ${weak.topic} (${weak.subject})`
        : fallbackSub
          ? `Focused Revision: ${fallbackSub.shortName} core concepts`
          : "Evening Spaced Revision Block";
      const revSubtitle = weak
        ? `Current mastery ${weak.mastery}% · High-retention evening slot`
        : "25–45 min active recall before wind-down";
      const revStart = addMinutesToTime(prefs.sleepTime, -90);
      blocks.push(
        makeBlock(`rev-${date}`, revStart, Math.min(90, prefs.studyGoalHours * 20), revTitle, "Revision", "study-plan", {
          subtitle: revSubtitle,
          href: `/${session.role}/study-planner`,
        }),
      );
    }

    // 10. Merge student's custom blocks for this date, apply hidden removals & completions
    const customForDay = (state.customBlocks[date] ?? []).map((c) =>
      makeBlock(c.id, c.time, c.durationMin, c.title, c.category, "custom", {
        subtitle: c.subtitle,
        custom: true,
      }),
    );

    const hiddenSet = new Set(state.hiddenIds[date] ?? []);
    const doneSet = new Set(state.completions[date] ?? []);

    const merged = [...blocks, ...customForDay]
      .filter((b) => !hiddenSet.has(b.id))
      .map((b) => ({
        ...b,
        done: b.studyTaskId ? b.done || doneSet.has(b.id) : doneSet.has(b.id),
      }))
      .sort((a, b) => a.time.localeCompare(b.time) || a.title.localeCompare(b.title));

    days.push({
      date,
      label,
      shortLabel,
      isWeekend,
      isHoliday,
      ...(holidayItem ? { holidayName: holidayItem.title } : {}),
      ...(examItem ? { examToday: examItem.title } : {}),
      items: merged,
    });
  }

  const todayBlocks = days[0]?.items ?? [];
  const todayDone = todayBlocks.filter((b) => b.done).length;
  const todayMinutes = todayBlocks.reduce((sum, b) => sum + b.durationMin, 0);
  const studyPlanTasksToday = todayBlocks.filter((b) => b.source === "study-plan" && b.studyTaskId).length;
  const weakest = weakTopics[0] ?? null;

  const sourcesSynced = [
    "Department Courses",
    ...(calendarItems.length > 0 ? ["Academic Calendar"] : []),
    ...(studyPlan ? ["AI Study Planner"] : []),
    ...(pendingAssignments.length > 0 ? ["Assignments"] : []),
    ...(joinedClubs.length > 0 ? ["Campus Clubs"] : []),
    ...(registeredSports.length > 0 ? ["Sports Squads"] : []),
    ...(activeProject ? ["Project Hub"] : []),
  ];

  const tips: string[] = [];
  if (studyPlan) {
    tips.push(`Synced with AI Study Planner (${studyPlan.mode} mode) — ticking tasks updates both planners.`);
  } else {
    tips.push("Syncs automatically with your courses, academic calendar, assignments, and joined clubs.");
  }
  tips.push("Spaced revision blocks are placed in high-retention evening slots around your sleep window.");

  return {
    todayDate,
    nowTime,
    generatedAt: new Date().toISOString(),
    student: {
      name: profile.name,
      department: profile.department,
      semester: profile.semester,
      degree: profile.degree,
    },
    preferences: prefs,
    days,
    summary: {
      todayTotal: todayBlocks.length,
      todayDone,
      todayMinutes,
      pendingAssignments: pendingAssignments.length,
      nextExam,
      studyPlanTasksToday,
      activeProjectName: activeProject?.title ?? null,
      joinedClubsCount: joinedClubs.length,
      registeredSportsCount: registeredSports.length,
      weakestTopic: weakest ? { topic: weakest.topic, subject: weakest.subject, mastery: weakest.mastery } : null,
      sourcesSynced,
    },
    tips,
  };
}

/** Compatibility adapter for GET /api/v1/modules/daily-plan (CalendarData shape). */
export async function generateDynamicDailyPlan(
  session: SessionPayload | { sub: string; name?: string; college: string },
): Promise<CalendarData> {
  const fullSession: SessionPayload =
    "role" in session
      ? session
      : {
          sub: session.sub,
          name: session.name ?? "Student",
          college: session.college,
          role: "student",
          tenant: "TNTU",
          mfa: true,
          exp: 0,
        };
  const overview = await buildDailyPlanOverview(fullSession);
  return {
    template: "calendar",
    days: overview.days.slice(0, 2).map((d) => ({
      day: d.label,
      items: d.items.map((it) => ({
        time: `${formatIndianTime(it.time)} – ${formatIndianTime(it.endTime)}`,
        title: it.subtitle ? `${it.title} (${it.subtitle})` : it.title,
        tag: it.tag,
        tone: it.tone,
      })),
    })),
    tips: overview.tips,
  };
}

function zodError(e: z.ZodError): MockResult {
  const fields: Record<string, string> = {};
  for (const i of e.issues) fields[String(i.path[0] ?? "_")] ??= i.message;
  return err(422, "validation", e.issues[0]?.message ?? "Please check the highlighted fields.", fields);
}

/** REST dispatcher for /api/v1/daily-plan/* endpoints. */
export async function dispatchDailyPlan(
  method: string,
  segs: string[],
  rawBody: unknown,
  session: SessionPayload,
): Promise<MockResult> {
  if (session.role !== "student") {
    return err(403, "forbidden", "Daily Routine is available for student accounts.");
  }

  const { date: todayDate } = istNowParts();

  // GET /api/v1/daily-plan
  if (method === "GET" && segs.length === 1) {
    return ok(await buildDailyPlanOverview(session));
  }

  // PATCH /api/v1/daily-plan/toggle
  if (method === "PATCH" && segs[1] === "toggle" && segs.length === 2) {
    const parsed = ToggleDailyBlockBody.safeParse(rawBody);
    if (!parsed.success) return zodError(parsed.error);
    const { date, blockId, done, studyTaskId } = parsed.data;

    const state = await loadDailyState(session.sub);
    const current = new Set(state.completions[date] ?? []);
    if (done) current.add(blockId);
    else current.delete(blockId);
    state.completions[date] = [...current];
    await saveDailyState(session, state, todayDate);

    // Mirror completion back to AI Study Planner if linked
    if (studyTaskId) {
      const plan = await studyPlanStore().get(session.sub);
      const task = plan?.tasks.find((t) => t.id === studyTaskId);
      if (plan && task) {
        task.done = done;
        plan.updatedAt = new Date().toISOString();
        await studyPlanStore().save(session.college, session.sub, plan);
      }
    }

    return ok(await buildDailyPlanOverview(session));
  }

  // POST /api/v1/daily-plan/blocks
  if (method === "POST" && segs[1] === "blocks" && segs.length === 2) {
    const parsed = CreateCustomBlockBody.safeParse(rawBody);
    if (!parsed.success) return zodError(parsed.error);
    const { date, time, durationMin, category } = parsed.data;
    const title = cleanText(parsed.data.title, 160);
    const subtitle = parsed.data.subtitle ? cleanText(parsed.data.subtitle, 200) : undefined;
    if (!title) return err(422, "validation", "Enter a valid title.", { title: "Enter a valid title" });

    const state = await loadDailyState(session.sub);
    const list = state.customBlocks[date] ?? [];
    list.push({
      id: `custom-${randomUUID().slice(0, 8)}`,
      time,
      durationMin,
      title,
      ...(subtitle ? { subtitle } : {}),
      category,
    });
    state.customBlocks[date] = list;
    await saveDailyState(session, state, todayDate);

    return ok(await buildDailyPlanOverview(session), 201);
  }

  // PATCH /api/v1/daily-plan/blocks
  if (method === "PATCH" && segs[1] === "blocks" && segs.length === 2) {
    const parsed = UpdateCustomBlockBody.safeParse(rawBody);
    if (!parsed.success) return zodError(parsed.error);
    const { date, id, time, durationMin, category } = parsed.data;
    const state = await loadDailyState(session.sub);
    const list = state.customBlocks[date] ?? [];
    const target = list.find((b) => b.id === id);
    if (!target) return err(404, "not_found", "Custom block not found.");

    if (time !== undefined) target.time = time;
    if (durationMin !== undefined) target.durationMin = durationMin;
    if (category !== undefined) target.category = category;
    if (parsed.data.title !== undefined) {
      const cleaned = cleanText(parsed.data.title, 160);
      if (cleaned) target.title = cleaned;
    }
    if (parsed.data.subtitle !== undefined) {
      target.subtitle = cleanText(parsed.data.subtitle, 200) || undefined;
    }

    await saveDailyState(session, state, todayDate);
    return ok(await buildDailyPlanOverview(session));
  }

  // DELETE /api/v1/daily-plan/blocks
  if (method === "DELETE" && segs[1] === "blocks" && segs.length === 2) {
    const parsed = RemoveBlockBody.safeParse(rawBody);
    if (!parsed.success) return zodError(parsed.error);
    const { date, blockId } = parsed.data;

    const state = await loadDailyState(session.sub);
    const customList = state.customBlocks[date] ?? [];
    const customIdx = customList.findIndex((b) => b.id === blockId);
    if (customIdx >= 0) {
      customList.splice(customIdx, 1);
      state.customBlocks[date] = customList;
    } else {
      const hidden = new Set(state.hiddenIds[date] ?? []);
      hidden.add(blockId);
      state.hiddenIds[date] = [...hidden];
    }

    await saveDailyState(session, state, todayDate);
    return ok(await buildDailyPlanOverview(session));
  }

  // PUT /api/v1/daily-plan/preferences
  if (method === "PUT" && segs[1] === "preferences" && segs.length === 2) {
    const parsed = DailyPlanPreferences.safeParse(rawBody);
    if (!parsed.success) return zodError(parsed.error);

    const state = await loadDailyState(session.sub);
    state.preferences = parsed.data;
    await saveDailyState(session, state, todayDate);

    return ok(await buildDailyPlanOverview(session));
  }

  // POST /api/v1/daily-plan/reset-day
  if (method === "POST" && segs[1] === "reset-day" && segs.length === 2) {
    const bodySchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict();
    const parsed = bodySchema.safeParse(rawBody);
    if (!parsed.success) return zodError(parsed.error);

    const state = await loadDailyState(session.sub);
    delete state.hiddenIds[parsed.data.date];
    await saveDailyState(session, state, todayDate);

    return ok(await buildDailyPlanOverview(session));
  }

  return err(404, "not_found", "Daily routine endpoint not found.");
}
