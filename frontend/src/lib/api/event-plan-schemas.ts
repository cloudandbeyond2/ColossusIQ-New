import { z } from "zod";

/** Shared by the browser and the server: the Event Generator's saved blueprints. */
export const SavedEventPlan = z.object({
  id: z.string(),
  plan: z.record(z.string(), z.unknown()),
  createdByName: z.string(),
  updatedAt: z.string(),
  /** The author, the Principal and the Super Admin may change or delete a plan. */
  canEdit: z.boolean(),
});
export type SavedEventPlan = z.infer<typeof SavedEventPlan>;

export const SavedEventPlans = z.object({ plans: z.array(SavedEventPlan) });
export type SavedEventPlans = z.infer<typeof SavedEventPlans>;

export const EVENT_CATEGORIES = ["Hackathon", "Workshop", "Seminar", "Cultural", "Sports", "Alumni", "Social service"] as const;

/** A blueprint as the generator builds it. Extra keys (agenda, budget lines, promotion copy...) are kept as sent. */
export const EventPlanBody = z.object({
  plan: z
    .object({
      title: z.string().trim().min(2).max(160),
      category: z.enum(EVENT_CATEGORIES),
      status: z.enum(["Draft", "Published"]).default("Draft"),
    })
    .passthrough(),
});

/** Input sent by the Event Generator UI to synthesize a blueprint with Gemini. */
export const EventPlanGenerateInput = z.object({
  title: z.string().trim().max(160).optional().default(""),
  category: z.enum(EVENT_CATEGORIES),
  department: z.string().trim().max(120).optional().default(""),
  audience: z.number().int().min(10).max(20000).default(100),
  duration: z.string().trim().min(1).max(60).default("1 Day"),
  date: z.string().trim().max(32).optional().default(""),
  startTime: z.string().trim().max(16).optional().default("09:00"),
  venue: z.string().trim().max(120).optional().default(""),
  budget: z.number().int().min(1000).max(10000000).default(50000),
  brief: z.string().trim().max(2000).optional().default(""),
});
export type EventPlanGenerateInput = z.infer<typeof EventPlanGenerateInput>;

export const EventPlanGenerateOutput = z.object({
  model: z.string(),
  plan: z.record(z.string(), z.unknown()),
});
export type EventPlanGenerateOutput = z.infer<typeof EventPlanGenerateOutput>;
