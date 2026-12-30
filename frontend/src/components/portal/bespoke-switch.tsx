"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { Role } from "@/lib/auth/roles";
import { TemplateSkeleton } from "@/components/modules/shared";

const loading = () => <TemplateSkeleton />;

const QuestionBankModule = dynamic(() => import("./bespoke/question-bank").then((m) => m.QuestionBankModule), { loading });
const ClinicalRotationsModule = dynamic(() => import("./bespoke/clinical-rotations").then((m) => m.ClinicalRotationsModule), { loading });
const OsceModule = dynamic(() => import("./bespoke/osce").then((m) => m.OsceModule), { loading });
const PlacementAnalyticsModule = dynamic(() => import("./bespoke/placement-analytics").then((m) => m.PlacementAnalyticsModule), { loading });
const TalentSearchModule = dynamic(() => import("./bespoke/talent-search").then((m) => m.TalentSearchModule), { loading });
const ShortlistsModule = dynamic(() => import("./bespoke/shortlists").then((m) => m.ShortlistsModule), { loading });
const RecruiterInterviewsModule = dynamic(() => import("./bespoke/recruiter-interviews").then((m) => m.RecruiterInterviewsModule), { loading });
const CbcsElectivesModule = dynamic(() => import("./bespoke/cbcs-electives").then((m) => m.CbcsElectivesModule), { loading });
const NmcComplianceModule = dynamic(() => import("./bespoke/nmc-compliance").then((m) => m.NmcComplianceModule), { loading });
const CompetencyLogbookModule = dynamic(() => import("./bespoke/competency-logbook").then((m) => m.CompetencyLogbookModule), { loading });
const HospitalDashboardModule = dynamic(() => import("./bespoke/hospital-dashboard").then((m) => m.HospitalDashboardModule), { loading });
const NotificationsConfigModule = dynamic(() => import("./bespoke/notifications-config").then((m) => m.NotificationsConfigModule), { loading });
const ProjectReviewModule = dynamic(() => import("./bespoke/project-review").then((m) => m.ProjectReviewModule), { loading });
const TeamFinderModule = dynamic(() => import("./bespoke/team-finder").then((m) => m.TeamFinderModule), { loading });
const ProjectIdeasModule = dynamic(() => import("./bespoke/project-ideas").then((m) => m.ProjectIdeasModule), { loading });
const BrandingModule = dynamic(() => import("./bespoke/branding").then((m) => m.BrandingModule), { loading });
const AicteComplianceModule = dynamic(() => import("./bespoke/aicte-compliance").then((m) => m.AicteComplianceModule), { loading });
const EarlyWarningModule = dynamic(() => import("./bespoke/early-warning").then((m) => m.EarlyWarningModule), { loading });
const DepartmentSkillsModule = dynamic(() => import("./bespoke/department-skills").then((m) => m.DepartmentSkillsModule), { loading });
const DepartmentFacultyModule = dynamic(() => import("./bespoke/department-faculty").then((m) => m.DepartmentFacultyModule), { loading });
const SkillGraphModule = dynamic(() => import("./bespoke/skill-graph").then((m) => m.SkillGraphModule), { loading });
const PassportModule = dynamic(() => import("./bespoke/passport").then((m) => m.PassportModule), { loading });
const StudentsModule = dynamic(() => import("./bespoke/students").then((m) => m.StudentsModule), { loading });
const KnowledgeBaseModule = dynamic(() => import("./bespoke/knowledge-base").then((m) => m.KnowledgeBaseModule), { loading });
const PolicyAssistantModule = dynamic(() => import("./bespoke/policy-assistant").then((m) => m.PolicyAssistantModule), { loading });
const ReportsModule = dynamic(() => import("./bespoke/reports").then((m) => m.ReportsModule), { loading });
const EventGeneratorModule = dynamic(() => import("./bespoke/event-generator").then((m) => m.EventGeneratorModule), { loading });
const AcademicCalendarModule = dynamic(() => import("./bespoke/academic-calendar").then((m) => m.AcademicCalendarModule), { loading });
const BiAnalyticsModule = dynamic(() => import("./bespoke/bi-analytics").then((m) => m.BiAnalyticsModule), { loading });
const ClubsModule = dynamic(() => import("./bespoke/clubs").then((m) => m.ClubsModule), { loading });
const SportsModule = dynamic(() => import("./bespoke/sports").then((m) => m.SportsModule), { loading });
const SecuritySettingsModule = dynamic(() => import("./bespoke/security-settings").then((m) => m.SecuritySettingsModule), { loading });
const MentorModule = dynamic(() => import("./bespoke/mentor").then((m) => m.MentorModule), { loading });
const StudyPlannerModule = dynamic(() => import("./bespoke/study-planner").then((m) => m.StudyPlannerModule), { loading });
const DailyPlanModule = dynamic(() => import("./bespoke/daily-plan").then((m) => m.DailyPlanModule), { loading });
const CommunicationModule = dynamic(() => import("./bespoke/communication").then((m) => m.CommunicationModule), { loading });
const CoursesModule = dynamic(() => import("./bespoke/courses").then((m) => m.CoursesModule), { loading });
const MockTestsModule = dynamic(() => import("./bespoke/mock-tests").then((m) => m.MockTestsModule), { loading });
const HandwrittenModule = dynamic(() => import("./bespoke/handwritten").then((m) => m.HandwrittenModule), { loading });
const EvaluationReviewModule = dynamic(() => import("./bespoke/evaluation-review").then((m) => m.EvaluationReviewModule), { loading });
const ResumeModule = dynamic(() => import("./bespoke/resume").then((m) => m.ResumeModule), { loading });
const InterviewModule = dynamic(() => import("./bespoke/interview").then((m) => m.InterviewModule), { loading });
const DrivesModule = dynamic(() => import("./bespoke/drives").then((m) => m.DrivesModule), { loading });
const EmployersModule = dynamic(() => import("./bespoke/employers").then((m) => m.EmployersModule), { loading });
const ProjectsModule = dynamic(() => import("./bespoke/projects").then((m) => m.ProjectsModule), { loading });
const RolesPermissionsModule = dynamic(() => import("./bespoke/roles-permissions").then((m) => m.RolesPermissionsModule), { loading });
const CollegeWebsiteModule = dynamic(() => import("./bespoke/college-website").then((m) => m.CollegeWebsiteModule), { loading });
const AiCourseStudioModule = dynamic(() => import("./bespoke/ai-course-studio").then((m) => m.AiCourseStudioModule), { loading });
const QuizBuilderModule = dynamic(() => import("./bespoke/quiz-builder").then((m) => m.QuizBuilderModule), { loading });
const MyQuizzesModule = dynamic(() => import("./bespoke/my-quizzes").then((m) => m.MyQuizzesModule), { loading });
const MyCertificatesModule = dynamic(() => import("./bespoke/certificates").then((m) => m.MyCertificatesModule), { loading });
const IssuedCertificatesModule = dynamic(() => import("./bespoke/certificates").then((m) => m.IssuedCertificatesModule), { loading });
const PlacementReadinessModule = dynamic(() => import("./bespoke/placement-readiness").then((m) => m.PlacementReadinessModule), { loading });
const PlacementBoardModule = dynamic(() => import("./bespoke/placement-board").then((m) => m.PlacementBoardModule), { loading });
const TeachingStudioModule = dynamic(() => import("@/components/teaching/teaching-studio").then((m) => m.TeachingStudioModule), { loading });
const SkillBoosterModule = dynamic(() => import("@/components/teaching/skill-booster").then((m) => m.SkillBoosterModule), { loading });
const ClassNotesModule = dynamic(() => import("@/components/teaching/class-notes").then((m) => m.ClassNotesModule), { loading });
const AssignmentsModule = dynamic(() => import("./bespoke/assignments").then((m) => m.AssignmentsModule), { loading });
const LanguagesModule = dynamic(() => import("./bespoke/languages").then((m) => m.LanguagesModule), { loading });
const MissionPlannerModule = dynamic(() => import("./bespoke/mission-planner").then((m) => m.MissionPlannerModule), { loading });
const ResearchModule = dynamic(() => import("./bespoke/research").then((m) => m.ResearchModule), { loading });
const AchievementsModule = dynamic(() => import("./bespoke/achievements").then((m) => m.AchievementsModule), { loading });
const RefreshZoneModule = dynamic(() => import("./bespoke/refresh-zone").then((m) => m.RefreshZoneModule), { loading });
const ExperienceModule = dynamic(() => import("./bespoke/experience").then((m) => m.ExperienceModule), { loading });
const VivaModule = dynamic(() => import("./bespoke/viva").then((m) => m.VivaModule), { loading });
const ExamPrepHubModule = dynamic(() => import("./bespoke/exam-prep").then((m) => m.ExamPrepHubModule), { loading });
const CurrentAffairsDeskModule = dynamic(() => import("./bespoke/current-affairs-desk").then((m) => m.CurrentAffairsDeskModule), { loading });
const ExamPrepStudioModule = dynamic(() => import("./bespoke/exam-prep-studio").then((m) => m.ExamPrepStudioModule), { loading });
const AiProvidersModule = dynamic(() => import("./bespoke/ai-providers").then((m) => m.AiProvidersModule), { loading });
const ModuleControlModule = dynamic(() => import("./bespoke/module-control").then((m) => m.ModuleControlModule), { loading });
const NoticeBoardModule = dynamic(() => import("./bespoke/notice-board").then((m) => m.NoticeBoardModule), { loading });
const ContentDeskModule = dynamic(() => import("./bespoke/content-desk").then((m) => m.ContentDeskModule), { loading });
const CurriculumModule = dynamic(() => import("./bespoke/curriculum").then((m) => m.CurriculumModule), { loading });
const CourseRoadmapModule = dynamic(() => import("./bespoke/course-roadmap").then((m) => m.CourseRoadmapModule), { loading });
const IntegrationsModule = dynamic(() => import("./bespoke/integrations").then((m) => m.IntegrationsModule), { loading });
const CertificateAuthorityModule = dynamic(() => import("./bespoke/certificate-authority").then((m) => m.CertificateAuthorityModule), { loading });
const CertificateRequestsModule = dynamic(() => import("./bespoke/certificate-requests").then((m) => m.CertificateRequestsModule), { loading });
const JobsModule = dynamic(() => import("./bespoke/jobs").then((m) => m.JobsModule), { loading });
const AlumniModule = dynamic(() => import("./bespoke/alumni").then((m) => m.AlumniModule), { loading });
const MyClassesModule = dynamic(() => import("./bespoke/my-classes").then((m) => m.MyClassesModule), { loading });
const ClassAnalyticsModule = dynamic(() => import("./bespoke/class-analytics").then((m) => m.ClassAnalyticsModule), { loading });
const FeePaymentModule = dynamic(() => import("./bespoke/fee-payment").then((m) => m.FeePaymentModule), { loading });
const BillingModule = dynamic(() => import("./bespoke/billing").then((m) => m.BillingModule), { loading });
const StudentFeesModule = dynamic(() => import("./bespoke/student-fees").then((m) => m.StudentFeesModule), { loading });
const AgentStoreModule = dynamic(() => import("./bespoke/agent-store").then((m) => m.AgentStoreModule), { loading });
const HackathonsModule = dynamic(() => import("./bespoke/hackathons").then((m) => m.HackathonsModule), { loading });
const QuestionGeneratorModule = dynamic(() => import("./bespoke/question-generator").then((m) => m.QuestionGeneratorModule), { loading });
const IncubationPipelineModule = dynamic(() => import("./bespoke/incubation-pipeline").then((m) => m.IncubationPipelineModule), { loading });
const MentorNetworkModule = dynamic(() => import("./bespoke/mentors").then((m) => m.MentorNetworkModule), { loading });
const StartupsPortfolioModule = dynamic(() => import("./bespoke/startups").then((m) => m.StartupsPortfolioModule), { loading });
const FundingReadinessModule = dynamic(() => import("./bespoke/funding-readiness").then((m) => m.FundingReadinessModule), { loading });
const NaacReadinessModule = dynamic(() => import("./bespoke/naac-readiness").then((m) => m.NaacReadinessModule), { loading });
const AdmissionInsightsModule = dynamic(() => import("./bespoke/admission-insights").then((m) => m.AdmissionInsightsModule), { loading });
const DepartmentAcademicsModule = dynamic(() => import("./bespoke/department-academics").then((m) => m.DepartmentAcademicsModule), { loading });
const StaffModule = dynamic(() => import("./bespoke/staff").then((m) => m.StaffModule), { loading });
const CourseManagementModule = dynamic(() => import("./bespoke/course-management").then((m) => m.CourseManagementModule), { loading });
const EventsModule = dynamic(() => import("./bespoke/events").then((m) => m.EventsModule), { loading });
const AiObservabilityModule = dynamic(() => import("./bespoke/ai-observability").then((m) => m.AiObservabilityModule), { loading });
const AuditLogModule = dynamic(() => import("./bespoke/audit-log").then((m) => m.AuditLogModule), { loading });

const BESPOKE: Record<string, (props: { role: Role }) => ReactNode> = {
  "question-bank": ({ role }) => <QuestionBankModule role={role} />,
  "clinical-rotations": ({ role }) => <ClinicalRotationsModule role={role} />,
  osce: ({ role }) => <OsceModule role={role} />,
  "placement-analytics": ({ role }) => <PlacementAnalyticsModule role={role} />,
  "talent-search": ({ role }) => <TalentSearchModule role={role} />,
  shortlists: ({ role }) => <ShortlistsModule role={role} />,
  "recruiter-interviews": ({ role }) => <RecruiterInterviewsModule role={role} />,
  "cbcs-electives": ({ role }) => <CbcsElectivesModule role={role} />,
  "nmc-compliance": () => <NmcComplianceModule />,
  "competency-logbook": () => <CompetencyLogbookModule />,
  "hospital-dashboard": ({ role }) => <HospitalDashboardModule role={role} />,
  "notifications-config": () => <NotificationsConfigModule />,
  "project-review": () => <ProjectReviewModule />,
  "team-finder": () => <TeamFinderModule />,
  "project-ideas": () => <ProjectIdeasModule />,
  branding: () => <BrandingModule />,
  "aicte-compliance": ({ role }) => <AicteComplianceModule role={role} />,
  "early-warning": ({ role }) => <EarlyWarningModule role={role} />,
  "department-skills": ({ role }) => <DepartmentSkillsModule role={role} />,
  "department-faculty": ({ role }) => <DepartmentFacultyModule role={role} />,
  students: ({ role }) => <StudentsModule role={role} />,
  "knowledge-base": ({ role }) => <KnowledgeBaseModule role={role} />,
  "policy-assistant": ({ role }) => <PolicyAssistantModule role={role} />,
  reports: ({ role }) => <ReportsModule role={role} />,
  "event-generator": ({ role }) => <EventGeneratorModule role={role} />,
  "academic-calendar": ({ role }) => <AcademicCalendarModule role={role} />,
  "bi-analytics": ({ role }) => <BiAnalyticsModule role={role} />,
  clubs: ({ role }) => <ClubsModule role={role} />,
  sports: () => <SportsModule />,
  "security-settings": () => <SecuritySettingsModule />,
  mentor: () => <MentorModule />,
  "study-planner": () => <StudyPlannerModule />,
  "daily-plan": () => <DailyPlanModule />,
  communication: () => <CommunicationModule />,
  courses: () => <CoursesModule />,
  "mock-tests": () => <MockTestsModule />,
  handwritten: ({ role }) => <HandwrittenModule role={role} />,
  evaluation: () => <EvaluationReviewModule />,
  resume: () => <ResumeModule />,
  interview: () => <InterviewModule />,
  drives: () => <DrivesModule />,
  employers: () => <EmployersModule />,
  projects: ({ role }) => <ProjectsModule role={role} />,
  "roles-permissions": () => <RolesPermissionsModule />,
  "college-website": () => <CollegeWebsiteModule />,
  "ai-course-studio": ({ role }) => <AiCourseStudioModule role={role} />,
  "quiz-builder": () => <QuizBuilderModule />,
  "my-quizzes": () => <MyQuizzesModule />,
  "my-certificates": () => <MyCertificatesModule />,
  "issued-certificates": () => <IssuedCertificatesModule />,
  "placement-readiness": () => <PlacementReadinessModule />,
  "placement-board": () => <PlacementBoardModule />,
  "teaching-studio": () => <TeachingStudioModule />,
  "skill-booster": ({ role }) => <SkillBoosterModule role={role} />,
  "class-notes": () => <ClassNotesModule />,
  assignments: ({ role }) => <AssignmentsModule role={role} />,
  languages: () => <LanguagesModule />,
  "mission-planner": () => <MissionPlannerModule />,
  research: () => <ResearchModule />,
  achievements: () => <AchievementsModule />,
  "refresh-zone": () => <RefreshZoneModule />,
  experience: () => <ExperienceModule />,
  viva: () => <VivaModule />,
  "competitive-exams": () => <ExamPrepHubModule />,
  "current-affairs-desk": () => <CurrentAffairsDeskModule />,
  "exam-prep-studio": () => <ExamPrepStudioModule />,
  "ai-providers": () => <AiProvidersModule />,
  "module-control": () => <ModuleControlModule />,
  "notice-board": () => <NoticeBoardModule />,
  "content-desk": () => <ContentDeskModule />,
  curriculum: ({ role }) => <CurriculumModule role={role} />,
  "course-roadmap": ({ role }) => <CourseRoadmapModule role={role} />,
  integrations: () => <IntegrationsModule />,
  "certificate-authority": () => <CertificateAuthorityModule />,
  "certificate-requests": () => <CertificateRequestsModule />,
  jobs: ({ role }) => <JobsModule role={role} />,
  alumni: ({ role }) => <AlumniModule role={role} />,
  "my-classes": ({ role }) => <MyClassesModule role={role} />,
  "class-analytics": () => <ClassAnalyticsModule />,
  "fee-payment": () => <FeePaymentModule />,
  billing: () => <BillingModule />,
  "student-fees": () => <StudentFeesModule />,
  "agent-store": () => <AgentStoreModule />,
  hackathons: ({ role }) => <HackathonsModule role={role} />,
  "question-generator": ({ role }) => <QuestionGeneratorModule role={role} />,
  "incubation-pipeline": ({ role }) => <IncubationPipelineModule role={role} />,
  mentors: ({ role }) => <MentorNetworkModule role={role} />,
  startups: ({ role }) => <StartupsPortfolioModule role={role} />,
  "funding-readiness": ({ role }) => <FundingReadinessModule role={role} />,
  "naac-readiness": ({ role }) => <NaacReadinessModule role={role} />,
  "admission-insights": ({ role }) => <AdmissionInsightsModule role={role} />,
  "department-academics": ({ role }) => <DepartmentAcademicsModule role={role} />,
  staff: ({ role }) => <StaffModule role={role} />,
  "course-management": ({ role }) => <CourseManagementModule role={role} />,
  events: ({ role }) => <EventsModule role={role} />,
  "ai-observability": ({ role }) => <AiObservabilityModule role={role} />,
  "audit-log": ({ role }) => <AuditLogModule role={role} />,
  "skill-graph": () => <SkillGraphModule />,
  passport: () => <PassportModule />,
};

export function BespokeSwitch({ slug, role }: { slug: string; role: Role }) {
  const Render = BESPOKE[slug];
  return Render ? <Render role={role} /> : null;
}
