import { z } from "zod";

export const SalaryTierItem = z.object({
  tier: z.string(),
  offersCount: z.number(),
  percentage: z.number(),
  color: z.string(),
});
export type SalaryTierItem = z.infer<typeof SalaryTierItem>;

export const HiringFunnelStage = z.object({
  stage: z.string(),
  count: z.number(),
  conversionRate: z.number(),
});
export type HiringFunnelStage = z.infer<typeof HiringFunnelStage>;

export const DepartmentPlacementMetric = z.object({
  department: z.string(),
  code: z.string(),
  totalStudents: z.number(),
  ready: z.number(),
  readinessScore: z.number(),
  mockInterviewAvg: z.number(),
});
export type DepartmentPlacementMetric = z.infer<typeof DepartmentPlacementMetric>;

export const DriveAnalyticsItem = z.object({
  driveId: z.string(),
  company: z.string(),
  role: z.string(),
  type: z.string(),
  tier: z.enum(["Super Dream", "Dream", "Core", "Mass", "Unspecified"]),
  ctcLpa: z.number(),
  date: z.string(),
  registeredCount: z.number(),
  shortlistedCount: z.number(),
  offersCount: z.number(),
  status: z.enum(["Completed", "Open", "Closed"]),
});
export type DriveAnalyticsItem = z.infer<typeof DriveAnalyticsItem>;

export const CompetencyGapItem = z.object({
  competency: z.string(),
  avgScore: z.number(),
  proficientCount: z.number(),
  criticalCount: z.number(),
  recommendation: z.string(),
  status: z.enum(["Healthy", "Attention", "Critical"]),
});
export type CompetencyGapItem = z.infer<typeof CompetencyGapItem>;

export const StudentPlacementRecord = z.object({
  roll: z.string(),
  name: z.string(),
  department: z.string(),
  collegeId: z.string(),
  readinessScore: z.number(),
  status: z.enum(["Placement ready", "Almost ready", "Needs work"]),
});
export type StudentPlacementRecord = z.infer<typeof StudentPlacementRecord>;

export const InstitutionalPlacementTargets = z.object({
  targetPlacementPct: z.number(),
  minAverageLpaTarget: z.number(),
  mockInterviewCompletionTarget: z.number(),
  targetCompaniesCount: z.number(),
  updatedAt: z.string(),
  updatedBy: z.string(),
});
export type InstitutionalPlacementTargets = z.infer<typeof InstitutionalPlacementTargets>;

export const PlacementAnalyticsOverview = z.object({
  collegeName: z.string(),
  collegeId: z.string(),
  academicYear: z.string(),
  lastRefreshed: z.string(),
  executiveSummary: z.object({
    totalOffers: z.number(),
    totalParticipatingRecruiters: z.number(),
    highestAdvertisedLpa: z.number().nullable(),
    registered: z.number(),
    shortlisted: z.number(),
  }),
  salaryTierDistribution: z.array(SalaryTierItem),
  hiringFunnel: z.array(HiringFunnelStage),
  departmentBreakdown: z.array(DepartmentPlacementMetric),
  recruiterDrives: z.array(DriveAnalyticsItem),
  readinessGaps: z.array(CompetencyGapItem),
  departments: z.array(z.string()),
  students: z.array(StudentPlacementRecord),
  institutionalTargets: InstitutionalPlacementTargets,
});
export type PlacementAnalyticsOverview = z.infer<typeof PlacementAnalyticsOverview>;

export const UpdatePlacementTargetsInput = z.object({
  targetPlacementPct: z.number().min(50).max(100),
  minAverageLpaTarget: z.number().min(2).max(50),
  mockInterviewCompletionTarget: z.number().min(50).max(100),
  targetCompaniesCount: z.number().min(1).max(500),
});
export type UpdatePlacementTargetsInput = z.infer<typeof UpdatePlacementTargetsInput>;
