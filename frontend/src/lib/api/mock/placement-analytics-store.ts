import "server-only";
import type { SessionPayload } from "@/lib/auth/session";
import {
  InstitutionalPlacementTargets,
  type PlacementAnalyticsOverview,
  type UpdatePlacementTargetsInput,
  type DriveAnalyticsItem,
  type CompetencyGapItem,
} from "@/lib/api/placement-analytics-schemas";
import { getStore } from "@/lib/data";
import { collegeName, listColleges } from "./records";
import { driveStore } from "./drive-store";
import { computeReadiness } from "./learning";
import type { Readiness } from "@/lib/api/learning-schemas";

const DEFAULT_TARGETS: InstitutionalPlacementTargets = {
  targetPlacementPct: 92,
  minAverageLpaTarget: 10.5,
  mockInterviewCompletionTarget: 95,
  targetCompaniesCount: 60,
  updatedAt: "",
  updatedBy: "Default targets",
};

const average = (values: number[]) =>
  values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
const percent = (count: number, total: number) => total ? Math.round(count * 1000 / total) / 10 : 0;
const tierFor = (max: number): DriveAnalyticsItem["tier"] =>
  !max ? "Unspecified" : max >= 15 ? "Super Dream" : max >= 10 ? "Dream" : max >= 6 ? "Core" : "Mass";

function readinessGaps(rows: Readiness[]): CompetencyGapItem[] {
  if (!rows.length) return [];
  const dimensions = [
    ["Quiz average", "quizAverage", "Review quiz results and plan revision sessions."],
    ["Aptitude", "aptitude", "Schedule timed aptitude practice."],
    ["Mock interview", "interview", "Review mock interview feedback."],
    ["Resume", "resume", "Review resumes and supporting evidence."],
  ] as const;
  return dimensions.map(([competency, key, recommendation]) => {
    const scores = rows.map((r) => r[key]);
    const avgScore = average(scores);
    const proficientCount = scores.filter((score) => score >= 70).length;
    return { competency, avgScore, proficientCount, criticalCount: rows.length - proficientCount,
      recommendation, status: avgScore < 50 ? "Critical" : avgScore < 70 ? "Attention" : "Healthy" };
  });
}

export async function getPlacementAnalyticsOverview(
  session: SessionPayload,
  filter?: { department?: string; tier?: string },
): Promise<PlacementAnalyticsOverview> {
  const collegeId = session.college;
  const all = collegeId === "all";
  const colleges = all ? (await listColleges()).map((c) => c.id) : [collegeId];
  const store = getStore();
  const [name, saved, boards, drives] = await Promise.all([
    all ? "All colleges" : collegeName(collegeId),
    store.settings.get(collegeId, "placement-analytics"),
    Promise.all(colleges.map((id) => store.readiness.board(id))),
    Promise.all(colleges.map((college) => driveStore().list({ ...session, college }))),
  ]);
  const targets = InstitutionalPlacementTargets.safeParse(saved);
  const board = boards.flat().map(computeReadiness);
  const departments = [...new Set(board.map((r) => r.department || "Unassigned"))].sort();
  const dept = filter?.department;
  const matches = (value: string) => !dept || dept === "all" || value === dept;
  const selected = board.filter((r) => matches(r.department || "Unassigned"));
  const departmentBreakdown = departments.filter(matches).map((department) => {
    const rows = selected.filter((r) => (r.department || "Unassigned") === department);
    return {
      department, code: department.split(/\s+/).map((word) => word[0]).join("").toUpperCase(),
      totalStudents: rows.length, ready: rows.filter((r) => r.status === "Placement ready").length,
      readinessScore: average(rows.map((r) => r.total)), mockInterviewAvg: average(rows.map((r) => r.interview)),
    };
  });

  // Drives have aggregate counts only. A readiness score is never proof of a job offer.
  const recruiterDrives: DriveAnalyticsItem[] = [];
  for (const d of drives.flat()) {
    if (d.status === "Cancelled" || d.status === "Draft") continue;
    const tier = tierFor(d.packageMax);
    if (filter?.tier && filter.tier !== "all" && tier !== filter.tier) continue;
    recruiterDrives.push({
      driveId: d.id, company: d.company, role: d.role, type: d.type, tier,
      ctcLpa: d.packageMax, date: d.date, registeredCount: d.registered,
      shortlistedCount: d.shortlisted, offersCount: d.offers, status: d.status,
    });
  }
  recruiterDrives.sort((a, b) => b.ctcLpa - a.ctcLpa || b.offersCount - a.offersCount);
  const registered = recruiterDrives.reduce((sum, d) => sum + d.registeredCount, 0);
  const shortlisted = recruiterDrives.reduce((sum, d) => sum + d.shortlistedCount, 0);
  const totalOffers = recruiterDrives.reduce((sum, d) => sum + d.offersCount, 0);
  const tiers = [
    ["Super Dream", "₹15 LPA and above", "var(--teal)"],
    ["Dream", "₹10 to under ₹15 LPA", "var(--brand)"],
    ["Core", "₹6 to under ₹10 LPA", "var(--gold)"],
    ["Mass", "Under ₹6 LPA", "var(--sky)"],
    ["Unspecified", "No advertised CTC", "var(--ink-3)"],
  ] as const;
  return {
    collegeName: name, collegeId, academicYear: "All recorded drives", lastRefreshed: new Date().toISOString(),
    institutionalTargets: targets.success ? targets.data : DEFAULT_TARGETS,
    executiveSummary: {
      totalOffers, registered, shortlisted,
      highestAdvertisedLpa: recruiterDrives[0]?.ctcLpa || null,
      totalParticipatingRecruiters: new Set(recruiterDrives.map((d) => d.company.trim().toLowerCase())).size,
    },
    salaryTierDistribution: tiers.map(([key, tier, color]) => {
      const offersCount = recruiterDrives.filter((d) => d.tier === key).reduce((n, d) => n + d.offersCount, 0);
      return { tier, offersCount, percentage: percent(offersCount, totalOffers), color };
    }),
    hiringFunnel: [
      { stage: "Registrations", count: registered, conversionRate: percent(registered, registered) },
      { stage: "Shortlisted", count: shortlisted, conversionRate: percent(shortlisted, registered) },
      { stage: "Offers", count: totalOffers, conversionRate: percent(totalOffers, registered) },
    ],
    departments, departmentBreakdown, recruiterDrives, readinessGaps: readinessGaps(selected),
    students: selected.map((r) => ({
      roll: r.rollNo, name: r.name, collegeId: r.collegeId, department: r.department || "Unassigned",
      readinessScore: r.total, status: r.status,
    })),
  };
}

export async function updatePlacementTargets(
  session: SessionPayload,
  input: UpdatePlacementTargetsInput
): Promise<InstitutionalPlacementTargets> {
  const collegeId = session.college;
  const updated: InstitutionalPlacementTargets = {
    targetPlacementPct: input.targetPlacementPct,
    minAverageLpaTarget: input.minAverageLpaTarget,
    mockInterviewCompletionTarget: input.mockInterviewCompletionTarget,
    targetCompaniesCount: input.targetCompaniesCount,
    updatedAt: new Date().toISOString(),
    updatedBy: session.name || "Placement Executive",
  };

  await getStore().settings.save(collegeId, "placement-analytics", updated);

  await getStore().audit.add({
    actor: session.name || "Placement Executive",
    action: `Updated Institutional Placement Targets to ${updated.targetPlacementPct}% and min ${updated.minAverageLpaTarget} LPA`,
    target: "placement-analytics",
    collegeId: session.college === "all" ? null : session.college,
    actorSub: session.sub,
  });

  return updated;
}
