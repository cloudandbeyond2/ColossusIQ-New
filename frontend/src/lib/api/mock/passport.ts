import "server-only";
import type { SessionPayload } from "@/lib/auth/session";
import { getStore } from "@/lib/data";
import { PassportOverview, type PassportSection } from "@/lib/api/passport-schemas";
import { certificateDeskStore } from "./certificate-store";
import { experienceStore } from "./experience-store";
import type { MockResult } from "./router";
import {
  generateDynamicReadiness,
  generateDynamicSkillGraph,
  getStudentAcademicProfile,
  loadCareerProjects,
  toFullStudentSession,
} from "./student-profile";

const ok = (body: unknown, status = 200): MockResult => ({ status, body });
const err = (status: number, code: string, message: string): MockResult => ({ status, body: { error: { code, message } } });

/**
 * Aggregates live student data sequentially (for PostgreSQL single-transaction safety)
 * into the Digital Student Passport sections.
 */
export async function getStudentPassportOverview(
  session: SessionPayload | { sub: string; name?: string; college: string },
): Promise<PassportOverview> {
  const profile = await getStudentAcademicProfile(session);
  const fullSession = toFullStudentSession(session, profile.name);
  const isNew = profile.cgpa === 0 && profile.streakDays === 0;

  // Sequential fetches for PostgreSQL single-transaction safety.
  const skillGraph = await generateDynamicSkillGraph(fullSession);
  const projects = await loadCareerProjects(fullSession, profile.name);
  const readiness = await generateDynamicReadiness(fullSession);

  let courseCerts: Awaited<ReturnType<ReturnType<typeof getStore>["certificates"]["list"]>> = [];
  try {
    courseCerts = await getStore().certificates.list({ studentSub: fullSession.sub });
  } catch {
    courseCerts = [];
  }

  let awards: Awaited<ReturnType<ReturnType<typeof certificateDeskStore>["listAwards"]>> = [];
  try {
    awards = (await certificateDeskStore().listAwards(fullSession)).filter(
      (a) => a.recipientSub === fullSession.sub && a.status === "Issued",
    );
  } catch {
    awards = [];
  }

  let activities: Awaited<ReturnType<ReturnType<typeof experienceStore>["list"]>> = [];
  try {
    activities = await experienceStore().list(fullSession, "mine");
  } catch {
    activities = [];
  }

  const activeCertCount = courseCerts.length + awards.length;
  const trackedSkills = skillGraph.dimensions.filter((d) => d.score > 0).length;
  const avgProjectProgress = projects.length
    ? Math.round(projects.reduce((sum, p) => sum + p.progress, 0) / projects.length)
    : 0;
  const reviewedProjects = projects.filter((p) => p.reviewAvg > 0).length;
  const verifiedActivities = activities.filter((a) => a.status === "Verified").length;
  const activityProgress = activities.length
    ? Math.round((verifiedActivities / activities.length) * 100)
    : 0;
  const creditProgress = profile.totalCredits > 0
    ? Math.min(100, Math.round((profile.creditsEarned / profile.totalCredits) * 100))
    : 0;
  const certProgress = Math.min(100, Math.round((activeCertCount / 3) * 100));

  const sections: PassportSection[] = [
    {
      id: "academics",
      title: "Academic Transcript",
      tag: "Exam Cell Verified",
      meta: `Roll: ${profile.rollNo}`,
      description: isNew
        ? `CGPA 0.00 · 0 of ${profile.totalCredits} credits earned · Enrolled in Semester ${profile.semester}`
        : `CGPA ${profile.cgpa.toFixed(2)} · ${profile.creditsEarned} of ${profile.totalCredits} credits earned across ${profile.semester} semesters`,
      tone: isNew ? "neutral" : "teal",
      progress: creditProgress,
      href: "/student/academic-tracker",
      moduleLabel: "Academic Tracker",
    },
    {
      id: "skills",
      title: "Verified Skill Profile",
      tag: "Skill Graph",
      meta: `${trackedSkills}/${skillGraph.dimensions.length} skills tracked`,
      description:
        trackedSkills > 0
          ? `${profile.enrolledSubjects.map((s) => s.shortName).join(", ")} · ${skillGraph.overall}% average mastery`
          : `${profile.enrolledSubjects.map((s) => s.shortName).join(", ")} & practical laboratory competencies`,
      tone: "brand",
      progress: skillGraph.overall,
      href: "/student/skill-graph",
      moduleLabel: "Skill Graph",
    },
    {
      id: "projects",
      title: "Department Project",
      tag: "Project Hub",
      meta: projects.length
        ? `${projects.length} project${projects.length === 1 ? "" : "s"}${reviewedProjects > 0 ? ` · ${reviewedProjects} reviewed` : ""}`
        : "Not started",
      description: projects.length
        ? `${projects[0]!.title}${projects.length > 1 ? ` (+${projects.length - 1} more)` : ""} · ${avgProjectProgress}% progress`
        : "Capstones and innovative project submissions will be recorded here",
      tone: projects.length ? "gold" : "neutral",
      progress: avgProjectProgress,
      href: "/student/projects",
      moduleLabel: "Project Hub",
    },
    {
      id: "certificates",
      title: "Verified Certifications",
      tag: "Certificates",
      meta: `${activeCertCount} verified cert${activeCertCount === 1 ? "" : "s"}`,
      description: activeCertCount
        ? `HMAC-signed certifications (${activeCertCount} issued)`
        : "HMAC Cryptographically signed certifications in core subjects",
      tone: activeCertCount ? "sky" : "neutral",
      progress: certProgress,
      href: "/student/my-certificates",
      moduleLabel: "My Certificates",
    },
    {
      id: "activities",
      title: "Campus Leadership & Clubs",
      tag: "Campus Life",
      meta: activities.length ? `${verifiedActivities}/${activities.length} verified` : "No activities yet",
      description: activities.length
        ? `${activities[0]!.title} (${activities[0]!.organisation})${activities.length > 1 ? ` (+${activities.length - 1} more)` : ""}`
        : "Record clubs, volunteering, and leadership roles in Experience Passport",
      tone: verifiedActivities > 0 ? "teal" : activities.length > 0 ? "amber" : "neutral",
      progress: activityProgress,
      href: "/student/experience",
      moduleLabel: "Experience Passport",
    },
    {
      id: "career",
      title: "Placement Readiness",
      tag: "Career",
      meta: `Readiness: ${readiness.overall}/100`,
      description: "Quiz performance, certifications, aptitude, and AI mock interview",
      tone: readiness.overall >= 70 ? "teal" : readiness.overall > 0 ? "amber" : "neutral",
      progress: readiness.overall,
      href: "/student/placement-readiness",
      moduleLabel: "Placement Readiness",
    },
  ];

  return PassportOverview.parse({ sections });
}

export async function dispatchPassport(method: string, segs: string[], s: SessionPayload): Promise<MockResult> {
  if (method === "GET" && segs.length === 1) {
    if (s.role !== "student") return err(403, "forbidden", "The Digital Student Passport is for students.");
    return ok(await getStudentPassportOverview(s));
  }
  return err(404, "not_found", "Not found.");
}
