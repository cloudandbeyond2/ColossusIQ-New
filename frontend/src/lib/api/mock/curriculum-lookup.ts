import "server-only";
import { cleanText } from "@/lib/security/sanitize";
import { curriculumStore, type CurriculumRow } from "./curriculum-store";

export interface CurriculumCourseMatch {
  programme: string;
  regulation: string;
  status: CurriculumRow["status"];
  code: string;
  title: string;
  units: Array<{ title: string; topics: string; hours: number }>;
  outcomes: string[];
  textbooks: string[];
}

const normCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const normTitle = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Looks up a course's syllabus (units, topics, course outcomes, textbooks) from Curriculum Studio.
 * Prioritizes Published curricula over Drafts, and ignores Archived curricula.
 */
export async function findCurriculumCourseSyllabus(courseQuery: string): Promise<CurriculumCourseMatch | null> {
  const q = cleanText(courseQuery, 200);
  if (!q) return null;

  const firstToken = normCode(q.split(/\s+/)[0] ?? "");
  const qNorm = normTitle(q);
  const qWithoutCode = normTitle(q.replace(/^[A-Za-z]{2,5}\d{2,5}\s*[-:·]?\s*/, ""));

  let rows: CurriculumRow[];
  try {
    rows = await curriculumStore().list();
  } catch {
    return null;
  }

  const ordered = [
    ...rows.filter((r) => r.status === "Published"),
    ...rows.filter((r) => r.status === "Draft"),
  ];

  // 1. Exact course code match first
  if (firstToken.length >= 3) {
    for (const row of ordered) {
      const hit = row.data.courses.find((c) => normCode(c.code) === firstToken);
      if (hit && (hit.units.length > 0 || hit.outcomes.length > 0)) {
        return {
          programme: row.programme,
          regulation: row.regulation,
          status: row.status,
          code: hit.code,
          title: hit.title,
          units: hit.units,
          outcomes: hit.outcomes,
          textbooks: hit.textbooks,
        };
      }
    }
  }

  // 2. Title match fallback
  const needle = qWithoutCode.length >= 4 ? qWithoutCode : qNorm;
  if (needle.length >= 4) {
    for (const row of ordered) {
      const hit = row.data.courses.find((c) => {
        const t = normTitle(c.title);
        return t === needle || t.includes(needle) || needle.includes(t);
      });
      if (hit && (hit.units.length > 0 || hit.outcomes.length > 0)) {
        return {
          programme: row.programme,
          regulation: row.regulation,
          status: row.status,
          code: hit.code,
          title: hit.title,
          units: hit.units,
          outcomes: hit.outcomes,
          textbooks: hit.textbooks,
        };
      }
    }
  }

  return null;
}

/** Formats a CurriculumCourseMatch into a concise prompt context block. */
export function formatSyllabusContext(match: CurriculumCourseMatch, unitsLabel?: string): string {
  const lines: string[] = [
    `Approved Curriculum Reference: ${match.programme} (${match.regulation}) — ${match.code} ${match.title}`,
  ];

  if (match.units.length > 0) {
    lines.push("Syllabus Units:");
    match.units.forEach((u, idx) => {
      const num = idx + 1;
      if (unitsLabel) {
        const want12 = /1\s*[–-]\s*2/i.test(unitsLabel);
        const want34 = /3\s*[–-]\s*4/i.test(unitsLabel);
        if (want12 && num > 2) return;
        if (want34 && (num < 3 || num > 4)) return;
      }
      lines.push(`- Unit ${num}: ${cleanText(u.title, 120)}${u.topics ? ` — Topics: ${cleanText(u.topics, 400)}` : ""}`);
    });
  }

  if (match.outcomes.length > 0) {
    lines.push("Course Outcomes:");
    match.outcomes.forEach((co, idx) => {
      lines.push(`- CO${idx + 1}: ${cleanText(co, 200)}`);
    });
  }

  return lines.join("\n");
}
