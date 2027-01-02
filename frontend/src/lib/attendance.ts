/** Attendance rules shared by the register screen and the API. */

export type AttendanceMark = "Present" | "Absent" | "Late" | "OD";

export const ATTENDANCE_PERIODS = [
  { period: 1, time: "09:00 - 10:00" },
  { period: 2, time: "10:00 - 11:00" },
  { period: 3, time: "11:15 - 12:15" },
  { period: 4, time: "13:15 - 14:15" },
  { period: 5, time: "14:15 - 15:15" },
] as const;

export const periodTime = (period: number): string | undefined => ATTENDANCE_PERIODS.find((p) => p.period === period)?.time;

/** A new register starts with everyone present; marks from an earlier class never carry over. */
export const newRegister = (students: ReadonlyArray<{ id: string }>): Record<string, AttendanceMark> =>
  Object.fromEntries(students.map((s) => [s.id, "Present" as const]));

/** The calendar day in India (UTC is still on the previous day until 05:30 IST). */
export const istToday = (now = Date.now()): string => new Date(now + 5.5 * 3_600_000).toISOString().slice(0, 10);
