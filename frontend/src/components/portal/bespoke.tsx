import { Suspense } from "react";
import type { ModuleDef } from "@/config/modules";
import type { Role } from "@/lib/auth/roles";
import { ModuleHeader } from "@/components/modules/module-header";
import { TemplateSkeleton } from "@/components/modules/shared";
import { MentorModule } from "./bespoke/mentor";
import { StudyPlannerModule } from "./bespoke/study-planner";
import { CoursesModule } from "./bespoke/courses";
import { MockTestsModule } from "./bespoke/mock-tests";
import { HandwrittenModule } from "./bespoke/handwritten";
import { EvaluationReviewModule } from "./bespoke/evaluation-review";
import { ResumeModule } from "./bespoke/resume";
import { InterviewModule } from "./bespoke/interview";
import { DrivesModule } from "./bespoke/drives";
import { EmployersModule } from "./bespoke/employers";
import { ProjectsModule } from "./bespoke/projects";
import { RolesPermissionsModule } from "./bespoke/roles-permissions";
import { CollegeWebsiteModule } from "./bespoke/college-website";
import { AiCourseStudioModule } from "./bespoke/ai-course-studio";
import { QuizBuilderModule } from "./bespoke/quiz-builder";
import { MyQuizzesModule } from "./bespoke/my-quizzes";
import { IssuedCertificatesModule, MyCertificatesModule } from "./bespoke/certificates";
import { PlacementBoardModule } from "./bespoke/placement-board";
import { PlacementReadinessModule } from "./bespoke/placement-readiness";
import { TeachingStudioModule } from "@/components/teaching/teaching-studio";
import { SkillBoosterModule } from "@/components/teaching/skill-booster";
import { ClassNotesModule } from "@/components/teaching/class-notes";
import { BiAnalyticsModule } from "./bespoke/bi-analytics";
import { ClubsModule } from "./bespoke/clubs";
import { SportsModule } from "./bespoke/sports";
import { SecuritySettingsModule } from "./bespoke/security-settings";
import { AcademicCalendarModule } from "./bespoke/academic-calendar";
import { EventGeneratorModule } from "./bespoke/event-generator";
import { ReportsModule } from "./bespoke/reports";
import { KnowledgeBaseModule } from "./bespoke/knowledge-base";
import { PolicyAssistantModule } from "./bespoke/policy-assistant";
import { StudentsModule } from "./bespoke/students";
import { DepartmentFacultyModule } from "./bespoke/department-faculty";
import { DepartmentSkillsModule } from "./bespoke/department-skills";
import { EarlyWarningModule } from "./bespoke/early-warning";
import { AssignmentsModule } from "./bespoke/assignments";
import { AicteComplianceModule } from "./bespoke/aicte-compliance";
import { LanguagesModule } from "./bespoke/languages";
import { MissionPlannerModule } from "./bespoke/mission-planner";
import { ResearchModule } from "./bespoke/research";
import { AchievementsModule } from "./bespoke/achievements";
import { RefreshZoneModule } from "./bespoke/refresh-zone";
import { ExperienceModule } from "./bespoke/experience";
import { VivaModule } from "./bespoke/viva";
import { ExamPrepHubModule } from "./bespoke/exam-prep";
import { CurrentAffairsDeskModule } from "./bespoke/current-affairs-desk";
import { ExamPrepStudioModule } from "./bespoke/exam-prep-studio";
import { AiProvidersModule } from "./bespoke/ai-providers";
import { ModuleControlModule } from "./bespoke/module-control";
import { NoticeBoardModule } from "./bespoke/notice-board";
import { ContentDeskModule } from "./bespoke/content-desk";
import { CurriculumModule } from "./bespoke/curriculum";
import { CourseRoadmapModule } from "./bespoke/course-roadmap";
import { IntegrationsModule } from "./bespoke/integrations";
import { CertificateAuthorityModule } from "./bespoke/certificate-authority";
import { CertificateRequestsModule } from "./bespoke/certificate-requests";
import { JobsModule } from "./bespoke/jobs";
import { AlumniModule } from "./bespoke/alumni";
import { MyClassesModule } from "./bespoke/my-classes";
import { ClassAnalyticsModule } from "./bespoke/class-analytics";
import { FeePaymentModule } from "./bespoke/fee-payment";
import { BillingModule } from "./bespoke/billing";
import { StudentFeesModule } from "./bespoke/student-fees";
import { AgentStoreModule } from "./bespoke/agent-store";
import { BrandingModule } from "./bespoke/branding";
import { HackathonsModule } from "./bespoke/hackathons";
import { TeamFinderModule } from "./bespoke/team-finder";
import { ProjectIdeasModule } from "./bespoke/project-ideas";
import { ProjectReviewModule } from "./bespoke/project-review";
import { NotificationsConfigModule } from "./bespoke/notifications-config";
import { HospitalDashboardModule } from "./bespoke/hospital-dashboard";
import { NmcComplianceModule } from "./bespoke/nmc-compliance";
import { CompetencyLogbookModule } from "./bespoke/competency-logbook";
import { CbcsElectivesModule } from "./bespoke/cbcs-electives";
import { QuestionGeneratorModule } from "./bespoke/question-generator";
import { IncubationPipelineModule } from "./bespoke/incubation-pipeline";
import { MentorNetworkModule } from "./bespoke/mentors";
import { StartupsPortfolioModule } from "./bespoke/startups";
import { FundingReadinessModule } from "./bespoke/funding-readiness";
import { NaacReadinessModule } from "./bespoke/naac-readiness";
import { AdmissionInsightsModule } from "./bespoke/admission-insights";
import { TalentSearchModule } from "./bespoke/talent-search";
import { ShortlistsModule } from "./bespoke/shortlists";
import { RecruiterInterviewsModule } from "./bespoke/recruiter-interviews";
import { PlacementAnalyticsModule } from "./bespoke/placement-analytics";
import { OsceModule } from "./bespoke/osce";
import { QuestionBankModule } from "./bespoke/question-bank";
import { ClinicalRotationsModule } from "./bespoke/clinical-rotations";
import { DepartmentAcademicsModule } from "./bespoke/department-academics";
import { StaffModule } from "./bespoke/staff";
import { CourseManagementModule } from "./bespoke/course-management";
import { EventsModule } from "./bespoke/events";
import { AiObservabilityModule } from "./bespoke/ai-observability";
import { AuditLogModule } from "./bespoke/audit-log";

const BESPOKE: Record<string, (props: { role: Role }) => React.ReactNode> = {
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
  "project-review": ({ role }) => <ProjectReviewModule role={role} />,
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
};


export function hasBespoke(slug: string): boolean {
  return slug in BESPOKE;
}

export function BespokeModule({ mod, role }: { mod: ModuleDef; role: Role }) {
  const Render = BESPOKE[mod.slug];
  return (
    <div>
      <ModuleHeader mod={mod} role={role} />
      <Suspense fallback={<TemplateSkeleton />}>{Render ? <Render role={role} /> : null}</Suspense>
    </div>
  );
}
