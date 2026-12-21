import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { geminiEnabled, geminiJson } from "@/lib/ai/gemini";
import { can } from "@/lib/auth/roles";
import type { SessionPayload } from "@/lib/auth/session";
import { CaAutofillInput, CaAutofillOutput, isAllowedSource } from "@/lib/api/exam-prep-schemas";
import { cleanText } from "@/lib/security/sanitize";
import { stillActive } from "./ai-guard";
import { EXAMS } from "./exam-catalogue";
import { todayIst } from "./exam-prep";
import { rateLimit } from "./rate-limit";
import type { MockResult } from "./router";

/*
 * AI auto-fetch for Current Affairs Desk. Given a category (and optional date), Gemini drafts a factual,
 * exam-relevant current-affairs item (headline, 2-4 sentence summary, reputable source name, optional exam tags,
 * and a 4-option MCQ). Nothing is saved here; staff review, edit if needed, and publish to students.
 */

const isProd = process.env.NODE_ENV === "production";
const VALID_EXAM_IDS = new Set(EXAMS.map((e) => e.id));

const SYSTEM = [
  "You are an expert Indian competitive-exam current-affairs editor (UPSC, SSC, TNPSC, Banking, Railways, GATE).",
  "Given a category and date, draft one factual, high-yield current-affairs item relevant to that category.",
  "Plain text only. Never include HTML, markdown, or code fences.",
  "Reply with a single JSON object and nothing else.",
].join(" ");

const ModelOut = z.object({
  headline: z.string().trim().min(10).max(140),
  summary: z.string().trim().min(20).max(600),
  sourceName: z.string().trim().max(80).default("PIB"),
  sourceUrl: z.string().trim().max(300).default(""),
  tags: z.array(z.string().trim()).max(8).default([]),
  mcq: z
    .object({
      question: z.string().trim().min(10).max(300),
      options: z.array(z.string().trim().min(1).max(120)).length(4),
      answer: z.number().int().min(0).max(3),
      explanation: z.string().trim().max(300).default(""),
    })
    .nullable()
    .default(null),
});

const clean = (s: string, max: number) =>
  cleanText(
    s
      .replace(/<\/?[a-z][^>]*>/gi, "")
      .replace(/```/g, ""),
    max,
  );

function buildPrompt(input: CaAutofillInput): string {
  const date = input.date ?? todayIst();
  const examList = EXAMS.slice(0, 14)
    .map((e) => e.id)
    .join(", ");
  return [
    `Category: ${input.category}`,
    `Reference date: ${date}`,
    "",
    "Generate one current-affairs item under this category:",
    '- "headline": concise factual headline (10-140 chars).',
    '- "summary": 2-4 factual sentences explaining what happened, why it matters, and key exam facts (20-600 chars).',
    '- "sourceName": reputable Indian or official source name (e.g. "PIB", "The Hindu", "RBI", "ISRO", "Indian Express").',
    '- "sourceUrl": "" (leave empty string unless you know an exact official https URL).',
    `- "tags": 1 to 4 relevant exam IDs chosen strictly from: ${examList}`,
    '- "mcq": {"question":"...","options":["...","...","...","..."],"answer":0,"explanation":"..."} with 4 distinct options and answer index 0-3.',
    "Return valid JSON only.",
  ].join("\n");
}

export type CaAutofillResult =
  | { ok: true; data: CaAutofillOutput }
  | { ok: false; status: number; code: string; message: string };

/** Calls Gemini to draft a current-affairs item for a category. */
export async function draftCurrentAffairsByCategory(
  input: CaAutofillInput,
  opts?: { force?: boolean },
): Promise<CaAutofillResult> {
  if (!opts?.force && !geminiEnabled()) {
    return {
      ok: false,
      status: 503,
      code: "ai_unavailable",
      message: "Gemini API key is not configured. Add GEMINI_API_KEY or enable Gemini in AI Providers.",
    };
  }

  const r = await geminiJson(ModelOut, {
    system: SYSTEM,
    prompt: buildPrompt(input),
    temperature: 0.4,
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
            : "Could not fetch current-affairs item with Gemini. Please try again.";
    return { ok: false, status: 502, code: "ai_failed", message };
  }

  const headline = clean(r.data.headline, 140);
  const summary = clean(r.data.summary, 600);
  const sourceName = clean(r.data.sourceName, 80);
  const rawUrl = r.data.sourceUrl.trim();
  const sourceUrl = rawUrl && isAllowedSource(rawUrl) ? rawUrl : "";
  const tags = [...new Set(r.data.tags)].filter((t) => VALID_EXAM_IDS.has(t)).slice(0, 8);

  let mcq: CaAutofillOutput["mcq"] = null;
  if (r.data.mcq) {
    const q = clean(r.data.mcq.question, 300);
    const opts4 = r.data.mcq.options.map((o) => clean(o, 120));
    const distinct = new Set(opts4.map((o) => o.toLowerCase())).size === 4;
    if (q.length >= 10 && opts4.every((o) => o.length >= 1) && distinct) {
      mcq = {
        question: q,
        options: opts4,
        answer: Math.min(3, Math.max(0, Math.round(r.data.mcq.answer))),
        explanation: clean(r.data.mcq.explanation, 300),
      };
    }
  }

  if (headline.length < 10 || summary.length < 20) {
    return {
      ok: false,
      status: 502,
      code: "ai_failed",
      message: "Gemini returned incomplete current-affairs details. Please try again.",
    };
  }

  return {
    ok: true,
    data: { headline, summary, sourceName, sourceUrl, tags, mcq },
  };
}

/* ───────────────────────────── before the transaction ─────────────────────────── */
type Parked = { at: number; result: CaAutofillResult };
const parked = new Map<string, Parked>();
const TTL_MS = 10 * 60_000;

const keyOf = (who: string, input: CaAutofillInput) =>
  `ca-ai:${who}:${createHash("sha256").update(JSON.stringify(input)).digest("hex")}`;

function park(key: string, result: CaAutofillResult) {
  const now = Date.now();
  for (const [k, v] of parked) if (now - v.at >= TTL_MS) parked.delete(k);
  parked.set(key, { at: now, result });
}

const limited = (who: string) => rateLimit(`ca-ai:${who}`, isProd ? 30 : 200, 3_600_000);
const tooMany = (retryAfter: number): MockResult => ({
  status: 429,
  body: {
    error: {
      code: "rate_limited",
      message: `Too many AI fetch requests. Try again in ${Math.ceil(retryAfter / 60)} minute(s).`,
    },
  },
});

/** Runs the Gemini call ahead of the request's database transaction and parks the result for the dispatcher. */
export async function prefetchCurrentAffairsAi(
  method: string,
  segs: string[],
  rawBody: unknown,
  session: SessionPayload,
): Promise<MockResult | null> {
  if (method !== "POST" || segs[0] !== "current-affairs" || segs[1] !== "autofill" || segs.length !== 2) return null;
  if (!session.mfa || !can(session.role, "prep:publish")) return null;
  const p = CaAutofillInput.safeParse(rawBody);
  if (!p.success || !(await stillActive(session))) return null;
  const who = session.sub ?? session.name;
  const rl = limited(who);
  if (!rl.ok) return tooMany(rl.retryAfter);
  park(keyOf(who, p.data), await draftCurrentAffairsByCategory(p.data));
  return null;
}

/** Returns the parked AI result for this request, or runs a fresh call when prefetch did not run. */
export async function aiCurrentAffairsAutofill(
  session: SessionPayload,
  input: CaAutofillInput,
): Promise<CaAutofillResult | { ok: false; limited: MockResult }> {
  const who = session.sub ?? session.name;
  const key = keyOf(who, input);
  const hit = parked.get(key);
  if (hit) {
    parked.delete(key);
    return hit.result;
  }
  const rl = limited(who);
  if (!rl.ok) return { ok: false, limited: tooMany(rl.retryAfter) };
  return draftCurrentAffairsByCategory(input);
}
