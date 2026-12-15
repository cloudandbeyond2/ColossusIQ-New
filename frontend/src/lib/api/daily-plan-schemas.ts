import { z } from "zod";
import { Tone } from "./schemas";

/** Shared Zod contracts between browser and server for the dynamic Daily Routine module. */

export const DAILY_BLOCK_CATEGORIES = [
  "Class",
  "Lab",
  "Study",
  "Revision",
  "Assignment",
  "Project",
  "Exam",
  "Club",
  "Sports",
  "Career",
  "Wellness",
  "Break",
  "Event",
  "Custom",
] as const;

export const DailyBlockCategory = z.enum(DAILY_BLOCK_CATEGORIES);
export type DailyBlockCategory = z.infer<typeof DailyBlockCategory>;

export const DailyBlockSource = z.enum([
  "timetable",
  "calendar",
  "study-plan",
  "assignment",
  "project",
  "club",
  "sport",
  "event",
  "wellness",
  "career",
  "custom",
]);
export type DailyBlockSource = z.infer<typeof DailyBlockSource>;

export const DailyRoutineBlock = z.object({
  id: z.string().min(1).max(80),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  durationMin: z.number().int().min(5).max(480),
  title: z.string().min(1).max(200),
  subtitle: z.string().max(240).optional(),
  tag: DailyBlockCategory,
  tone: Tone,
  source: DailyBlockSource,
  done: z.boolean(),
  custom: z.boolean().default(false),
  href: z.string().max(120).optional(),
  studyTaskId: z.string().max(40).optional(),
});
export type DailyRoutineBlock = z.infer<typeof DailyRoutineBlock>;

export const DailyRoutineDay = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  label: z.string(),
  shortLabel: z.string(),
  isWeekend: z.boolean(),
  isHoliday: z.boolean(),
  holidayName: z.string().optional(),
  examToday: z.string().optional(),
  items: z.array(DailyRoutineBlock),
});
export type DailyRoutineDay = z.infer<typeof DailyRoutineDay>;

export const DailyPlanPreferences = z
  .object({
    wakeTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default("06:30"),
    sleepTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default("22:30"),
    studyGoalHours: z.coerce.number().int().min(1).max(8).default(3),
    includeWellness: z.boolean().default(true),
    includeCareer: z.boolean().default(true),
  })
  .strict();
export type DailyPlanPreferences = z.infer<typeof DailyPlanPreferences>;

export const DailyPlanSummary = z.object({
  todayTotal: z.number().int().min(0),
  todayDone: z.number().int().min(0),
  todayMinutes: z.number().int().min(0),
  pendingAssignments: z.number().int().min(0),
  nextExam: z
    .object({
      title: z.string(),
      daysAway: z.number().int().min(0),
      date: z.string(),
    })
    .nullable(),
  studyPlanTasksToday: z.number().int().min(0),
  activeProjectName: z.string().nullable(),
  joinedClubsCount: z.number().int().min(0),
  registeredSportsCount: z.number().int().min(0),
  weakestTopic: z
    .object({
      topic: z.string(),
      subject: z.string(),
      mastery: z.number(),
    })
    .nullable(),
  sourcesSynced: z.array(z.string()),
});
export type DailyPlanSummary = z.infer<typeof DailyPlanSummary>;

export const DailyPlanOverview = z.object({
  todayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  nowTime: z.string().regex(/^\d{2}:\d{2}$/),
  generatedAt: z.string(),
  student: z.object({
    name: z.string(),
    department: z.string(),
    semester: z.number().int(),
    degree: z.string(),
  }),
  preferences: DailyPlanPreferences,
  days: z.array(DailyRoutineDay),
  summary: DailyPlanSummary,
  tips: z.array(z.string()),
});
export type DailyPlanOverview = z.infer<typeof DailyPlanOverview>;

export const ToggleDailyBlockBody = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    blockId: z.string().min(1).max(80),
    done: z.boolean(),
    studyTaskId: z.string().max(40).optional(),
  })
  .strict();
export type ToggleDailyBlockBody = z.infer<typeof ToggleDailyBlockBody>;

export const CreateCustomBlockBody = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter time in HH:MM (24-hour) format"),
    durationMin: z.coerce.number().int().min(10, "At least 10 minutes").max(480, "At most 8 hours"),
    title: z.string().trim().min(2, "Enter a title").max(160),
    subtitle: z.string().trim().max(200).optional(),
    category: DailyBlockCategory.default("Custom"),
  })
  .strict();
export type CreateCustomBlockBody = z.infer<typeof CreateCustomBlockBody>;

export const UpdateCustomBlockBody = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    id: z.string().min(1).max(80),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter time in HH:MM (24-hour) format").optional(),
    durationMin: z.coerce.number().int().min(10).max(480).optional(),
    title: z.string().trim().min(2).max(160).optional(),
    subtitle: z.string().trim().max(200).optional(),
    category: DailyBlockCategory.optional(),
  })
  .strict();
export type UpdateCustomBlockBody = z.infer<typeof UpdateCustomBlockBody>;

export const RemoveBlockBody = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    blockId: z.string().min(1).max(80),
    custom: z.boolean().optional(),
  })
  .strict();
export type RemoveBlockBody = z.infer<typeof RemoveBlockBody>;
