import "server-only";

import { z } from "zod";
import type { SessionPayload } from "@/lib/auth/session";
import { dataBackend } from "@/lib/data";
import { db } from "@/lib/data/postgres/db";
import { geminiEnabled, geminiJson } from "@/lib/ai/gemini";

import { getFacultyAllocationProfile, getSectionRoster, type StudentRosterItem } from "./faculty-allocation";
import { audit } from "./audit";

/* ── Types ───────────────────────────────────────────────────────────────── */

export interface TopicMasteryDetail {
  id: string;
  unit: string;
  title: string;
  classMastery: number;
  benchmark: number;
  status: "Critical Need" | "Needs Reinforcement" | "Mastered";
  avgMistakes: number;
  testedQuestionsCount: number;
  keyMisconceptions: string[];
  recommendedStrategy: string;
}

export interface AssessmentTrendPoint {
  id: string;
  assessment: string;
  averageScore: number;
  passPercentage: number;
  highestScore: number;
  lowestScore: number;
  benchmark: number;
}

export interface ScoreDistributionBucket {
  range: string;
  label: string;
  count: number;
  percentage: number;
  tone: "rose" | "amber" | "teal" | "brand";
}

export interface StudentDiagnosticItem {
  id: string;
  name: string;
  rollNo: string;
  section: string;
  attendancePercent: number;
  averageScore: number;
  riskSignal: "Low Mastery" | "Attendance Warning" | "Normal" | "Top Performer";
  riskLevel: "High" | "Medium" | "Low";
  weakTopics: string[];
  remedialStatus: "Action Needed" | "Session Scheduled" | "Peer Tutored" | "Resolved";
  email?: string;
  phone?: string;
}

export interface AiRemedialRecommendation {
  id: string;
  topicTitle: string;
  unit: string;
  targetCohort: string;
  affectedCount: number;
  reason: string;
  suggestedAction: string;
  priority: "High" | "Medium" | "Normal";
  estimatedGain: string;
}

export interface RemedialInterventionRecord {
  id: string;
  sectionId: string;
  sectionName: string;
  courseCode: string;
  topic: string;
  strategy: "Remedial Lecture" | "1-on-1 Mentoring" | "Peer Tutoring Group" | "Targeted Practice Worksheet";
  date: string;
  timeSlot: string;
  venue: string;
  targetStudentCount: number;
  targetStudentNames: string[];
  status: "Scheduled" | "In Progress" | "Completed" | "Cancelled";
  facultyNotes?: string;
  createdAt: string;
}

export interface ClassAnalyticsResponse {
  profile: {
    facultyName: string;
    designation: string;
    department: string;
  };
  assessmentFilter: string;
  assessments: Array<{ id: string; label: string }>;
  sections: Array<{
    id: string;
    courseCode: string;
    courseTitle: string;
    shortName: string;
    section: string;
    studentsCount: number;
    attendancePercent: number;
    averageScore: number;
  }>;
  selectedSection: {
    id: string;
    courseCode: string;
    courseTitle: string;
    section: string;
    studentsCount: number;
    attendancePercent: number;
    averageScore: number;
    room: string;
  };
  kpis: {
    classAverage: number;
    averageDelta: string;
    atRiskCount: number;
    highPerformersCount: number;
    topicMasteryRate: number;
    attendanceRate: number;
    activeInterventionsCount: number;
  };
  topics: TopicMasteryDetail[];
  assessmentTrends: AssessmentTrendPoint[];
  scoreDistribution: ScoreDistributionBucket[];
  students: StudentDiagnosticItem[];
  aiRecommendations: AiRemedialRecommendation[];
  interventions: RemedialInterventionRecord[];
}

/* ── In-Memory Fallback Store (only used when DATA_BACKEND=memory) ───────── */

let remedialInterventionsStore: RemedialInterventionRecord[] = [
  {
    id: "rem-101",
    sectionId: "sec-cse-a-dbms",
    sectionName: "CSE-A · Sem 5",
    courseCode: "CS3492",
    topic: "Unit 3: Normalization & Functional Dependencies",
    strategy: "Remedial Lecture",
    date: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    timeSlot: "16:00 - 17:00",
    venue: "Seminar Hall 2 / LH-204",
    targetStudentCount: 4,
    targetStudentNames: ["Aakash R", "Abishek K", "Kiruthika N", "Mithun S"],
    status: "Scheduled",
    facultyNotes: "Focus on 3NF vs BCNF lossless decomposition algorithms and canonical cover calculations.",
    createdAt: new Date(Date.now() - 24 * 3600000).toISOString(),
  },
];

/* ── Postgres Persistence Helpers ────────────────────────────────────────── */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveCollegeUuid(collegeScope?: string): Promise<string | null> {
  if (!collegeScope || collegeScope === "all") return null;
  const t = db();
  const col = await t.college.findFirst({
    where: {
      OR: [
        { publicId: collegeScope },
        ...(UUID_RE.test(collegeScope) ? [{ id: collegeScope }] : []),
        { name: collegeScope },
      ],
    },
    select: { id: true },
  });
  return col?.id ?? null;
}

interface RemedialDbRow {
  id: string;
  sectionId: string;
  sectionName: string;
  courseCode: string;
  topic: string;
  strategy: string;
  date: string;
  timeSlot: string;
  venue: string;
  targetStudentCount: number;
  targetStudentNames: unknown;
  status: string;
  facultyNotes: string | null;
  createdAt: Date | string;
}

function mapDbRowToRecord(r: RemedialDbRow): RemedialInterventionRecord {
  const names = Array.isArray(r.targetStudentNames)
    ? r.targetStudentNames.map((n) => String(n)).filter(Boolean)
    : [];
  return {
    id: r.id,
    sectionId: r.sectionId,
    sectionName: r.sectionName,
    courseCode: r.courseCode,
    topic: r.topic,
    strategy: (r.strategy as RemedialInterventionRecord["strategy"]) || "Remedial Lecture",
    date: r.date,
    timeSlot: r.timeSlot,
    venue: r.venue,
    targetStudentCount: Number(r.targetStudentCount) || names.length || 1,
    targetStudentNames: names,
    status: (r.status as RemedialInterventionRecord["status"]) || "Scheduled",
    facultyNotes: r.facultyNotes || undefined,
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
  };
}

async function listInterventionsForSection(
  sectionId: string,
  collegeScope?: string
): Promise<RemedialInterventionRecord[]> {
  if (dataBackend() !== "postgres") {
    return remedialInterventionsStore.filter(
      (int) => int.sectionId === sectionId || int.sectionId === "sec-all"
    );
  }
  const t = db();
  const collegeUuid = await resolveCollegeUuid(collegeScope);
  const rows = collegeUuid
    ? await t.$queryRaw<RemedialDbRow[]>`
        SELECT
          id::text as "id",
          section_id as "sectionId",
          section_name as "sectionName",
          course_code as "courseCode",
          topic,
          strategy,
          date,
          time_slot as "timeSlot",
          venue,
          target_student_count as "targetStudentCount",
          target_student_names as "targetStudentNames",
          status,
          faculty_notes as "facultyNotes",
          created_at as "createdAt"
        FROM remedial_interventions
        WHERE (section_id = ${sectionId} OR section_id = 'sec-all')
          AND (college_id = ${collegeUuid}::uuid OR college_id IS NULL)
        ORDER BY created_at DESC
      `
    : await t.$queryRaw<RemedialDbRow[]>`
        SELECT
          id::text as "id",
          section_id as "sectionId",
          section_name as "sectionName",
          course_code as "courseCode",
          topic,
          strategy,
          date,
          time_slot as "timeSlot",
          venue,
          target_student_count as "targetStudentCount",
          target_student_names as "targetStudentNames",
          status,
          faculty_notes as "facultyNotes",
          created_at as "createdAt"
        FROM remedial_interventions
        WHERE (section_id = ${sectionId} OR section_id = 'sec-all')
        ORDER BY created_at DESC
      `;
  return rows.map(mapDbRowToRecord);
}

/* ── Assessment Definitions & Dynamic Pedagogy ───────────────────────────── */

const ASSESSMENT_DEFS = [
  { id: "all", label: "All Term Assessments", unitIndices: [0, 1, 2, 3, 4], scoreOffset: 0 },
  { id: "diagnostic", label: "Diagnostic Baseline", unitIndices: [0], scoreOffset: -8 },
  { id: "ut1", label: "Unit Test 1 (U1 & U2)", unitIndices: [0, 1], scoreOffset: 4 },
  { id: "midterm", label: "Midterm Examination", unitIndices: [0, 1, 2], scoreOffset: -4 },
  { id: "ut2", label: "Unit Test 2 (U3 & U4)", unitIndices: [2, 3], scoreOffset: 1 },
  { id: "cia", label: "Continuous Internal (CIA)", unitIndices: [3, 4], scoreOffset: 3 },
] as const;

function getTopicPedagogy(unitTitle: string, courseTitle: string, mastery: number): { misconceptions: string[]; strategy: string } {
  const lower = unitTitle.toLowerCase();
  if (/er model|relational algebra/.test(lower)) {
    return {
      misconceptions: [
        "Cardinality mapping constraints in complex relationship sets (M:N vs 1:N)",
        "Distinction between weak entity identifying relationships and standard foreign keys",
      ],
      strategy: "Hands-on ER diagram schema mapping exercises with peer code-review.",
    };
  }
  if (/sql|joins|queries/.test(lower)) {
    return {
      misconceptions: [
        "Correlated subqueries vs JOIN optimization execution paths",
        "GROUP BY aggregation constraints when filtering non-aggregated columns",
      ],
      strategy: "Live SQL playground query execution plan walkthrough with visual syntax breakdown.",
    };
  }
  if (/normaliz|functional depend|bcnf|3nf/.test(lower)) {
    return {
      misconceptions: [
        "Identifying minimal canonical cover for complex functional dependency sets",
        "Lossless-join vs dependency-preservation verification during BCNF decomposition",
      ],
      strategy: "Interactive decomposition matrix workshop with step-by-step algorithmic flowchart.",
    };
  }
  if (/transaction|acid|concurrency|locking/.test(lower)) {
    return {
      misconceptions: [
        "Conflict serializability precedence graph cycle detection vs view serializability",
        "Two-Phase Locking (2PL) vs Strict 2PL cascading abort prevention",
      ],
      strategy: "Transaction schedule simulation using interactive timeline cards.",
    };
  }
  if (/nosql|distributed|cap theorem/.test(lower)) {
    return {
      misconceptions: [
        "CAP theorem consistency trade-offs (Eventual Consistency vs Strong Consistency)",
        "Document store data embedding vs referencing performance implications",
      ],
      strategy: "Comparative architectural case study between relational models and distributed NoSQL stores.",
    };
  }

  return {
    misconceptions: [
      `Incomplete grasp of core principles and boundary conditions in ${unitTitle}`,
      `Application errors when solving multi-step problems in ${courseTitle}`,
    ],
    strategy:
      mastery < 55
        ? `Deliver a 45-min guided clinic on ${unitTitle} with worked examples and peer pairing.`
        : `Assign targeted practice drills on ${unitTitle} with formative exit-ticket verification.`,
  };
}

function deterministicStudentAssessmentScore(
  baseScore: number,
  studentIdx: number,
  assessmentId: string,
  baseOffset: number
): number {
  if (assessmentId === "all") return Math.max(0, Math.min(100, Math.round(baseScore)));
  // Deterministic per-student, per-assessment variance so trends and distributions are realistic
  const seed = assessmentId.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const delta = (((studentIdx * 13 + seed) % 15) - 7) + baseOffset;
  return Math.max(18, Math.min(100, Math.round(baseScore + delta)));
}

/* ── Core Analytics Engine ───────────────────────────────────────────────── */

export async function getClassAnalyticsData(
  session: SessionPayload | { sub: string; name?: string; college: string; role: SessionPayload["role"] },
  requestedSectionId?: string,
  requestedAssessmentFilter?: string
): Promise<ClassAnalyticsResponse> {
  const assessmentFilter = ASSESSMENT_DEFS.some((a) => a.id === requestedAssessmentFilter)
    ? requestedAssessmentFilter!
    : "all";
  const activeAssessmentDef = ASSESSMENT_DEFS.find((a) => a.id === assessmentFilter) || ASSESSMENT_DEFS[0];

  const profile = await getFacultyAllocationProfile(session);
  const sections = profile.assignedSections;

  // Determine active section
  let activeSection = sections.find((s) => s.id === requestedSectionId);
  if (!activeSection && sections.length > 0) {
    activeSection = sections[0];
  }

  if (!activeSection) {
    activeSection = {
      id: "sec-default",
      courseCode: "CS3492",
      courseTitle: "Database Management Systems",
      shortName: "DBMS",
      section: "CSE-A · Sem 5",
      studentsCount: 60,
      attendancePercent: 86,
      averageScore: 72,
      nextClass: "Today 09:00",
      room: "LH-204",
      hoursPerWeek: 4,
      units: [
        { id: "u-1", unit: "Unit 1", title: "ER Model & Relational Algebra", classMastery: 78 },
        { id: "u-2", unit: "Unit 2", title: "SQL Queries & Joins", classMastery: 82 },
        { id: "u-3", unit: "Unit 3", title: "Normalization & Functional Dependencies", classMastery: 46 },
        { id: "u-4", unit: "Unit 4", title: "Transaction Processing & ACID", classMastery: 62 },
        { id: "u-5", unit: "Unit 5", title: "NoSQL & Distributed Databases", classMastery: 38 },
      ],
    };
  }

  // 1. Fetch Students Roster & Real Evaluation/Submission Scores from Postgres
  const rosterItems: StudentRosterItem[] = await getSectionRoster(activeSection.id, session.college);

  // Check if Postgres has real evaluation items or assignment submissions for these students
  const realScoreByStudentId = new Map<string, number[]>();
  const realAssessmentScores = new Map<string, Map<string, number>>();
  if (dataBackend() === "postgres" && rosterItems.length > 0) {
    try {
      const t = db();
      const studentUuids = rosterItems.map((s) => s.id).filter((id) => UUID_RE.test(id));
      if (studentUuids.length > 0) {
        const evalRows = await t.evaluationItem.findMany({
          where: { studentId: { in: studentUuids } },
          select: { studentId: true, assessment: true, aiScore: true, finalScore: true, maxScore: true },
        });
        for (const ev of evalRows) {
          const max = Number(ev.maxScore) || 100;
          const raw = Number(ev.finalScore ?? ev.aiScore) || 0;
          const pct = Math.round((raw / max) * 100);
          const arr = realScoreByStudentId.get(ev.studentId) || [];
          arr.push(pct);
          realScoreByStudentId.set(ev.studentId, arr);

          const assessKey = ev.assessment.toLowerCase();
          const mappedKey = assessKey.includes("midterm")
            ? "midterm"
            : assessKey.includes("unit test 1") || assessKey.includes("ut1")
            ? "ut1"
            : assessKey.includes("unit test 2") || assessKey.includes("ut2")
            ? "ut2"
            : assessKey.includes("cia") || assessKey.includes("continuous")
            ? "cia"
            : "diagnostic";
          const m = realAssessmentScores.get(mappedKey) || new Map<string, number>();
          m.set(ev.studentId, pct);
          realAssessmentScores.set(mappedKey, m);
        }
      }
    } catch (e) {
      console.warn("[class-analytics] evaluationItem lookup skipped:", e);
    }
  }

  // 2. Load persisted remedial interventions for this section
  const sectionInterventions = await listInterventionsForSection(activeSection.id, session.college);

  // 3. Build Topic Mastery Details (filtered by assessment unit scope if applicable)
  const benchmark = 75;
  const allUnits = activeSection.units || [];
  const scopedUnits =
    assessmentFilter === "all"
      ? allUnits
      : allUnits.filter((_, idx) => (activeAssessmentDef.unitIndices as readonly number[]).includes(idx));
  const unitsToRender = scopedUnits.length > 0 ? scopedUnits : allUnits;

  const topics: TopicMasteryDetail[] = unitsToRender.map((u, i) => {
    const baseMastery = Math.round(u.classMastery || 70);
    const mastery = Math.max(20, Math.min(98, baseMastery + (assessmentFilter === "all" ? 0 : activeAssessmentDef.scoreOffset)));
    const pedagogy = getTopicPedagogy(u.title, activeSection!.courseTitle, mastery);

    let status: TopicMasteryDetail["status"] = "Mastered";
    if (mastery < 50) status = "Critical Need";
    else if (mastery < 70) status = "Needs Reinforcement";

    return {
      id: u.id || `unit-${i + 1}`,
      unit: u.unit || `Unit ${i + 1}`,
      title: u.title,
      classMastery: mastery,
      benchmark,
      status,
      avgMistakes: Math.max(0.4, Number(((100 - mastery) / 11).toFixed(1))),
      testedQuestionsCount: 15 + i * 5,
      keyMisconceptions: pedagogy.misconceptions,
      recommendedStrategy: pedagogy.strategy,
    };
  });

  const topicMasteryRate =
    topics.length > 0 ? Math.round(topics.reduce((acc, t) => acc + t.classMastery, 0) / topics.length) : 72;

  // 4. Compute Assessment Trends dynamically from the actual student roster scores
  const trendDefs = ASSESSMENT_DEFS.filter((d) => d.id !== "all");
  const assessmentTrends: AssessmentTrendPoint[] = trendDefs.map((def) => {
    const realMap = realAssessmentScores.get(def.id);
    const scores = rosterItems.map((s, idx) => {
      if (realMap?.has(s.id)) return realMap.get(s.id)!;
      return deterministicStudentAssessmentScore(s.averageScore, idx, def.id, def.scoreOffset);
    });
    const avg = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : activeSection!.averageScore;
    const passCount = scores.filter((sc) => sc >= 50).length;
    const passPct = scores.length > 0 ? Math.round((passCount / scores.length) * 100) : 80;
    const highest = scores.length > 0 ? Math.max(...scores) : 92;
    const lowest = scores.length > 0 ? Math.min(...scores) : 42;

    return {
      id: def.id,
      assessment: def.label,
      averageScore: avg,
      passPercentage: passPct,
      highestScore: highest,
      lowestScore: lowest,
      benchmark,
    };
  });

  // 5. Map Students to Rich Diagnostic Items (reflecting selected assessmentFilter & persisted interventions)
  const weakUnitTitles = topics.filter((t) => t.classMastery < 65).map((t) => t.unit);

  const students: StudentDiagnosticItem[] = rosterItems.map((s, idx) => {
    const realArr = realScoreByStudentId.get(s.id);
    const baseStudentScore =
      realArr && realArr.length > 0
        ? Math.round(realArr.reduce((a, b) => a + b, 0) / realArr.length)
        : s.averageScore;

    const realForFilter = realAssessmentScores.get(assessmentFilter)?.get(s.id);
    const effectiveScore =
      realForFilter !== undefined
        ? realForFilter
        : deterministicStudentAssessmentScore(
            baseStudentScore,
            idx,
            assessmentFilter,
            activeAssessmentDef.scoreOffset
          );

    const isAtRiskScore = effectiveScore < 50;
    const isAtRiskAttendance = s.attendancePercent < 75;

    let riskSignal: StudentDiagnosticItem["riskSignal"] = "Normal";
    let riskLevel: StudentDiagnosticItem["riskLevel"] = "Low";

    if (isAtRiskScore) {
      riskSignal = "Low Mastery";
      riskLevel = "High";
    } else if (isAtRiskAttendance) {
      riskSignal = "Attendance Warning";
      riskLevel = "Medium";
    } else if (effectiveScore >= 85 && s.attendancePercent >= 90) {
      riskSignal = "Top Performer";
      riskLevel = "Low";
    }

    const studentWeakUnits: string[] = [];
    if (isAtRiskScore || effectiveScore < 65) {
      if (weakUnitTitles.length > 0) {
        studentWeakUnits.push(weakUnitTitles[idx % weakUnitTitles.length]!);
      }
      if (idx % 3 === 0 && weakUnitTitles.length > 1) {
        studentWeakUnits.push(weakUnitTitles[(idx + 1) % weakUnitTitles.length]!);
      }
    }

    const activeIntervention = sectionInterventions.find(
      (int) =>
        int.status !== "Cancelled" &&
        int.targetStudentNames.some((name) => s.name.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(s.name.toLowerCase()))
    );

    let remedialStatus: StudentDiagnosticItem["remedialStatus"] = "Action Needed";
    if (riskLevel === "Low") {
      remedialStatus = "Resolved";
    } else if (activeIntervention) {
      remedialStatus = activeIntervention.status === "Completed" ? "Resolved" : "Session Scheduled";
    }

    return {
      id: s.id,
      name: s.name,
      rollNo: s.rollNo,
      section: s.section || activeSection!.section,
      attendancePercent: s.attendancePercent,
      averageScore: effectiveScore,
      riskSignal,
      riskLevel,
      weakTopics: studentWeakUnits.length > 0 ? studentWeakUnits : ["None identified"],
      remedialStatus,
      email: s.email,
      phone: s.phone,
    };
  });

  // 6. Score Distribution Buckets
  const totalStudents = students.length || 1;
  const countUnder50 = students.filter((s) => s.averageScore < 50).length;
  const count50to65 = students.filter((s) => s.averageScore >= 50 && s.averageScore < 65).length;
  const count65to80 = students.filter((s) => s.averageScore >= 65 && s.averageScore < 80).length;
  const countOver80 = students.filter((s) => s.averageScore >= 80).length;

  const scoreDistribution: ScoreDistributionBucket[] = [
    {
      range: "< 50%",
      label: "At-Risk / Needs Remedial",
      count: countUnder50,
      percentage: Math.round((countUnder50 / totalStudents) * 100),
      tone: "rose",
    },
    {
      range: "50% – 64%",
      label: "Borderline / Needs Practice",
      count: count50to65,
      percentage: Math.round((count50to65 / totalStudents) * 100),
      tone: "amber",
    },
    {
      range: "65% – 79%",
      label: "Proficient / Satisfactory",
      count: count65to80,
      percentage: Math.round((count65to80 / totalStudents) * 100),
      tone: "brand",
    },
    {
      range: "80% – 100%",
      label: "High Mastery / Distinction",
      count: countOver80,
      percentage: Math.round((countOver80 / totalStudents) * 100),
      tone: "teal",
    },
  ];

  // 7. AI Remedial Recommendations Engine (synthesized from live topics & students)
  const aiRecommendations: AiRemedialRecommendation[] = [];

  const criticalTopics = topics.filter((t) => t.classMastery < 60);
  criticalTopics.forEach((ct) => {
    const strugglingStudents = students.filter((s) => s.weakTopics.includes(ct.unit) || s.averageScore < 60);
    const gap = Math.max(5, benchmark - ct.classMastery);
    aiRecommendations.push({
      id: `ai-rec-${ct.id}`,
      topicTitle: ct.title,
      unit: ct.unit,
      targetCohort: `${strugglingStudents.length} students with sub-60% mastery in ${ct.unit}`,
      affectedCount: strugglingStudents.length,
      reason: `Class mastery is at ${ct.classMastery}% (benchmark: ${benchmark}%). Common pitfall: ${ct.keyMisconceptions[0] || "Foundational concept gap"}.`,
      suggestedAction: `Organize a 45-minute interactive booster clinic focusing on ${ct.title}. Pair students with high-performing peers.`,
      priority: ct.classMastery < 50 ? "High" : "Medium",
      estimatedGain: `+${Math.min(25, Math.round(gap * 0.6))}% expected score jump`,
    });
  });

  const attRiskStudents = students.filter((s) => s.attendancePercent < 75);
  if (attRiskStudents.length > 0) {
    aiRecommendations.push({
      id: "ai-rec-att-risk",
      topicTitle: "Attendance & Continuity Intervention",
      unit: "Continuous Assessment",
      targetCohort: `${attRiskStudents.length} students with attendance below 75% regulatory mandate`,
      affectedCount: attRiskStudents.length,
      reason: `Students under 75% attendance in ${activeSection.courseCode} risk condonation/detention and lower internal marks.`,
      suggestedAction: "Trigger mentor alert notifications and offer recorded lecture review credits with mandatory quiz check-ins.",
      priority: "High",
      estimatedGain: "Curb semester condonation risk",
    });
  }

  // 8. Compute Live KPIs from filtered students & persisted interventions
  const classAverage =
    students.length > 0
      ? Math.round(students.reduce((sum, s) => sum + s.averageScore, 0) / students.length)
      : activeSection.averageScore;

  const baselineAvg = assessmentTrends[0]?.averageScore ?? classAverage;
  const deltaVal = classAverage - baselineAvg;
  const averageDelta =
    assessmentFilter === "diagnostic"
      ? "Baseline reference"
      : `${deltaVal >= 0 ? "+" : ""}${deltaVal}% vs baseline`;

  const attendanceRate =
    students.length > 0
      ? Math.round(students.reduce((sum, s) => sum + s.attendancePercent, 0) / students.length)
      : activeSection.attendancePercent;

  const atRiskCount = students.filter((s) => s.riskLevel === "High" || s.riskSignal === "Attendance Warning").length;
  const highPerformersCount = students.filter((s) => s.riskSignal === "Top Performer").length;
  const activeInterventionsCount = sectionInterventions.filter(
    (i) => i.status !== "Completed" && i.status !== "Cancelled"
  ).length;

  return {
    profile: {
      facultyName: profile.name || "Dr. Meena Raghavan",
      designation: profile.designation || "Associate Professor",
      department: profile.department || "Computer Science & Engineering",
    },
    assessmentFilter,
    assessments: ASSESSMENT_DEFS.map((a) => ({ id: a.id, label: a.label })),
    sections: sections.map((s) => ({
      id: s.id,
      courseCode: s.courseCode,
      courseTitle: s.courseTitle,
      shortName: s.shortName,
      section: s.section,
      studentsCount: s.studentsCount,
      attendancePercent: s.attendancePercent,
      averageScore: s.averageScore,
    })),
    selectedSection: {
      id: activeSection.id,
      courseCode: activeSection.courseCode,
      courseTitle: activeSection.courseTitle,
      section: activeSection.section,
      studentsCount: students.length || activeSection.studentsCount,
      attendancePercent: attendanceRate,
      averageScore: classAverage,
      room: activeSection.room || "LH-204",
    },
    kpis: {
      classAverage,
      averageDelta,
      atRiskCount,
      highPerformersCount,
      topicMasteryRate,
      attendanceRate,
      activeInterventionsCount,
    },
    topics,
    assessmentTrends,
    scoreDistribution,
    students,
    aiRecommendations,
    interventions: sectionInterventions,
  };
}

/* ── Actions: Create Remedial Intervention (Persisted to Postgres) ───────── */

export async function createRemedialIntervention(
  session: SessionPayload | { sub: string; name?: string; college: string },
  input: {
    sectionId: string;
    sectionName?: string;
    courseCode?: string;
    topic: string;
    strategy: RemedialInterventionRecord["strategy"];
    date: string;
    timeSlot: string;
    venue: string;
    targetStudentCount?: number;
    targetStudentNames?: string[];
    facultyNotes?: string;
  }
): Promise<RemedialInterventionRecord> {
  const newId = `rem-${Date.now()}`;
  const names = input.targetStudentNames || [];
  const targetCount = input.targetStudentCount || names.length || 1;
  const record: RemedialInterventionRecord = {
    id: newId,
    sectionId: input.sectionId,
    sectionName: input.sectionName || "Assigned Section",
    courseCode: input.courseCode || "COURSE",
    topic: input.topic,
    strategy: input.strategy,
    date: input.date,
    timeSlot: input.timeSlot,
    venue: input.venue,
    targetStudentCount: targetCount,
    targetStudentNames: names,
    status: "Scheduled",
    facultyNotes: input.facultyNotes,
    createdAt: new Date().toISOString(),
  };

  if (dataBackend() === "postgres") {
    const t = db();
    const collegeUuid = await resolveCollegeUuid(session.college);
    const inserted = await t.$queryRaw<RemedialDbRow[]>`
      INSERT INTO remedial_interventions (
        college_id,
        section_id,
        section_name,
        course_code,
        topic,
        strategy,
        date,
        time_slot,
        venue,
        target_student_count,
        target_student_names,
        status,
        faculty_notes,
        created_by
      ) VALUES (
        ${collegeUuid}::uuid,
        ${input.sectionId},
        ${record.sectionName},
        ${record.courseCode},
        ${record.topic},
        ${record.strategy},
        ${record.date},
        ${record.timeSlot},
        ${record.venue},
        ${targetCount},
        ${names}::text[],
        'Scheduled',
        ${input.facultyNotes || ""},
        ${session.sub}
      )
      RETURNING
        id::text as "id",
        section_id as "sectionId",
        section_name as "sectionName",
        course_code as "courseCode",
        topic,
        strategy,
        date,
        time_slot as "timeSlot",
        venue,
        target_student_count as "targetStudentCount",
        target_student_names as "targetStudentNames",
        status,
        faculty_notes as "facultyNotes",
        created_at as "createdAt"
    `;
    if (inserted[0]) {
      const saved = mapDbRowToRecord(inserted[0]);
      await audit(
        session.name || "Faculty",
        `Scheduled Remedial Intervention: ${saved.strategy}`,
        `${saved.topic} · ${saved.sectionName}`,
        { collegeId: session.college === "all" ? undefined : session.college, actorSub: session.sub }
      );
      return saved;
    }
  } else {
    remedialInterventionsStore = [record, ...remedialInterventionsStore];
  }

  await audit(
    session.name || "Faculty",
    `Scheduled Remedial Intervention: ${record.strategy}`,
    `${record.topic} · ${record.sectionName}`,
    { collegeId: session.college === "all" ? undefined : session.college, actorSub: session.sub }
  );

  return record;
}

/* ── Actions: Update Status (Persisted to Postgres) ──────────────────────── */

export async function updateRemedialStatus(
  session: SessionPayload | { sub: string; name?: string; college: string },
  id: string,
  status: RemedialInterventionRecord["status"]
): Promise<RemedialInterventionRecord | null> {
  if (dataBackend() === "postgres") {
    if (!UUID_RE.test(id)) return null;
    const t = db();
    const updated = await t.$queryRaw<RemedialDbRow[]>`
      UPDATE remedial_interventions
      SET status = ${status}, updated_at = now()
      WHERE id = ${id}::uuid
      RETURNING
        id::text as "id",
        section_id as "sectionId",
        section_name as "sectionName",
        course_code as "courseCode",
        topic,
        strategy,
        date,
        time_slot as "timeSlot",
        venue,
        target_student_count as "targetStudentCount",
        target_student_names as "targetStudentNames",
        status,
        faculty_notes as "facultyNotes",
        created_at as "createdAt"
    `;
    if (!updated[0]) return null;
    const rec = mapDbRowToRecord(updated[0]);
    await audit(
      session.name || "Faculty",
      `Updated Remedial Intervention Status: ${status}`,
      `${rec.topic} · ${rec.sectionName}`,
      { collegeId: session.college === "all" ? undefined : session.college, actorSub: session.sub }
    );
    return rec;
  }

  const item = remedialInterventionsStore.find((i) => i.id === id);
  if (!item) return null;
  item.status = status;

  await audit(
    session.name || "Faculty",
    `Updated Remedial Intervention Status: ${status}`,
    `${item.topic} · ${item.sectionName}`,
    { collegeId: session.college === "all" ? undefined : session.college, actorSub: session.sub }
  );

  return item;
}

/* ── Actions: Delete Remedial Intervention (Persisted to Postgres) ───────── */

export async function deleteRemedialIntervention(
  session: SessionPayload | { sub: string; name?: string; college: string },
  id: string
): Promise<boolean> {
  if (dataBackend() === "postgres") {
    if (!UUID_RE.test(id)) return false;
    const t = db();
    const deleted = await t.$queryRaw<Array<{ topic: string; sectionName: string }>>`
      DELETE FROM remedial_interventions
      WHERE id = ${id}::uuid
      RETURNING topic, section_name as "sectionName"
    `;
    if (!deleted[0]) return false;
    await audit(
      session.name || "Faculty",
      "Removed Remedial Intervention",
      `${deleted[0].topic} · ${deleted[0].sectionName}`,
      { collegeId: session.college === "all" ? undefined : session.college, actorSub: session.sub }
    );
    return true;
  }

  const before = remedialInterventionsStore.length;
  remedialInterventionsStore = remedialInterventionsStore.filter((i) => i.id !== id);
  return remedialInterventionsStore.length < before;
}

/* ── Actions: Generate AI Remedial Study Guide & Worksheet ───────────────── */

export interface AiRemedialWorksheetResult {
  topic: string;
  unit: string;
  overview: string;
  coreConcepts: Array<{
    concept: string;
    explanation: string;
    visualAnalogy: string;
  }>;
  commonPitfalls: Array<{
    misconception: string;
    correction: string;
  }>;
  workedExample: {
    problemStatement: string;
    stepByStepSolution: string[];
    keyTakeaway: string;
  };
  practiceQuestions: Array<{
    id: number;
    question: string;
    difficulty: "Easy" | "Medium" | "Challenging";
    hint: string;
    correctAnswer: string;
  }>;
  pedagogicalAdviceForFaculty: string[];
}

const WorksheetSchema = z.object({
  topic: z.string(),
  unit: z.string(),
  overview: z.string(),
  coreConcepts: z
    .array(
      z.object({
        concept: z.string(),
        explanation: z.string(),
        visualAnalogy: z.string(),
      })
    )
    .min(2),
  commonPitfalls: z
    .array(
      z.object({
        misconception: z.string(),
        correction: z.string(),
      })
    )
    .min(2),
  workedExample: z.object({
    problemStatement: z.string(),
    stepByStepSolution: z.array(z.string()).min(2),
    keyTakeaway: z.string(),
  }),
  practiceQuestions: z
    .array(
      z.object({
        id: z.number(),
        question: z.string(),
        difficulty: z.enum(["Easy", "Medium", "Challenging"]),
        hint: z.string(),
        correctAnswer: z.string(),
      })
    )
    .min(2),
  pedagogicalAdviceForFaculty: z.array(z.string()).min(2),
});

export async function generateAiRemedialWorksheet(
  topic: string,
  unit: string,
  courseTitle?: string
): Promise<AiRemedialWorksheetResult> {
  if (geminiEnabled()) {
    const res = await geminiJson(WorksheetSchema, {
      system:
        "You are an expert higher-education pedagogy designer. Return strictly valid JSON matching the requested schema for a faculty remedial worksheet.",
      prompt: `Generate a focused remedial study guide and formative worksheet for:
Course: ${courseTitle || "Undergraduate Engineering / Degree Course"}
Unit: ${unit}
Topic: ${topic}

Include:
- overview (2-3 sentences)
- coreConcepts (3 items, each with concept, explanation, visualAnalogy)
- commonPitfalls (2 items, each with misconception, correction)
- workedExample (problemStatement, stepByStepSolution array of 4-5 steps, keyTakeaway)
- practiceQuestions (3 items with id 1..3, question, difficulty: "Easy" | "Medium" | "Challenging", hint, correctAnswer)
- pedagogicalAdviceForFaculty (3 actionable tips for the faculty session).`,
      temperature: 0.4,
    });
    if (res.ok) {
      return res.data;
    }
  }

  return {
    topic,
    unit,
    overview: `This remedial reinforcement module addresses core conceptual bottlenecks in ${topic} (${unit}${courseTitle ? ` · ${courseTitle}` : ""}). It emphasizes step-by-step problem decomposition, visual verification, and formative practice.`,
    coreConcepts: [
      {
        concept: `Foundational Principles of ${topic}`,
        explanation: `Clarify the core definitions, invariants, and assumptions behind ${topic} before attempting multi-step exam problems.`,
        visualAnalogy: "Like checking the load-bearing frame of a structure before adding upper floors.",
      },
      {
        concept: "Step-by-Step Verification Heuristic",
        explanation: `Break ${topic} problems into three checkpoints: (1) identify given constraints, (2) apply the standard transformation/method, (3) validate boundary conditions.`,
        visualAnalogy: "A pre-flight checklist that catches small errors before they compound.",
      },
      {
        concept: "Edge-Case & Stress Analysis",
        explanation: `Test your solution on minimal, empty, or conflicting inputs to ensure the method holds generally across ${unit}.`,
        visualAnalogy: "Testing a bridge under peak load rather than ideal weather.",
      },
    ],
    commonPitfalls: [
      {
        misconception: `Skipping intermediate validation steps when solving ${topic} problems under exam time pressure.`,
        correction: "Write down each intermediate state explicitly; partial credit and accuracy both improve.",
      },
      {
        misconception: `Confusing surface terminology in ${unit} with the underlying formal rule.`,
        correction: "Always map the problem statement back to the formal definition before applying shortcuts.",
      },
    ],
    workedExample: {
      problemStatement: `Worked Diagnostic Problem on ${topic} (${unit}): Analyze a standard case, apply the core method, and verify correctness.`,
      stepByStepSolution: [
        `Step 1: List all given parameters and constraints relevant to ${topic}.`,
        "Step 2: Identify which foundational rule or theorem applies directly.",
        "Step 3: Execute the transformation step-by-step while tracking intermediate state.",
        "Step 4: Cross-check the final result against boundary conditions and problem requirements.",
      ],
      keyTakeaway: `Consistent use of the 3-step verification checklist prevents the most frequent errors in ${topic}.`,
    },
    practiceQuestions: [
      {
        id: 1,
        question: `Define the primary objective and key constraint of ${topic} in your own words.`,
        difficulty: "Easy",
        hint: `Focus on what problem ${topic} solves within ${unit}.`,
        correctAnswer: `${topic} provides a structured method in ${unit} to ensure correctness, consistency, and predictable behavior across edge cases.`,
      },
      {
        id: 2,
        question: `Given a mid-complexity scenario in ${topic}, identify the likely failure point if step-by-step validation is skipped.`,
        difficulty: "Medium",
        hint: "Trace the intermediate state between step 1 and step 2.",
        correctAnswer: "Skipping validation introduces unchecked assumptions, causing cascading errors in downstream steps.",
      },
      {
        id: 3,
        question: `Design a counterexample or edge case for ${topic} and explain how the standard method handles it.`,
        difficulty: "Challenging",
        hint: "Consider boundary inputs or conflicting constraints.",
        correctAnswer: "By testing boundary constraints explicitly, the standard method isolates the conflict and preserves the core invariant.",
      },
    ],
    pedagogicalAdviceForFaculty: [
      `Dedicate the first 15 minutes of the ${unit} remedial session to live student-driven problem solving on the board.`,
      "Pair each at-risk student with a high-performing peer for the worked example walkthrough.",
      "Run the 3-question formative quiz at the end of the session to verify comprehension immediately.",
    ],
  };
}
