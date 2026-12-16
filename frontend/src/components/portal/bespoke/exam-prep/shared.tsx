"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Badge, Button } from "@/components/ui/primitives";
import type { Eligibility, TaskTab } from "@/lib/api/exam-prep-schemas";

export const PREP_KEY = ["exam-prep"] as const;
export type Tab = "plan" | "syllabus" | TaskTab;

/** How a tab asks for a test: the endpoint that starts it, its body and the label for "go again". */
export type StartTest = (path: string, body?: unknown, againLabel?: string) => void;
export interface TabProps {
  start: StartTest;
  go: (tab: Tab, opts?: { examId?: string }) => void;
  /** Opens a topic's study notes. */
  study: (topicId: string) => void;
}

const ELIGIBILITY: Record<Eligibility, { label: string; tone: "teal" | "sky" | "amber" | "neutral" }> = {
  eligible: { label: "Eligible", tone: "teal" },
  "eligible-final-year": { label: "Can apply now", tone: "sky" },
  "not-yet": { label: "Not yet eligible", tone: "neutral" },
  "check-notification": { label: "Check notification", tone: "amber" },
};
export function EligibilityBadge({ value }: { value: Eligibility }) {
  const e = ELIGIBILITY[value];
  return <Badge tone={e.tone}>{e.label}</Badge>;
}

export const accTone = (a: number | null) => (a === null ? "neutral" : a >= 75 ? "teal" : a >= 50 ? "amber" : "rose");

/** Client-side pagination + Show all / Show less state for long lists. */
export function usePagedList<T>(items: T[], pageSize: number) {
  const [page, setPage] = useState(1);
  const [showAll, setShowAll] = useState(false);

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = showAll ? 0 : (safePage - 1) * pageSize;
  const visible = showAll ? items : items.slice(startIdx, startIdx + pageSize);

  return {
    visible,
    total,
    startNum: total ? startIdx + 1 : 0,
    endNum: showAll ? total : Math.min(total, startIdx + pageSize),
    page: safePage,
    totalPages,
    showAll,
    needsPaging: total > pageSize,
    setPage,
    toggleShowAll: () => {
      setShowAll((v) => !v);
      setPage(1);
    },
  };
}

/** Responsive pagination bar with Prev / Next and Show all / Show less toggle. */
export function PagerBar({
  total,
  startNum,
  endNum,
  page,
  totalPages,
  showAll,
  needsPaging,
  setPage,
  toggleShowAll,
  itemLabel = "items",
}: ReturnType<typeof usePagedList<unknown>> & { itemLabel?: string }) {
  if (!needsPaging) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs text-ink-3">
      <span>
        {showAll ? `Showing all ${total} ${itemLabel}` : `Showing ${startNum}–${endNum} of ${total} ${itemLabel}`}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {!showAll ? (
          <>
            <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page">
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" /> Prev
            </Button>
            <span className="px-1.5 font-medium tabular-nums text-ink-2">
              {page} / {totalPages}
            </span>
            <Button size="sm" variant="ghost" disabled={page >= totalPages} onClick={() => setPage(page + 1)} aria-label="Next page">
              Next <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </>
        ) : null}
        <Button size="sm" variant="secondary" onClick={toggleShowAll}>
          {showAll ? "Show less" : `Show all (${total})`}
        </Button>
      </div>
    </div>
  );
}
