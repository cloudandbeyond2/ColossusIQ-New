"use client";

import { useQuery } from "@tanstack/react-query";
import { Bot, School, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, inputClass, Progress, Skeleton } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api/client";
import { Syllabus, type TopicStatus } from "@/lib/api/exam-prep-schemas";
import { cn } from "@/lib/utils";
import { useOverview } from "./plan-tab";
import { PagerBar, PREP_KEY, type TabProps, usePagedList } from "./shared";

const STATUS: Record<TopicStatus, { label: string; tone: "neutral" | "sky" | "amber" | "teal" }> = {
  "not-started": { label: "Not started", tone: "neutral" },
  studied: { label: "Studied", tone: "sky" },
  practised: { label: "Practised", tone: "amber" },
  strong: { label: "Strong", tone: "teal" },
};

/** Syllabus tracker: every topic of an exam with its study notes, practice and status. */
export function SyllabusTab({ start, study, examId }: TabProps & { examId: string | null }) {
  const overview = useOverview();
  const firstTarget = overview.data?.targets[0]?.examId ?? null;
  const [picked, setPicked] = useState<string | null>(examId);
  const [statusFilter, setStatusFilter] = useState<TopicStatus | "all">("all");
  const [search, setSearch] = useState("");

  const id = picked ?? firstTarget ?? "ssc-cgl";
  const q = useQuery({ queryKey: [...PREP_KEY, "syllabus", id], queryFn: () => apiFetch(`/api/v1/exam-prep/syllabus/${encodeURIComponent(id)}`, Syllabus), staleTime: 0, refetchOnMount: "always" });

  const filteredSections = useMemo(() => {
    if (!q.data) return [];
    const term = search.trim().toLowerCase();
    return q.data.sections
      .map((sec) => ({
        ...sec,
        topics: sec.topics.filter(
          (t) =>
            (statusFilter === "all" || t.status === statusFilter) &&
            (!term || t.title.toLowerCase().includes(term)),
        ),
      }))
      .filter((sec) => sec.topics.length > 0);
  }, [q.data, statusFilter, search]);

  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  const exams = [...d.exams].sort((a, b) => Number(b.isTarget) - Number(a.isTarget));
  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6">
        <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr] lg:items-end">
          <div>
            <label htmlFor="syllabus-exam" className="block text-xs font-medium uppercase tracking-wide text-ink-3">
              Syllabus for
            </label>
            <select id="syllabus-exam" className={cn(inputClass, "mt-1.5 w-full sm:max-w-sm")} value={id} onChange={(e) => setPicked(e.target.value)}>
              {exams.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                  {e.isTarget ? " (target)" : ""}
                </option>
              ))}
            </select>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-line/70 bg-surface-2/40 p-3">
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="font-medium text-ink-2">Syllabus covered</span>
                  <span className="font-semibold tabular-nums text-ink">{d.coverage}%</span>
                </div>
                <Progress value={d.coverage} label="Syllabus covered" />
              </div>
              <div className="rounded-xl border border-line/70 bg-surface-2/40 p-3">
                <div className="mb-1.5 flex justify-between text-xs">
                  <span className="font-medium text-ink-2">Topics strong</span>
                  <span className="font-semibold tabular-nums text-ink">{d.mastery}%</span>
                </div>
                <Progress value={d.mastery} tone="teal" label="Topics strong" />
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
              <input
                aria-label="Filter syllabus topics"
                className={cn(inputClass, "pl-9")}
                placeholder="Filter topics…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by topic status">
              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  statusFilter === "all" ? "bg-brand text-white" : "bg-surface-2 text-ink-2 hover:bg-line",
                )}
              >
                All
              </button>
              {(Object.keys(STATUS) as TopicStatus[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === s ? "all" : s)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                    statusFilter === s ? "bg-brand text-white" : "bg-surface-2 text-ink-2 hover:bg-line",
                  )}
                >
                  {STATUS[s].label}: {d.counts[s]}
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="mt-4 border-t border-line pt-3 text-xs text-ink-3">
          Study a topic&apos;s notes, then practise it. A topic becomes strong at 75% accuracy over 10 or more answers.
        </p>
      </Card>

      {!filteredSections.length ? (
        <EmptyState title="No matching topics" body="Clear the search text or status filter to view the full syllabus." />
      ) : null}

      {filteredSections.map((sec) => (
        <SyllabusSectionCard key={sec.name} section={sec} start={start} study={study} />
      ))}
    </div>
  );
}

function SyllabusSectionCard({
  section,
  start,
  study,
}: {
  section: Syllabus["sections"][number];
  start: TabProps["start"];
  study: TabProps["study"];
}) {
  const pager = usePagedList(section.topics, 6);

  return (
    <Card>
      <CardHeader
        title={section.name}
        subtitle={`${section.questions} questions in the real paper`}
        action={<Badge tone="neutral">{section.topics.length} topics</Badge>}
      />
      <CardBody className="p-0">
        <ul className="divide-y divide-line">
          {pager.visible.map((t) => (
            <li key={t.id} className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2/40 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                  <span>{t.title}</span>
                  {t.custom ? <Badge tone="brand">Added by your college</Badge> : null}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
                  <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>
                  <span>{t.answered ? `${t.accuracy}% of ${t.answered} answers` : "No answers yet"}</span>
                  {t.notes === "faculty" ? (
                    <span className="inline-flex items-center gap-1 text-teal">
                      <School className="h-3.5 w-3.5" aria-hidden="true" /> faculty notes
                    </span>
                  ) : t.notes === "ai" ? (
                    <span className="inline-flex items-center gap-1 text-amber">
                      <Bot className="h-3.5 w-3.5" aria-hidden="true" /> AI notes
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => study(t.id)}>
                  Study
                </Button>
                <Button size="sm" variant="primary" onClick={() => start("/api/v1/exam-prep/practice", { topicId: t.id }, "Another drill")}>
                  Practise
                </Button>
              </div>
            </li>
          ))}
        </ul>
        {pager.needsPaging ? (
          <div className="px-4 pb-3.5">
            <PagerBar {...pager} itemLabel="topics" />
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
