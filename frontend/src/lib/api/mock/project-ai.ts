import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { ALL_COLLEGES } from "@/config/tenancy";
import { geminiEnabled, geminiJson } from "@/lib/ai/gemini";
import type { SessionPayload } from "@/lib/auth/session";
import {
  GenerateProjectIdeasInput,
  type GeneratedConcept,
  type ProjectItem,
} from "@/lib/api/project-schemas";
import { withRequestContext } from "@/lib/data";
import { cleanText } from "@/lib/security/sanitize";
import { stillActive } from "./ai-guard";
import { listProjects, reviewProject } from "./projects";
import { rateLimit } from "./rate-limit";
import type { MockResult } from "./router";

/*
 * Gemini AI Project Review for Project Hub. Evaluates a student project's title, domain, stage, and submitted
 * links (repository, documentation, demo) across five 0-100 rubric bars. Advisory only: facultyApproved is
 * never set to true by AI.
 */

const isProd = process.env.NODE_ENV === "production";
const ROLES = new Set(["faculty", "hod", "admin"]);

const AiScoresSchema = z.object({
  architecture: z.number().min(0).max(100),
  documentation: z.number().min(0).max(100),
  codeQuality: z.number().min(0).max(100),
  testing: z.number().min(0).max(100),
  innovation: z.number().min(0).max(100),
  feedback: z.string().trim().max(500).default(""),
});

type AiScores = z.infer<typeof AiScoresSchema>;
type Parked = { at: number; result: { ok: true; scores: AiScores } | { ok: false; status: number; code: string; message: string } };
const parked = new Map<string, Parked>();
const TTL_MS = 10 * 60_000;

const keyOf = (who: string, id: string) => `proj-ai:${who}:${id}`;
const limited = (who: string) => rateLimit(`project-ai:${who}`, isProd ? 30 : 200, 3_600_000);
const tooMany = (retryAfter: number): MockResult => ({
  status: 429,
  body: { error: { code: "rate_limited", message: `Too many AI review requests. Try again in ${Math.ceil(retryAfter / 60)} minute(s).` } },
});

function buildPrompt(p: ProjectItem): string {
  return [
    `Project title: ${cleanText(p.title, 150)}`,
    `Domain: ${cleanText(p.domain, 100)}`,
    `Current stage: ${p.stage} (${p.progress}%)`,
    `Team size: ${p.team.length}`,
    `Repository URL provided: ${p.repoUrl ? "Yes" : "No"}`,
    `Documentation URL provided: ${p.docUrl ? "Yes" : "No"}`,
    `Demo URL provided: ${p.demoUrl ? "Yes" : "No"}`,
    "",
    "Score this student project honestly from 0 to 100 on each criterion (lower scores for documentation/codeQuality/testing if those URLs are missing or stage is early):",
    '- "architecture": 0-100',
    '- "documentation": 0-100',
    '- "codeQuality": 0-100',
    '- "testing": 0-100',
    '- "innovation": 0-100',
    '- "feedback": 1-2 sentence advisory summary for the student and faculty mentor (plain text).',
    "Return valid JSON only.",
  ].join("\n");
}

async function scoreProjectWithGemini(
  project: ProjectItem,
  opts?: { force?: boolean },
): Promise<{ ok: true; scores: AiScores } | { ok: false; status: number; code: string; message: string }> {
  if (!opts?.force && !geminiEnabled()) {
    return {
      ok: false,
      status: 503,
      code: "ai_unavailable",
      message: "Gemini API key is not configured. Add GEMINI_API_KEY or enable Gemini in AI Providers.",
    };
  }
  const r = await geminiJson(AiScoresSchema, {
    system: "You are a university engineering project evaluator. Reply with a single JSON object and nothing else. Plain text only.",
    prompt: buildPrompt(project),
    temperature: 0.3,
    maxOutputTokens: 1024,
    timeoutMs: 40_000,
    force: opts?.force,
  });
  if (!r.ok) {
    const message =
      r.reason === "no_key" || r.reason === "http_401" || r.reason === "http_403"
        ? "Gemini API key is missing or invalid. Check GEMINI_API_KEY or AI Providers settings."
        : r.reason === "http_429"
          ? "Gemini rate limit reached. Please wait a moment and try again."
          : r.reason === "timeout"
            ? "Gemini took too long to respond. Please try again."
            : "Could not evaluate project with Gemini. Please try again.";
    return { ok: false, status: 502, code: "ai_failed", message };
  }
  const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n)));
  return {
    ok: true,
    scores: {
      architecture: clamp(r.data.architecture),
      documentation: clamp(r.data.documentation),
      codeQuality: clamp(r.data.codeQuality),
      testing: clamp(r.data.testing),
      innovation: clamp(r.data.innovation),
      feedback: cleanText(r.data.feedback, 500),
    },
  };
}

/** Runs Gemini AI project scoring or idea generation ahead of the request's database transaction. */
export async function prefetchProjectAi(
  method: string,
  segs: string[],
  rawBody: unknown,
  session: SessionPayload,
): Promise<MockResult | null> {
  if (method !== "POST" || segs[0] !== "projects" || !ROLES.has(session.role) || session.college === ALL_COLLEGES) return null;
  const who = session.sub ?? session.name;

  if (segs[1] === "ideas" && segs[2] === "generate" && segs.length === 3) {
    const p = GenerateProjectIdeasInput.safeParse(rawBody);
    if (!p.success || !(await stillActive(session))) return null;
    const rl = limited(who);
    if (!rl.ok) return tooMany(rl.retryAfter);
    const now = Date.now();
    for (const [k, v] of parkedIdeas) if (now - v.at >= TTL_MS) parkedIdeas.delete(k);
    parkedIdeas.set(ideasKeyOf(who, p.data), { at: now, result: await generateIdeasWithGemini(p.data) });
    return null;
  }

  if (segs[2] !== "ai-review" || segs.length !== 3) return null;
  const projectId = segs[1];
  if (!projectId || !(await stillActive(session))) return null;
  const rl = limited(who);
  if (!rl.ok) return tooMany(rl.retryAfter);

  const list = await withRequestContext({ scope: session.college, sub: session.sub, readOnly: true }, () =>
    listProjects(session),
  );
  const project = list.find((p) => p.id === projectId);
  if (!project) return null;

  const now = Date.now();
  for (const [k, v] of parked) if (now - v.at >= TTL_MS) parked.delete(k);
  parked.set(keyOf(who, projectId), { at: now, result: await scoreProjectWithGemini(project) });
  return null;
}

/* ───────────────────────────── project idea generator ─────────────────────────── */
const IdeasModelOut = z.object({
  concepts: z
    .array(
      z.object({
        title: z.string().trim().min(3).max(150),
        category: z.string().trim().min(1).max(80),
        problem: z.string().trim().min(10).max(600),
        novelty: z.string().trim().min(5).max(400),
        techStack: z.array(z.string().trim().min(1).max(60)).min(1).max(8),
        feasibility: z.number().min(1).max(100),
        budget: z.string().trim().min(1).max(40),
        duration: z.string().trim().min(1).max(40),
      }),
    )
    .min(1)
    .max(5),
});

type IdeasResult =
  | { ok: true; concepts: GeneratedConcept[] }
  | { ok: false; status: number; code: string; message: string };
const parkedIdeas = new Map<string, { at: number; result: IdeasResult }>();

const ideasKeyOf = (who: string, input: GenerateProjectIdeasInput) =>
  `proj-ideas:${who}:${createHash("sha256").update(JSON.stringify(input)).digest("hex")}`;

async function generateIdeasWithGemini(
  input: GenerateProjectIdeasInput,
  opts?: { force?: boolean },
): Promise<IdeasResult> {
  if (!opts?.force && !geminiEnabled()) {
    return {
      ok: false,
      status: 503,
      code: "ai_unavailable",
      message: "Gemini API key is not configured. Add GEMINI_API_KEY or enable Gemini in AI Providers.",
    };
  }

  const prompt = [
    `Stream: ${input.isMedical ? "Medical / Healthcare (NMC/CBME aligned)" : "Engineering & Technology (AICTE syllabus aligned)"}`,
    `Department: ${cleanText(input.department, 80)}`,
    `Category / Domain: ${cleanText(input.category, 80)}`,
    input.skills ? `Student skills: ${cleanText(input.skills, 300)}` : "Student skills: general department skills",
    `Target budget (INR): ₹${Math.round(input.budget)}`,
    `Team size: ${input.teamSize} students`,
    "",
    "Generate exactly 3 distinct, practical, syllabus-aligned student project concepts.",
    "For each concept return:",
    '- "title": clear project title (3-150 chars)',
    `- "category": "${cleanText(input.category, 80)}"`,
    '- "problem": concise problem statement (1-2 sentences)',
    '- "novelty": what makes the approach innovative or practical (1-2 sentences)',
    '- "techStack": 3 to 5 specific tools, libraries, frameworks, or clinical/hardware methods',
    '- "feasibility": integer 70-98',
    `- "budget": estimated cost in INR within ₹${Math.round(input.budget)} (e.g. "₹3,500")`,
    '- "duration": realistic college timeline (e.g. "8-10 weeks")',
    'Return JSON: {"concepts":[...]}',
  ].join("\n");

  const r = await geminiJson(IdeasModelOut, {
    system: "You are an experienced university project mentor. Reply with a single JSON object and nothing else. Plain text only.",
    prompt,
    temperature: 0.55,
    maxOutputTokens: 2048,
    timeoutMs: 45_000,
    force: opts?.force,
  });

  if (!r.ok) {
    const message =
      r.reason === "no_key" || r.reason === "http_401" || r.reason === "http_403"
        ? "Gemini API key is missing or invalid. Check GEMINI_API_KEY or AI Providers settings."
        : r.reason === "http_429"
          ? "Gemini rate limit reached. Please wait a moment and try again."
          : r.reason === "timeout"
            ? "Gemini took too long to respond. Please try again."
            : "Could not generate project ideas with Gemini. Please try again.";
    return { ok: false, status: 502, code: "ai_failed", message };
  }

  const now = Date.now();
  const concepts: GeneratedConcept[] = r.data.concepts.slice(0, 3).map((c, idx) => ({
    id: `idea-${idx + 1}-${now}`,
    title: cleanText(c.title, 150),
    category: cleanText(c.category, 80) || cleanText(input.category, 80),
    problem: cleanText(c.problem, 600),
    novelty: cleanText(c.novelty, 400),
    techStack: c.techStack.map((t) => cleanText(t, 60)).filter(Boolean).slice(0, 6),
    feasibility: Math.min(100, Math.max(1, Math.round(c.feasibility))),
    budget: cleanText(c.budget, 40),
    duration: cleanText(c.duration, 40),
  }));

  return { ok: true, concepts };
}

/** Returns parked or freshly generated Gemini project concepts. */
export async function runGenerateProjectIdeas(
  session: SessionPayload,
  input: GenerateProjectIdeasInput,
  opts?: { force?: boolean },
): Promise<IdeasResult> {
  const who = session.sub ?? session.name;
  const key = ideasKeyOf(who, input);
  const hit = parkedIdeas.get(key);
  parkedIdeas.delete(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.result;

  const rl = limited(who);
  if (!rl.ok) {
    return { ok: false, status: 429, code: "rate_limited", message: `Too many AI requests. Try again in ${Math.ceil(rl.retryAfter / 60)} minute(s).` };
  }
  return generateIdeasWithGemini(input, opts);
}

/** Applies the AI-suggested scores to the project without changing facultyApproved. */
export async function runProjectAiReview(
  session: SessionPayload,
  projectId: string,
  opts?: { force?: boolean },
): Promise<{ ok: true; project: ProjectItem } | { ok: false; status: number; code: string; message: string }> {
  const list = await listProjects(session);
  const project = list.find((p) => p.id === projectId);
  if (!project) return { ok: false, status: 404, code: "not_found", message: "Project not found." };
  if (session.role === "student" && project.review.facultyApproved) {
    return { ok: false, status: 409, code: "already_approved", message: "This project has already been approved by faculty." };
  }

  const who = session.sub ?? session.name;
  const key = keyOf(who, projectId);
  const hit = parked.get(key);
  parked.delete(key);

  let result: Parked["result"];
  if (hit && Date.now() - hit.at < TTL_MS) {
    result = hit.result;
  } else {
    const rl = limited(who);
    if (!rl.ok) return { ok: false, status: 429, code: "rate_limited", message: `Too many AI review requests. Try again in ${Math.ceil(rl.retryAfter / 60)} minute(s).` };
    result = await scoreProjectWithGemini(project, opts);
  }

  if (!result.ok) return result;
  const updated = await reviewProject(session, projectId, {
    architecture: result.scores.architecture,
    documentation: result.scores.documentation,
    codeQuality: result.scores.codeQuality,
    testing: result.scores.testing,
    innovation: result.scores.innovation,
    facultyFeedback: project.review.facultyFeedback || (result.scores.feedback ? `AI Advisory: ${result.scores.feedback}` : undefined),
    approve: Boolean(project.review.facultyApproved),
  });
  if (!updated) return { ok: false, status: 404, code: "not_found", message: "Project not found." };
  return { ok: true, project: updated };
}
