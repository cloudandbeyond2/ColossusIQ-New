import { z } from "zod";

/** Shared contracts for the dynamic Communication Lab module (/student/communication). */

export const COMM_MODES = [
  "Presentation",
  "Public Speaking",
  "Workplace Email",
  "Workplace Conversation",
] as const;
export const CommMode = z.enum(COMM_MODES);
export type CommMode = z.infer<typeof CommMode>;

export const COMM_DIMENSIONS = [
  "Grammar & Syntax",
  "Vocabulary & Terminology",
  "Fluency & Pacing",
  "Structure (STAR format)",
  "Filler Word Control",
] as const;

export const MAX_COMM_HISTORY = 20;

export const CommScoreDimension = z.object({
  name: z.string(),
  score: z.number().min(0).max(100),
  target: z.number().min(0).max(100),
});
export type CommScoreDimension = z.infer<typeof CommScoreDimension>;

export const CommPrompt = z.object({
  id: z.string(),
  mode: CommMode,
  title: z.string(),
  prompt: z.string(),
  tip: z.string(),
  targetWords: z.number().int().min(20).max(500),
});
export type CommPrompt = z.infer<typeof CommPrompt>;

export const CommPracticeAttempt = z.object({
  id: z.string(),
  mode: CommMode,
  promptTitle: z.string(),
  promptText: z.string(),
  responseText: z.string(),
  wordCount: z.number().int().min(1),
  durationSec: z.number().int().min(0).nullable(),
  overall: z.number().min(0).max(100),
  dimensions: z.record(z.string(), z.number().min(0).max(100)),
  fillersFound: z.array(z.string()),
  feedback: z.string(),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  improvedSample: z.string().nullable(),
  aiScored: z.boolean(),
  createdAt: z.string(),
});
export type CommPracticeAttempt = z.infer<typeof CommPracticeAttempt>;

export const StoredCommState = z.object({
  history: z.array(CommPracticeAttempt).default([]),
  activeDays: z.array(z.string()).default([]),
  updatedAt: z.string(),
});
export type StoredCommState = z.infer<typeof StoredCommState>;

export const CommOverview = z.object({
  studentName: z.string(),
  department: z.string(),
  headline: z.string(),
  overall: z.number().min(0).max(100),
  hasActivity: z.boolean(),
  aiLive: z.boolean(),
  streakDays: z.number().int().min(0),
  sessionsCount: z.number().int().min(0),
  signalsUsed: z.array(z.string()),
  dimensions: z.array(CommScoreDimension),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  plan: z.array(z.string()),
  prompts: z.array(CommPrompt),
  history: z.array(CommPracticeAttempt),
});
export type CommOverview = z.infer<typeof CommOverview>;

export const SubmitCommPracticeBody = z
  .object({
    mode: CommMode,
    promptTitle: z.string().trim().min(2, "Pick or enter a topic title").max(160),
    promptText: z.string().trim().min(5).max(800),
    responseText: z
      .string()
      .trim()
      .min(20, "Write or dictate at least 20 characters so we can evaluate your communication.")
      .max(4000, "Keep your response under 4,000 characters."),
    durationSec: z.number().int().min(0).max(3600).optional(),
  })
  .strict();
export type SubmitCommPracticeBody = z.infer<typeof SubmitCommPracticeBody>;
