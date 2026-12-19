import "server-only";

import type { ChartSpec, Insight, Kpi, RoleHome } from "@/lib/api/schemas";
import type { SessionPayload } from "@/lib/auth/session";
import { resolveUserDepartment } from "@/lib/auth/department";
import { dataBackend, getStore } from "@/lib/data";
import { db } from "@/lib/data/postgres/db";
import { getFacultyAllocationProfile } from "./faculty-allocation";
import { getBoosterData } from "./teaching";

type QueueItem = RoleHome["queue"][number];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveCollegeUuid(collegeScope: string): Promise<string | null> {
  if (dataBackend() !== "postgres") return null;
  const row = await db().college.findFirst({
    where: {
      OR: [
        { publicId: collegeScope },
        ...(UUID_RE.test(collegeScope) ? [{ id: collegeScope }] : []),
        { name: collegeScope },
      ],
    },
    select: { id: true },
  });
  return row?.id ?? null;
}

function matchesCourse(value: string, tokens: string[]): boolean {
  const v = value.toLowerCase();
  return tokens.some((t) => {
    const lt = t.toLowerCase();
    return v === lt || v.includes(lt) || lt.includes(v);
  });
}

/**
 * Builds the Faculty Home dashboard exclusively from live database & store records:
 * - Live course allocations and today's timetable
 * - Live pending evaluation queue and confidence metrics
 * - Live graded AssignmentSubmission, EvaluationItem, and QuizAttempt scores
 * - Live Skill Booster completions & points
 * - Real CourseUnit/LessonProgress mastery or live AttendanceSession course attendance
 * - Real monthly assessment score trend across live submissions, evaluations, and quizzes
 * - Live queue from pending evaluations, draft question papers, open assignments, and calendar entries
 * - Live insights from low-scoring records, low-attendance sessions, and pending StudentSupportCase records
 */
export async function dynamicFacultyHome(session: SessionPayload): Promise<RoleHome> {
  const [profile, userDept, evalQueue, boosterSteps, collegeId] = await Promise.all([
    getFacultyAllocationProfile(session),
    resolveUserDepartment(session),
    getStore().evaluations.queue(session).catch(() => []),
    getStore().booster.steps(session.sub).catch(() => new Set<string>()),
    resolveCollegeUuid(session.college).catch(() => null),
  ]);

  const dept = userDept || profile.department;
  const deptLabel = dept ? (dept.startsWith("Department of") ? dept : `Dept of ${dept}`) : "";

  // Time-based personalized greeting
  const hour = new Date().getHours();
  const timeOfDay = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const facultyName = session.name || profile.name || "Faculty Member";
  const greeting = deptLabel ? `${timeOfDay}, ${facultyName} · ${deptLabel}` : `${timeOfDay}, ${facultyName}`;

  // 1. Classes Today (strictly from today's timetable slots; when 0, show next upcoming slot)
  const daysOfWeek = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
  const todayIdx = new Date().getDay();
  const todayDay = daysOfWeek[todayIdx]!;
  const timetable = profile.timetable || [];
  const todaySlots = timetable.filter((slot) => slot.day === todayDay);

  const assigned = profile.assignedSections || [];
  const primarySec = assigned[0];
  const primarySubj = primarySec?.shortName || primarySec?.courseCode || "Courses";
  const secName = primarySec?.section ? String(primarySec.section.split(" · ")[0]) : primarySubj;

  const classesTodayCount = todaySlots.length;
  let classesTodayHint = "No classes scheduled today";

  if (classesTodayCount > 0) {
    classesTodayHint = todaySlots.map((s) => s.shortName || String(s.section.split(" · ")[0] || s.section)).join(", ");
  } else if (timetable.length > 0) {
    for (let offset = 1; offset <= 7; offset++) {
      const nextDay = daysOfWeek[(todayIdx + offset) % 7]!;
      const nextDaySlots = timetable
        .filter((slot) => slot.day === nextDay)
        .sort((a, b) => a.period - b.period);
      if (nextDaySlots.length > 0) {
        const nextSlot = nextDaySlots[0]!;
        const nextCourse = nextSlot.shortName || nextSlot.courseCode;
        classesTodayHint = `Next class: ${nextSlot.day} ${nextSlot.time} · ${nextCourse}`;
        break;
      }
    }
  }

  // 2. Answers to review (from live evaluation queue)
  const pendingEvals = evalQueue.filter((e) => e.status === "pending");
  const pendingCount = pendingEvals.length;
  const lowConfidenceCount = pendingEvals.filter((e) => (e.result?.confidence ?? 1) < 0.85).length;
  const firstPending = pendingEvals[0];

  // 3. Live graded scores from AssignmentSubmission, EvaluationItem & QuizAttempt
  const facultyCourseTokens = Array.from(
    new Set(assigned.flatMap((s) => [s.courseCode, s.courseTitle, s.shortName]).filter(Boolean)),
  );

  type ScoreSample = {
    source: "Assignments" | "Evaluations" | "Quizzes";
    courseOrTitle: string;
    studentKey: string;
    pct: number;
    date: Date;
    isFacultyCourse: boolean;
  };

  const scoreSamples: ScoreSample[] = [];

  if (dataBackend() === "postgres") {
    try {
      const [subs, evals, quizAttempts] = await Promise.all([
        db().assignmentSubmission.findMany({
          where: {
            marks: { not: null },
            ...(collegeId ? { collegeId } : {}),
          },
          select: {
            marks: true,
            userId: true,
            gradedAt: true,
            submittedAt: true,
            assignment: { select: { maxMarks: true, title: true, course: true } },
          },
          orderBy: { submittedAt: "desc" },
          take: 200,
        }),
        db().evaluationItem.findMany({
          where: {
            status: { in: ["approved", "overridden"] },
            ...(collegeId ? { collegeId } : {}),
          },
          select: {
            studentId: true,
            assessment: true,
            aiScore: true,
            finalScore: true,
            maxScore: true,
            reviewedAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 200,
        }),
        db().quizAttempt.findMany({
          where: {
            percentage: { not: null },
            ...(collegeId ? { collegeId } : {}),
          },
          select: {
            studentId: true,
            percentage: true,
            submittedAt: true,
            startedAt: true,
            quiz: { select: { subject: true, title: true } },
          },
          orderBy: { startedAt: "desc" },
          take: 200,
        }),
      ]);

      for (const s of subs) {
        if (s.marks === null) continue;
        const pct = Math.min(100, Math.max(0, Math.round((s.marks / (s.assignment.maxMarks || 10)) * 100)));
        scoreSamples.push({
          source: "Assignments",
          courseOrTitle: s.assignment.course || s.assignment.title,
          studentKey: s.userId,
          pct,
          date: s.gradedAt ?? s.submittedAt,
          isFacultyCourse: facultyCourseTokens.length > 0 && matchesCourse(s.assignment.course, facultyCourseTokens),
        });
      }

      for (const e of evals) {
        const max = Number(e.maxScore) || 10;
        const raw = Number(e.finalScore ?? e.aiScore);
        if (!Number.isFinite(raw)) continue;
        const pct = Math.min(100, Math.max(0, Math.round((raw / max) * 100)));
        scoreSamples.push({
          source: "Evaluations",
          courseOrTitle: e.assessment,
          studentKey: e.studentId,
          pct,
          date: e.reviewedAt ?? e.createdAt,
          isFacultyCourse: facultyCourseTokens.length > 0 && matchesCourse(e.assessment, facultyCourseTokens),
        });
      }

      for (const q of quizAttempts) {
        if (q.percentage === null) continue;
        const pct = Math.min(100, Math.max(0, Math.round(Number(q.percentage))));
        const subj = q.quiz.subject || q.quiz.title;
        scoreSamples.push({
          source: "Quizzes",
          courseOrTitle: subj,
          studentKey: q.studentId,
          pct,
          date: q.submittedAt ?? q.startedAt,
          isFacultyCourse: facultyCourseTokens.length > 0 && matchesCourse(subj, facultyCourseTokens),
        });
      }
    } catch (e) {
      console.warn("[faculty-home] Error querying live score samples:", e);
    }
  }

  const facultySamples = scoreSamples.filter((s) => s.isFacultyCourse);
  const activeSamples = facultySamples.length > 0 ? facultySamples : scoreSamples;
  const avgLabel =
    facultySamples.length > 0 ? `Class average (${primarySubj})` : "Assessment average (College)";

  let liveAverageScore: number | null = null;
  let scoreDeltaText = "No graded records";
  let scoreDeltaTone: "teal" | "amber" | "brand" = "brand";

  if (activeSamples.length > 0) {
    const sorted = [...activeSamples].sort((a, b) => b.date.getTime() - a.date.getTime());
    liveAverageScore = Math.round(sorted.reduce((sum, s) => sum + s.pct, 0) / sorted.length);
    if (sorted.length >= 2) {
      const mid = Math.floor(sorted.length / 2);
      const recentAvg = Math.round(sorted.slice(0, mid).reduce((a, b) => a + b.pct, 0) / mid);
      const pastAvg = Math.round(sorted.slice(mid).reduce((a, b) => a + b.pct, 0) / (sorted.length - mid));
      const diff = recentAvg - pastAvg;
      scoreDeltaText = `${diff >= 0 ? "+" : ""}${diff}% vs prior (${sorted.length} records)`;
      scoreDeltaTone = diff >= 0 ? "teal" : "amber";
    } else {
      scoreDeltaText = "From 1 graded record";
      scoreDeltaTone = "teal";
    }
  }

  // 4. Skill Booster Progress (live from booster data)
  let boosterWeek = 1;
  let boosterDelta = "AI for Teaching";
  try {
    const boosterInfo = await getBoosterData(session.sub);
    const completedTasks = boosterInfo.tasks.filter((t) => t.complete).length;
    const completedTrackSteps = boosterInfo.tracks.reduce(
      (acc, t) => acc + t.steps.filter((s) => s.done).length,
      0,
    );
    const totalActivitiesDone = completedTasks + completedTrackSteps;
    boosterWeek = Math.min(Math.max(totalActivitiesDone + 1, 1), 12);
    boosterDelta = boosterInfo.level ? `${boosterInfo.level} · ${boosterInfo.points} pts` : "AI for Teaching";
  } catch {
    boosterWeek = Math.min(Math.max(boosterSteps.size + 1, 1), 12);
  }

  const kpis: Kpi[] = [
    {
      label: "Classes today",
      value: String(classesTodayCount),
      hint: classesTodayHint,
      tone: "brand",
    },
    {
      label: "Answers to review",
      value: String(pendingCount),
      delta: pendingCount > 0 ? "AI pre-evaluated" : "All caught up",
      tone: pendingCount > 0 ? "amber" : "teal",
    },
    {
      label: avgLabel,
      value: liveAverageScore !== null ? `${liveAverageScore}%` : "—",
      delta: scoreDeltaText,
      tone: scoreDeltaTone,
    },
    {
      label: "Skill Booster",
      value: `Week ${boosterWeek}/12`,
      delta: boosterDelta,
      tone: "gold",
    },
  ];

  // ── Charts (strictly from live DB records) ──────────────────────────
  const charts: ChartSpec[] = [];

  // Chart 1: Topic Mastery (CourseUnit + LessonProgress) or Course Attendance (AttendanceSession)
  const barData: Array<{ name: string; [key: string]: string | number }> = [];
  let barTitle = `Topic mastery — ${secName}`;
  let barSeries = "Mastery";

  if (dataBackend() === "postgres" && primarySec) {
    try {
      const dbUnits = await db().courseUnit.findMany({
        where: {
          course: {
            OR: [
              { code: primarySec.courseCode },
              { title: { contains: primarySec.courseTitle, mode: "insensitive" } },
            ],
          },
        },
        include: {
          lessons: {
            select: {
              id: true,
              _count: { select: { lessonProgress: true } },
            },
          },
        },
        orderBy: { position: "asc" },
        take: 6,
      });

      const hasAnyProgress = dbUnits.some((u) => u.lessons.some((l) => l._count.lessonProgress > 0));
      if (dbUnits.length > 0 && hasAnyProgress) {
        const studentDenom = Math.max(primarySec.studentsCount || 1, 1);
        for (const u of dbUnits) {
          const totalLessons = u.lessons.length;
          const totalCompletions = u.lessons.reduce((sum, l) => sum + l._count.lessonProgress, 0);
          const pct = totalLessons > 0 ? Math.min(100, Math.round((totalCompletions / (totalLessons * studentDenom)) * 100)) : 0;
          const shortLabel = u.title.trim().split(/\s+/)[0]?.slice(0, 8) || `Unit ${u.position}`;
          barData.push({ name: shortLabel, Mastery: pct });
        }
      }
    } catch (e) {
      console.warn("[faculty-home] Error loading course unit progress:", e);
    }
  }

  // Fallback to live AttendanceSession averages per course if no unit LessonProgress exists
  if (barData.length === 0 && dataBackend() === "postgres") {
    try {
      const attSessions = await db().attendanceSession.findMany({
        where: collegeId ? { collegeId } : undefined,
        select: { courseCode: true, attendancePercent: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      if (attSessions.length > 0) {
        barTitle = "Course attendance (%)";
        barSeries = "Attendance";
        const byCourse = new Map<string, number[]>();
        for (const s of attSessions) {
          const code = s.courseCode || "General";
          const list = byCourse.get(code) ?? [];
          list.push(Number(s.attendancePercent));
          byCourse.set(code, list);
        }
        for (const [code, pcts] of Array.from(byCourse.entries()).slice(0, 6)) {
          const avg = Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length);
          barData.push({ name: code, Attendance: avg });
        }
      }
    } catch (e) {
      console.warn("[faculty-home] Error loading attendance sessions for chart:", e);
    }
  }

  if (barData.length > 0) {
    charts.push({
      type: "bar",
      title: barTitle,
      xKey: "name",
      series: [barSeries],
      data: barData,
    });
  }

  // Chart 2: Real Monthly Assessment Score Trend across Assignments, Evaluations, Quizzes
  if (activeSamples.length > 0) {
    const monthBuckets = new Map<
      string,
      { label: string; sortKey: string; Assignments: number[]; Evaluations: number[]; Quizzes: number[] }
    >();

    for (const s of activeSamples) {
      const sortKey = `${s.date.getFullYear()}-${String(s.date.getMonth() + 1).padStart(2, "0")}`;
      const label = s.date.toLocaleString("en-US", { month: "short" });
      const bucket = monthBuckets.get(sortKey) ?? {
        label,
        sortKey,
        Assignments: [],
        Evaluations: [],
        Quizzes: [],
      };
      bucket[s.source].push(s.pct);
      monthBuckets.set(sortKey, bucket);
    }

    const sortedBuckets = Array.from(monthBuckets.values())
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .slice(-6);

    const activeSources = (["Assignments", "Evaluations", "Quizzes"] as const).filter((src) =>
      sortedBuckets.some((b) => b[src].length > 0),
    );

    const trendData = sortedBuckets.map((b) => {
      const row: Record<string, string | number> = { name: b.label };
      for (const src of activeSources) {
        if (b[src].length > 0) {
          row[src] = Math.round(b[src].reduce((a, c) => a + c, 0) / b[src].length);
        }
      }
      return row;
    });

    if (trendData.length > 0 && activeSources.length > 0) {
      charts.push({
        type: "line",
        title: "Assessment score trend (%)",
        xKey: "name",
        series: [...activeSources],
        data: trendData,
      });
    }
  }

  // ── Queue ("Needs your attention") ──────────────────────────────────
  const queue: QueueItem[] = [];

  if (pendingCount > 0) {
    const pendingAssessment = firstPending?.assessment || `${primarySubj} assessment`;
    queue.push({
      title: `Review AI-evaluated answers (${pendingCount})`,
      meta: `${pendingAssessment} · ${lowConfidenceCount > 0 ? `${lowConfidenceCount} flagged low confidence` : "Pending faculty approval"}`,
      href: "/faculty/evaluation",
      tone: "amber",
    });
  } else {
    queue.push({
      title: "All AI evaluations approved",
      meta: "No pending student answer sheets to verify",
      href: "/faculty/evaluation",
      tone: "teal",
    });
  }

  if (dataBackend() === "postgres") {
    const todayIso = new Date().toISOString().slice(0, 10);
    try {
      const [draftPapers, openAssignments, upcomingEvents] = await Promise.all([
        db().questionPaper.findMany({
          where: {
            ...(collegeId ? { collegeId } : {}),
            status: "Draft",
          },
          orderBy: { updatedAt: "desc" },
          take: 2,
          select: { courseCode: true, examType: true },
        }),
        db().assignment.findMany({
          where: {
            ...(collegeId ? { collegeId } : {}),
            status: "Open",
          },
          orderBy: { dueAt: "asc" },
          take: 2,
          select: { title: true, course: true, due: true },
        }),
        db().calendarEntry.findMany({
          where: {
            ...(collegeId ? { collegeId } : {}),
            date: { gte: todayIso },
          },
          orderBy: { date: "asc" },
          take: 2,
          select: { title: true, date: true, timeLabel: true },
        }),
      ]);

      for (const paper of draftPapers) {
        queue.push({
          title: `Finalize draft paper: ${paper.courseCode}`,
          meta: `${paper.examType} · Draft`,
          href: "/faculty/question-generator",
          tone: "brand",
        });
      }

      for (const asn of openAssignments) {
        queue.push({
          title: asn.title,
          meta: `${asn.course} · Due ${asn.due}`,
          href: "/faculty/assignments",
          tone: "brand",
        });
      }

      for (const ev of upcomingEvents) {
        queue.push({
          title: ev.title,
          meta: `${ev.date} · ${ev.timeLabel}`,
          href: "/faculty/academic-calendar",
          tone: "teal",
        });
      }
    } catch (e) {
      console.warn("[faculty-home] Error loading queue items:", e);
    }
  }

  // ── AI Insights (strictly evidence-linked to live records) ──────────
  const insights: Insight[] = [];

  const lowScoring = activeSamples.filter((s) => s.pct < 60);
  if (lowScoring.length > 0) {
    const distinctStudents = new Set(lowScoring.map((s) => s.studentKey)).size;
    const sample = lowScoring[0]!;
    insights.push({
      title: "Remedial recap suggested",
      body: `${distinctStudents} student${distinctStudents === 1 ? "" : "s"} scored below 60% (including ${sample.courseOrTitle}).`,
      evidence: `Live ${sample.source.toLowerCase()} · ${lowScoring.length} record${lowScoring.length === 1 ? "" : "s"} below 60%`,
      tone: "amber",
    });
  }

  if (dataBackend() === "postgres") {
    try {
      const pendingSupportCount = await db().studentSupportCase.count({
        where: {
          ...(collegeId ? { collegeId } : {}),
          status: "Pending review",
        },
      });
      if (pendingSupportCount > 0) {
        insights.push({
          title: `${pendingSupportCount} support recommendation${pendingSupportCount === 1 ? "" : "s"}`,
          body: `${pendingSupportCount} student support case${pendingSupportCount === 1 ? " is" : "s are"} pending faculty review.`,
          evidence: "Live Student Support records · Pending review",
          tone: "rose",
        });
      }
    } catch (e) {
      console.warn("[faculty-home] Error counting support cases:", e);
    }
  }

  const lowAttendanceSession = (profile.recentAttendance || []).find((s) => s.attendancePercent < 75);
  if (lowAttendanceSession) {
    insights.push({
      title: `Low attendance in ${lowAttendanceSession.courseCode}`,
      body: `${lowAttendanceSession.section} recorded ${lowAttendanceSession.attendancePercent}% attendance on ${lowAttendanceSession.date}.`,
      evidence: `Attendance session · ${lowAttendanceSession.presentCount}/${lowAttendanceSession.totalStudents} present`,
      tone: "amber",
    });
  }

  if (insights.length === 0) {
    insights.push({
      title: "No active alerts",
      body: "No low-scoring submissions, low-attendance sessions, or pending support cases were found in live records.",
      evidence: "Live database check",
      tone: "teal",
    });
  }

  return {
    greeting,
    department: dept,
    kpis,
    charts,
    insights,
    queue,
  };
}
