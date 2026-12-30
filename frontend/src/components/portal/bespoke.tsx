import { Suspense } from "react";
import type { ModuleDef } from "@/config/modules";
import type { Role } from "@/lib/auth/roles";
import { ModuleHeader } from "@/components/modules/module-header";
import { TemplateSkeleton } from "@/components/modules/shared";
import { BespokeSwitch } from "./bespoke-switch";

const BESPOKE_SLUGS = new Set([
  "question-bank",
  "clinical-rotations",
  "osce",
  "placement-analytics",
  "talent-search",
  "shortlists",
  "recruiter-interviews",
  "cbcs-electives",
  "nmc-compliance",
  "competency-logbook",
  "hospital-dashboard",
  "notifications-config",
  "project-review",
  "team-finder",
  "project-ideas",
  "branding",
  "aicte-compliance",
  "early-warning",
  "department-skills",
  "department-faculty",
  "students",
  "knowledge-base",
  "policy-assistant",
  "reports",
  "event-generator",
  "academic-calendar",
  "bi-analytics",
  "clubs",
  "sports",
  "security-settings",
  "mentor",
  "study-planner",
  "daily-plan",
  "communication",
  "courses",
  "mock-tests",
  "handwritten",
  "evaluation",
  "resume",
  "interview",
  "drives",
  "employers",
  "projects",
  "roles-permissions",
  "college-website",
  "ai-course-studio",
  "quiz-builder",
  "my-quizzes",
  "my-certificates",
  "issued-certificates",
  "placement-readiness",
  "placement-board",
  "teaching-studio",
  "skill-booster",
  "class-notes",
  "assignments",
  "languages",
  "mission-planner",
  "research",
  "achievements",
  "refresh-zone",
  "experience",
  "viva",
  "competitive-exams",
  "current-affairs-desk",
  "exam-prep-studio",
  "ai-providers",
  "module-control",
  "notice-board",
  "content-desk",
  "curriculum",
  "course-roadmap",
  "integrations",
  "certificate-authority",
  "certificate-requests",
  "jobs",
  "alumni",
  "my-classes",
  "class-analytics",
  "fee-payment",
  "billing",
  "student-fees",
  "agent-store",
  "hackathons",
  "question-generator",
  "incubation-pipeline",
  "mentors",
  "startups",
  "funding-readiness",
  "naac-readiness",
  "admission-insights",
  "department-academics",
  "staff",
  "course-management",
  "events",
  "ai-observability",
  "audit-log",
  "skill-graph",
  "passport",
]);

export function hasBespoke(slug: string): boolean {
  return BESPOKE_SLUGS.has(slug);
}

export function BespokeModule({ mod, role }: { mod: ModuleDef; role: Role }) {
  return (
    <div>
      <ModuleHeader mod={mod} role={role} />
      <Suspense fallback={<TemplateSkeleton />}>
        <BespokeSwitch slug={mod.slug} role={role} />
      </Suspense>
    </div>
  );
}
