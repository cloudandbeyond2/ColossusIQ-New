import { z } from "zod";

export const PassportTone = z.enum(["brand", "teal", "gold", "sky", "amber", "neutral"]);
export type PassportTone = z.infer<typeof PassportTone>;

export const PassportSection = z.object({
  id: z.enum(["academics", "skills", "projects", "certificates", "activities", "career"]),
  title: z.string(),
  tag: z.string(),
  meta: z.string(),
  description: z.string(),
  tone: PassportTone,
  progress: z.number().min(0).max(100),
  href: z.string(),
  moduleLabel: z.string(),
});
export type PassportSection = z.infer<typeof PassportSection>;

export const PassportOverview = z.object({
  sections: z.array(PassportSection),
});
export type PassportOverview = z.infer<typeof PassportOverview>;
