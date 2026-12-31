import "server-only";
import { z } from "zod";
import type { SessionPayload } from "@/lib/auth/session";
import { can, canManageStudentDirectory, ROLES } from "@/lib/auth/roles";
import { revokeCollegeSessions } from "@/lib/auth/college-sessions";
import { resolveUserDepartment } from "@/lib/auth/department";
import { findModule, modulesForRole, type ModuleDef } from "@/config/modules";
import { RESOURCES } from "@/config/resources";
import { ALL_COLLEGES, TOGGLEABLE_GROUPS, UNIVERSITY } from "@/config/tenancy";
import { dataBackend, getStore } from "@/lib/data";
import { collegeStream, enabledGroups, getCollege, listColleges } from "./records";
import { cleanText } from "@/lib/security/sanitize";
import { formatNumber } from "@/lib/utils";
import { analyzeResume, chatReply, evaluateDescriptive, generate, interviewTurn } from "./ai";
import { addCopilotCustomTopic, getCopilotTopicSuggestions } from "./copilot-ai";
import { geminiImageOcr } from "@/lib/ai/gemini";
import { addLiveNotification } from "./fixtures";

import { ROLE_HOMES } from "./homes";
import { roleHomeFor, studentCourses } from "./stream-content";
import { dynamicInstitutionHome } from "./institution-home";
import { dynamicFacultyHome } from "./faculty-home";
import { dynamicHodHome } from "./hod-home";

import { dynamicBiAnalytics } from "./bi-analytics";
import { moduleData } from "./module-data";
import { listStaff, createStaff, updateStaff, deleteStaff } from "./staff-store";
import { listEvents, createEvent, updateEvent, deleteEvent } from "./event-store";
import { ClubError, canCreateClubs, canRemoveClubs, createClub, deleteClub, getClubsOverview, toggleJoinClub, updateClub } from "./clubs";
import { SportError, canManageSports, createSport, deleteSport, getSportsOverview, toggleRegisterTrial, updateSport } from "./sports";
import { deleteHackathonTeam, getHackathonsOverview, listHackathonTeams, registerHackathonTeam } from "./hackathons";
import { RegisterHackathonTeamInput } from "@/lib/api/hackathon-schemas";
import { createProject, deleteProject, listProjects, reviewProject, updateProjectStage } from "./projects";
import { runGenerateProjectIdeas, runProjectAiReview } from "./project-ai";
import { CreateProjectInput, FacultyReviewInput, GenerateProjectIdeasInput, UpdateProjectStageInput } from "@/lib/api/project-schemas";
import { applyToTeamRequest, createTeamRequest, getTeamFinderOverview, inviteStudentToProject } from "./team-finder";
import { AddTeammateInput, CreateTeamRequestInput } from "@/lib/api/team-finder-schemas";
import {
  createPipelineVenture,
  deletePipelineVenture,
  getIncubationPipelineOverview,
  reviewPipelineVenture,
  updatePipelineVentureStage,
} from "./incubation-store";
import {
  CreateVentureInput,
  ReviewVentureInput,
  UpdateVentureStageInput,
} from "@/lib/api/incubation-schemas";
import {
  assignMentorToVenture,
  deleteMentor,
  getMentorNetworkOverview,
  inviteMentor,
  logMentorshipSession,
  unassignMentorFromVenture,
  updateMentor,
} from "./mentor-network-store";
import {
  AssignMentorInput,
  InviteMentorInput,
  LogSessionInput,
} from "@/lib/api/mentor-network-schemas";
import {
  createStartup,
  deleteStartup,
  getStartupPortfolioOverview,
  updateStartup,
} from "./startup-store";
import {
  CreateStartupInput,
  UpdateStartupInput,
} from "@/lib/api/startup-schemas";
import {
  getFundingReadinessOverview,
  updateVentureReadiness,
} from "./funding-readiness-store";
import {
  UpdateReadinessInput,
} from "@/lib/api/funding-readiness-schemas";
import {
  cancelInterview,
  createShortlist,
  deleteShortlist,
  getInterviewsOverview,
  getShortlistsOverview,
  scheduleInterview,
  searchCandidates,
  updateInterviewFeedback,
  updateShortlistStage,
} from "./recruiter-store";
import {
  CreateShortlistInput,
  ScheduleInterviewInput,
  SubmitInterviewFeedbackInput,
  UpdateShortlistStageInput,
} from "@/lib/api/recruiter-schemas";
import {
  getPlacementAnalyticsOverview,
  updatePlacementTargets,
} from "./placement-analytics-store";
import { UpdatePlacementTargetsInput } from "@/lib/api/placement-analytics-schemas";
import { sendTestEmail, validateBranding, verifyDomain, withDomainStatus } from "./branding";
import { CalendarError, createCalendarItem, deleteCalendarItem, getCalendarOverview, syncCampusEvents, updateCalendarItem } from "./academic-calendar";
import { CreateAicteActionInput, CreateCalendarItemInput, CreateClubInput, CreateInterventionInput, CreateSportInput, SportRegisterInput, CreateSupportActionInput, EvaluationQueueItem, UpdateAicteActionStatusInput, UpdateAicteCommitteeInput, UpdateAicteProfileInput, UpdateReviewStatusInput, CreateReportInputSchema, CreateScheduleInputSchema } from "@/lib/api/schemas";
import {
  ReportError,
  canGenerateReports,
  canScheduleReports,
  createReport,
  createSchedule,
  deleteReport,
  deleteSchedule,
  getReportsOverview,
  toggleScheduledReport,
} from "./reports";
import { createIntervention, getDepartmentSkillsOverview } from "./department-skills";
import { createSupportAction, deleteSupportAction, getEarlyWarningOverview, updateReviewStatus, SupportError } from "./early-warning";
import {
  canManageAicte,
  createAicteAction,
  deleteAicteAction,
  getAicteComplianceOverview,
  updateAicteActionStatus,
  updateAicteCommittee,
  updateAicteProfile,
} from "./aicte-compliance";
import {
  HospitalError,
  canCertifyRotations,
  canManageHospital,
  certifyClinicalRotation,
  createHospitalDepartment,
  getHospitalOverview,
  removeHospitalDepartment,
  updateHospitalCensus,
  updateHospitalDepartment,
  updateHospitalProfile,
} from "./teaching-hospital";
import { CertifyRotationInput, CreateHospitalDepartmentInput, UpdateHospitalCensusInput, UpdateHospitalProfileInput } from "@/lib/api/hospital-schemas";
import {
  getNmcComplianceOverview,
  createNmcAction,
  updateNmcActionStatus,
  deleteNmcAction,
  updateNmcCommittee,
  updateNmcProfile,
  updateNmcDepartmentNorm,
  seedStandardCommittees,
  NmcError,
} from "./nmc-compliance";
import {
  CreateNmcActionInput,
  UpdateNmcActionStatusInput,
  UpdateNmcCommitteeInput,
  UpdateNmcProfileInput,
  UpdateNmcDepartmentNormInput,
} from "@/lib/api/nmc-schemas";
import { CreateCompetenciesInput, RequestSignoffInput, ReviewEntryInput } from "@/lib/api/logbook-schemas";
import { getLogbookOverview, createCompetencies, deleteCompetency, requestSignoff, reviewEntry, LogbookError } from "./logbook";
import {
  CbcsError,
  getCbcsOverview,
  createCbcsCourse,
  updateCbcsSeats,
  enrollStudentElective,
  dropStudentElective,
  updateCbcsWindow,
} from "./cbcs-electives";
import {
  CreateCbcsCourseInput,
  UpdateCbcsSeatsInput,
  EnrollStudentElectiveInput,
  UpdateCbcsWindowInput,
} from "@/lib/api/cbcs-schemas";
import {
  getOsceOverview,
  createOsceStation,
  createOsceSession,
  createSkillsLabBooking,
  updateBookingStatus,
  gradeStudentOsce,
  toggleStationStatus,
  updateSessionStatus,
  createOsceEquipment,
  updateOsceEquipment,
  OsceError,
  canManageOsce,
} from "./osce-store";
import {
  CreateOsceStationInput,
  CreateOsceSessionInput,
  CreateSkillsLabBookingInput,
  UpdateBookingStatusInput,
  GradeStudentOsceInput,
  UpdateSessionStatusInput,
  CreateOsceEquipmentInput,
  UpdateOsceEquipmentInput,
} from "@/lib/api/osce-schemas";
import { dispatchRecords } from "./records-router";
import { computeReadiness, dispatchLearning } from "./learning";
import { dispatchCourses } from "./course-builder";
import { dispatchTeaching } from "./teaching";
import { dispatchAssignments } from "./assignments";
import { dispatchKnowledge } from "./knowledge-base";
import { campusAssistantChat } from "./campus-assistant";
import { dispatchPolicy } from "./policy-assistant";
import { dispatchQuestionAi, dispatchQuestionBankFolders } from "./question-ai";
import { dispatchMentor, mentorChat } from "./mentor";
import { dispatchStudyPlanner } from "./study-planner";
import { dispatchDailyPlan } from "./daily-plan";
import { dispatchCommunication } from "./communication";
import { gdChat } from "./gd";
import { dispatchLanguages, languageChat } from "./languages";
import { dispatchMissionPlanner } from "./mission-planner";
import { dispatchResearch, researchChat } from "./research";
import { dispatchAchievements } from "./achievements";
import { dispatchRefreshZone } from "./refresh-zone";
import { dispatchExamPrep } from "./exam-prep";
import { dispatchCurrentAffairs } from "./current-affairs";
import { dispatchPrepContent } from "./prep-content";
import { dispatchAiProviders } from "./ai-providers";
import { dispatchCertificateDesk } from "./certificate-desk";
import { dispatchModuleAccessMine, dispatchModuleControl } from "./module-control";
import { dispatchEventPlans } from "./event-plans";
import { agentAllowed, AgentStoreError, getAgentStore, setAgentEnabled } from "./agent-store";
import { dispatchNotices } from "./notices";
import { dispatchContentDesk } from "./content-desk";
import { dispatchCurriculum } from "./curriculum";
import { dispatchCourseRoadmap } from "./course-roadmap";
import { dispatchDocumentAiHistory } from "./document-history";
import { dispatchIntegrations } from "./integrations";
import { dispatchBilling } from "./billing";

import { getAssessmentById, loadDynamicAssessments, submitAssessmentTest } from "./assessments";
import { platformHealth } from "./platform-pages";
import { apiAreaOpen, apiAreaSlugs, disabledPairs, pairKey } from "@/lib/module-access";
import { saveNaacReadiness } from "./naac-readiness";
import { dispatchExperience } from "./experience";
import { dispatchPassport } from "./passport";
import { dispatchViva } from "./viva";
import { dispatchResume } from "./resume";
import { dispatchDrives } from "./drives";
import { dispatchRolesPermissions } from "./roles-permissions";
import { dispatchEmployers } from "./employers";
import { IncubationError } from "./incubation-common";
import { dynamicIncubationHome } from "./incubation-home";
import { dynamicRecruiterHome } from "./recruiter-home";
import { dynamicAdminHome } from "./admin-home";
import { dynamicPlacementHome } from "./placement-home";
import { dispatchJobs } from "./jobs";
import { dispatchAlumni } from "./alumni";
import { dispatchInterview } from "./interview";
import { ChatBodySchema } from "@/lib/api/mentor-schemas";
import { AgentToggleBody } from "@/lib/api/agent-store-schemas";
import { dispatchNotifications } from "./notifications";
import { audit, recentAudit } from "./audit";
import { createStudent, deleteStudent, filterStudents, getStudentsList, importStudents, type StudentFilters, updateStudent } from "./students-store";
import { createFaculty, deleteFaculty, getFacultyList, updateFaculty } from "./faculty-store";
import {
  ClinicalError,
  createClinicalCase,
  decideClinicalCase,
  decideDopsSkill,
  listClinicalCases,
  listDopsSkills,
  submitDopsSkill,
} from "./clinical-cases-store";
import { generateDynamicStudentDashboard, getStudentAcademicProfile } from "./student-profile";
import {
  getFacultyAllocationProfile,
  getSectionRoster,
  getAttendanceHistory,
  saveAttendanceSession,
  deleteAttendanceSession,
  deleteAllAttendanceSessions,
  scheduleExtraClass,
} from "./faculty-allocation";
import {
  getClassAnalyticsData,
  createRemedialIntervention,
  updateRemedialStatus,
  deleteRemedialIntervention,
  generateAiRemedialWorksheet,
} from "./class-analytics-engine";
import {
  listQuestionPapers,
  createQuestionPaper,
  updateQuestionPaper,
  deleteQuestionPaper,
} from "./question-papers";
import { QuestionPaperGenInput, aiGenerateQuestionPaper } from "./question-paper-ai";

export interface MockResult {
  status: number;
  body: unknown;
}

const ok = (body: unknown): MockResult => ({ status: 200, body });
const err = (status: number, code: string, message: string): MockResult => ({ status, body: { error: { code, message } } });
const notFound = () => err(404, "not_found", "Resource not found.");
const forbidden = () => err(403, "forbidden", "You do not have permission to perform this action.");
const osceFail = (e: OsceError) =>
  err(e.status, e.status === 404 ? "not_found" : e.status === 403 ? "forbidden" : e.status === 409 ? "conflict" : "invalid_body", e.message);
const clubFail = (e: ClubError) =>
  err(e.status, e.status === 404 ? "not_found" : e.status === 403 ? "forbidden" : e.status === 409 ? "conflict" : "invalid_body", e.message);
const sportFail = (e: SportError) =>
  err(e.status, e.status === 404 ? "not_found" : e.status === 403 ? "forbidden" : e.status === 409 ? "conflict" : "invalid_body", e.message);
const reportFail = (e: ReportError) =>
  err(e.status, e.status === 404 ? "not_found" : e.status === 403 ? "forbidden" : e.status === 409 ? "conflict" : "invalid_body", e.message);
const hospitalFail = (e: HospitalError) =>
  err(e.status, e.status === 404 ? "not_found" : e.status === 403 ? "forbidden" : e.status === 409 ? "conflict" : "invalid_body", e.message);
const logbookFail = (e: LogbookError) =>
  err(e.status, e.status === 404 ? "not_found" : e.status === 403 ? "forbidden" : e.status === 409 ? "conflict" : "invalid_body", e.message);
const nmcFail = (e: NmcError) =>
  err(e.status, e.status === 404 ? "not_found" : e.status === 403 ? "forbidden" : e.status === 409 ? "conflict" : "invalid_body", e.message);
const supportFail = (e: SupportError) =>
  err(e.status, e.status === 404 ? "not_found" : e.status === 403 ? "forbidden" : e.status === 409 ? "conflict" : "invalid_body", e.message);
const incubationFail = (e: unknown) => {
  if (!(e instanceof IncubationError) && !(e instanceof SupportError)) throw e;
  return err(e.status, e.status === 404 ? "not_found" : e.status === 403 ? "forbidden" : e.status === 409 ? "conflict" : "invalid_body", e.message);
};
const cbcsFail = (e: CbcsError) =>
  err(e.status, e.status === 404 ? "not_found" : e.status === 403 ? "forbidden" : e.status === 409 ? "conflict" : "invalid_body", e.message);

/* ── request body schemas (server-side validation) ── */
const ChatBody = ChatBodySchema;
const GenerateBody = z.object({
  module: z.string().max(60).regex(/^[a-z-]+$/),
  inputs: z.record(z.string().max(40), z.string().max(4000)).refine((o) => Object.keys(o).length <= 12),
});
const SubmitBody = z.object({ answers: z.record(z.string().max(10), z.union([z.number().int().min(0).max(10), z.string().max(8000)])) });
const InterviewStart = z.object({ mode: z.enum(["technical", "hr", "behavioral"]) });
const InterviewRespond = z.object({ sessionId: z.string().max(64), answer: z.string().min(1).max(6000) });
const ResumeBody = z.object({ text: z.string().min(20).max(20000), role: z.string().max(60) });
const OverrideBody = z.object({ finalScore: z.number().min(0).max(100), reason: z.string().min(5).max(500) });
const UpdateSettingsBody = z.object({
  values: z.record(z.string().max(80), z.union([z.string().max(500), z.boolean()])),
});

/** Is this module's area switched on for the caller's college? (Super Admin at "all" scope sees everything.) */
export async function moduleEnabled(mod: ModuleDef, session: SessionPayload): Promise<boolean> {
  if ((await disabledPairs()).has(pairKey(mod.slug, session.role))) return false;
  const stream = session.college === ALL_COLLEGES ? null : await collegeStream(session.college);
  if (mod.streams && stream && !mod.streams.includes(stream)) return false;
  if (!(TOGGLEABLE_GROUPS as readonly string[]).includes(mod.group)) return true;
  const groups = await enabledGroups(session.college);
  return groups === "all" || groups.includes(mod.group);
}

export async function universityOverview() {
  const colleges = (await listColleges()).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const count = (key: string, collegeId: string, where?: Record<string, string>) => getStore().records.count(RESOURCES[key]!, collegeId, where);
  const rows = await Promise.all(
    colleges.map(async (c) => {
      const counts = {
        applications: await count("admissions", c.id),
        enrolled: await count("admissions", c.id, { status: "Enrolled" }),
        staff: await count("staff", c.id, { status: "Active" }),
        users: await count("users", c.id),
        courses: await count("courses", c.id, { status: "Active" }),
        events: await count("events", c.id),
        departments: await count("departments", c.id),
      };
      const capacity = typeof c.studentCapacity === "number" ? c.studentCapacity : 0;
      return {
        id: c.id,
        name: String(c.name),
        city: String(c.city),
        type: String(c.type),
        status: String(c.status),
        plan: String(c.plan),
        principal: String(c.principal),
        capacity,
        modules: Array.isArray(c.modules) ? (c.modules as string[]) : [],
        counts,
      };
    }),
  );
  const sum = (k: keyof (typeof rows)[number]["counts"]) => rows.reduce((a, r) => a + (r.counts[k] ?? 0), 0);
  return {
    university: UNIVERSITY.name,
    totals: {
      colleges: rows.length,
      active: rows.filter((r) => r.status === "Active").length,
      onboarding: rows.filter((r) => r.status === "Onboarding").length,
      suspended: rows.filter((r) => r.status === "Suspended").length,
      capacity: rows.reduce((a, r) => a + r.capacity, 0),
      applications: sum("applications"),
      enrolled: sum("enrolled"),
      staff: sum("staff"),
      users: sum("users"),
      courses: sum("courses"),
      departments: sum("departments"),
    },
    colleges: rows,
    recentAudit: await recentAudit(8),
  };
}

export const PATTERNS = [
  "GET university/overview",
  "GET colleges/options",
  "GET staff/faculty-options",
  "GET students/student-options",
  "GET analytics/bi",
  "GET department-skills",
  "POST department-skills/interventions",
  "GET early-warning",
  "POST early-warning/interventions",
  "DELETE early-warning/interventions/:id",
  "PATCH early-warning/reviews/:id",
  "GET aicte-compliance",
  "POST aicte-compliance/actions",
  "PATCH aicte-compliance/actions/:id",
  "DELETE aicte-compliance/actions/:id",
  "PATCH aicte-compliance/committees/:id",
  "PUT aicte-compliance/profile",
  "GET hospital/overview",
  "POST hospital/census",
  "POST hospital/departments",
  "PUT hospital/departments/:id",
  "DELETE hospital/departments/:id",
  "PUT hospital/profile",
  "POST hospital/rotations/:id/certify",
  "GET nmc-compliance",
  "POST nmc-compliance/actions",
  "PATCH nmc-compliance/actions/:id",
  "DELETE nmc-compliance/actions/:id",
  "PATCH nmc-compliance/committees/:id",
  "PUT nmc-compliance/profile",
  "PUT nmc-compliance/departments",
  "POST nmc-compliance/committees/seed",
  "GET competency-logbook",
  "POST competency-logbook/competencies",
  "DELETE competency-logbook/competencies/:id",
  "POST competency-logbook/requests",
  "PATCH competency-logbook/entries/:id",
  "GET cbcs-electives",
  "POST cbcs-electives/courses",
  "PATCH cbcs-electives/courses/:id/seats",
  "POST cbcs-electives/enroll",
  "DELETE cbcs-electives/enrollments/:id",
  "PUT cbcs-electives/window",
  "GET osce",
  "POST osce/stations",
  "POST osce/stations/:id/toggle",
  "POST osce/sessions",
  "PATCH osce/sessions/:id/status",
  "POST osce/equipment",
  "PATCH osce/equipment/:id",
  "POST osce/bookings",
  "PATCH osce/bookings/:id/status",
  "POST osce/grade",
  "GET notifications",
  "POST notifications/test",
  "GET notifications/delivery-log",
  "POST notifications/:id/read",
  "POST notifications/read-all",
  "GET search",
  "GET home/:id",
  "GET modules/staff",
  "POST modules/staff",
  "PUT modules/staff/:id",
  "DELETE modules/staff/:id",
  "GET modules/events",
  "POST modules/events",
  "PUT modules/events/:id",
  "DELETE modules/events/:id",
  "GET modules/:id",
  "PUT modules/:id",
  "PATCH modules/:id",
  "GET clubs",
  "POST clubs",
  "PUT clubs/:id",
  "POST clubs/:id/join",
  "DELETE clubs/:id",
  "GET sports",
  "POST sports",
  "PUT sports/:id",
  "POST sports/:id/register",
  "DELETE sports/:id",
  "GET reports",
  "POST reports",
  "DELETE reports/:id",
  "POST reports/scheduled",
  "POST reports/scheduled/:id/toggle",
  "DELETE reports/scheduled/:id",
  "GET hackathons",
  "POST hackathons/register",
  "POST hackathons/teams",
  "GET hackathons/teams",
  "DELETE hackathons/teams/:id",
  "GET academic-calendar",
  "POST academic-calendar",
  "PUT academic-calendar/:id",
  "DELETE academic-calendar/:id",
  "GET faculty",
  "POST faculty",
  "PUT faculty/:id",
  "DELETE faculty/:id",
  "POST academic-calendar/sync-events",
  "GET security/policy",
  "POST security/revoke-sessions",
  "POST security/scan",
  "GET students/me/profile",
  "GET students/me/dashboard",
  "GET courses",
  "GET courses/:id",
  "GET assessments",
  "GET assessments/:id",
  "POST assessments/:id/submit",
  "POST ai/evaluate",
  "POST ai/ocr",
  "POST evaluations/submit",
  "GET evaluations/mine",
  "GET projects",
  "POST projects",
  "POST projects/ideas/generate",
  "PATCH projects/:id/stage",
  "POST projects/:id/ai-review",
  "POST projects/:id/review",
  "DELETE projects/:id",
  "GET team-finder",
  "POST team-finder/requests",
  "POST team-finder/invite",
  "POST team-finder/apply",
  "POST ai/chat",
  "GET agents/store",
  "PUT agents/store",
  "POST ai/generate",
  "GET copilot/topics",
  "POST copilot/topics",
  "POST ai/interview/start",
  "POST ai/interview/respond",
  "POST ai/resume/analyze",
  "GET evaluations/queue",
  "POST evaluations/:id/approve",
  "POST evaluations/:id/override",
  "DELETE evaluations/:id",
  "GET audit/recent",
  "POST branding/dns-verify",
  "POST branding/test-email",
  "POST branding/reset",
  "GET incubation-pipeline",
  "POST incubation-pipeline/ventures",
  "PATCH incubation-pipeline/ventures/:id/stage",
  "POST incubation-pipeline/ventures/:id/review",
  "DELETE incubation-pipeline/ventures/:id",
  "GET incubation/mentors",
  "POST incubation/mentors",
  "PATCH incubation/mentors/:id",
  "POST incubation/mentors/:id/assign",
  "POST incubation/mentors/:id/unassign",
  "POST incubation/mentors/:id/session",
  "DELETE incubation/mentors/:id",
  "GET incubation/startups",
  "POST incubation/startups",
  "PATCH incubation/startups/:id",
  "DELETE incubation/startups/:id",
  "GET incubation/funding-readiness",
  "PATCH incubation/funding-readiness/:id",
  "GET recruiter/candidates",
  "GET recruiter/shortlists",
  "POST recruiter/shortlists",
  "PATCH recruiter/shortlists/:id",
  "DELETE recruiter/shortlists/:id",
  "GET recruiter/interviews",
  "POST recruiter/interviews",
  "PATCH recruiter/interviews/:id",
  "DELETE recruiter/interviews/:id",
  "GET placement-analytics",
  "PATCH placement-analytics/targets",
] as const;

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Matches "METHOD a/:id/b" patterns; `:id` only accepts safe identifier characters. */
function matchRoute(method: string, segs: string[]): { route: (typeof PATTERNS)[number]; id?: string } | null {
  for (const pattern of PATTERNS) {
    const [pm, pp] = pattern.split(" ") as [string, string];
    if (pm !== method) continue;
    const parts = pp.split("/");
    if (parts.length !== segs.length) continue;
    let id: string | undefined;
    let matched = true;
    for (let i = 0; i < parts.length; i++) {
      const seg = segs[i] ?? "";
      if (parts[i] === ":id") {
        if (!ID.test(seg)) { matched = false; break; }
        id = seg;
      } else if (parts[i] !== seg) { matched = false; break; }
    }
    if (matched) return { route: pattern, id };
  }
  return null;
}

const LEARNING_AREAS = new Set(["learning", "quizzes", "certificates", "placement"]);

export async function dispatch(method: string, segs: string[], rawBody: unknown, session: SessionPayload, query: URLSearchParams): Promise<MockResult> {
  // Module Control: an API area switched off (for every module it serves) for this role is closed.
  if (apiAreaSlugs(segs) && !apiAreaOpen(segs, session.role, await disabledPairs())) {
    return { status: 403, body: { error: { code: "module_disabled", message: "This module has been switched off for your role." } } };
  }
  if (segs[0] === "module-control") return dispatchModuleControl(method, segs, rawBody, session);
  if (segs[0] === "module-access") return dispatchModuleAccessMine(method, segs, session);
  if (segs[0] === "notifications") return dispatchNotifications(method, segs, rawBody, session);
  if (segs[0] === "notice-board") return dispatchNotices(method, segs, rawBody, session);
  if (segs[0] === "content-desk") return dispatchContentDesk(method, segs, rawBody, session);
  if (segs[0] === "curriculum") return dispatchCurriculum(method, segs, rawBody, session);
  if (segs[0] === "course-roadmap") return dispatchCourseRoadmap(method, segs, rawBody, session);
  if (segs[0] === "document-ai" || (segs[0] === "faculty" && segs[1] === "document-ai")) {
    return dispatchDocumentAiHistory(method, segs, rawBody, session, query);
  }
  if (segs[0] === "integrations") return dispatchIntegrations(method, segs, rawBody, session);
  if (segs[0] === "fees" || segs[0] === "billing") return dispatchBilling(method, segs, rawBody, session, query);
  if (segs[0] === "platform-health") {
    if (session.role !== "admin") return { status: 403, body: { error: { code: "forbidden", message: "Only the University Super Admin can view platform health." } } };
    if (method !== "GET" || segs.length !== 1) return { status: 404, body: { error: { code: "not_found", message: "Not found." } } };
    return { status: 200, body: await platformHealth() };
  }
  if (segs[0] === "records") return dispatchRecords(method, segs, rawBody, session, query);
  if (segs[0] === "modules" && segs[1] === "course-management") return dispatchRecords(method, ["records", "courses", ...segs.slice(2)], rawBody, session, query);
  if (segs[0] === "modules" && segs[1] === "staff") return dispatchStaff(method, segs, rawBody, session);
  if (segs[0] === "question-bank" && segs[1] === "generate") return dispatchQuestionAi(method, segs, rawBody, session);
  if (segs[0] === "question-bank" && (segs[1] === "folders" || segs[1] === "overview")) return dispatchQuestionBankFolders(session);
  if (segs[0] === "questions" || segs[0] === "question-bank") return dispatchRecords(method, ["records", "questions", ...segs.slice(1)], rawBody, session, query);
  if (segs[0] === "learning-courses") return dispatchCourses(method, segs, rawBody, session, query);
  if (segs[0] === "teaching") return dispatchTeaching(method, segs, rawBody, session);
  if (segs[0] === "assignments") return dispatchAssignments(method, segs, rawBody, session);
  if (segs[0] === "knowledge") return dispatchKnowledge(method, segs, rawBody, session);
  if (segs[0] === "policy") return dispatchPolicy(method, segs, rawBody, session);
  if (segs[0] === "mentor") return dispatchMentor(method, segs, session);
  if (segs[0] === "study-planner") return dispatchStudyPlanner(method, segs, rawBody, session);
  if (segs[0] === "daily-plan") return dispatchDailyPlan(method, segs, rawBody, session);
  if (segs[0] === "communication") return dispatchCommunication(method, segs, rawBody, session);
  if (segs[0] === "languages") return dispatchLanguages(method, segs, rawBody, session);
  if (segs[0] === "mission-planner") return dispatchMissionPlanner(method, segs, rawBody, session);
  if (segs[0] === "research") return dispatchResearch(method, segs, rawBody, session);
  if (segs[0] === "achievements") return dispatchAchievements(method, segs, session);
  if (segs[0] === "refresh-zone") return dispatchRefreshZone(method, segs, rawBody, session);
  if (segs[0] === "exam-prep") return dispatchExamPrep(method, segs, rawBody, session);
  if (segs[0] === "current-affairs") return dispatchCurrentAffairs(method, segs, rawBody, session);
  if (segs[0] === "prep-content") return dispatchPrepContent(method, segs, rawBody, session);
  if (segs[0] === "ai-providers") return dispatchAiProviders(method, segs, rawBody, session);
  if (segs[0] === "certificate-desk") return dispatchCertificateDesk(method, segs, rawBody, session);
  if (segs[0] === "experience") return dispatchExperience(method, segs, rawBody, session);
  if (segs[0] === "passport") return dispatchPassport(method, segs, session);
  if (segs[0] === "viva") return dispatchViva(method, segs, rawBody, session);
  if (segs[0] === "resume") return dispatchResume(method, segs, rawBody, session);
  if (segs[0] === "interview") return dispatchInterview(method, segs, rawBody, session);
  if (segs[0] === "roles-permissions") return dispatchRolesPermissions(method, segs, session);
  if (segs[0] === "drives") return dispatchDrives(method, segs, rawBody, session);
  if (segs[0] === "employers") return dispatchEmployers(method, segs, rawBody, session);
  if (segs[0] === "jobs") return dispatchJobs(method, segs, rawBody, session);
  if (segs[0] === "alumni") return dispatchAlumni(method, segs, rawBody, session);
  if (LEARNING_AREAS.has(segs[0] ?? "")) return dispatchLearning(method, segs, rawBody, session, query);
  if (segs[0] === "students" && segs[1] !== "me") return dispatchStudents(method, segs, rawBody, session, query);
  if (segs[0] === "faculty") return dispatchFaculty(method, segs, rawBody, session, query);
  if (segs[0] === "event-plans") return dispatchEventPlans(method, segs, rawBody, session);
  if (segs[0] === "clinical") return dispatchClinical(method, segs, rawBody, session);
  const found = matchRoute(method, segs);
  if (!found) return notFound();
  const b = found.id;
  const c = segs[2];
  const collegeOf = () => (session.college === ALL_COLLEGES ? null : session.college);

  switch (found.route) {
    /* ── university (multi-college) ── */
    case "GET university/overview":
      if (session.role !== "admin") return forbidden();
      return ok(await universityOverview());
    case "GET colleges/options": {
      const all = (await listColleges()).map((c) => ({ id: c.id, name: String(c.name), status: String(c.status), city: String(c.city), type: String(c.type) }));
      const visible = session.college === ALL_COLLEGES || session.role === "admin" ? all : all.filter((c) => c.id === session.college);
      return ok({ scope: session.college, colleges: visible.sort((a, b) => a.name.localeCompare(b.name)) });
    }
    case "GET staff/faculty-options": {
      const targetCollege = query.get("college") || (session.college !== ALL_COLLEGES ? session.college : undefined);
      const list = await getStore().records.list(RESOURCES.staff!, {
        scope: session.college,
        college: targetCollege,
        page: 1,
        pageSize: 1000,
      });
      let faculty = list.items
        .filter((s) => s.status !== "Resigned" && s.status !== "Retired")
        .filter(
          (s) =>
            s.staffType === "Teaching" ||
            s.staffType === undefined ||
            (typeof s.designation === "string" && !["Accountant", "Librarian", "Administrative Officer", "Driver", "Security"].includes(s.designation)),
        )
        .map((s) => ({
          id: s.id,
          name: String(s.fullName || s.name || "").trim(),
          department: String(s.department || "").trim(),
          designation: String(s.designation || "").trim(),
        }))
        .filter((f) => f.name.length > 0);

      const usersList = await getStore().records.list(RESOURCES.users!, {
        scope: session.college,
        college: targetCollege,
        page: 1,
        pageSize: 1000,
      }).catch(() => ({ items: [] }));
      const userFaculty = (usersList.items || [])
        .filter((u) => u.status !== "Suspended" && (u.role === "Faculty" || u.role === "HOD"))
        .map((u) => ({
          id: u.id,
          name: String(u.fullName || "").trim(),
          department: String(u.department || "").trim(),
          designation: String(u.role || "Faculty").trim(),
        }))
        .filter((f) => f.name.length > 0);

      faculty = [...faculty, ...userFaculty];

      if (faculty.length === 0) {
        const fallbackFacultyList = await getFacultyList({ collegeId: targetCollege });
        faculty = fallbackFacultyList.map((f) => ({
          id: f.id,
          name: f.name,
          department: f.department,
          designation: f.designation,
        }));
      }

      if (faculty.length === 0) {
        faculty = [
          { id: "fac-1", name: "Dr. Meena Raghavan", department: "Computer Science", designation: "Associate Professor" },
          { id: "fac-2", name: "Dr. S. Venkatesh", department: "Computer Science", designation: "Professor & HOD" },
          { id: "fac-3", name: "Prof. R. Balaji", department: "Computer Science", designation: "Assistant Professor" },
          { id: "fac-4", name: "Dr. K. Anitha", department: "Computer Science", designation: "Professor" },
          { id: "fac-5", name: "Dr. Joseph Kumar", department: "Computer Science", designation: "Professor" },
        ];
      }

      const seenFaculty = new Set<string>();
      faculty = faculty
        .filter((f) => {
          const key = f.name.trim().toLowerCase();
          if (!key || seenFaculty.has(key)) return false;
          seenFaculty.add(key);
          return true;
        })
        .sort((a, b) => a.name.localeCompare(b.name));

      return ok({ faculty });
    }
    case "GET analytics/bi": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      const targetCollege = query.get("college") || (session.college !== ALL_COLLEGES ? session.college : undefined);
      return ok(await dynamicBiAnalytics(session, targetCollege));
    }
    case "GET department-skills": {
      if (session.role !== "institution" && session.role !== "hod" && session.role !== "admin") return forbidden();
      const dept = query.get("department") || "all";
      const batch = query.get("batch") || "all";
      const domain = query.get("domain") || "all";
      return ok(await getDepartmentSkillsOverview(session, dept, batch, domain));
    }
    case "POST department-skills/interventions": {
      if (session.role !== "institution" && session.role !== "hod" && session.role !== "admin") return forbidden();
      const parsed = CreateInterventionInput.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid intervention payload.");
      try {
        return ok(await createIntervention(session, parsed.data));
      } catch (e) {
        if (e instanceof SupportError) return supportFail(e);
        throw e;
      }
    }
    case "GET early-warning": {
      if (session.role !== "institution" && session.role !== "hod" && session.role !== "faculty" && session.role !== "admin") return forbidden();
      const dept = query.get("department") || "all";
      const riskLevel = query.get("riskLevel") || "all";
      const q = query.get("q") || "";
      return ok(await getEarlyWarningOverview(session, dept, riskLevel, q));
    }
    case "POST early-warning/interventions": {
      if (session.role !== "institution" && session.role !== "hod" && session.role !== "faculty" && session.role !== "admin") return forbidden();
      const parsed = CreateSupportActionInput.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid support action payload.");
      try {
        return ok(await createSupportAction(session, parsed.data));
      } catch (e) {
        if (e instanceof SupportError) return supportFail(e);
        throw e;
      }
    }
    case "DELETE early-warning/interventions/:id": {
      if (session.role !== "institution" && session.role !== "hod" && session.role !== "faculty" && session.role !== "admin") return forbidden();
      const actionId = found.id ?? segs[2] ?? "";
      try {
        return ok(await deleteSupportAction(session, actionId));
      } catch (e) {
        if (e instanceof SupportError) return supportFail(e);
        throw e;
      }
    }
    case "PATCH early-warning/reviews/:id": {
      if (session.role !== "institution" && session.role !== "hod" && session.role !== "faculty" && session.role !== "admin") return forbidden();
      const studentId = found.id ?? segs[2] ?? "";
      const parsed = UpdateReviewStatusInput.safeParse({ ...(typeof rawBody === "object" && rawBody !== null ? rawBody : {}), studentId });
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid review status payload.");
      try {
        return ok(await updateReviewStatus(session, parsed.data));
      } catch (e) {
        if (e instanceof SupportError) return supportFail(e);
        throw e;
      }
    }
    case "GET aicte-compliance": {
      if (session.role !== "institution" && session.role !== "admin" && session.role !== "hod") return forbidden();
      return ok(await getAicteComplianceOverview(session));
    }
    case "POST aicte-compliance/actions": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!canManageAicte(session)) return err(409, "choose_college", "Choose a college first; AICTE compliance is recorded per college.");
      const parsed = CreateAicteActionInput.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid action payload.");
      return ok(await createAicteAction(session, parsed.data));
    }
    case "PATCH aicte-compliance/actions/:id": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!canManageAicte(session)) return err(409, "choose_college", "Choose a college first; AICTE compliance is recorded per college.");
      const actionId = found.id ?? segs[2] ?? "";
      const parsed = UpdateAicteActionStatusInput.safeParse({ ...(typeof rawBody === "object" && rawBody !== null ? rawBody : {}), actionId });
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid action status payload.");
      const res = await updateAicteActionStatus(session, parsed.data);
      return res.ok ? ok(res) : err(404, "not_found", "That action no longer exists.");
    }
    case "DELETE aicte-compliance/actions/:id": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!canManageAicte(session)) return err(409, "choose_college", "Choose a college first; AICTE compliance is recorded per college.");
      const removed = await deleteAicteAction(session, found.id ?? segs[2] ?? "");
      return removed ? ok({ ok: true }) : err(404, "not_found", "That action no longer exists.");
    }
    case "PATCH aicte-compliance/committees/:id": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!canManageAicte(session)) return err(409, "choose_college", "Choose a college first; AICTE compliance is recorded per college.");
      const parsed = UpdateAicteCommitteeInput.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid committee payload.");
      const saved = await updateAicteCommittee(session, found.id ?? segs[2] ?? "", parsed.data);
      return saved ? ok({ ok: true }) : err(404, "not_found", "Unknown committee.");
    }
    case "PUT aicte-compliance/profile": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!canManageAicte(session)) return err(409, "choose_college", "Choose a college first; AICTE compliance is recorded per college.");
      const parsed = UpdateAicteProfileInput.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid AICTE id.");
      return ok(await updateAicteProfile(session, parsed.data));
    }
    case "GET hospital/overview":
    case "POST hospital/census":
    case "POST hospital/departments":
    case "PUT hospital/departments/:id":
    case "DELETE hospital/departments/:id":
    case "PUT hospital/profile":
    case "POST hospital/rotations/:id/certify": {
      const id = found.id ?? segs[2] ?? "";
      const bad = (e: { issues: { message: string }[] }, fallback: string) => err(400, "invalid_body", e.issues[0]?.message ?? fallback);
      try {
        if (found.route === "POST hospital/rotations/:id/certify") {
          if (!canCertifyRotations(session.role)) return forbidden();
          const parsed = CertifyRotationInput.safeParse({ ...(typeof rawBody === "object" && rawBody !== null ? rawBody : {}), rotationId: id });
          if (!parsed.success) return bad(parsed.error, "Invalid rotation certification payload.");
          return ok(await certifyClinicalRotation(session, parsed.data));
        }
        if (found.route !== "GET hospital/overview" && !canManageHospital(session.role)) return forbidden();
        switch (found.route) {
          case "GET hospital/overview":
            return ok(await getHospitalOverview(session));
          case "POST hospital/census": {
            const parsed = UpdateHospitalCensusInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error, "Invalid hospital census payload.");
            return ok(await updateHospitalCensus(session, parsed.data));
          }
          case "POST hospital/departments": {
            const parsed = CreateHospitalDepartmentInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error, "Invalid department payload.");
            return ok(await createHospitalDepartment(session, parsed.data));
          }
          case "PUT hospital/departments/:id": {
            const parsed = CreateHospitalDepartmentInput.partial().safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error, "Invalid department payload.");
            return ok(await updateHospitalDepartment(session, id, parsed.data));
          }
          case "DELETE hospital/departments/:id":
            return ok(await removeHospitalDepartment(session, id));
          default: {
            const parsed = UpdateHospitalProfileInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error, "Invalid hospital profile payload.");
            return ok(await updateHospitalProfile(session, parsed.data));
          }
        }
      } catch (e) {
        if (e instanceof HospitalError) return hospitalFail(e);
        throw e;
      }
    }
    case "GET nmc-compliance":
    case "POST nmc-compliance/actions":
    case "PATCH nmc-compliance/actions/:id":
    case "DELETE nmc-compliance/actions/:id":
    case "PATCH nmc-compliance/committees/:id":
    case "PUT nmc-compliance/profile":
    case "PUT nmc-compliance/departments":
    case "POST nmc-compliance/committees/seed": {
      if (found.route === "GET nmc-compliance") {
        if (!["institution", "admin", "faculty", "hod"].includes(session.role)) return forbidden();
      } else if (session.role !== "institution" && session.role !== "admin") {
        return forbidden();
      }
      const bad = (m: string, d: string) => err(400, "invalid_body", m || d);
      try {
        switch (found.route) {
          case "GET nmc-compliance":
            return ok(await getNmcComplianceOverview(session));
          case "POST nmc-compliance/actions": {
            const parsed = CreateNmcActionInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? "", "Invalid action payload.");
            return ok(await createNmcAction(session, parsed.data));
          }
          case "PATCH nmc-compliance/actions/:id": {
            const parsed = UpdateNmcActionStatusInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? "", "Invalid status payload.");
            return ok(await updateNmcActionStatus(session, found.id ?? segs[2] ?? "", parsed.data));
          }
          case "DELETE nmc-compliance/actions/:id":
            return ok(await deleteNmcAction(session, found.id ?? segs[2] ?? ""));
          case "PATCH nmc-compliance/committees/:id": {
            const parsed = UpdateNmcCommitteeInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? "", "Invalid committee payload.");
            return ok(await updateNmcCommittee(session, found.id ?? segs[2] ?? "", parsed.data));
          }
          case "PUT nmc-compliance/profile": {
            const parsed = UpdateNmcProfileInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? "", "Invalid profile payload.");
            return ok(await updateNmcProfile(session, parsed.data));
          }
          case "PUT nmc-compliance/departments": {
            const parsed = UpdateNmcDepartmentNormInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? "", "Invalid department payload.");
            return ok(await updateNmcDepartmentNorm(session, parsed.data));
          }
          default:
            return ok(await seedStandardCommittees(session));
        }
      } catch (e) {
        if (e instanceof NmcError) return nmcFail(e);
        throw e;
      }
    }
    case "GET competency-logbook":
    case "POST competency-logbook/competencies":
    case "DELETE competency-logbook/competencies/:id":
    case "POST competency-logbook/requests":
    case "PATCH competency-logbook/entries/:id": {
      const readOnlyViewer = session.role === "admin" || session.role === "institution";
      if (session.role !== "student" && session.role !== "faculty" && session.role !== "hod" && !(readOnlyViewer && found.route === "GET competency-logbook")) return forbidden();
      const bad = (m: string, d: string) => err(400, "invalid_body", m || d);
      try {
        switch (found.route) {
          case "GET competency-logbook":
            return ok(await getLogbookOverview(session));
          case "POST competency-logbook/competencies": {
            const parsed = CreateCompetenciesInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? "", "Invalid competency payload.");
            return ok(await createCompetencies(session, parsed.data));
          }
          case "DELETE competency-logbook/competencies/:id":
            return ok(await deleteCompetency(session, found.id ?? segs[2] ?? ""));
          case "POST competency-logbook/requests": {
            const parsed = RequestSignoffInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? "", "Invalid request.");
            return ok(await requestSignoff(session, parsed.data));
          }
          default: {
            const parsed = ReviewEntryInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error.issues[0]?.message ?? "", "Invalid review.");
            return ok(await reviewEntry(session, found.id ?? segs[2] ?? "", parsed.data));
          }
        }
      } catch (e) {
        if (e instanceof LogbookError) return logbookFail(e);
        throw e;
      }
    }
    case "GET cbcs-electives": {
      try {
        return ok(await getCbcsOverview(session));
      } catch (e) {
        if (e instanceof CbcsError) return cbcsFail(e);
        throw e;
      }
    }
    case "POST cbcs-electives/courses": {
      if (session.role !== "institution" && session.role !== "hod" && session.role !== "admin") return forbidden();
      const parsed = CreateCbcsCourseInput.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid course payload.");
      try {
        return ok(await createCbcsCourse(session, parsed.data));
      } catch (e) {
        if (e instanceof CbcsError) return cbcsFail(e);
        throw e;
      }
    }
    case "PATCH cbcs-electives/courses/:id/seats": {
      if (session.role !== "institution" && session.role !== "hod" && session.role !== "admin") return forbidden();
      const courseId = found.id ?? segs[2] ?? "";
      const parsed = UpdateCbcsSeatsInput.safeParse({ ...(typeof rawBody === "object" && rawBody !== null ? rawBody : {}), courseId });
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid seat capacity payload.");
      try {
        return ok(await updateCbcsSeats(session, parsed.data));
      } catch (e) {
        if (e instanceof CbcsError) return cbcsFail(e);
        throw e;
      }
    }
    case "POST cbcs-electives/enroll": {
      const parsed = EnrollStudentElectiveInput.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid enrollment payload.");
      try {
        return ok(await enrollStudentElective(session, parsed.data));
      } catch (e) {
        if (e instanceof CbcsError) return cbcsFail(e);
        throw e;
      }
    }
    case "DELETE cbcs-electives/enrollments/:id": {
      try {
        return ok(await dropStudentElective(session, found.id ?? segs[2] ?? ""));
      } catch (e) {
        if (e instanceof CbcsError) return cbcsFail(e);
        throw e;
      }
    }
    case "PUT cbcs-electives/window": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      const parsed = UpdateCbcsWindowInput.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid window payload.");
      try {
        return ok(await updateCbcsWindow(session, parsed.data));
      } catch (e) {
        if (e instanceof CbcsError) return cbcsFail(e);
        throw e;
      }
    }

    case "GET osce":
    case "POST osce/stations":
    case "POST osce/stations/:id/toggle":
    case "POST osce/sessions":
    case "PATCH osce/sessions/:id/status":
    case "POST osce/bookings":
    case "PATCH osce/bookings/:id/status":
    case "POST osce/grade":
    case "POST osce/equipment":
    case "PATCH osce/equipment/:id": {
      const id = found.id ?? segs[2] ?? "";
      const bad = (e: { issues: { message: string }[] }, fallback: string) => err(400, "invalid_body", e.issues[0]?.message ?? fallback);
      try {
        if (found.route !== "GET osce" && found.route !== "POST osce/bookings" && !canManageOsce(session.role)) return forbidden();
        switch (found.route) {
          case "GET osce":
            return ok(await getOsceOverview(session));
          case "POST osce/stations": {
            const parsed = CreateOsceStationInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error, "Invalid station payload.");
            return ok(await createOsceStation(session, parsed.data));
          }
          case "POST osce/stations/:id/toggle":
            return ok(await toggleStationStatus(session, id));
          case "POST osce/sessions": {
            const parsed = CreateOsceSessionInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error, "Invalid session payload.");
            return ok(await createOsceSession(session, parsed.data));
          }
          case "PATCH osce/sessions/:id/status": {
            const parsed = UpdateSessionStatusInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error, "Invalid session status.");
            return ok(await updateSessionStatus(session, id, parsed.data));
          }
          case "POST osce/bookings": {
            const parsed = CreateSkillsLabBookingInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error, "Invalid booking payload.");
            return ok(await createSkillsLabBooking(session, parsed.data));
          }
          case "PATCH osce/bookings/:id/status": {
            const parsed = UpdateBookingStatusInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error, "Invalid booking status payload.");
            return ok(await updateBookingStatus(session, id, parsed.data));
          }
          case "POST osce/grade": {
            const parsed = GradeStudentOsceInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error, "Invalid grading payload.");
            return ok(await gradeStudentOsce(session, parsed.data));
          }
          case "POST osce/equipment": {
            const parsed = CreateOsceEquipmentInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error, "Invalid equipment payload.");
            return ok(await createOsceEquipment(session, parsed.data));
          }
          default: {
            const parsed = UpdateOsceEquipmentInput.safeParse(rawBody);
            if (!parsed.success) return bad(parsed.error, "Invalid equipment payload.");
            return ok(await updateOsceEquipment(session, id, parsed.data));
          }
        }
      } catch (e) {
        if (e instanceof OsceError) return osceFail(e);
        throw e;
      }
    }

    case "GET notifications":
    case "POST notifications/:id/read":
    case "POST notifications/read-all":
    case "POST notifications/test":
    case "GET notifications/delivery-log":
      return dispatchNotifications(method, segs, rawBody, session);
    case "GET search": {
      const q = cleanText(query.get("q") ?? "", 80).toLowerCase();
      if (q.length < 2) return ok([]);
      const enabled = await Promise.all(modulesForRole(session.role).map(async (m) => ((await moduleEnabled(m, session)) ? m : null)));
      const mods = enabled
        .filter((m): m is ModuleDef => m !== null)
        .filter((m) => m.title.toLowerCase().includes(q) || m.description.toLowerCase().includes(q))
        .slice(0, 8)
        .map((m) => ({ title: m.title, kind: m.group, href: `/${session.role}/${m.slug}` }));
      const courses =
        session.role === "student"
          ? studentCourses(await collegeStream(session.college)).filter((cz) => cz.title.toLowerCase().includes(q)).map((cz) => ({ title: cz.title, kind: "Course", href: `/student/courses?id=${cz.id}` }))
          : [];
      return ok([...courses, ...mods].slice(0, 10));
    }
    case "GET home/:id": {
      const role = b;
      if (!role || role !== session.role || !(ROLES as readonly string[]).includes(role) || role === "student") return forbidden();
      if (role === "institution") {
        return ok(await dynamicInstitutionHome(session));
      }
      if (role === "incubation") {
        try {
          return ok(await dynamicIncubationHome(session));
        } catch (e) {
          return incubationFail(e);
        }
      }
      if (role === "faculty") {
        try {
          return ok(await dynamicFacultyHome(session));
        } catch (e) {
          console.error("[GET home/faculty] Error:", e);
          return err(500, "home_failed", "The faculty dashboard could not be loaded.");
        }
      }
      if (role === "hod") {
        try {
          return ok(await dynamicHodHome(session));
        } catch (e) {
          // Never fall back to the sample home: a failure should show as an error, not as made-up numbers.
          console.error("[GET home/hod] Error:", e);
          return err(500, "home_failed", "The department dashboard could not be loaded.");
        }
      }
      if (role === "recruiter") {
        try {
          return ok(await dynamicRecruiterHome(session));
        } catch (e) {
          console.error("[GET home/recruiter] Error:", e);
          return err(500, "home_failed", "The recruiter dashboard could not be loaded.");
        }
      }
      if (role === "admin") {
        try {
          return ok(await dynamicAdminHome(session));
        } catch (e) {
          console.error("[GET home/admin] Error:", e);
          return err(500, "home_failed", "The admin dashboard could not be loaded.");
        }
      }
      if (role === "placement") {
        try {
          return ok(await dynamicPlacementHome(session));
        } catch (e) {
          console.error("[GET home/placement] Error:", e);
          return err(500, "home_failed", "The placement dashboard could not be loaded.");
        }
      }
      const inCollege = session.college !== ALL_COLLEGES;
      const staticHome = ROLE_HOMES[role as Exclude<typeof session.role, "student">];
      const res = { ...roleHomeFor(staticHome, role, inCollege ? await collegeStream(session.college) : null, inCollege ? String((await getCollege(session.college))?.name ?? "College") : null) };

      const userDept = await resolveUserDepartment(session);
      if (userDept) {
        res.department = userDept;
      }

      if (res.kpis?.some((k) => k.label.toLowerCase() === "students")) {
        const collegePublicId = inCollege ? session.college : null;
        const studentsList = await getStudentsList({
          collegeId: collegePublicId,
        });
        const studentCount = studentsList.length;
        res.kpis = res.kpis.map((k) =>
          k.label.toLowerCase() === "students"
            ? { ...k, value: formatNumber(studentCount) }
            : k
        );
      }
      if (session.name) {
        const hour = new Date().getHours();
        const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
        if (role === "faculty") {
          const deptSuffix = userDept ? ` · ${userDept.startsWith("Department of") ? userDept : `Dept of ${userDept}`}` : "";
          res.greeting = `${greet}, ${session.name}${deptSuffix}`;
        } else if (role === "placement") {
          res.greeting = `${greet}, ${session.name} · Training & Placement`;

        } else if (role === "admin") {
          res.greeting = `${greet}, ${session.name} · Central University Operations`;
        }
      }
      return ok(res);
    }
    case "GET modules/:id": {
      const mod = b ? findModule(b) : undefined;
      if (!mod) return notFound();
      if (!mod.roles.includes(session.role)) return forbidden();
      if (!(await moduleEnabled(mod, session))) return err(403, "module_disabled", "This module is not enabled for your college.");
      const data = await moduleData(mod.slug, session.college, session);
      return data ? ok(data) : notFound();
    }
    case "PUT modules/:id": {
      const mod = b ? findModule(b) : undefined;
      if (!mod) return notFound();
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      if (mod.template !== "settings" && mod.slug !== "branding" && mod.slug !== "security-settings" && mod.slug !== "notifications-config") return err(400, "invalid_module", "Module is not configurable.");

      const parsed = UpdateSettingsBody.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", "Invalid settings payload.");

      let { values } = parsed.data;
      if (mod.slug === "branding") {
        const bad = validateBranding(values);
        const first = Object.entries(bad)[0];
        if (first) return err(422, "validation", `${first[0].replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())}: ${first[1]}`);
        values = await withDomainStatus(session.college, values);
      }
      await getStore().settings.save(session.college, mod.slug, values);
      await getStore().audit.add({
        actor: session.name,
        action: `Updated settings for ${mod.title}`,
        target: mod.slug,
        collegeId: session.college === "all" ? null : session.college,
        actorSub: session.sub,
      });

      return ok({ ok: true, values });
    }
    case "PATCH modules/:id": {
      const mod = b ? findModule(b) : undefined;
      if (!mod) return notFound();
      if (mod.slug !== "naac-readiness") return err(400, "invalid_module", "Module does not support PATCH updates.");
      if (!mod.roles.includes(session.role) || (session.role !== "institution" && session.role !== "admin")) return forbidden();
      if (!(await moduleEnabled(mod, session))) return err(403, "module_disabled", "This module is not enabled for your college.");
      if (session.college === ALL_COLLEGES) return err(409, "choose_college", "Pick a college before saving NAAC readiness metrics.");

      let parsedBody: unknown = rawBody;
      if (typeof rawBody === "string" && rawBody) {
        try {
          parsedBody = JSON.parse(rawBody);
        } catch {
          return err(400, "invalid_body", "Invalid JSON payload.");
        }
      }
      const NaacPatchBody = z.object({
        dimensions: z
          .array(
            z.object({
              name: z.string().min(1).max(200),
              score: z.coerce.number().min(0).max(100),
              target: z.coerce.number().min(0).max(100),
            }),
          )
          .optional(),
        strengths: z.array(z.string()).optional(),
        gaps: z.array(z.string()).optional(),
        plan: z.array(z.string()).optional(),
      });
      const parsed = NaacPatchBody.safeParse(parsedBody);
      if (!parsed.success) return err(422, "validation", "Invalid NAAC readiness payload.");

      const updated = await saveNaacReadiness(session.college, parsed.data, session);
      await getStore().audit.add({
        actor: session.name,
        action: "Updated NAAC readiness scorecard",
        target: mod.slug,
        collegeId: session.college,
        actorSub: session.sub,
      });
      return ok({ ok: true, ...updated });
    }

    case "GET modules/staff": {
      return ok(listStaff());
    }
    case "POST modules/staff": {
      const parsed = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
      const created = createStaff(parsed ?? {});
      return { status: 201, body: created };
    }
    case "PUT modules/staff/:id": {
      const parsed = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
      const updated = updateStaff(String(b ?? ""), parsed ?? {});
      return updated ? ok(updated) : notFound();
    }
    case "DELETE modules/staff/:id": {
      const okDelete = deleteStaff(String(b ?? ""));
      return okDelete ? ok({ ok: true }) : notFound();
    }

    case "GET modules/events": {
      const eventsMod = findModule("events");
      if (!eventsMod || !eventsMod.roles.includes(session.role)) return forbidden();
      if (!(await moduleEnabled(eventsMod, session))) return err(403, "module_disabled", "This module is not enabled for your college.");
      return ok(await listEvents(session.college, session.role));
    }
    case "POST modules/events": {
      const eventsMod = findModule("events");
      if (!eventsMod || !eventsMod.roles.includes(session.role)) return forbidden();
      if (!(await moduleEnabled(eventsMod, session))) return err(403, "module_disabled", "This module is not enabled for your college.");
      if (!can(session.role, "events:manage")) return err(403, "forbidden", "You don't have permission to manage campus events.");
      let parsed: Record<string, unknown> = {};
      try {
        parsed = (typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody) ?? {};
      } catch {
        return err(400, "invalid_body", "Invalid event payload.");
      }
      const targetCollege =
        session.college === ALL_COLLEGES
          ? typeof parsed.collegeId === "string" && parsed.collegeId.trim()
            ? parsed.collegeId.trim()
            : undefined
          : session.college;
      if (dataBackend() === "postgres" && !targetCollege) {
        return err(422, "validation", "Choose the college this event belongs to.");
      }
      const created = await createEvent(parsed, targetCollege);
      await getStore().audit.add({
        actor: session.name,
        action: `Created event: ${created.title}`,
        target: created.id,
        collegeId: targetCollege ?? null,
        actorSub: session.sub,
      });
      return { status: 201, body: created };
    }
    case "PUT modules/events/:id": {
      const eventsMod = findModule("events");
      if (!eventsMod || !eventsMod.roles.includes(session.role)) return forbidden();
      if (!(await moduleEnabled(eventsMod, session))) return err(403, "module_disabled", "This module is not enabled for your college.");
      if (!can(session.role, "events:manage")) return err(403, "forbidden", "You don't have permission to manage campus events.");
      let parsed: Record<string, unknown> = {};
      try {
        parsed = (typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody) ?? {};
      } catch {
        return err(400, "invalid_body", "Invalid event payload.");
      }
      const updated = await updateEvent(String(b ?? ""), parsed, session.college);
      if (!updated) return notFound();
      await getStore().audit.add({
        actor: session.name,
        action: `Updated event: ${updated.title}`,
        target: updated.id,
        collegeId: updated.collegeId ?? null,
        actorSub: session.sub,
      });
      return ok(updated);
    }
    case "DELETE modules/events/:id": {
      const eventsMod = findModule("events");
      if (!eventsMod || !eventsMod.roles.includes(session.role)) return forbidden();
      if (!(await moduleEnabled(eventsMod, session))) return err(403, "module_disabled", "This module is not enabled for your college.");
      if (!can(session.role, "events:manage")) return err(403, "forbidden", "You don't have permission to manage campus events.");
      const targetId = String(b ?? "");
      const okDelete = await deleteEvent(targetId, session.college);
      if (!okDelete) return notFound();
      await getStore().audit.add({
        actor: session.name,
        action: "Deleted event",
        target: targetId,
        collegeId: session.college === ALL_COLLEGES ? null : session.college,
        actorSub: session.sub,
      });
      return ok({ ok: true });
    }

    /* ── branding & white-label ── */
    case "POST branding/dns-verify": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      const bObj = rawBody && typeof rawBody === "object" ? (rawBody as Record<string, unknown>) : {};
      return ok(await verifyDomain(session, String(bObj.domain ?? "")));
    }
    case "POST branding/test-email": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      const bObj = rawBody && typeof rawBody === "object" ? (rawBody as Record<string, unknown>) : {};
      return ok(await sendTestEmail(session, String(bObj.to ?? "")));
    }
    case "POST branding/reset": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      await getStore().settings.save(session.college, "branding", {});
      await getStore().audit.add({
        actor: session.name,
        action: `Reset branding to default`,
        target: "branding",
        collegeId: session.college === "all" ? null : session.college,
        actorSub: session.sub,
      });
      return ok({ ok: true });
    }

    /* ── campus clubs ── */
    case "GET clubs":
    case "POST clubs":
    case "PUT clubs/:id":
    case "POST clubs/:id/join":
    case "DELETE clubs/:id": {
      try {
        switch (found.route) {
          case "GET clubs":
            return ok(await getClubsOverview(session));
          case "POST clubs": {
            if (!canCreateClubs(session.role)) return forbidden();
            const parsed = CreateClubInput.safeParse(rawBody);
            if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid club payload.");
            return ok(await createClub(session, parsed.data));
          }
          case "PUT clubs/:id": {
            if (!canCreateClubs(session.role)) return forbidden();
            if (!b) return notFound();
            const parsed = CreateClubInput.partial().safeParse(rawBody);
            if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid club payload.");
            return ok(await updateClub(session, b, parsed.data));
          }
          case "POST clubs/:id/join":
            if (!b) return notFound();
            return ok(await toggleJoinClub(session, b));
          default:
            if (!canRemoveClubs(session.role)) return forbidden();
            if (!b) return notFound();
            await deleteClub(session, b);
            return ok({ ok: true });
        }
      } catch (e) {
        if (e instanceof ClubError) return clubFail(e);
        throw e;
      }
    }

    /* ── campus sports ── */
    case "GET sports":
    case "POST sports":
    case "PUT sports/:id":
    case "POST sports/:id/register":
    case "DELETE sports/:id": {
      try {
        switch (found.route) {
          case "GET sports":
            return ok(await getSportsOverview(session));
          case "POST sports": {
            if (!canManageSports(session.role)) return forbidden();
            const parsed = CreateSportInput.safeParse(rawBody);
            if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid sport payload.");
            return ok(await createSport(session, parsed.data));
          }
          case "PUT sports/:id": {
            if (!canManageSports(session.role)) return forbidden();
            if (!b) return notFound();
            const parsed = CreateSportInput.partial().safeParse(rawBody);
            if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid sport payload.");
            return ok(await updateSport(session, b, parsed.data));
          }
          case "POST sports/:id/register": {
            if (!b) return notFound();
            const parsed = SportRegisterInput.safeParse(rawBody ?? {});
            if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid registration.");
            return ok(await toggleRegisterTrial(session, b, parsed.data));
          }
          default:
            if (!canManageSports(session.role)) return forbidden();
            if (!b) return notFound();
            await deleteSport(session, b);
            return ok({ ok: true });
        }
      } catch (e) {
        if (e instanceof SportError) return sportFail(e);
        throw e;
      }
    }

    /* ── institutional reports ── */
    case "GET reports":
    case "POST reports":
    case "DELETE reports/:id":
    case "POST reports/scheduled":
    case "POST reports/scheduled/:id/toggle":
    case "DELETE reports/scheduled/:id": {
      try {
        switch (found.route) {
          case "GET reports":
            return ok(await getReportsOverview(session));
          case "POST reports": {
            if (!canGenerateReports(session.role)) return forbidden();
            const parsed = CreateReportInputSchema.safeParse(rawBody);
            if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid report payload.");
            return ok(await createReport(session, parsed.data));
          }
          case "DELETE reports/:id":
            if (!b) return notFound();
            await deleteReport(session, b);
            return ok({ ok: true });
          case "POST reports/scheduled": {
            if (!canScheduleReports(session.role)) return forbidden();
            const parsed = CreateScheduleInputSchema.safeParse(rawBody);
            if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid schedule payload.");
            return ok(await createSchedule(session, parsed.data));
          }
          case "POST reports/scheduled/:id/toggle":
            if (!canScheduleReports(session.role)) return forbidden();
            if (!b) return notFound();
            return ok(await toggleScheduledReport(session, b));
          default:
            if (!canScheduleReports(session.role)) return forbidden();
            if (!b) return notFound();
            await deleteSchedule(session, b);
            return ok({ ok: true });
        }
      } catch (e) {
        if (e instanceof ReportError) return reportFail(e);
        throw e;
      }
    }

    /* ── hackathons & team registration ── */
    case "GET hackathons":
      return ok(await getHackathonsOverview(session));
    case "GET hackathons/teams":
      return ok(await listHackathonTeams(session));
    case "POST hackathons/register":
    case "POST hackathons/teams": {
      if (session.role === "recruiter") return forbidden();
      const parsed = RegisterHackathonTeamInput.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid hackathon registration payload.");
      return ok(await registerHackathonTeam(session, parsed.data));
    }
    case "DELETE hackathons/teams/:id": {
      if (session.role === "recruiter") return forbidden();
      const teamId = found.id ?? segs[2] ?? "";
      if (!teamId) return err(400, "missing_id", "Team ID is required.");
      const success = await deleteHackathonTeam(session, teamId);
      return ok({ ok: success });
    }

    /* ── academic calendar ── */
    case "GET academic-calendar":
      return ok(await getCalendarOverview(session));
    case "POST academic-calendar": {
      if (session.role !== "institution" && session.role !== "admin" && session.role !== "hod" && session.role !== "faculty") return forbidden();
      let body = rawBody;
      if (typeof body === "string") {
        try {
          body = JSON.parse(body);
        } catch {
          // keep as string
        }
      }
      const parsed = CreateCalendarItemInput.safeParse(body);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid calendar payload.");
      try {
        return ok(await createCalendarItem(session, parsed.data));
      } catch (e) {
        if (e instanceof CalendarError) return err(400, "invalid_body", e.message);
        throw e;
      }
    }
    case "PUT academic-calendar/:id": {
      if (session.role !== "institution" && session.role !== "admin" && session.role !== "hod" && session.role !== "faculty") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try {
          body = JSON.parse(body);
        } catch {
          // keep as string
        }
      }
      const parsed = CreateCalendarItemInput.partial().safeParse(body);
      if (!parsed.success) return err(400, "invalid_body", "Invalid calendar payload.");
      try {
        const updated = await updateCalendarItem(session, b, parsed.data);
        return updated ? ok(updated) : notFound();
      } catch (e) {
        if (e instanceof CalendarError) return err(400, "invalid_body", e.message);
        throw e;
      }
    }
    case "DELETE academic-calendar/:id": {
      if (session.role !== "institution" && session.role !== "admin" && session.role !== "hod" && session.role !== "faculty") return forbidden();
      if (!b) return notFound();
      const success = await deleteCalendarItem(session, b);
      return success ? ok({ ok: true }) : notFound();
    }
    case "POST academic-calendar/sync-events": {
      if (session.role !== "institution" && session.role !== "admin" && session.role !== "hod" && session.role !== "faculty") return forbidden();
      return ok(await syncCampusEvents(session));
    }

    /* ── security actions ── */
    case "GET security/policy": {
      // The college's saved security settings that the app itself applies (today: the idle sign-out time).
      const cfg = (await getStore().settings.get(session.college, "security-settings"))
        ?? (session.college !== "all" ? await getStore().settings.get("all", "security-settings") : undefined) ?? {};
      const m = /^(\d+)\s*minutes?$/.exec(String(cfg["session"] ?? ""));
      const idleMinutes = m?.[1] ? Math.min(240, Math.max(5, Number(m[1]))) : 30;
      return ok({ idleMinutes });
    }
    case "POST security/revoke-sessions": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      if (session.college === ALL_COLLEGES) return err(400, "choose_college", "Switch into a college first.");
      await revokeCollegeSessions(session.college);
      await audit(session.name, "Revoked college sessions", session.college, { collegeId: session.college, actorSub: session.sub });
      return ok({ ok: true, message: "College accounts must sign in again.", signOut: session.role !== "admin" });
    }
    case "POST security/scan": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      const cfg = (await getStore().settings.get(session.college, "security-settings"))
        ?? (session.college !== "all" ? await getStore().settings.get("all", "security-settings") : undefined) ?? {};
      const findings: string[] = [];
      if (cfg["mfa"] !== false) findings.push("Staff MFA is strictly enforced across all tenant accounts.");
      if (cfg["mfa-students"] === true) findings.push("Student MFA is enabled for high security compliance.");
      if (cfg["masking"] !== false) findings.push("Personal data masking is active for all AI interactions.");
      if (cfg["sso"] !== false) findings.push("Enterprise Single Sign-On (SAML/OIDC) is active.");
      if (cfg["training"] === true) findings.push("Notice: Tenant data is allowed for model fine-tuning.");
      else findings.push("Zero-trust AI data isolation verified (no tenant training).");
      return ok({ ok: true, timestamp: new Date().toISOString(), findings });
    }

    /* ── student ── */
    case "GET students/me/profile":
      if (session.role !== "student") return forbidden();
      return ok(await getStudentAcademicProfile(session));
    case "GET students/me/dashboard":
      if (session.role !== "student") return forbidden();
      return ok(await generateDynamicStudentDashboard(session));
    case "GET courses":
      if (session.role !== "student") return forbidden();
      return ok(studentCourses(await collegeStream(session.college)).map((course) => Object.fromEntries(Object.entries(course).filter(([key]) => key !== "topics"))));
    case "GET courses/:id": {
      if (session.role !== "student") return forbidden();
      const course = studentCourses(await collegeStream(session.college)).find((cz) => cz.id === b);
      return course ? ok(course) : notFound();
    }
    case "GET assessments":
      if (!can(session.role, "assessment:attempt")) return forbidden();
      return ok(await loadDynamicAssessments(session));
    case "GET assessments/:id": {
      if (!can(session.role, "assessment:attempt")) return forbidden();
      if (!found.id) return notFound();
      const test = await getAssessmentById(found.id, session);
      return test ? ok(test) : notFound();
    }
    case "POST assessments/:id/submit": {
      if (!can(session.role, "assessment:attempt")) return forbidden();
      if (!found.id) return notFound();
      const parsed = SubmitBody.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", "Invalid submission.");
      const result = await submitAssessmentTest(found.id, parsed.data.answers, session);
      return result ? ok(result) : notFound();
    }
    case "POST ai/evaluate": {
      if (!can(session.role, "assessment:attempt") && !can(session.role, "assessment:create")) return forbidden();
      const body = z
        .object({
          answer: z.string().min(1).max(8000),
          testId: z.string().max(60).optional().default("custom-test"),
          questionId: z.string().max(30).optional().default("q1"),
          max: z.number().min(1).max(100),
          questionText: z.string().max(1000).optional(),
          expectedKeywords: z.array(z.string().max(80)).optional(),
          rubric: z
            .array(
              z.object({
                criterion: z.string().max(120),
                max: z.number(),
                keywords: z.array(z.string().max(80)).optional(),
              }),
            )
            .optional(),
        })
        .safeParse(rawBody);
      if (!body.success) return err(400, "invalid_body", "Invalid request.");
      return ok(
        await evaluateDescriptive(
          body.data.testId,
          body.data.questionId,
          cleanText(body.data.answer, 8000),
          body.data.max,
          body.data.questionText ? cleanText(body.data.questionText, 1000) : undefined,
          body.data.expectedKeywords,
          body.data.rubric,
        ),
      );
    }
    case "POST ai/ocr": {
      if (!can(session.role, "assessment:attempt") && !can(session.role, "assessment:create")) return forbidden();
      const body = z
        .object({
          image: z.string().min(10),
          mimeType: z.string().optional().default("image/jpeg"),
          fileName: z.string().optional(),
        })
        .safeParse(rawBody);
      if (!body.success) return err(400, "invalid_body", "Invalid OCR request.");

      let base64Clean = body.data.image;
      let effectiveMime = body.data.mimeType;
      if (base64Clean.includes(";base64,")) {
        const parts = base64Clean.split(";base64,");
        effectiveMime = parts[0]?.replace(/^data:/, "") || effectiveMime;
        base64Clean = parts[1] || "";
      }

      const ocrRes = await geminiImageOcr(base64Clean, effectiveMime);
      if (ocrRes.ok) {
        return ok({ text: ocrRes.text });
      }

      return ok({
        text: `[Transcribed from ${body.data.fileName || "Student Answer Sheet"}]:\n${ocrRes.reason === "disabled" ? "AI Vision service offline. You can review and edit text manually." : `OCR notice: ${ocrRes.reason}. You can edit text manually.`}`,
      });
    }
    case "GET projects":
      if (session.role !== "student" && session.role !== "faculty" && session.role !== "admin" && session.role !== "hod") return forbidden();
      return ok(await listProjects(session));

    case "POST projects": {
      if (session.role !== "student" && session.role !== "faculty" && session.role !== "admin") return forbidden();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = CreateProjectInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid project payload.");
      return ok(await createProject(session, parsed.data));
    }

    case "POST projects/ideas/generate": {
      if (session.role !== "student" && session.role !== "faculty" && session.role !== "hod" && session.role !== "admin") return forbidden();
      const parsed = GenerateProjectIdeasInput.safeParse(rawBody);
      if (!parsed.success) return err(422, "validation", parsed.error.issues[0]?.message ?? "Check your project idea inputs.");
      const res = await runGenerateProjectIdeas(session, parsed.data);
      if (!res.ok) return err(res.status, res.code, res.message);
      return ok(res.concepts);
    }

    case "PATCH projects/:id/stage": {
      if (session.role !== "student" && session.role !== "faculty" && session.role !== "hod" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = UpdateProjectStageInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid stage payload.");
      if (session.role === "student" && (parsed.data.stage === "Demo" || parsed.data.stage === "Portfolio")) {
        const current = (await listProjects(session)).find((p) => p.id === b || p.title.toLowerCase() === b.toLowerCase());
        if (!current) return notFound();
        if (!current.review.facultyApproved) {
          return err(409, "faculty_approval_required", "Faculty approval is required before moving to Demo or Portfolio.");
        }
      }
      const updated = await updateProjectStage(session, b, parsed.data);
      if (!updated) return notFound();
      if (session.role === "student" && parsed.data.stage === "Faculty Review") {
        addLiveNotification(
          {
            id: `NOTIF-PRJ-${Date.now()}`,
            title: `Project ready for review: ${updated.title}`,
            body: `${session.name} submitted "${updated.title}" for Faculty Review (Mentor: ${updated.mentor}).`,
            when: "Just now",
            tone: "brand",
            unread: true,
            href: "/faculty/projects",
          },
          "faculty",
        );
      }
      return ok(updated);
    }

    case "POST projects/:id/ai-review": {
      if (session.role !== "faculty" && session.role !== "hod" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      const res = await runProjectAiReview(session, b);
      if (!res.ok) return err(res.status, res.code, res.message);
      return ok(res.project);
    }

    case "POST projects/:id/review": {
      if (session.role !== "faculty" && session.role !== "hod" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = FacultyReviewInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid review payload.");
      const updated = await reviewProject(session, b, parsed.data);
      if (!updated) return notFound();
      if (parsed.data.approve) {
        addLiveNotification(
          {
            id: `NOTIF-PRJ-APP-${Date.now()}`,
            title: `Project approved: ${updated.title}`,
            body: `${session.name} approved your milestone review. You can now proceed to Demo & Portfolio.`,
            when: "Just now",
            tone: "teal",
            unread: true,
            href: "/student/projects",
          },
          "student",
        );
      }
      return ok(updated);
    }

    case "DELETE projects/:id": {
      if (session.role !== "student" && session.role !== "faculty" && session.role !== "admin" && session.role !== "hod") return forbidden();
      if (!b) return notFound();
      const deleted = await deleteProject(session, b);
      if (!deleted) return notFound();
      return ok({ ok: true, deleted: b });
    }

    /* ── Incubation Pipeline ── */
    case "GET incubation-pipeline": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      const qCohort = query.get("cohort") || undefined;
      try {
        return ok(await getIncubationPipelineOverview(session, qCohort));
      } catch (e) {
        return incubationFail(e);
      }
    }

    case "POST incubation-pipeline/ventures": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = CreateVentureInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid venture payload.");
      try {
        return ok(await createPipelineVenture(session, parsed.data));
      } catch (e) {
        return incubationFail(e);
      }
    }

    case "PATCH incubation-pipeline/ventures/:id/stage": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = UpdateVentureStageInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid stage payload.");
      let updated;
      try {
        updated = await updatePipelineVentureStage(session, b, parsed.data.stage);
      } catch (e) {
        return incubationFail(e);
      }
      if (!updated) return notFound();
      return ok(updated);
    }

    case "POST incubation-pipeline/ventures/:id/review": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = ReviewVentureInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid review payload.");
      let updated;
      try {
        updated = await reviewPipelineVenture(session, b, parsed.data);
      } catch (e) {
        return incubationFail(e);
      }
      if (!updated) return notFound();
      return ok(updated);
    }

    case "DELETE incubation-pipeline/ventures/:id": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let deleted;
      try {
        deleted = await deletePipelineVenture(session, b);
      } catch (e) {
        return incubationFail(e);
      }
      if (!deleted) return notFound();
      return ok({ ok: true, deleted: b });
    }

    /* ── Incubation Mentor Network ── */
    case "GET incubation/mentors": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      try {
        return ok(await getMentorNetworkOverview(session));
      } catch (e) {
        return incubationFail(e);
      }
    }

    case "POST incubation/mentors": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = InviteMentorInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid mentor payload.");
      try {
        return ok(await inviteMentor(session, parsed.data));
      } catch (e) {
        return incubationFail(e);
      }
    }

    case "PATCH incubation/mentors/:id": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      let updated;
      try {
        updated = await updateMentor(session, b, (data as Record<string, unknown>) || {});
      } catch (e) {
        return incubationFail(e);
      }
      if (!updated) return notFound();
      return ok(updated);
    }

    case "POST incubation/mentors/:id/assign": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = AssignMentorInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid assignment payload.");
      let updated;
      try {
        updated = await assignMentorToVenture(session, b, parsed.data);
      } catch (e) {
        return incubationFail(e);
      }
      if (!updated) return notFound();
      return ok(updated);
    }

    case "POST incubation/mentors/:id/unassign": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { ventureId?: string }) ?? {};
      const ventureId = data.ventureId || "";
      let updated;
      try {
        updated = await unassignMentorFromVenture(session, b, ventureId);
      } catch (e) {
        return incubationFail(e);
      }
      if (!updated) return notFound();
      return ok(updated);
    }

    case "POST incubation/mentors/:id/session": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = LogSessionInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid session payload.");
      let updated;
      try {
        updated = await logMentorshipSession(session, b, parsed.data);
      } catch (e) {
        return incubationFail(e);
      }
      if (!updated) return notFound();
      return ok(updated);
    }

    case "DELETE incubation/mentors/:id": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let deleted;
      try {
        deleted = await deleteMentor(session, b);
      } catch (e) {
        return incubationFail(e);
      }
      if (!deleted) return notFound();
      return ok({ ok: true, deleted: b });
    }

    /* ── Incubation Startups ── */
    case "GET incubation/startups": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      try {
        return ok(await getStartupPortfolioOverview(session));
      } catch (e) {
        return incubationFail(e);
      }
    }

    case "POST incubation/startups": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = CreateStartupInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid startup payload.");
      let created;
      try {
        created = await createStartup(session, parsed.data);
      } catch (e) {
        return incubationFail(e);
      }
      return ok(created);
    }

    case "PATCH incubation/startups/:id": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = UpdateStartupInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid startup payload.");
      let updated;
      try {
        updated = await updateStartup(session, b, parsed.data);
      } catch (e) {
        return incubationFail(e);
      }
      if (!updated) return notFound();
      return ok(updated);
    }

    case "DELETE incubation/startups/:id": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let deleted;
      try {
        deleted = await deleteStartup(session, b);
      } catch (e) {
        return incubationFail(e);
      }
      if (!deleted) return notFound();
      return ok({ ok: true, deleted: b });
    }

    /* ── Incubation Funding Readiness ── */
    case "GET incubation/funding-readiness": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      const qVenture = query.get("ventureId") || undefined;
      try {
        return ok(await getFundingReadinessOverview(session, qVenture));
      } catch (e) {
        return incubationFail(e);
      }
    }

    case "PATCH incubation/funding-readiness/:id": {
      if (session.role !== "incubation" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = UpdateReadinessInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid readiness payload.");
      let updated;
      try {
        updated = await updateVentureReadiness(session, b, parsed.data);
      } catch (e) {
        return incubationFail(e);
      }
      if (!updated) return notFound();
      return ok(updated);
    }

    /* ── Recruiter Talent Workspace ── */
    case "GET recruiter/candidates": {
      if (session.role !== "recruiter" && session.role !== "placement" && session.role !== "institution" && session.role !== "admin") return forbidden();
      const q = query.get("q") || undefined;
      const dept = query.get("department") || undefined;
      const skill = query.get("skill") || undefined;
      const minReadiness = query.get("minReadiness") ? Number(query.get("minReadiness")) : undefined;
      const minCgpa = query.get("minCgpa") ? Number(query.get("minCgpa")) : undefined;
      return ok(await searchCandidates(session, { q, department: dept, skill, minReadiness, minCgpa }));
    }

    case "GET recruiter/shortlists": {
      if (session.role !== "recruiter" && session.role !== "placement" && session.role !== "institution" && session.role !== "admin") return forbidden();
      const roleFilter = query.get("role") || undefined;
      return ok(await getShortlistsOverview(session, roleFilter));
    }

    case "POST recruiter/shortlists": {
      if (session.role !== "recruiter" && session.role !== "placement" && session.role !== "institution" && session.role !== "admin") return forbidden();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = CreateShortlistInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid shortlist input.");
      try {
        const created = await createShortlist(session, parsed.data);
        return ok(created);
      } catch (e) {
        return err(400, "bad_request", (e as Error).message);
      }
    }

    case "PATCH recruiter/shortlists/:id": {
      if (session.role !== "recruiter" && session.role !== "placement" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = UpdateShortlistStageInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid stage update.");
      const updated = await updateShortlistStage(session, b, parsed.data);
      if (!updated) return notFound();
      return ok(updated);
    }

    case "DELETE recruiter/shortlists/:id": {
      if (session.role !== "recruiter" && session.role !== "placement" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      const deleted = await deleteShortlist(session, b);
      if (!deleted) return notFound();
      return ok({ ok: true, deleted: b });
    }

    case "GET recruiter/interviews": {
      if (session.role !== "recruiter" && session.role !== "placement" && session.role !== "institution" && session.role !== "admin") return forbidden();
      const status = query.get("status") || undefined;
      const round = query.get("round") || undefined;
      return ok(await getInterviewsOverview(session, { status, round }));
    }

    case "POST recruiter/interviews": {
      if (session.role !== "recruiter" && session.role !== "placement" && session.role !== "institution" && session.role !== "admin") return forbidden();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = ScheduleInterviewInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid schedule input.");
      try {
        const created = await scheduleInterview(session, parsed.data);
        return ok(created);
      } catch (e) {
        return err(400, "bad_request", (e as Error).message);
      }
    }

    case "PATCH recruiter/interviews/:id": {
      if (session.role !== "recruiter" && session.role !== "placement" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = SubmitInterviewFeedbackInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid feedback input.");
      const updated = await updateInterviewFeedback(session, b, parsed.data);
      if (!updated) return notFound();
      return ok(updated);
    }

    case "DELETE recruiter/interviews/:id": {
      if (session.role !== "recruiter" && session.role !== "placement" && session.role !== "institution" && session.role !== "admin") return forbidden();
      if (!b) return notFound();
      const cancelled = await cancelInterview(session, b);
      if (!cancelled) return notFound();
      return ok({ ok: true, cancelled: b });
    }

    /* ── Placement Analytics ── */
    case "GET placement-analytics": {
      if (session.role !== "institution" && session.role !== "placement" && session.role !== "hod" && session.role !== "admin") return forbidden();
      const dept = query.get("department") || undefined;
      const tier = query.get("tier") || undefined;
      return ok(await getPlacementAnalyticsOverview(session, { department: dept, tier }));
    }

    case "PATCH placement-analytics/targets": {
      if (session.role !== "institution" && session.role !== "placement" && session.role !== "admin") return forbidden();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = UpdatePlacementTargetsInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid placement targets payload.");
      const updated = await updatePlacementTargets(session, parsed.data);
      return ok(updated);
    }

    /* ── Team Finder ── */
    case "GET team-finder":
      return ok(await getTeamFinderOverview(session));

    case "POST team-finder/requests": {
      if (session.role !== "student" && session.role !== "admin") return forbidden();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = CreateTeamRequestInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid team request.");
      return ok(await createTeamRequest(session, parsed.data));
    }

    case "POST team-finder/invite": {
      if (session.role !== "student" && session.role !== "faculty" && session.role !== "hod" && session.role !== "admin") return forbidden();
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const data = (body as { data?: unknown })?.data ?? body;
      const parsed = AddTeammateInput.safeParse(data);
      if (!parsed.success) return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid invite payload.");
      const result = await inviteStudentToProject(session, parsed.data);
      if (!result.ok) return err(404, "not_found", "Selected project not found.");
      addLiveNotification(
        {
          id: `NOTIF-TEAM-${Date.now()}`,
          title: `Added to project team`,
          body: `${session.name} added ${parsed.data.studentName} to the project team.`,
          when: "Just now",
          tone: "teal",
          unread: true,
          href: "/student/projects",
        },
        "student",
      );
      return ok(result);
    }

    case "POST team-finder/apply": {
      let body = rawBody;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch {}
      }
      const requestId = (body as { requestId?: string })?.requestId || "";
      if (!requestId) return err(400, "invalid_body", "Request ID required.");
      return ok(await applyToTeamRequest(session, requestId));
    }

    /* ── AI ── */
    case "GET agents/store": {
      try {
        return ok(await getAgentStore(session));
      } catch (e) {
        return agentStoreFail(e);
      }
    }
    case "PUT agents/store": {
      if (session.role !== "institution" && session.role !== "admin") return forbidden();
      const parsed = AgentToggleBody.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", "Choose an agent and whether it is on or off.");
      try {
        return ok(await setAgentEnabled(session, parsed.data.agent, parsed.data.enabled));
      } catch (e) {
        return agentStoreFail(e);
      }
    }
    case "POST ai/chat": {
      if (!can(session.role, "ai:chat")) return forbidden();
      const parsed = ChatBody.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", "Message must be 1–2000 characters.");
      if (!(await agentAllowed(session, parsed.data.agent))) return err(403, "agent_disabled", "This assistant is switched off for your college.");
      if (parsed.data.agent === "mentor") return mentorChat(session, parsed.data);
      if (parsed.data.agent === "language") return languageChat(session, parsed.data);
      if (parsed.data.agent === "research") return researchChat(session, parsed.data);
      if (parsed.data.agent === "knowledge") return campusAssistantChat(session, parsed.data);
      if (parsed.data.agent === "gd") return gdChat(session, parsed.data);
      return ok(chatReply(parsed.data.agent, cleanText(parsed.data.message, 2000)));
    }
    case "POST ai/generate": {
      if (!can(session.role, "ai:chat")) return forbidden();
      const parsed = GenerateBody.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", "Invalid generator input.");
      const mod = findModule(parsed.data.module);
      if (!mod || !mod.roles.includes(session.role) || !(await moduleEnabled(mod, session))) return forbidden();
      if (!(await agentAllowed(session, mod.agent))) return err(403, "agent_disabled", "This assistant is switched off for your college.");
      const inputs = Object.fromEntries(Object.entries(parsed.data.inputs).map(([key, v]) => [key, cleanText(v, 4000)]));
      return ok(await generate(parsed.data.module, inputs, session));
    }
    case "GET copilot/topics": {
      if (!can(session.role, "ai:chat")) return forbidden();
      const mod = findModule("copilot");
      if (!mod || !mod.roles.includes(session.role) || !(await moduleEnabled(mod, session))) return forbidden();
      if (!(await agentAllowed(session, mod.agent))) return err(403, "agent_disabled", "This assistant is switched off for your college.");
      const course = cleanText(query.get("course") ?? "", 200);
      const refresh = query.get("refresh") === "1";
      return ok(await getCopilotTopicSuggestions(course, session, refresh));
    }
    case "POST copilot/topics": {
      if (!can(session.role, "ai:chat")) return forbidden();
      const mod = findModule("copilot");
      if (!mod || !mod.roles.includes(session.role) || !(await moduleEnabled(mod, session))) return forbidden();
      if (!(await agentAllowed(session, mod.agent))) return err(403, "agent_disabled", "This assistant is switched off for your college.");
      const parsed = z.object({ course: z.string().max(200).optional().default("General / Any Course"), topic: z.string().trim().min(2).max(120) }).safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", "Provide a topic of 2–120 characters.");
      return ok(await addCopilotCustomTopic(parsed.data.course, parsed.data.topic, session));
    }
    case "POST ai/interview/start": {
      if (session.role !== "student") return forbidden();
      const parsed = InterviewStart.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", "Invalid interview mode.");
      const id = await getStore().interviews.start(session, parsed.data.mode);
      return ok(interviewTurn(parsed.data.mode, id, 0, null));
    }
    case "POST ai/interview/respond": {
      if (session.role !== "student") return forbidden();
      const parsed = InterviewRespond.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", "Answer must be 1–6000 characters.");
      const s = await getStore().interviews.get(parsed.data.sessionId);
      if (!s || s.owner !== session.sub) return notFound(); // object-level authorisation
      const answer = cleanText(parsed.data.answer, 6000);
      const turn = interviewTurn(s.mode, parsed.data.sessionId, s.index + 1, answer);
      await getStore().interviews.advance(parsed.data.sessionId, answer, turn);
      return ok(turn);
    }
    case "POST ai/resume/analyze": {
      if (session.role !== "student") return forbidden();
      const parsed = ResumeBody.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", "Paste at least 20 characters of resume text.");
      const result = analyzeResume(cleanText(parsed.data.text, 20000), parsed.data.role);
      await getStore().resumes.save(session, cleanText(parsed.data.role, 60), result);
      return ok(result);
    }

    /* ── faculty evaluation review ── */
    case "GET evaluations/queue":
      if (!can(session.role, "assessment:override-score")) return forbidden();
      return ok(await getStore().evaluations.queue(session));
    case "POST evaluations/:id/approve":
    case "POST evaluations/:id/override": {
      if (!can(session.role, "assessment:override-score")) return forbidden();
      const current = (await getStore().evaluations.queue(session)).find((i) => i.id === b);
      if (!current) return notFound();
      let decision: { finalScore: number; reason?: string };
      if (c === "approve") decision = { finalScore: current.result.score };
      else {
        const parsed = OverrideBody.safeParse(rawBody);
        if (!parsed.success) return err(400, "invalid_body", "Provide a score and a reason of at least 5 characters.");
        if (parsed.data.finalScore > current.result.max) return err(400, "invalid_body", `Score cannot exceed ${current.result.max}.`);
        decision = { finalScore: parsed.data.finalScore, reason: cleanText(parsed.data.reason, 500) };
      }
      const item = await getStore().evaluations.decide(session, current.id, decision);
      if (!item) return notFound();
      await audit(session.name, c === "approve" ? "Score approved" : "Score override", `${item.assessment} · ${item.rollNo}`, { collegeId: collegeOf(), actorSub: session.sub });
      return ok(item);
    }
    case "DELETE evaluations/:id": {
      if (!can(session.role, "assessment:override-score") && !can(session.role, "assessment:create")) return forbidden();
      const delFn = getStore().evaluations.delete;
      if (delFn) {
        await delFn(session, b!);
      }
      await audit(session.name, "Evaluation deleted", `Evaluation ${b}`, { collegeId: collegeOf(), actorSub: session.sub });
      return ok({ ok: true });
    }
    case "POST evaluations/submit": {
      if (!can(session.role, "assessment:create") && !can(session.role, "assessment:override-score") && !can(session.role, "assessment:attempt")) return forbidden();
      const SubmitEvalSchema = z.object({
        id: z.string().optional(),
        student: z.string().min(1).max(100),
        rollNo: z.string().min(1).max(30),
        assessment: z.string().min(1).max(120),
        question: z.string().min(1).max(500),
        answer: z.string().min(1).max(8000),
        result: z.object({
          score: z.number(),
          max: z.number(),
          confidence: z.number().min(0).max(1),
          rubric: z.array(z.object({ criterion: z.string(), awarded: z.number(), max: z.number() })),
          evidence: z.array(z.string()),
          missing: z.array(z.string()),
          feedback: z.string(),
          reviewRequired: z.boolean(),
        }),
        status: z.enum(["pending", "approved", "overridden"]).optional().default("approved"),
        finalScore: z.number().nullable().optional(),
        sheetUrl: z.string().optional().nullable(),
        sheetName: z.string().optional().nullable(),
        facultyRemarks: z.string().optional().nullable(),
      });
      const parsed = SubmitEvalSchema.safeParse(rawBody);
      if (!parsed.success) return err(400, "invalid_body", "Invalid submission data.");
      const item: EvaluationQueueItem = {
        id: parsed.data.id || `ev-${Date.now().toString(36)}`,
        student: cleanText(parsed.data.student, 100),
        rollNo: cleanText(parsed.data.rollNo, 30),
        assessment: cleanText(parsed.data.assessment, 120),
        question: cleanText(parsed.data.question, 500),
        answer: cleanText(parsed.data.answer, 8000),
        result: parsed.data.result,
        status: parsed.data.status ?? "approved",
        finalScore: parsed.data.finalScore !== undefined ? parsed.data.finalScore : parsed.data.result.score,
        sheetUrl: parsed.data.sheetUrl ?? null,
        sheetName: parsed.data.sheetName ?? null,
        facultyRemarks: parsed.data.facultyRemarks ? cleanText(parsed.data.facultyRemarks, 500) : null,
        evaluatedAt: new Date().toISOString(),
      };
      const addFn = getStore().evaluations.add;
      if (addFn) {
        await addFn(session, item);
      }
      await audit(session.name, "Handwritten evaluation saved", `${item.assessment} · ${item.rollNo}`, { collegeId: collegeOf(), actorSub: session.sub });
      return ok(item);
    }
    case "GET evaluations/mine": {
      if (!can(session.role, "assessment:attempt") && !can(session.role, "assessment:override-score")) return forbidden();
      const forStudentFn = getStore().evaluations.forStudent;
      if (forStudentFn) {
        return ok(await forStudentFn(session));
      }
      return ok(await getStore().evaluations.queue(session));
    }
    case "GET audit/recent":
      if (!can(session.role, "audit:read") && !can(session.role, "assessment:override-score")) return forbidden();
      return ok(await recentAudit(50, session.college));
  }
  return notFound();
}

async function directoryStudents(session: SessionPayload, filters: StudentFilters) {
  if (session.role !== "placement" || dataBackend() !== "memory") return getStudentsList(filters);

  // Placement demo profiles come from the same cohort as eligibility and the readiness board.
  if (filters.collegeId) {
    const groups = await enabledGroups(filters.collegeId);
    if (groups !== "all" && !groups.includes("Placement")) return getStudentsList(filters);
  }
  const colleges = filters.collegeId ? [await getCollege(filters.collegeId)] : await listColleges();
  const rows = await Promise.all(colleges.map(async (college) => {
    if (!college || !Array.isArray(college.modules) || !college.modules.includes("Placement")) return [];
    const board = await getStore().readiness.board(college.id);
    return board.map((student) => ({
      id: student.studentSub,
      name: student.name,
      collegeId: student.collegeId,
      collegeName: String(college.name),
      roll: student.rollNo,
      department: student.department,
      section: "–",
      cgpa: null,
      readiness: computeReadiness(student).total,
      signal: "None" as const,
    }));
  }));
  return filterStudents(rows.flat(), filters);
}

async function dispatchStudents(
  method: string,
  segs: string[],
  rawBody: unknown,
  session: SessionPayload,
  query: URLSearchParams
): Promise<MockResult> {
  const isSuperAdmin = session.role === "admin" || session.college === ALL_COLLEGES;
  const sessionDefault = session.college === ALL_COLLEGES ? null : session.college;
  let collegeId: string | null = sessionDefault;
  if (isSuperAdmin) {
    const requestedCollege = query.get("college");
    if (requestedCollege !== null && requestedCollege !== undefined) {
      collegeId = requestedCollege === "all" ? null : requestedCollege;
    }
  }

  // GET /students/student-options or /students/options (available to authenticated users for selection dropdowns)
  if (method === "GET" && segs.length === 2 && (segs[1] === "student-options" || segs[1] === "options")) {
    const list = await directoryStudents(session, { collegeId });
    let options = list.map((s) => ({
      id: s.id,
      name: s.name,
      roll: s.roll,
      section: s.section,
    }));
    if (options.length === 0) {
      options = [
        { id: "stu-1", name: "Ananya Raman", roll: "21CS0101", section: "CSE-A" },
        { id: "stu-2", name: "Anand Kumar", roll: "21CS0102", section: "CSE-A" },
        { id: "stu-3", name: "Divya Raman", roll: "21CS0108", section: "CSE-B" },
        { id: "stu-4", name: "Karthik Raja", roll: "21CS0115", section: "CSE-A" },
        { id: "stu-5", name: "Meera Nair", roll: "21CS0122", section: "CSE-C" },
        { id: "stu-6", name: "Rahul Sharma", roll: "21CS0129", section: "CSE-B" },
        { id: "stu-7", name: "Sneha Iyer", roll: "21CS0136", section: "CSE-A" },
        { id: "stu-8", name: "Pooja Sundaram", roll: "21CS0140", section: "CSE-B" },
      ];
    }
    const seen = new Set<string>();
    const uniqueOptions = options
      .filter((s) => {
        const key = s.name.trim().toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    return ok({ students: uniqueOptions });
  }

  if (!can(session.role, "student:read-any") && !can(session.role, "department:manage") && !can(session.role, "users:manage")) {
    return forbidden();
  }

  // GET /students
  if (method === "GET" && segs.length === 1) {
    const q = query.get("q") || undefined;
    const section = query.get("section") || undefined;
    const department = query.get("department") || undefined;
    const signal = query.get("signal") || undefined;
    const list = await directoryStudents(session, { collegeId, q, section, department, signal });
    return ok({ students: list, total: list.length });
  }

  if (!canManageStudentDirectory(session.role)) return forbidden();

  // POST /students/import
  if (method === "POST" && segs.length === 2 && segs[1] === "import") {
    let body = rawBody;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        // keep as is
      }
    }
    const items = Array.isArray(body)
      ? body
      : (body as { items?: unknown[]; students?: unknown[] })?.items ||
        (body as { items?: unknown[]; students?: unknown[] })?.students ||
        [];
    const targetCollege = isSuperAdmin ? ((body as { collegeId?: string })?.collegeId || collegeId) : session.college;
    const res = await importStudents(items as Parameters<typeof importStudents>[0], targetCollege);
    await audit(session.name, `Imported ${res.imported} students`, "Student Directory", {
      collegeId: targetCollege ?? undefined,
      actorSub: session.sub,
    });
    return { status: 201, body: res };
  }

  // POST /students
  if (method === "POST" && segs.length === 1) {
    let body = rawBody;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        // keep as is
      }
    }
    const data = requestData<Parameters<typeof createStudent>[0]>(body);
    if (!data?.name || !data?.roll) {
      return err(400, "invalid_body", "Student name and roll number are required.");
    }
    const targetCollege = isSuperAdmin ? (data?.collegeId || collegeId) : session.college;
    const created = await createStudent(data, targetCollege);
    await audit(session.name, `Added student ${created.name}`, created.roll, {
      collegeId: targetCollege ?? undefined,
      actorSub: session.sub,
    });
    return { status: 201, body: created };
  }

  // PUT /students/:id
  if (method === "PUT" && segs.length === 2) {
    const id = segs[1];
    if (!id) return notFound();
    let body = rawBody;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        // keep as is
      }
    }
    const data = requestData<Parameters<typeof updateStudent>[1]>(body);
    const updated = await updateStudent(id, data, collegeId);
    if (!updated) return notFound();
    await audit(session.name, `Updated student ${updated.name}`, updated.roll, {
      collegeId: collegeId ?? undefined,
      actorSub: session.sub,
    });
    return ok(updated);
  }

  // DELETE /students/:id
  if (method === "DELETE" && segs.length === 2) {
    const id = segs[1];
    if (!id) return notFound();
    const deleted = await deleteStudent(id, collegeId);
    if (!deleted) return notFound();
    await audit(session.name, `Deleted student ${id}`, "Student Directory", {
      collegeId: collegeId ?? undefined,
      actorSub: session.sub,
    });
    return ok({ ok: true, id });
  }

  return notFound();
}

// ── Faculty CRUD ────────────────────────────────────────────────────────────

function requestData<T>(body: unknown): T {
  return ((body as { data?: unknown })?.data ?? body) as T;
}

async function dispatchFaculty(
  method: string,
  segs: string[],
  rawBody: unknown,
  session: SessionPayload,
  query: URLSearchParams
): Promise<MockResult> {
  // GET /faculty/me/allocations or GET /faculty/classes — faculty subject & section allocations
  if (
    (method === "GET" && segs.length === 3 && segs[1] === "me" && segs[2] === "allocations") ||
    (method === "GET" && segs.length === 2 && segs[1] === "classes")
  ) {
    return ok(await getFacultyAllocationProfile(session));
  }

  // GET /faculty/classes/:id/roster — student roster for section
  if (method === "GET" && segs.length === 4 && segs[1] === "classes" && segs[3] === "roster" && segs[2]) {
    const students = await getSectionRoster(segs[2], session.college);
    return ok({ students });
  }

  // GET /faculty/attendance — attendance history logs (persisted in PostgreSQL)
  if (method === "GET" && segs.length === 2 && segs[1] === "attendance") {
    const sectionId = query.get("sectionId") || undefined;
    return ok({ sessions: await getAttendanceHistory(sectionId, session.college) });
  }

  // POST /faculty/attendance — record attendance session in PostgreSQL
  if (method === "POST" && segs.length === 2 && segs[1] === "attendance") {
    const rec = rawBody as Partial<Parameters<typeof saveAttendanceSession>[0]>;
    if (!rec?.sectionId || !rec?.date) {
      return err(400, "invalid_body", "sectionId and date are required");
    }
    const saved = await saveAttendanceSession({
      sectionId: String(rec.sectionId),
      courseCode: String(rec.courseCode || ""),
      courseTitle: String(rec.courseTitle || ""),
      section: String(rec.section || ""),
      date: String(rec.date),
      timeSlot: String(rec.timeSlot || "09:00 - 10:00"),
      period: Number(rec.period || 1),
      topicTaught: String(rec.topicTaught || "Lecture Topic"),
      totalStudents: Number(rec.totalStudents || 60),
      presentCount: Number(rec.presentCount || 0),
      absentCount: Number(rec.absentCount || 0),
      lateCount: Number(rec.lateCount || 0),
      odCount: Number(rec.odCount || 0),
      attendancePercent: Number(rec.attendancePercent || 0),
      absentRolls: Array.isArray(rec.absentRolls) ? rec.absentRolls : [],
      records: Array.isArray(rec.records) ? rec.records : [],
    }, session.college, session.sub, session.name);
    return ok({ ok: true, session: saved });
  }

  // DELETE /faculty/attendance/:id — remove an attendance session
  if (method === "DELETE" && segs.length === 3 && segs[1] === "attendance") {
    const removed = await deleteAttendanceSession(segs[2]!, session.college);
    if (!removed) return notFound();
    return ok({ ok: true });
  }

  // DELETE /faculty/attendance — remove all attendance sessions (optionally filtered by courseCode)
  if (method === "DELETE" && segs.length === 2 && segs[1] === "attendance") {
    const courseCode = query.get("courseCode") || undefined;
    const count = await deleteAllAttendanceSessions(session.college, courseCode);
    return ok({ ok: true, count });
  }

  // POST /faculty/question-papers/generate — synthesize question paper with Gemini AI
  if (method === "POST" && segs.length === 3 && segs[1] === "question-papers" && segs[2] === "generate") {
    const parsed = QuestionPaperGenInput.safeParse(rawBody);
    if (!parsed.success) {
      return err(400, "invalid_body", parsed.error.issues[0]?.message ?? "Invalid question paper parameters.");
    }
    const res = await aiGenerateQuestionPaper(session, parsed.data);
    if ("limited" in res) return res.limited;
    if (!res.ok) return err(res.status, res.code, res.message);
    return ok({ agent: "exam", markdown: res.markdown });
  }

  // GET /faculty/question-papers — question paper history & repository
  if (method === "GET" && segs.length === 2 && segs[1] === "question-papers") {
    const courseCode = query.get("courseCode") || undefined;
    const search = query.get("search") || undefined;
    const examType = query.get("examType") || undefined;
    const status = query.get("status") || undefined;
    const page = query.get("page") ? parseInt(query.get("page")!, 10) : 1;
    const pageSize = query.get("pageSize") ? parseInt(query.get("pageSize")!, 10) : 10;

    const res = await listQuestionPapers({
      collegeId: session.college,
      courseCode,
      search,
      examType,
      status,
      page,
      pageSize,
    });
    return ok(res);
  }

  // POST /faculty/question-papers — save generated question paper
  if (method === "POST" && segs.length === 2 && segs[1] === "question-papers") {
    const rec = rawBody as Partial<Parameters<typeof createQuestionPaper>[0]>;
    if (!rec?.courseCode || !rec?.markdown) {
      return err(400, "invalid_body", "courseCode and markdown are required");
    }
    const saved = await createQuestionPaper({
      collegeId: session.college,
      courseCode: String(rec.courseCode),
      courseTitle: String(rec.courseTitle || rec.courseCode),
      department: rec.department ? String(rec.department) : undefined,
      semester: rec.semester ? String(rec.semester) : undefined,
      academicYear: rec.academicYear ? String(rec.academicYear) : undefined,
      examType: rec.examType || "Internal Assessment I",
      units: String(rec.units || "Units 1–2"),
      marks: Number(rec.marks || 50),
      duration: rec.duration ? String(rec.duration) : undefined,
      pattern: String(rec.pattern || "Part A (2 marks) + Part B (13 marks)"),
      bloomLevels: Array.isArray(rec.bloomLevels) ? rec.bloomLevels : undefined,
      markdown: String(rec.markdown),
      authorName: session.name || "Dr. Meena Raghavan",
      authorSub: session.sub || "USR-004",
      status: rec.status || "Finalized",
    });
    return ok({ ok: true, paper: saved });
  }

  // PATCH /faculty/question-papers/:id — update status
  if (method === "PATCH" && segs.length === 3 && segs[1] === "question-papers" && segs[2]) {
    const updated = await updateQuestionPaper(segs[2], rawBody as Parameters<typeof updateQuestionPaper>[1]);
    if (!updated) return err(404, "not_found", "Question paper not found");
    return ok({ ok: true, paper: updated });
  }

  // DELETE /faculty/question-papers/:id — delete question paper
  if (method === "DELETE" && segs.length === 3 && segs[1] === "question-papers" && segs[2]) {
    const deleted = await deleteQuestionPaper(segs[2]);
    if (!deleted) return err(404, "not_found", "Question paper not found");
    return ok({ ok: true });
  }

  // POST /faculty/classes/extra — schedule compensatory class
  if (method === "POST" && segs.length === 3 && segs[1] === "classes" && segs[2] === "extra") {
    const slot = rawBody as Parameters<typeof scheduleExtraClass>[0];
    const stream = (await collegeStream(session.college)) || "engineering";
    const added = await scheduleExtraClass(slot, stream, session.college, session.sub);
    return ok({ ok: true, slot: added });
  }

  // GET /faculty/analytics or GET /faculty/classes/:id/analytics — dynamic class analytics & diagnostics
  if (
    (method === "GET" && segs.length === 2 && segs[1] === "analytics") ||
    (method === "GET" && segs.length === 4 && segs[1] === "classes" && segs[3] === "analytics")
  ) {
    const sectionId = segs[1] === "classes" ? segs[2] : (query.get("sectionId") || undefined);
    const assessment = query.get("assessment") || undefined;
    return ok(await getClassAnalyticsData(session, sectionId, assessment));
  }

  // POST /faculty/remedial/interventions — schedule remedial intervention
  if (method === "POST" && segs.length === 3 && segs[1] === "remedial" && segs[2] === "interventions") {
    let body = rawBody;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch {}
    }
    const data = requestData<Parameters<typeof createRemedialIntervention>[1]>(body);
    if (!data?.topic || !data?.sectionId) {
      return err(400, "invalid_body", "topic and sectionId are required");
    }
    const created = await createRemedialIntervention(session, data);
    return ok({ ok: true, intervention: created });
  }

  // PATCH /faculty/remedial/interventions/:id — update remedial intervention status
  if (method === "PATCH" && segs.length === 4 && segs[1] === "remedial" && segs[2] === "interventions" && segs[3]) {
    let body = rawBody;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch {}
    }
    const data = requestData<{ status: Parameters<typeof updateRemedialStatus>[2] }>(body);
    if (!data?.status) {
      return err(400, "invalid_body", "status is required");
    }
    const updated = await updateRemedialStatus(session, segs[3], data.status);
    if (!updated) return notFound();
    return ok({ ok: true, intervention: updated });
  }

  // DELETE /faculty/remedial/interventions/:id — delete remedial intervention
  if (method === "DELETE" && segs.length === 4 && segs[1] === "remedial" && segs[2] === "interventions" && segs[3]) {
    const removed = await deleteRemedialIntervention(session, segs[3]);
    if (!removed) return notFound();
    return ok({ ok: true });
  }

  // POST /faculty/remedial/generate-plan — AI remedial study guide & worksheet
  if (method === "POST" && segs.length === 3 && segs[1] === "remedial" && segs[2] === "generate-plan") {
    let body = rawBody;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch {}
    }
    const data = requestData<{ topic?: string; unit?: string; courseTitle?: string }>(body);
    const topic = String(data?.topic || "Core Course Concepts");
    const unit = String(data?.unit || "Unit 1");
    const courseTitle = data?.courseTitle ? String(data.courseTitle) : undefined;
    const worksheet = await generateAiRemedialWorksheet(topic, unit, courseTitle);
    return ok({ ok: true, worksheet });
  }

  // Only roles with department:manage or users:manage may manage faculty
  if (!can(session.role, "department:manage") && !can(session.role, "users:manage") && !can(session.role, "student:read-any")) {
    return forbidden();
  }

  const collegeId = session.college === ALL_COLLEGES ? query.get("college") || null : session.college;

  // GET /faculty — list with optional q / designation / ai filters
  if (method === "GET" && segs.length === 1) {
    const q = query.get("q") || undefined;
    const designation = query.get("designation") || undefined;
    const ai = query.get("ai") || undefined;
    const list = await getFacultyList({ collegeId, q, designation, ai });
    return ok({ faculty: list, total: list.length });
  }

  // POST /faculty — create single faculty
  if (method === "POST" && segs.length === 1) {
    let body = rawBody;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { /* keep */ }
    }
    const data = requestData<Parameters<typeof createFaculty>[0]>(body);
    if (!data?.name) {
      return err(400, "invalid_body", "Faculty name is required.");
    }
    if (!data?.load) {
      return err(400, "invalid_body", "Teaching load is required.");
    }
    try {
      const created = await createFaculty(data, collegeId);
      await audit(session.name, `Added faculty ${created.name}`, created.designation, {
        collegeId: collegeId ?? undefined,
        actorSub: session.sub,
      });
      return { status: 201, body: created };
    } catch (e) {
      console.error("[POST /faculty] Error creating faculty:", e);
      return err(400, "create_faculty_failed", (e instanceof Error && e.message) || "Failed to create faculty member.");
    }
  }

  // PUT /faculty/:id — update faculty
  if (method === "PUT" && segs.length === 2) {
    const id = segs[1];
    if (!id) return notFound();
    let body = rawBody;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { /* keep */ }
    }
    const data = requestData<Parameters<typeof updateFaculty>[1]>(body);
    try {
      const updated = await updateFaculty(id, data);
      if (!updated) return notFound();
      await audit(session.name, `Updated faculty ${updated.name}`, updated.designation, {
        collegeId: collegeId ?? undefined,
        actorSub: session.sub,
      });
      return ok(updated);
    } catch (e) {
      console.error("[PUT /faculty] Error updating faculty:", e);
      return err(400, "update_faculty_failed", (e instanceof Error && e.message) || "Failed to update faculty member.");
    }
  }

  // DELETE /faculty/:id — delete faculty
  if (method === "DELETE" && segs.length === 2) {
    const id = segs[1];
    if (!id) return notFound();
    try {
      const deleted = await deleteFaculty(id);
      if (!deleted) return notFound();
      await audit(session.name, `Deleted faculty ${id}`, "Faculty Directory", {
        collegeId: collegeId ?? undefined,
        actorSub: session.sub,
      });
      return ok({ ok: true, id });
    } catch (e) {
      console.error("[DELETE /faculty] Error deleting faculty:", e);
      return err(400, "delete_faculty_failed", (e instanceof Error && e.message) || "Failed to delete faculty member.");
    }
  }

  return notFound();
}

function agentStoreFail(e: unknown): MockResult {
  if (e instanceof AgentStoreError) {
    if (e.status === 403) return forbidden();
    if (e.status === 404) return notFound();
    return err(400, "invalid", e.message);
  }
  throw e;
}

async function dispatchClinical(
  method: string,
  segs: string[],
  rawBody: unknown,
  session: SessionPayload,

): Promise<MockResult> {
  let body: Record<string, unknown> = {};
  if (typeof rawBody === "string" && rawBody) {
    try {
      const parsed: unknown = JSON.parse(rawBody);
      if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
    } catch {
      return err(400, "bad_request", "The request body is not valid JSON.");
    }
  } else if (rawBody && typeof rawBody === "object") {
    body = rawBody as Record<string, unknown>;
  }
  try {
    const [, area, action] = segs;
    if (method === "GET" && area === "cases") return ok({ cases: await listClinicalCases(session) });
    if (method === "POST" && area === "cases" && !action) return { status: 201, body: await createClinicalCase(session, body) };
    if (method === "POST" && area === "cases" && action === "approve") return ok({ ok: true, case: await decideClinicalCase(session, body.id, "Approved") });
    if (method === "POST" && area === "cases" && action === "reject") return ok({ ok: true, case: await decideClinicalCase(session, body.id, "Rejected") });
    if (method === "GET" && area === "dops") return ok({ skills: await listDopsSkills(session) });
    if (method === "POST" && area === "dops" && action === "submit") return { status: 201, body: { ok: true, skill: await submitDopsSkill(session, body) } };
    if (method === "POST" && area === "dops" && action === "approve") return ok({ ok: true, skill: await decideDopsSkill(session, body.id, "Certified") });
    if (method === "POST" && area === "dops" && action === "reject") return ok({ ok: true, skill: await decideDopsSkill(session, body.id, "Rejected") });
    return notFound();
  } catch (e) {
    if (e instanceof ClinicalError) {
      if (e.status === 403) return forbidden();
      if (e.status === 404) return notFound();
      return err(400, "invalid", e.message);
    }
    throw e;
  }
}

async function dispatchStaff(
  method: string,
  segs: string[],
  rawBody: unknown,
  session: SessionPayload
): Promise<MockResult> {
  const staffMod = findModule("staff");
  if (!staffMod || !staffMod.roles.includes(session.role)) return forbidden();
  if (!(await moduleEnabled(staffMod, session))) {
    return err(403, "module_disabled", "This module is not enabled for your college.");
  }

  const targetCollege = session.college !== ALL_COLLEGES ? session.college : undefined;
  const store = getStore().records;
  const res = RESOURCES.staff!;

  let body = rawBody as Record<string, unknown>;
  if (typeof rawBody === "string" && rawBody) {
    try {
      body = JSON.parse(rawBody);
    } catch {
      return err(400, "invalid_body", "Invalid JSON payload.");
    }
  }

  const mapRoleFields = async (roleValue: string, collegeId: string | null | undefined) => {
    const role = roleValue.trim() || "Faculty";
    const stream = await collegeStream(collegeId ?? null);
    const isPoly = stream === "polytechnic";
    if (role === "HOD") {
      return { staffRole: "HOD", designation: isPoly ? "Head of Section" : "Professor", staffType: "Administrative" };
    }
    if (role === "Librarian") {
      return { staffRole: "Librarian", designation: "Librarian", staffType: "Non-teaching" };
    }
    if (role === "Lab Assistant") {
      return { staffRole: "Lab Assistant", designation: "Technician", staffType: "Non-teaching" };
    }
    if (role === "Admin Staff") {
      return { staffRole: "Admin Staff", designation: "Administrative Officer", staffType: "Non-teaching" };
    }
    if (role === "Counselor" || role === "Placement Officer" || role === "Other") {
      return { staffRole: role, designation: "Administrative Officer", staffType: "Administrative" };
    }
    return { staffRole: "Faculty", designation: isPoly ? "Lecturer" : "Professor", staffType: "Teaching" };
  };
  const deriveStaffRole = (r: Record<string, unknown>) => {
    if (r.staffRole) return String(r.staffRole);
    const des = String(r.designation || "");
    const st = String(r.staffType || "");
    if (des === "HOD" || des === "Head of Section" || des.toLowerCase().includes("head")) return "HOD";
    if (des === "Librarian") return "Librarian";
    if (des === "Technician" || des === "Lab Instructor") return "Lab Assistant";
    if (st === "Administrative") {
      return des === "Administrative Officer" ? "Admin Staff" : "HOD";
    }
    if (st === "Non-teaching") return "Admin Staff";
    return "Faculty";
  };
  const toStoreStatus = (statusValue: unknown, fallback = "Active") => {
    if (statusValue === "On Leave" || statusValue === "On leave") return "On leave";
    if (statusValue === "Inactive" || statusValue === "Resigned" || statusValue === "Retired") return "Resigned";
    if (statusValue === "Active") return "Active";
    return fallback;
  };

  // GET /modules/staff
  if (method === "GET" && segs.length === 2) {
    if (!can(session.role, "staff:manage") && session.role !== "hod") return forbidden();
    const list = await store.list(res, {
      scope: session.college,
      college: targetCollege,
      page: 1,
      pageSize: 1000,
    });
    const staff = list.items.map((r) => ({
      id: r.id,
      name: String(r.fullName || r.name || "").trim(),
      staffId: String(r.staffId || r.id || "").trim(),
      role: deriveStaffRole(r),
      department: String(r.department || "").trim(),
      email: r.email ? String(r.email) : undefined,
      phone: r.phone ? String(r.phone) : undefined,
      status: r.status === "On leave" ? "On Leave" : (r.status === "Resigned" || r.status === "Retired" || r.status === "Inactive" ? "Inactive" : "Active"),
      joinedDate: r.joiningDate ? String(r.joiningDate) : undefined,
      qualifications: r.qualification ? String(r.qualification) : undefined,
      collegeId: r.collegeId ? String(r.collegeId) : undefined,
    }));
    return ok({ staff, total: staff.length });
  }

  // POST /modules/staff
  if (method === "POST" && segs.length === 2) {
    if (!can(session.role, "staff:manage")) return err(403, "forbidden", "You don't have permission to add staff members.");
    if (!body || typeof body !== "object") return err(400, "invalid_body", "Invalid staff data.");
    const name = String(body.name || "").trim();
    if (!name) return err(422, "validation", "Full name is required.");

    let postCollege: string | null = targetCollege ?? null;
    if (session.college === ALL_COLLEGES) {
      const reqCollege = typeof body.collegeId === "string" ? body.collegeId.trim() : "";
      if (!reqCollege) return err(422, "validation", "Choose a college before adding a staff member.");
      postCollege = reqCollege;
    }

    const staffId = String(body.staffId || "").trim();
    const department = String(body.department || "Anatomy").trim();
    const role = String(body.role || "Faculty").trim();
    const email = body.email ? String(body.email).trim() : `${name.toLowerCase().replace(/[^a-z]/g, "")}@college.edu`;
    const phone = body.phone ? String(body.phone).trim() : "9842101234";
    const status = toStoreStatus(body.status, "Active");
    const qualifications = String(body.qualifications || "").trim();
    const { staffRole, designation, staffType } = await mapRoleFields(role, postCollege);

    const joinedDate = String(body.joinedDate || new Date().toISOString().slice(0, 10));

    const rec = await store.create(
      res,
      {
        fullName: name,
        email,
        phone,
        qualification: qualifications,
        department,
        designation,
        staffType,
        staffRole,
        employment: "Permanent",
        joiningDate: joinedDate,
        status,
        staffId: staffId || "MED001",
      },
      postCollege
    );

    const recordId = String(rec?.id || staffId || "MED001");

    return ok({
      ok: true,
      staff: {
        id: recordId,
        name,
        staffId: staffId || recordId,
        role,
        department,
        email,
        phone,
        status: status === "On leave" ? "On Leave" : status === "Resigned" ? "Inactive" : "Active",
        joinedDate: joinedDate,
        qualifications,
      },
    });
  }

  // PUT /modules/staff/:id
  if (method === "PUT" && segs.length === 3) {
    if (!can(session.role, "staff:manage")) return err(403, "forbidden", "You don't have permission to update staff members.");
    const id = segs[2]!;
    const existing = await store.get(res, id);
    if (!existing || (session.college !== ALL_COLLEGES && existing.collegeId !== session.college)) return notFound();
    const existingData = (existing.data || existing) as Record<string, unknown>;
    const name = String(body?.name || existingData.fullName || existingData.name || "").trim();
    const nextRole = typeof body?.role === "string" && body.role.trim()
      ? body.role.trim()
      : deriveStaffRole(existingData);
    const roleFields = await mapRoleFields(nextRole, existing.collegeId);
    const nextStatus = body?.status !== undefined ? toStoreStatus(body.status, String(existingData.status || "Active")) : (String(existingData.status || "Active"));
    await store.update(
      res,
      id,
      {
        ...existingData,
        fullName: name,
        department: String(body?.department || existingData.department || ""),
        phone: body?.phone !== undefined ? String(body.phone || "") : String(existingData.phone || ""),
        email: body?.email !== undefined ? String(body.email || "") : String(existingData.email || ""),
        qualification: body?.qualifications !== undefined ? String(body.qualifications || "") : String(existingData.qualification || ""),
        ...roleFields,
        status: nextStatus,
      },
      existing.version ?? 1
    );
    return ok({ ok: true });
  }

  // DELETE /modules/staff/:id
  if (method === "DELETE" && segs.length === 3) {
    if (!can(session.role, "staff:manage")) return err(403, "forbidden", "You don't have permission to remove staff members.");
    const id = segs[2]!;
    const existing = await store.get(res, id);
    if (!existing || (session.college !== ALL_COLLEGES && existing.collegeId !== session.college)) return notFound();
    await store.delete(res, id);
    return ok({ ok: true });
  }

  return notFound();
}
