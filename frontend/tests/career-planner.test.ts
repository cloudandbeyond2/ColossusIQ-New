import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { dispatch } from "@/lib/api/mock/router";
import { prepAttemptStore } from "@/lib/api/mock/prep-attempt-store";
import { createProject } from "@/lib/api/mock/projects";
import { studentStateStore } from "@/lib/api/mock/student-state-store";
import type { ScorecardData } from "@/lib/api/schemas";
import type { SessionPayload } from "@/lib/auth/session";
import { getStore } from "@/lib/data";

const q = new URLSearchParams();

const makeStudent = (sub: string, name: string): SessionPayload => ({
  sub,
  role: "student",
  name,
  tenant: "uni-tntu",
  college: "COL-1001",
  mfa: true,
  exp: 9e9,
});

const getCareer = (s: SessionPayload) => dispatch("GET", ["modules", "career"], undefined, s, q);
const getReadiness = (s: SessionPayload) => dispatch("GET", ["modules", "readiness"], undefined, s, q);

describe("Career Planner & Twin (live cross-module scorecard)", () => {
  it("returns zeroed dimensions and onboarding guidance for a student with no activity", async () => {
    const fresh = makeStudent("career-fresh-1", "Priya Sundaram");
    const res = await getCareer(fresh);
    expect(res.status).toBe(200);
    const data = res.body as ScorecardData;

    expect(data.template).toBe("scorecard");
    expect(data.headline).toContain("Priya Sundaram");
    expect(data.overall).toBe(0);
    expect(data.dimensions.map((d) => d.score)).toEqual([0, 0, 0, 0, 0]);
    expect(data.gaps[0]).toMatch(/No quizzes, projects, aptitude drills/i);
  });

  it("computes live scores, strengths, gaps, and plan from quizzes, projects, aptitude, communication, and interviews", async () => {
    const active = makeStudent("career-active-1", "Karthik Vel");
    const other = makeStudent("career-other-1", "Meera Nair");

    // 1. Quiz attempt & verified certificate -> Technical Core Skills
    const quizzes = await getStore().quizzes.list("COL-1001");
    const quizId = quizzes[0]?.id ?? "quiz-career-test";
    await getStore().attempts.add({
      quizId,
      collegeId: "COL-1001",
      studentSub: active.sub,
      studentName: active.name,
      answers: [0],
      score: 9,
      total: 10,
      percentage: 90,
      at: new Date().toISOString(),
    });
    await getStore().certificates.issue({
      id: "CIQ-2026-ABCDEF01",
      kind: "quiz",
      collegeId: "COL-1001",
      quizId,
      title: "DBMS Mastery",
      course: "DBMS",
      department: "Computer Science & Engineering",
      studentSub: active.sub,
      studentName: active.name,
      marks: 9,
      total: 10,
      percentage: 90,
      grade: "O",
      gradeLabel: "Outstanding",
      issuedAt: new Date().toISOString(),
      signature: "sig",
    });

    // 2. Project in Project Hub -> Hands-on Projects (with repoUrl but no demoUrl)
    await createProject(active, {
      title: "Cloud Telemetry Hub",
      domain: "Cloud · Backend",
      mentor: "Dr. Meena Raghavan",
      team: [active.name],
      description: "Live monitoring service",
      repoUrl: "https://github.com/example/telemetry",
      docUrl: "",
      demoUrl: "",
    });

    // 3. Aptitude drill -> Aptitude & Problem Solving
    await prepAttemptStore().add(active, {
      kind: "daily",
      key: "daily-2026-12-16",
      ref: "career-apt-1",
      score: 8,
      max: 10,
      percent: 80,
      seconds: 120,
    });

    // 4. Mock interview with target role -> Mock Interview Readiness & Communication
    await studentStateStore().save(active.college, active.sub, "interview", {
      active: null,
      history: [
        {
          id: "iv-career-1",
          mode: "technical",
          role: "Backend Engineer",
          total: 5,
          status: "done",
          startedAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
          turns: [],
          scorecard: {
            overall: 62,
            dimensions: [
              { name: "Clarity", score: 65 },
              { name: "Structure", score: 60 },
              { name: "Confidence indicators", score: 64 },
              { name: "Content", score: 68 },
            ],
            strengths: ["Good fundamentals"],
            improvements: ["Explain trade-offs"],
            summary: "Solid baseline",
            answered: 5,
            aiMarked: false,
            endedEarly: false,
            countsForReadiness: true,
          },
          aiLive: false,
        },
      ],
      updatedAt: new Date().toISOString(),
    });

    const res = await getCareer(active);
    expect(res.status).toBe(200);
    const data = res.body as ScorecardData;

    expect(data.headline).toContain("Backend Engineer Benchmark");
    const byName = new Map(data.dimensions.map((d) => [d.name, d.score]));
    expect(byName.get("Technical Core Skills")).toBe(94); // 90 quizAverage + 4 (1 cert)
    expect(byName.get("Hands-on Projects")).toBe(22); // 20 progress * 0.85 (=17) + 5 repoUrl
    expect(byName.get("Aptitude & Problem Solving")).toBe(80);
    expect(byName.get("Communication & Soft Skills")).toBeGreaterThan(0);
    expect(byName.get("Mock Interview Readiness")).toBe(62);
    expect(data.overall).toBe(
      Math.round(data.dimensions.reduce((s, d) => s + d.score, 0) / data.dimensions.length),
    );
    expect(data.strengths.some((s) => s.includes("Technical Core Skills"))).toBe(true);
    expect(data.gaps.some((g) => g.includes("Hands-on Projects") || g.includes("live demo"))).toBe(true);
    expect(data.plan.some((p) => p.includes("Project Hub"))).toBe(true);

    // Ensure another student does not inherit active student's telemetry
    const otherRes = await getCareer(other);
    expect(otherRes.status).toBe(200);
    const otherData = otherRes.body as ScorecardData;
    expect(otherData.overall).toBe(0);
  });
});

describe("Career Readiness (live 6-dimension scorecard)", () => {
  it("returns zeroed dimensions for a student with no recorded readiness data", async () => {
    const fresh = makeStudent("readiness-fresh-1", "Deepa Krishnan");
    const res = await getReadiness(fresh);
    expect(res.status).toBe(200);
    const data = res.body as ScorecardData;

    expect(data.headline).toBe("Career Readiness by Dimension");
    expect(data.overall).toBe(0);
    expect(data.dimensions.map((d) => d.score)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(data.gaps[0]).toMatch(/No assessment attempts/i);
  });

  it("computes live scores from quizzes, certificates, aptitude, interviews, and saved resume ATS", async () => {
    const active = makeStudent("readiness-active-1", "Surya Prakash");
    const quizzes = await getStore().quizzes.list("COL-1001");
    const quizId = quizzes[0]?.id ?? "quiz-readiness-test";

    await getStore().attempts.add({
      quizId,
      collegeId: "COL-1001",
      studentSub: active.sub,
      studentName: active.name,
      answers: [0],
      score: 8,
      total: 10,
      percentage: 80,
      at: new Date().toISOString(),
    });
    await getStore().certificates.issue({
      id: "CIQ-2026-ABCDEF02",
      kind: "quiz",
      collegeId: "COL-1001",
      quizId,
      title: "Operating Systems Mastery",
      course: "OS",
      department: "Computer Science & Engineering",
      studentSub: active.sub,
      studentName: active.name,
      marks: 8,
      total: 10,
      percentage: 80,
      grade: "A+",
      gradeLabel: "Distinction",
      issuedAt: new Date().toISOString(),
      signature: "sig",
    });

    await prepAttemptStore().add(active, {
      kind: "daily",
      key: "daily-2026-12-16",
      ref: "readiness-apt-1",
      score: 9,
      max: 10,
      percent: 90,
      seconds: 90,
    });

    await studentStateStore().save(active.college, active.sub, "interview", {
      active: null,
      history: [
        {
          id: "iv-readiness-1",
          mode: "technical",
          role: "Software Engineer",
          total: 5,
          status: "done",
          startedAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
          turns: [],
          scorecard: {
            overall: 76,
            dimensions: [{ name: "Clarity", score: 76 }],
            strengths: ["Clear"],
            improvements: ["More examples"],
            summary: "Good",
            answered: 5,
            aiMarked: false,
            endedEarly: false,
            countsForReadiness: true,
          },
          aiLive: false,
        },
      ],
      updatedAt: new Date().toISOString(),
    });

    await studentStateStore().save(active.college, active.sub, "resume", {
      doc: {
        template: "Modern",
        name: active.name,
        headline: "Software Engineer",
        email: "surya@example.edu",
        phone: "9876543210",
        location: "Chennai",
        links: ["https://github.com/surya", "https://linkedin.com/in/surya"],
        summary: "Built REST APIs with TypeScript, SQL, Docker, and Git.",
        education: [{ school: "Anna Institute of Technology", degree: "B.E. CSE", period: "2022-2026", score: "8.2 CGPA" }],
        skills: ["JavaScript", "TypeScript", "React", "SQL", "Git", "REST API", "Testing"],
        projects: [{ name: "Campus App", tech: "React, Node", link: "https://github.com/surya/app", bullets: ["Built portal reducing latency by 30%"] }],
        experience: [{ title: "Software Intern", org: "TechCorp", period: "2025", bullets: ["Developed APIs"] }],
        certifications: ["Operating Systems Mastery Certificate"],
        achievements: ["Hackathon winner"],
      },
      updatedAt: new Date().toISOString(),
    });

    const res = await getReadiness(active);
    expect(res.status).toBe(200);
    const data = res.body as ScorecardData;

    const byName = new Map(data.dimensions.map((d) => [d.name, d.score]));
    expect(byName.get("Department Skills")).toBe(80);
    expect(byName.get("Mock Interview")).toBe(76);
    expect(byName.get("Aptitude & Coding")).toBe(90);
    expect(byName.get("Resume & ATS Score")).toBeGreaterThan(60);
    expect(byName.get("Verified Certifications")).toBe(25); // 1 of 4 = 25%
    expect(data.overall).toBe(
      Math.round(data.dimensions.reduce((s, d) => s + d.score, 0) / data.dimensions.length),
    );
    expect(data.strengths.some((s) => s.includes("exceeds target"))).toBe(true);
    expect(data.gaps.some((g) => g.includes("Verified Certifications"))).toBe(true);
  });
});
