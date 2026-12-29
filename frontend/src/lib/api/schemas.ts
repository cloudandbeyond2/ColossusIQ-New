import { z } from "zod";
import { ROLES } from "@/lib/auth/roles";

/* Every API response is validated against these schemas before it reaches the UI. */

export const Tone = z.enum(["brand", "gold", "teal", "rose", "amber", "sky", "neutral"]);
export type Tone = z.infer<typeof Tone>;

export const SessionInfo = z.object({
  role: z.enum(ROLES),
  name: z.string(),
  tenant: z.string(),
  tenantName: z.string(),
  expiresAt: z.number(),
});
export type SessionInfo = z.infer<typeof SessionInfo>;

export const Kpi = z.object({
  href: z.string().optional(),
  label: z.string(),
  value: z.string(),
  delta: z.string().optional(),
  tone: Tone.default("brand"),
  hint: z.string().optional(),
});
export type Kpi = z.infer<typeof Kpi>;

export const ChartSpec = z.object({
  type: z.enum(["bar", "line", "area", "donut", "radar"]),
  title: z.string(),
  data: z.array(z.record(z.string(), z.union([z.string(), z.number()]))),
  series: z.array(z.string()),
  xKey: z.string().default("name"),
});
export type ChartSpec = z.infer<typeof ChartSpec>;

export const Insight = z.object({
  title: z.string(),
  body: z.string(),
  evidence: z.string(),
  tone: Tone.default("brand"),
});
export type Insight = z.infer<typeof Insight>;

export const Column = z.object({
  key: z.string(),
  label: z.string(),
  kind: z.enum(["text", "badge", "progress", "masked", "number"]).default("text"),
});
export type Column = z.infer<typeof Column>;

const Cell = z.union([z.string(), z.number()]);

export const DashboardData = z.object({
  template: z.literal("dashboard"),
  kpis: z.array(Kpi),
  charts: z.array(ChartSpec),
  insights: z.array(Insight),
});
export const ListData = z.object({
  template: z.literal("list"),
  columns: z.array(Column),
  rows: z.array(z.record(z.string(), Cell)),
  filterKey: z.string().optional(),
  primaryAction: z.string().optional(),
});
export const WorkflowData = z.object({
  template: z.literal("workflow"),
  title: z.string(),
  stages: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      status: z.enum(["done", "active", "todo"]),
      items: z.array(z.string()).default([]),
    }),
  ),
});
export const ScorecardData = z.object({
  template: z.literal("scorecard"),
  headline: z.string(),
  overall: z.number(),
  dimensions: z.array(z.object({ name: z.string(), score: z.number(), target: z.number(), hint: z.string().optional() })),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  plan: z.array(z.string()),
});
export const CalendarData = z.object({
  template: z.literal("calendar"),
  days: z.array(
    z.object({
      day: z.string(),
      items: z.array(z.object({ time: z.string(), title: z.string(), tag: z.string(), tone: Tone.default("brand") })),
    }),
  ),
  tips: z.array(z.string()).default([]),
});
export const SettingsData = z.object({
  template: z.literal("settings"),
  sections: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      fields: z.array(
        z.object({
          id: z.string(),
          label: z.string(),
          type: z.enum(["toggle", "text", "select", "color"]),
          value: z.union([z.string(), z.boolean()]),
          options: z.array(z.string()).optional(),
          help: z.string().optional(),
        }),
      ),
    }),
  ),
});
export const GalleryData = z.object({
  template: z.literal("gallery"),
  items: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      tag: z.string(),
      meta: z.string(),
      tone: Tone.default("brand"),
      progress: z.number().optional(),
    }),
  ),
});
export const ChatData = z.object({
  template: z.literal("chat"),
  intro: z.string(),
  suggestions: z.array(z.string()),
  context: z.array(z.string()),
});
export const GeneratorData = z.object({
  template: z.literal("generator"),
  fields: z.array(
    z.object({
      name: z.string(),
      label: z.string(),
      type: z.enum(["text", "select", "number", "textarea"]),
      options: z.array(z.string()).optional(),
      placeholder: z.string().optional(),
      defaultValue: z.string().optional(),
    }),
  ),
  cta: z.string(),
});

export const ModuleData = z.discriminatedUnion("template", [
  DashboardData,
  ListData,
  WorkflowData,
  ScorecardData,
  CalendarData,
  SettingsData,
  GalleryData,
  ChatData,
  GeneratorData,
]);
export type ModuleData = z.infer<typeof ModuleData>;
export type DashboardData = z.infer<typeof DashboardData>;
export type ListData = z.infer<typeof ListData>;
export type WorkflowData = z.infer<typeof WorkflowData>;
export type ScorecardData = z.infer<typeof ScorecardData>;
export type CalendarData = z.infer<typeof CalendarData>;
export type SettingsData = z.infer<typeof SettingsData>;
export type GalleryData = z.infer<typeof GalleryData>;
export type ChatData = z.infer<typeof ChatData>;
export type GeneratorData = z.infer<typeof GeneratorData>;

export const UpdateSettingsReply = z.object({
  ok: z.boolean(),
  values: z.record(z.union([z.string(), z.boolean()])).optional(),
});
export type UpdateSettingsReply = z.infer<typeof UpdateSettingsReply>;

/* ── AI ─────────────────────────────────────────── */
export const Source = z.object({ title: z.string(), kind: z.enum(["institution", "general"]) });
export const ChatReply = z.object({
  agent: z.string(),
  message: z.string(),
  sources: z.array(Source),
  confidence: z.number().min(0).max(1),
});
export type ChatReply = z.infer<typeof ChatReply>;

export const GenerateReply = z.object({
  markdown: z.string(),
  agent: z.string(),
  source: z.enum(["gemini", "fallback"]).optional(),
  model: z.string().optional(),
  fallbackReason: z.string().optional(),
});
export type GenerateReply = z.infer<typeof GenerateReply>;

export const EvaluationResult = z.object({
  score: z.number(),
  max: z.number(),
  confidence: z.number().min(0).max(1),
  rubric: z.array(z.object({ criterion: z.string(), awarded: z.number(), max: z.number() })),
  evidence: z.array(z.string()),
  missing: z.array(z.string()),
  feedback: z.string(),
  reviewRequired: z.boolean(),
});
export type EvaluationResult = z.infer<typeof EvaluationResult>;

/* ── Student ─────────────────────────────────────── */
export const EnrolledSubjectSchema = z.object({
  code: z.string(),
  title: z.string(),
  shortName: z.string(),
  credits: z.number(),
  facultyName: z.string(),
  facultyDesignation: z.string().optional(),
  semester: z.number(),
  attendancePercent: z.number(),
  ia1Marks: z.number(),
  ia2Marks: z.number(),
  semesterProgress: z.number(),
  units: z.array(
    z.object({
      id: z.string(),
      unit: z.string(),
      title: z.string(),
      mastery: z.number(),
    })
  ),
});
export type EnrolledSubjectSchema = z.infer<typeof EnrolledSubjectSchema>;

export const StudentAcademicProfile = z.object({
  studentId: z.string(),
  name: z.string(),
  rollNo: z.string(),
  degree: z.string(),
  department: z.string(),
  departmentCode: z.string(),
  semester: z.number(),
  year: z.string().optional(),
  section: z.string(),
  stream: z.string(),
  cgpa: z.number(),
  creditsEarned: z.number(),
  totalCredits: z.number(),
  streakDays: z.number(),
  xp: z.number(),
  enrolledSubjects: z.array(EnrolledSubjectSchema),
});
export type StudentAcademicProfile = z.infer<typeof StudentAcademicProfile>;

export const StudentDashboard = z.object({
  name: z.string(),
  department: z.string().optional(),
  departmentCode: z.string().optional(),
  degree: z.string().optional(),
  semester: z.number().optional(),
  year: z.string().optional(),
  rollNo: z.string().optional(),
  priorities: z.number(),
  academic: z.object({ semesterProgress: z.number(), examReadiness: z.number() }),
  skills: z.object({ technical: z.number(), communication: z.number(), interview: z.number() }),
  careerReadiness: z.number(),
  today: z.array(z.object({ time: z.string(), title: z.string(), kind: z.string() })),
  recommendation: z.string(),
  project: z.object({ name: z.string(), progress: z.number() }),
  upcoming: z.array(z.object({ title: z.string(), when: z.string() })),
  streak: z.number(),
  xp: z.number(),
  weakTopics: z.array(z.object({ subject: z.string(), topic: z.string(), mastery: z.number() })),
  examCountdown: z.object({ exam: z.string(), days: z.number(), syllabusCovered: z.number() }),
});
export type StudentDashboard = z.infer<typeof StudentDashboard>;

export const Course = z.object({
  id: z.string(),
  code: z.string(),
  title: z.string(),
  faculty: z.string(),
  progress: z.number(),
  mastery: z.number(),
  units: z.number(),
  nextTopic: z.string(),
});
export type Course = z.infer<typeof Course>;

export const Topic = z.object({
  id: z.string(),
  unit: z.string(),
  title: z.string(),
  mastery: z.number(),
  status: z.enum(["done", "in-progress", "todo", "weak"]),
});
export const CourseDetail = Course.extend({ topics: z.array(Topic) });
export type CourseDetail = z.infer<typeof CourseDetail>;

export const Question = z.object({
  id: z.string(),
  type: z.enum(["mcq", "descriptive"]),
  prompt: z.string(),
  options: z.array(z.string()).optional(),
  marks: z.number(),
});
export const MockTest = z.object({
  id: z.string(),
  title: z.string(),
  subject: z.string(),
  durationMin: z.number(),
  questions: z.array(Question),
});
export type MockTest = z.infer<typeof MockTest>;

export const MockTestSummary = z.object({
  id: z.string(),
  title: z.string(),
  subject: z.string(),
  questions: z.number(),
  durationMin: z.number(),
  difficulty: z.string(),
  lastScore: z.number().nullable(),
});
export type MockTestSummary = z.infer<typeof MockTestSummary>;

export const TestResult = z.object({
  attemptId: z.string(),
  mcqScore: z.number(),
  mcqMax: z.number(),
  answers: z.array(z.object({ questionId: z.string(), correct: z.boolean().nullable(), explanation: z.string() })),
  descriptive: z.array(EvaluationResult.extend({ questionId: z.string() })),
  nextActions: z.array(z.string()),
});
export type TestResult = z.infer<typeof TestResult>;

export const InterviewTurn = z.object({
  sessionId: z.string(),
  question: z.string(),
  index: z.number(),
  total: z.number(),
  feedback: z.string().nullable(),
  done: z.boolean(),
  scorecard: z
    .object({
      overall: z.number(),
      dimensions: z.array(z.object({ name: z.string(), score: z.number() })),
      strengths: z.array(z.string()),
      improvements: z.array(z.string()),
    })
    .nullable(),
});
export type InterviewTurn = z.infer<typeof InterviewTurn>;

export const ResumeAnalysis = z.object({
  atsScore: z.number(),
  keywordsFound: z.array(z.string()),
  keywordsMissing: z.array(z.string()),
  sections: z.array(z.object({ name: z.string(), status: z.enum(["good", "improve", "missing"]), note: z.string() })),
  suggestions: z.array(z.string()),
});
export type ResumeAnalysis = z.infer<typeof ResumeAnalysis>;

export const Project = z.object({
  id: z.string(),
  title: z.string(),
  domain: z.string(),
  team: z.array(z.string()),
  mentor: z.string(),
  stage: z.string(),
  progress: z.number(),
  stages: z.array(z.object({ title: z.string(), status: z.enum(["done", "active", "todo"]) })),
  review: z.object({
    architecture: z.number(),
    documentation: z.number(),
    codeQuality: z.number(),
    testing: z.number(),
    innovation: z.number(),
    facultyFeedback: z.string().optional(),
    facultyApproved: z.boolean().optional(),
  }),
  repoUrl: z.string().optional(),
  docUrl: z.string().optional(),
  demoUrl: z.string().optional(),
  status: z.string().optional(),
});
export type Project = z.infer<typeof Project>;

export const Notification = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  when: z.string(),
  unread: z.boolean(),
  tone: Tone,
  href: z.string().optional(),
});
export type Notification = z.infer<typeof Notification>;

export const NotificationReadReply = z.object({
  ok: z.boolean(),
  id: z.string().optional(),
});
export type NotificationReadReply = z.infer<typeof NotificationReadReply>;

export const SearchResult = z.object({
  title: z.string(),
  kind: z.string(),
  href: z.string(),
});
export type SearchResult = z.infer<typeof SearchResult>;

export const RoleHome = z.object({
  greeting: z.string(),
  department: z.string().optional(),
  kpis: z.array(Kpi),
  charts: z.array(ChartSpec),
  insights: z.array(Insight),
  queue: z.array(z.object({ title: z.string(), meta: z.string(), href: z.string(), tone: Tone })),
  college: z
    .object({
      id: z.string(),
      name: z.string(),
      code: z.string().optional(),
      type: z.string().optional(),
      city: z.string().optional(),
      principal: z.string().optional(),
      capacity: z.number().optional(),
      status: z.string().optional(),
    })
    .optional(),
  departments: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        head: z.string().optional(),
        faculty: z.number(),
        students: z.number(),
        readiness: z.number(),
        programmes: z.number().optional(),
        status: z.string().optional(),
      }),
    )
    .optional(),
  actions: z
    .array(
      z.object({
        label: z.string(),
        href: z.string(),
        icon: z.string(),
        variant: z.enum(["primary", "secondary", "gold"]).optional(),
      }),
    )
    .optional(),
  shortcuts: z
    .array(
      z.object({
        slug: z.string(),
        title: z.string(),
        description: z.string(),
        href: z.string(),
        icon: z.string(),
        badge: z.string().optional(),
        tone: Tone.optional(),
      }),
    )
    .optional(),
});
export type RoleHome = z.infer<typeof RoleHome>;

export const EvaluationQueueItem = z.object({
  id: z.string(),
  student: z.string(),
  rollNo: z.string(),
  assessment: z.string(),
  question: z.string(),
  answer: z.string(),
  result: EvaluationResult,
  status: z.enum(["pending", "approved", "overridden"]),
  finalScore: z.number().nullable(),
  sheetUrl: z.string().optional().nullable(),
  sheetName: z.string().optional().nullable(),
  facultyRemarks: z.string().optional().nullable(),
  evaluatedAt: z.string().optional().nullable(),
});
export type EvaluationQueueItem = z.infer<typeof EvaluationQueueItem>;

export const Ok = z.object({ ok: z.literal(true) });

/* ── Faculty Allocation ──────────────────────────── */
export const AllocatedClassSectionSchema = z.object({
  id: z.string(),
  courseCode: z.string(),
  courseTitle: z.string(),
  shortName: z.string(),
  section: z.string(),
  studentsCount: z.number(),
  attendancePercent: z.number(),
  averageScore: z.number(),
  nextClass: z.string(),
  room: z.string(),
  hoursPerWeek: z.number(),
  units: z.array(
    z.object({
      id: z.string(),
      unit: z.string(),
      title: z.string(),
      classMastery: z.number(),
    })
  ),
});
export type AllocatedClassSectionSchema = z.infer<typeof AllocatedClassSectionSchema>;

export const FacultyAllocationProfile = z.object({
  facultyId: z.string(),
  name: z.string(),
  designation: z.string(),
  department: z.string(),
  departmentCode: z.string(),
  stream: z.string(),
  totalTeachingLoad: z.number(),
  totalStudents: z.number(),
  averageAttendance: z.number(),
  assignedSections: z.array(AllocatedClassSectionSchema),
});
export type FacultyAllocationProfile = z.infer<typeof FacultyAllocationProfile>;

/* ── CRUD records ─────────────────────────────────── */
const RecordValueSchema = z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.null()]);
export const ResourceRecordSchema = z
  .object({ id: z.string(), createdAt: z.string(), updatedAt: z.string(), version: z.number() })
  .catchall(RecordValueSchema);
export const RecordList = z.object({
  items: z.array(ResourceRecordSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
  counts: z.record(z.string(), z.number()),
  canManage: z.boolean(),
});
export type RecordList = z.infer<typeof RecordList>;
export const RecordEnvelope = z.object({ record: ResourceRecordSchema, canManage: z.boolean() });

/* ── Multi-college tenancy ────────────────────────── */
export const CollegeOptions = z.object({
  scope: z.string(),
  colleges: z.array(z.object({ id: z.string(), name: z.string(), status: z.string(), city: z.string(), type: z.string() })),
});
export const FacultyOptions = z.object({
  faculty: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      department: z.string().optional(),
      designation: z.string().optional(),
    }),
  ),
});
export type FacultyOptions = z.infer<typeof FacultyOptions>;

export const StudentOptions = z.object({
  students: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      roll: z.string().optional(),
      section: z.string().optional(),
      department: z.string().optional(),
    }),
  ),
});
export type StudentOptions = z.infer<typeof StudentOptions>;
export const PublicColleges = z.object({
  university: z.string(),
  colleges: z.array(z.object({ id: z.string(), name: z.string(), city: z.string(), type: z.string(), admissionsOpen: z.boolean() })),
  /** True on the in-memory demo backend (sign-in accepts the prefilled demo account). */
  demo: z.boolean().optional(),
});
export type PublicColleges = z.infer<typeof PublicColleges>;
const CollegeCounts = z.object({ applications: z.number(), enrolled: z.number(), staff: z.number(), users: z.number(), courses: z.number(), events: z.number(), departments: z.number().optional() });
export const UniversityOverview = z.object({
  university: z.string(),
  totals: z.object({
    colleges: z.number(),
    active: z.number(),
    onboarding: z.number(),
    suspended: z.number(),
    capacity: z.number(),
    applications: z.number(),
    enrolled: z.number(),
    staff: z.number(),
    users: z.number(),
    courses: z.number(),
    departments: z.number().optional(),
  }),
  colleges: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      type: z.string(),
      status: z.string(),
      plan: z.string(),
      principal: z.string(),
      capacity: z.number(),
      modules: z.array(z.string()),
      counts: CollegeCounts,
    }),
  ),
  recentAudit: z.array(z.object({ at: z.string(), actor: z.string(), action: z.string(), target: z.string() })),
});
export type UniversityOverview = z.infer<typeof UniversityOverview>;

/* ── BI Analytics ──────────────────────────────────── */
export const BiAnalyticsData = z.object({
  college: z.object({
    id: z.string(),
    name: z.string(),
    code: z.string().optional(),
    city: z.string().optional(),
    type: z.string().optional(),
    stream: z.string(),
    capacity: z.number(),
    principal: z.string().optional(),
  }),
  kpis: z.array(Kpi),
  executive: z.object({
    enrolledStudents: z.number(),
    capacityUtilization: z.number(),
    teachingFaculty: z.number(),
    totalStaff: z.number(),
    studentFacultyRatio: z.number(),
    activeCourses: z.number(),
    totalCourses: z.number(),
    applicationsTotal: z.number(),
    conversionRate: z.number(),
    healthScore: z.number(),
  }),
  funnel: z.array(
    z.object({
      stage: z.string(),
      count: z.number(),
      rate: z.number(),
    }),
  ),
  courseDistribution: z.array(
    z.object({
      name: z.string(),
      value: z.number(),
    }),
  ),
  facultyDesignations: z.array(
    z.object({
      name: z.string(),
      value: z.number(),
    }),
  ),
  departmentMetrics: z.array(
    z.object({
      name: z.string(),
      courses: z.number(),
      faculty: z.number(),
      applications: z.number(),
      studentCount: z.number(),
    }),
  ),
  charts: z.array(ChartSpec),
  insights: z.array(Insight),
});
export type BiAnalyticsData = z.infer<typeof BiAnalyticsData>;

/* ── Campus Clubs ───────────────────────────────── */
export const ClubItem = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(["Technical", "Cultural", "Social", "Innovation", "Arts", "Sports", "Academic"]),
  description: z.string().default(""),
  lead: z.string(),
  facultyAdvisor: z.string().default(""),
  membersCount: z.number().int().nonnegative(),
  meetingSchedule: z.string(),
  venue: z.string().default(""),
  status: z.enum(["Active", "Recruiting", "Inactive"]).default("Active"),
  isJoined: z.boolean().default(false),
  /** Staff, or the person who started the club, may edit its details. */
  canEdit: z.boolean().default(false),
  createdAt: z.string(),
});
export type ClubItem = z.infer<typeof ClubItem>;

export const ClubsOverview = z.object({
  collegeId: z.string(),
  kpis: z.object({
    totalClubs: z.number(),
    totalMembers: z.number(),
    activeCategories: z.number(),
    upcomingActivities: z.number(),
  }),
  clubs: z.array(ClubItem),
  permissions: z.object({ create: z.boolean(), manage: z.boolean(), remove: z.boolean() }),
});
export type ClubsOverview = z.infer<typeof ClubsOverview>;

export const CreateClubInput = z.object({
  name: z.string().min(2, "Club name is required").max(100),
  category: z.enum(["Technical", "Cultural", "Social", "Innovation", "Arts", "Sports", "Academic"]),
  description: z.string().max(1000).default(""),
  lead: z.string().min(2, "Student lead is required").max(100),
  facultyAdvisor: z.string().max(100).default(""),
  meetingSchedule: z.string().min(2, "Meeting schedule is required").max(100),
  venue: z.string().max(100).default(""),
  status: z.enum(["Active", "Recruiting", "Inactive"]).optional(),
});
export type CreateClubInput = z.infer<typeof CreateClubInput>;

/* ── Campus Sports ───────────────────────────────── */
export const SportItem = z.object({
  id: z.string(),
  sport: z.string(),
  team: z.string(),
  coach: z.string(),
  captain: z.string().default(""),
  event: z.string().default(""),
  venue: z.string().default(""),
  /** Derived: the number of people registered for this team. */
  squadSize: z.number().int().nonnegative().default(0),
  status: z.enum(["Trials open", "Active", "Off-season"]).default("Active"),
  isRegistered: z.boolean().default(false),
  createdAt: z.string(),
});
export type SportItem = z.infer<typeof SportItem>;

export const SportsOverview = z.object({
  collegeId: z.string(),
  kpis: z.object({
    totalTeams: z.number(),
    totalAthletes: z.number(),
    openTrials: z.number(),
    upcomingMeets: z.number(),
  }),
  sports: z.array(SportItem),
  permissions: z.object({ manage: z.boolean(), register: z.boolean() }).default({ manage: false, register: true }),
});
export type SportsOverview = z.infer<typeof SportsOverview>;

export const CreateSportInput = z.object({
  sport: z.string().min(2, "Sport name is required").max(80),
  team: z.string().min(2, "Team name is required").max(80),
  coach: z.string().min(2, "Coach name is required").max(80),
  captain: z.string().max(80).default(""),
  event: z.string().max(100).default(""),
  venue: z.string().max(100).default(""),
  status: z.enum(["Trials open", "Active", "Off-season"]).default("Trials open"),
});
export type CreateSportInput = z.infer<typeof CreateSportInput>;

export const SportRegisterInput = z.object({
  position: z.string().max(120).default(""),
  experience: z.string().max(300).default(""),
});
export type SportRegisterInput = z.infer<typeof SportRegisterInput>;

export const AcademicCalendarItem = z.object({
  id: z.string(),
  title: z.string(),
  date: z.string(),
  endDate: z.string().optional(),
  time: z.string().default("Full day"),
  tag: z.enum(["Assessment", "Holiday", "Exam cell", "Event", "Milestone"]).default("Event"),
  tone: Tone.default("brand"),
  department: z.string().default("All Departments"),
  venue: z.string().optional(),
  description: z.string().optional(),
  audience: z.enum(["All", "Students", "Faculty", "Staff"]).default("All"),
  source: z.enum(["academic", "campus_event"]).default("academic"),
  /** The entry notifies the people it is meant for (audience + department). */
  notify: z.boolean().default(true),
  /** Imported from Campus Events and not yet copied into the calendar: edit it there. */
  readOnly: z.boolean().default(false),
  createdByName: z.string().default(""),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
});
export type AcademicCalendarItem = z.infer<typeof AcademicCalendarItem>;

export const AcademicCalendarOverview = z.object({
  collegeId: z.string(),
  semester: z.object({
    name: z.string(),
    startDate: z.string(),
    endDate: z.string(),
    currentWeek: z.number(),
    totalWeeks: z.number(),
  }),
  kpis: z.object({
    totalEvents: z.number(),
    assessmentsCount: z.number(),
    holidaysCount: z.number(),
    eventsCount: z.number(),
    milestonesCount: z.number(),
  }),
  items: z.array(AcademicCalendarItem),
  canManage: z.boolean(),
  /** Today in the college's timezone (YYYY-MM-DD), so the page never guesses the date. */
  today: z.string(),
  /** Departments of this college, for the department picker. */
  departments: z.array(z.string()),
  /** Department of the current caller (e.g. HOD or faculty), if any. */
  userDepartment: z.string().nullable().optional(),
});
export type AcademicCalendarOverview = z.infer<typeof AcademicCalendarOverview>;

export const CreateCalendarItemInput = z.object({
  title: z.string().min(2, "Title is required").max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Valid date (YYYY-MM-DD) is required"),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  time: z.string().max(50).default("Full day"),
  tag: z.enum(["Assessment", "Holiday", "Exam cell", "Event", "Milestone"]).default("Event"),
  department: z.string().max(80).default("All Departments"),
  venue: z.string().max(100).optional().or(z.literal("")),
  description: z.string().max(500).optional().or(z.literal("")),
  audience: z.enum(["All", "Students", "Faculty", "Staff"]).default("All"),
  /** Send a notification to the selected audience (and department). */
  notify: z.boolean().default(true),
});
export type CreateCalendarItemInput = z.infer<typeof CreateCalendarItemInput>;

/* ── Department Skills (Skill Intelligence) ─────────────── */

export const SkillGapUrgency = z.enum(["Critical", "High", "Moderate", "On Track"]);
export type SkillGapUrgency = z.infer<typeof SkillGapUrgency>;

export const SkillGapItem = z.object({
  id: z.string(),
  skill: z.string(),
  category: z.string(),
  demandScore: z.number(),
  readinessScore: z.number(),
  gap: z.number(),
  urgency: SkillGapUrgency,
  studentsAssessed: z.number(),
  topRolesRequiring: z.array(z.string()),
  recommendedIntervention: z.string(),
});
export type SkillGapItem = z.infer<typeof SkillGapItem>;

export const SkillStudent = z.object({
  id: z.string(),
  name: z.string(),
  rollNo: z.string(),
  department: z.string(),
  batch: z.string(),
  overallScore: z.number(),
  topSkills: z.array(z.string()),
  gapAreas: z.array(z.string()),
  certifications: z.number(),
  status: z.enum(["Placement ready", "Almost ready", "Needs work"]),
});
export type SkillStudent = z.infer<typeof SkillStudent>;

export const SkillIntervention = z.object({
  id: z.string(),
  title: z.string(),
  department: z.string(),
  batch: z.string(),
  targetSkill: z.string(),
  facultyLead: z.string(),
  duration: z.string(),
  enrolledCount: z.number(),
  status: z.enum(["Active", "Upcoming", "Completed"]),
  impact: z.string(),
});
export type SkillIntervention = z.infer<typeof SkillIntervention>;

export const TopHiringPartner = z.object({
  name: z.string(),
  hiringDomain: z.string(),
  minReadiness: z.number(),
  openRoles: z.number(),
  trend: z.string(),
});
export type TopHiringPartner = z.infer<typeof TopHiringPartner>;

export const DepartmentSkillsData = z.object({
  college: z.object({
    id: z.string(),
    name: z.string(),
  }),
  department: z.string(),
  availableDepartments: z.array(z.string()),
  batch: z.string(),
  availableBatches: z.array(z.string()),
  domain: z.string(),
  availableDomains: z.array(z.string()),
  availableFaculty: z.array(z.string()).default([]),
  kpis: z.array(Kpi),
  demandVsReadiness: ChartSpec,
  domainRadar: ChartSpec,
  batchProgression: ChartSpec,
  certDistribution: ChartSpec,
  skillGaps: z.array(SkillGapItem),
  insights: z.array(Insight),
  students: z.array(SkillStudent),
  interventions: z.array(SkillIntervention),
  topHiringPartners: z.array(TopHiringPartner),
});
export type DepartmentSkillsData = z.infer<typeof DepartmentSkillsData>;

export const CreateInterventionInput = z.object({
  title: z.string().min(2, "Title is required").max(120),
  department: z.string().min(1, "Department is required"),
  batch: z.string().min(1, "Target batch is required"),
  targetSkill: z.string().min(2, "Target skill is required"),
  facultyLead: z.string().min(2, "Faculty lead is required"),
  duration: z.string().min(2, "Duration is required"),
});
export type CreateInterventionInput = z.infer<typeof CreateInterventionInput>;

export const EarlyWarningSignal = z.object({
  id: z.string(),
  type: z.enum(["academic", "certification", "interview", "resume", "readiness"]),
  title: z.string(),
  detail: z.string(),
  severity: z.enum(["critical", "moderate", "low"]),
  detectedAt: z.string(),
});
export type EarlyWarningSignal = z.infer<typeof EarlyWarningSignal>;

export const EarlyWarningStudent = z.object({
  id: z.string(),
  studentName: z.string(),
  rollNo: z.string(),
  department: z.string(),
  batch: z.string(),
  quizAverage: z.number(),
  certificatesCount: z.number(),
  aptitudeScore: z.number(),
  interviewScore: z.number(),
  resumeScore: z.number(),
  overallScore: z.number(),
  riskLevel: z.enum(["Critical", "Moderate", "Watchlist", "Low Risk"]),
  signals: z.array(EarlyWarningSignal),
  recommendation: z.string(),
  reviewStatus: z.enum(["Pending review", "In progress", "Resolved"]),
  assignedMentor: z.string().optional(),
  lastActionDate: z.string().optional(),
  actionNotes: z.string().optional(),
});
export type EarlyWarningStudent = z.infer<typeof EarlyWarningStudent>;

export const EarlyWarningIntervention = z.object({
  id: z.string(),
  studentId: z.string(),
  studentName: z.string(),
  rollNo: z.string(),
  department: z.string(),
  strategy: z.string(),
  facultyLead: z.string(),
  targetDate: z.string(),
  status: z.enum(["Scheduled", "In progress", "Completed"]),
  notes: z.string(),
  createdAt: z.string(),
});
export type EarlyWarningIntervention = z.infer<typeof EarlyWarningIntervention>;

export const EarlyWarningData = z.object({
  college: z.object({
    id: z.string(),
    name: z.string(),
  }),
  department: z.string(),
  availableDepartments: z.array(z.string()),
  riskLevel: z.string(),
  availableRiskLevels: z.array(z.string()),
  availableFaculty: z.array(z.string()).default([]),
  kpis: z.array(Kpi),
  riskDistribution: ChartSpec,
  signalsBreakdown: ChartSpec,
  departmentRiskComparison: ChartSpec,
  students: z.array(EarlyWarningStudent),
  interventions: z.array(EarlyWarningIntervention),
  insights: z.array(Insight),
});
export type EarlyWarningData = z.infer<typeof EarlyWarningData>;

export const CreateSupportActionInput = z.object({
  studentId: z.string().min(1, "Student is required"),
  studentName: z.string().min(1, "Student name is required"),
  strategy: z.string().min(2, "Support strategy is required"),
  facultyLead: z.string().min(2, "Faculty lead is required"),
  targetDate: z.string().min(4, "Target date is required"),
  notes: z.string().max(500).default(""),
});
export type CreateSupportActionInput = z.infer<typeof CreateSupportActionInput>;

export const UpdateReviewStatusInput = z.object({
  studentId: z.string().min(1, "Student ID is required"),
  reviewStatus: z.enum(["Pending review", "In progress", "Resolved"]),
  notes: z.string().max(500).optional(),
});
export type UpdateReviewStatusInput = z.infer<typeof UpdateReviewStatusInput>;

export const UpdateReviewStatusResponse = z.object({
  ok: z.boolean(),
  status: z.string(),
  notes: z.string().optional(),
});
export type UpdateReviewStatusResponse = z.infer<typeof UpdateReviewStatusResponse>;

/* ── aicte compliance ── */
export const AicteNormItem = z.object({
  id: z.string(),
  category: z.string(),
  name: z.string(),
  normRequirement: z.string(),
  actualValue: z.string(),
  score: z.number(),
  status: z.enum(["Compliant", "Needs Attention", "Deficient"]),
  deficiencyNotes: z.string(),
});
export type AicteNormItem = z.infer<typeof AicteNormItem>;

export const AicteDepartmentCompliance = z.object({
  department: z.string(),
  studentsCount: z.number(),
  facultyCount: z.number(),
  fsrRatio: z.string(),
  professors: z.number(),
  assocProfessors: z.number(),
  asstProfessors: z.number(),
  coursesCount: z.number(),
  labCoursesCount: z.number(),
  status: z.enum(["Compliant", "Action Required"]),
});
export type AicteDepartmentCompliance = z.infer<typeof AicteDepartmentCompliance>;

export const AicteCommittee = z.object({
  id: z.string(),
  name: z.string(),
  mandate: z.string(),
  chairperson: z.string(),
  membersCount: z.number(),
  status: z.string(),
  lastMeetingDate: z.string(),
  momStatus: z.string(),
  /** True once the Principal has saved this committee's details (otherwise the page shows suggested leads only). */
  recorded: z.boolean().default(false),
  /** True when the last meeting was over a year ago (or never recorded) for a constituted committee. */
  meetingOverdue: z.boolean().default(false),
  /** Who the records suggest should lead it (shown until the Principal records the real chairperson). */
  suggestedChairperson: z.string().default(""),
});
export type AicteCommittee = z.infer<typeof AicteCommittee>;

export const AICTE_COMMITTEE_STATUSES = ["Constituted & Active", "Pending Reconstitution", "Not Constituted"] as const;
export const AICTE_MOM_STATUSES = ["Certified by Principal", "Pending", "Not Held"] as const;

export const UpdateAicteCommitteeInput = z.object({
  status: z.enum(AICTE_COMMITTEE_STATUSES),
  chairperson: z.string().trim().min(2, "Chairperson is required").max(120),
  membersCount: z.number().int().min(0).max(60),
  /** YYYY-MM-DD of the last meeting, or empty when none has been held. */
  lastMeetingDate: z.string().regex(/^(?:$|\d{4}-\d{2}-\d{2}$)/, "Use a date like 2026-09-30"),
  momStatus: z.enum(AICTE_MOM_STATUSES),
});
export type UpdateAicteCommitteeInput = z.infer<typeof UpdateAicteCommitteeInput>;

export const UpdateAicteProfileInput = z.object({
  /** AICTE permanent id (for example 1-9321458921). Empty goes back to the reference derived from the college code. */
  pid: z.string().trim().max(40).regex(/^(?:$|[A-Za-z0-9][A-Za-z0-9\-/. ]{2,39}$)/, "Use letters, digits, - / . only"),
});
export type UpdateAicteProfileInput = z.infer<typeof UpdateAicteProfileInput>;

export const AicteActionItem = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string(),
  priority: z.enum(["High", "Medium", "Low"]),
  assignedTo: z.string(),
  dueDate: z.string(),
  status: z.enum(["Open", "In Progress", "Resolved"]),
  notes: z.string(),
  createdAt: z.string(),
  createdBy: z.string().default(""),
  resolvedAt: z.string().default(""),
  /** Computed when read: past its due date and not resolved. */
  overdue: z.boolean().default(false),
});
export type AicteActionItem = z.infer<typeof AicteActionItem>;

export const AicteComplianceData = z.object({
  college: z.object({
    id: z.string(),
    name: z.string(),
    code: z.string(),
    stream: z.string(),
    pid: z.string(),
  }),
  academicYear: z.string(),
  overallScore: z.number(),
  overallStatus: z.enum(["Compliant", "Action Required", "Deficient"]),
  kpis: z.array(Kpi),
  complianceDistribution: ChartSpec,
  departmentComparison: ChartSpec,
  norms: z.array(AicteNormItem),
  departments: z.array(AicteDepartmentCompliance),
  committees: z.array(AicteCommittee),
  actions: z.array(AicteActionItem),
  strengths: z.array(z.string()),
  deficiencies: z.array(z.string()),
  availableFaculty: z.array(z.string()),
  mandatoryDisclosureUrl: z.string(),
  /** False when the AICTE permanent id shown is only the reference derived from the college code. */
  pidRecorded: z.boolean().default(false),
  actionSummary: z.object({ open: z.number(), inProgress: z.number(), resolved: z.number(), overdue: z.number() }).default({ open: 0, inProgress: 0, resolved: 0, overdue: 0 }),
  committeeSummary: z.object({ constituted: z.number(), total: z.number(), recorded: z.number() }).default({ constituted: 0, total: 0, recorded: 0 }),
  /** Who may edit committees, the id and the action plan (the Principal and the Super Admin). */
  canManage: z.boolean().default(false),
  generatedAt: z.string().default(""),
});
export type AicteComplianceData = z.infer<typeof AicteComplianceData>;

export const CreateAicteActionInput = z.object({
  title: z.string().trim().min(2, "Title is required").max(200),
  category: z.string().trim().min(2, "Category is required").max(80),
  priority: z.enum(["High", "Medium", "Low"]),
  assignedTo: z.string().trim().min(2, "Assignee is required").max(120),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Due date is required (YYYY-MM-DD)"),
  notes: z.string().max(500).default(""),
});
export type CreateAicteActionInput = z.infer<typeof CreateAicteActionInput>;

export const UpdateAicteActionStatusInput = z.object({
  actionId: z.string().min(1, "Action ID is required"),
  status: z.enum(["Open", "In Progress", "Resolved"]),
});
export type UpdateAicteActionStatusInput = z.infer<typeof UpdateAicteActionStatusInput>;

/* ── Institutional Reports ────────────────────────────── */
export const ReportCategorySchema = z.enum([
  "Academic",
  "Department",
  "Placement",
  "Compliance",
  "Faculty",
  "Institution",
]);
export type ReportCategory = z.infer<typeof ReportCategorySchema>;

export const ReportKpiSchema = z.object({
  label: z.string(),
  value: z.string(),
  delta: z.string().optional(),
});
export type ReportKpi = z.infer<typeof ReportKpiSchema>;

export const ReportBreakdownItemSchema = z.object({
  item: z.string(),
  evaluated: z.number(),
  /** null when there is nothing to score (for example no quiz attempts yet). */
  score: z.number().nullable(),
  status: z.string(),
});
export type ReportBreakdownItem = z.infer<typeof ReportBreakdownItemSchema>;

export const ReportItemSchema = z.object({
  id: z.string(),
  report: z.string(),
  category: ReportCategorySchema,
  scope: z.string(),
  period: z.string(),
  formats: z.array(z.string()).default(["PDF", "CSV"]),
  generated: z.string().default(""),
  fileSize: z.string().default(""),
  generatedBy: z.string(),
  summary: z.string(),
  kpis: z.array(ReportKpiSchema),
  breakdown: z.array(ReportBreakdownItemSchema),
  collegeId: z.string().optional(),
  authorRole: z.string().optional(),
  createdAt: z.string().optional(),
  canDelete: z.boolean().default(false),
});
export type ReportItem = z.infer<typeof ReportItemSchema>;

export const ScheduledReportSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: ReportCategorySchema.default("Institution"),
  frequency: z.enum(["Weekly", "Bi-Weekly", "Monthly", "End of Term"]),
  scope: z.string(),
  recipients: z.string(),
  /** yyyy-mm-dd */
  nextRun: z.string(),
  lastRun: z.string().nullable().default(null),
  enabled: z.boolean(),
});
export type ScheduledReport = z.infer<typeof ScheduledReportSchema>;

export const ReportsOverviewSchema = z.object({
  collegeId: z.string(),
  reports: z.array(ReportItemSchema),
  scheduledReports: z.array(ScheduledReportSchema),
  permissions: z.object({ generate: z.boolean(), schedule: z.boolean() }).default({ generate: false, schedule: false }),
  /** "Institution" plus this college's own departments. */
  scopes: z.array(z.string()).default(["Institution"]),
});
export type ReportsOverview = z.infer<typeof ReportsOverviewSchema>;

export const CreateReportInputSchema = z.object({
  report: z.string().trim().min(2, "Report title is required").max(200),
  category: ReportCategorySchema,
  scope: z.string().min(1, "Choose a scope"),
  period: z.string().max(120).default(""),
  includeGrades: z.boolean().default(true),
  includeRisk: z.boolean().default(true),
  includePlacements: z.boolean().default(true),
});
export type CreateReportInput = z.infer<typeof CreateReportInputSchema>;

export const CreateScheduleInputSchema = z.object({
  name: z.string().trim().min(2, "Schedule name is required").max(200),
  category: ReportCategorySchema,
  scope: z.string().min(1, "Choose a scope"),
  frequency: z.enum(["Weekly", "Bi-Weekly", "Monthly", "End of Term"]),
  recipients: z.string().max(500).default(""),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date").optional(),
});
export type CreateScheduleInput = z.infer<typeof CreateScheduleInputSchema>;



