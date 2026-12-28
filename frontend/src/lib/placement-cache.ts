import type { QueryClient } from "@tanstack/react-query";

// A drive's publication status affects both job feeds as well as the placement dashboard.
export const PLACEMENT_KEYS = {
  drives: ["drives"],
  jobs: ["placement-jobs-overview"],
  studentJobs: ["jobs-overview"],
  board: ["placement-board"],
  analytics: ["module", "placement-analytics"],
  home: ["home", "placement"],
} as const;

/** Modules whose numbers move while the page is open (new quiz attempts, drive updates), so they re-check on their own. */
export const LIVE_MODULES: ReadonlySet<string> = new Set(["placement-analytics", "career", "readiness", "group-discussion"]);

export const LIVE_REFRESH_MS = 30_000;

export function refreshPlacement(qc: QueryClient): void {
  for (const queryKey of Object.values(PLACEMENT_KEYS)) void qc.invalidateQueries({ queryKey });
}
