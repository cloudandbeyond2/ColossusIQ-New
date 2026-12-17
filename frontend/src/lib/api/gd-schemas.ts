import { z } from "zod";
import { COMM_DIMENSIONS } from "./communication-schemas";

export const MAX_GD_HISTORY = 20;

export const GdAttempt = z.object({
  id: z.string(),
  topic: z.string(),
  message: z.string(),
  wordCount: z.number().int().min(0),
  fillersFound: z.array(z.string()),
  overall: z.number().min(0).max(100),
  dimensions: z.record(z.enum(COMM_DIMENSIONS), z.number().min(0).max(100)),
  feedback: z.string(),
  at: z.string(),
});
export type GdAttempt = z.infer<typeof GdAttempt>;

export const StoredGdState = z.object({
  sessionsCount: z.number().int().min(0).default(0),
  lastTopic: z.string().default(""),
  history: z.array(GdAttempt).default([]),
  updatedAt: z.string(),
});
export type StoredGdState = z.infer<typeof StoredGdState>;
