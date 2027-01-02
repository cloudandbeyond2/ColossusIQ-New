import { z } from "zod";
import { istToday, periodTime, type AttendanceMark } from "@/lib/attendance";

const isRealDay = (v: string) => {
  const t = Date.parse(`${v}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};

/**
 * A saved register. Counts, percentage, absentees and the class time are worked out here from the marks and the
 * period; any such figures sent by the client are ignored. Text limits match the database columns.
 */
export const AttendanceInput = z
  .object({
    sectionId: z.string({ required_error: "Choose a class section." }).trim().min(1, "Choose a class section.").max(100),
    section: z.string().trim().max(120).default(""),
    courseCode: z.string().trim().max(32).default(""),
    courseTitle: z.string().trim().max(150).default(""),
    date: z
      .string({ required_error: "Choose the class date." })
      .refine(isRealDay, "Choose a valid class date.")
      .refine((v) => v <= istToday(), "Attendance cannot be marked for a future date."),
    period: z.number().default(1).refine((p) => periodTime(p) !== undefined, "Choose a valid period."),
    topicTaught: z.string().trim().max(255, "Keep the topic under 255 characters.").default(""),
    records: z
      .array(
        z.object({
          studentId: z.string().max(64).default(""),
          rollNo: z.string().trim().min(1, "Every student needs a roll number.").max(50),
          name: z.string().trim().max(120).default(""),
          status: z.enum(["Present", "Absent", "Late", "OD"], { message: "Mark each student Present, Absent, Late or OD." }),
          remark: z.string().trim().max(255).optional(),
        }),
        { required_error: "There are no students to mark in this section." },
      )
      .min(1, "There are no students to mark in this section.")
      .refine((rs) => new Set(rs.map((r) => r.rollNo)).size === rs.length, "A student appears more than once in this register."),
  })
  .transform((a) => {
    const count = (s: AttendanceMark) => a.records.filter((r) => r.status === s).length;
    const absentCount = count("Absent");
    const totalStudents = a.records.length;
    return {
      ...a,
      topicTaught: a.topicTaught || "Lecture Topic",
      timeSlot: periodTime(a.period)!,
      totalStudents,
      presentCount: count("Present"),
      absentCount,
      lateCount: count("Late"),
      odCount: count("OD"),
      attendancePercent: Math.round(((totalStudents - absentCount) / totalStudents) * 100),
      absentRolls: a.records.filter((r) => r.status === "Absent").map((r) => r.rollNo),
    };
  });
