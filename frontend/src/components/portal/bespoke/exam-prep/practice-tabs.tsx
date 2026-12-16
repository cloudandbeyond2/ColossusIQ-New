"use client";

import { useQuery } from "@tanstack/react-query";
import { BookOpenText, CheckCircle2, Clock, Flame, Search, Timer } from "lucide-react";
import { useMemo, useState } from "react";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, inputClass, Progress, Skeleton } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api/client";
import { DailyStatus, EnglishHome, GROUP_LABEL, MockList, TopicList } from "@/lib/api/exam-prep-schemas";
import { cn } from "@/lib/utils";
import { accTone, PagerBar, PREP_KEY, type TabProps, usePagedList } from "./shared";

const Loading = () => (
  <div className="space-y-4">
    <Skeleton className="h-32" />
    <Skeleton className="h-64" />
  </div>
);

/* ───────────────────────────── daily aptitude test ───────────────────────────── */
export function DailyTab({ start }: TabProps) {
  const q = useQuery({ queryKey: [...PREP_KEY, "daily"], queryFn: () => apiFetch("/api/v1/exam-prep/daily", DailyStatus), staleTime: 0, refetchOnMount: "always" });
  if (q.isPending) return <Loading />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6">
        <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
          <div className="space-y-2.5">
            <Badge tone="brand">
              {new Date(`${d.date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
            </Badge>
            <h2 className="text-xl font-semibold text-ink sm:text-2xl">Daily aptitude test</h2>
            <p className="max-w-2xl text-sm text-ink-2">
              {d.questions} questions in {d.minutes} minutes across quantitative aptitude, reasoning and English. Everyone in your college gets the same daily paper.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs sm:text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/70 px-3 py-1 font-medium text-ink">
                <Flame className={cn("h-4 w-4", d.streak.current ? "text-amber" : "text-ink-3")} aria-hidden="true" />
                {d.streak.current ? `${d.streak.current}-day test streak` : "No streak yet"}
              </span>
              <span className="rounded-full border border-line bg-surface-2/70 px-3 py-1 text-ink-2">
                Best: <strong className="font-semibold text-ink">{d.streak.longest}</strong>
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface-2/50 p-5 text-center md:min-w-[230px]">
            {d.done ? (
              <div className="space-y-2">
                <CheckCircle2 className="mx-auto h-10 w-10 text-teal" aria-hidden="true" />
                <p className="font-semibold text-ink">Done for today</p>
                {d.last ? (
                  <div className="flex flex-wrap justify-center gap-1.5">
                    <Badge tone="teal">
                      {d.last.score}/{d.last.max} · {d.last.percentage}%
                    </Badge>
                    {d.last.percentile !== null ? <Badge tone="brand">Top {100 - d.last.percentile}%</Badge> : null}
                  </div>
                ) : null}
                <p className="text-xs text-ink-3">A new test opens at midnight.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs font-medium text-ink-3">
                  {d.questions} Qs · {d.minutes} min
                </p>
                <Button size="lg" className="w-full" onClick={() => start("/api/v1/exam-prep/daily/start")}>
                  <Timer className="h-5 w-5" aria-hidden="true" /> Start today&apos;s test
                </Button>
              </div>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Last 14 days" subtitle="Your score in each daily test." />
        <CardBody>
          <div className="flex items-end gap-2 overflow-x-auto pb-1" role="img" aria-label={`Daily test scores: ${d.history.map((h) => `${h.label} ${h.percentage ?? "missed"}`).join(", ")}`}>
            {d.history.map((h) => (
              <div key={h.day} title={`${h.label}: ${h.percentage !== null ? `${h.percentage}%` : "Not attempted"}`} className="flex w-9 shrink-0 flex-col items-center gap-1.5">
                <span className="text-[10px] font-medium tabular-nums text-ink-3">{h.percentage !== null ? `${h.percentage}%` : "·"}</span>
                <div className="flex h-24 w-full items-end rounded-lg border border-line/60 bg-surface-2/60 p-0.5">
                  {h.percentage !== null ? (
                    <div className={cn("w-full rounded-md transition-all", h.percentage >= 70 ? "bg-teal" : h.percentage >= 40 ? "bg-amber" : "bg-rose")} style={{ height: `${Math.max(8, h.percentage)}%` }} />
                  ) : null}
                </div>
                <span className="text-[10px] font-medium text-ink-3">{h.label}</span>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

/* ───────────────────────────── topic practice ───────────────────────────── */
export function PracticeTab({ start, study }: TabProps) {
  const q = useQuery({ queryKey: [...PREP_KEY, "topics"], queryFn: () => apiFetch("/api/v1/exam-prep/topics", TopicList), staleTime: 0, refetchOnMount: "always" });
  const [search, setSearch] = useState("");
  const [familyFilter, setFamilyFilter] = useState<string>("all");

  const familyNames = useMemo(() => (q.data?.families ?? []).map((f) => f.family), [q.data]);

  const families = useMemo(() => {
    if (!q.data) return [];
    const term = search.trim().toLowerCase();
    return q.data.families
      .filter((f) => familyFilter === "all" || f.family === familyFilter)
      .map((f) => ({
        ...f,
        topics: term ? f.topics.filter((t) => `${t.title} ${f.family}`.toLowerCase().includes(term)) : f.topics,
      }))
      .filter((f) => f.topics.length > 0);
  }, [q.data, search, familyFilter]);

  if (q.isPending) return <Loading />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;

  return (
    <div className="space-y-5">
      <Card className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-ink-2">Study a topic&apos;s notes, then take a 10-question drill with explanations. Your accuracy updates weak topics, syllabus and readiness.</p>
          <div className="relative w-full shrink-0 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
            <input
              aria-label="Search practice topics"
              className={cn(inputClass, "pl-9")}
              placeholder="Search topics…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        {familyNames.length > 1 ? (
          <div className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0" role="tablist" aria-label="Topic categories">
            <button
              type="button"
              role="tab"
              aria-selected={familyFilter === "all"}
              onClick={() => setFamilyFilter("all")}
              className={cn(
                "shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                familyFilter === "all" ? "bg-brand text-white" : "bg-surface-2 text-ink-2 hover:bg-line",
              )}
            >
              All categories
            </button>
            {familyNames.map((name) => (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={familyFilter === name}
                onClick={() => setFamilyFilter(familyFilter === name ? "all" : name)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  familyFilter === name ? "bg-brand text-white" : "bg-surface-2 text-ink-2 hover:bg-line",
                )}
              >
                {name}
              </button>
            ))}
          </div>
        ) : null}
      </Card>

      {!families.length ? <EmptyState title="No matching topics" body="Try another search term or category filter." /> : null}

      {families.map((f) => (
        <TopicFamilyCard key={f.family} family={f} start={start} study={study} />
      ))}
    </div>
  );
}

function TopicFamilyCard({
  family,
  start,
  study,
}: {
  family: TopicList["families"][number];
  start: TabProps["start"];
  study: TabProps["study"];
}) {
  const pager = usePagedList(family.topics, 6);

  return (
    <Card>
      <CardHeader title={family.family} action={<Badge tone="neutral">{family.topics.length} topics</Badge>} />
      <CardBody className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {pager.visible.map((t) => (
            <div key={t.id} className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-surface-2/30 p-3.5 transition-colors hover:border-brand/40">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">{t.title}</p>
                  <p className="mt-0.5 text-xs text-ink-3">
                    {t.items}
                    {t.answered ? ` · ${t.answered} answered` : ""}
                  </p>
                </div>
                {t.accuracy !== null ? <Badge tone={accTone(t.accuracy)}>{t.accuracy}%</Badge> : null}
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-line/60 pt-2.5">
                <Button size="sm" variant="secondary" onClick={() => study(t.id)}>
                  Study notes
                </Button>
                <Button size="sm" variant="primary" onClick={() => start("/api/v1/exam-prep/practice", { topicId: t.id }, "Another drill")}>
                  Practise
                </Button>
              </div>
            </div>
          ))}
        </div>
        <PagerBar {...pager} itemLabel="topics" />
      </CardBody>
    </Card>
  );
}

/* ───────────────────────────── practice mocks ───────────────────────────── */
export function MocksTab({ start }: TabProps) {
  const q = useQuery({ queryKey: [...PREP_KEY, "mocks"], queryFn: () => apiFetch("/api/v1/exam-prep/mocks", MockList), staleTime: 0, refetchOnMount: "always" });
  const [all, setAll] = useState(false);
  const historyPager = usePagedList(q.data?.history ?? [], 5);

  if (q.isPending) return <Loading />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;
  const mocks = [...q.data.mocks].sort((a, b) => Number(b.isTarget) - Number(a.isTarget));
  const defaultMocks = mocks.filter((m) => m.isTarget || m.attempts > 0).length ? mocks.filter((m) => m.isTarget || m.attempts > 0) : mocks.slice(0, 6);
  const shown = all ? mocks : defaultMocks;
  const canToggleMocks = mocks.length > defaultMocks.length;
  return (
    <div className="space-y-5">
      <Card className="flex items-start gap-3 border-brand/20 bg-brand-soft/20 p-4 text-sm text-ink-2">
        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
        <p>Every mock follows the exam&apos;s real sections and marking, including negative marking. Choose a <strong>short mock</strong> (up to 10 questions per section, time scaled) for daily practice, or a <strong>full-length mock</strong> with the real paper&apos;s size and time before the exam.</p>
      </Card>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((m) => (
          <Card key={m.examId} className={cn("flex flex-col p-5 transition-colors", m.isTarget && "border-brand/50 ring-2 ring-brand/20")}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-base font-semibold text-ink">{m.name}</p>
                <p className="text-xs text-ink-3">{GROUP_LABEL[m.group]}</p>
              </div>
              {m.isTarget ? <Badge tone="brand">Target</Badge> : null}
            </div>
            <div className="mt-3 flex flex-1 flex-wrap content-start gap-1.5">
              <Badge tone={m.negative ? "amber" : "teal"}>{m.negative ? "Negative marking" : "No negative marking"}</Badge>
              <Badge tone="neutral">{m.attempts ? `${m.attempts} attempt${m.attempts > 1 ? "s" : ""} · best ${m.best}%` : "Not attempted yet"}</Badge>
            </div>
            <div className="mt-4 grid gap-2 border-t border-line pt-3.5 sm:grid-cols-2">
              <Button size="sm" variant="secondary" className="w-full" onClick={() => start(`/api/v1/exam-prep/mocks/${encodeURIComponent(m.examId)}/start`, { length: "short" }, "Take another mock")}>
                Short · {m.questions} Qs · {m.minutes}m
              </Button>
              <Button size="sm" className="w-full" onClick={() => start(`/api/v1/exam-prep/mocks/${encodeURIComponent(m.examId)}/start`, { length: "full" }, "Take another full mock")}>
                Full · {m.full.questions} Qs · {m.full.minutes}m
              </Button>
            </div>
          </Card>
        ))}
      </div>
      {canToggleMocks ? (
        <div className="text-center">
          <Button variant="secondary" onClick={() => setAll((v) => !v)}>
            {all ? "Show less" : `Show all ${mocks.length} exams`}
          </Button>
        </div>
      ) : null}
      <Card>
        <CardHeader title="Your recent mocks" />
        <CardBody className="space-y-3">
          {!q.data.history.length ? (
            <EmptyState title="No mocks yet" body="Take your first practice mock to see your scores here." />
          ) : (
            <>
              <ul className="divide-y divide-line">
                {historyPager.visible.map((h) => (
                  <li key={h.at} className="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                    <span className="font-medium text-ink">
                      {h.name} <span className="font-normal text-xs text-ink-3">· {new Date(h.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                    </span>
                    <span className="flex w-full items-center gap-2 sm:w-48">
                      <Progress value={Math.max(0, h.percentage)} tone={h.percentage >= 60 ? "teal" : h.percentage >= 35 ? "amber" : "rose"} label={`${h.name} score`} />
                      <span className="w-11 shrink-0 text-right font-medium tabular-nums text-ink">{h.percentage}%</span>
                    </span>
                  </li>
                ))}
              </ul>
              <PagerBar {...historyPager} itemLabel="attempts" />
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

/* ───────────────────────────── English ───────────────────────────── */
export function EnglishTab({ start }: TabProps) {
  const q = useQuery({ queryKey: [...PREP_KEY, "english"], queryFn: () => apiFetch("/api/v1/exam-prep/english", EnglishHome), staleTime: 0, refetchOnMount: "always" });
  if (q.isPending) return <Loading />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;
  const w = q.data.word;
  return (
    <div className="space-y-5">
      <Card className="border-brand/20 bg-gradient-to-br from-surface to-brand-soft/20 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="brand">
            <BookOpenText className="h-3.5 w-3.5" aria-hidden="true" /> Word of the day
          </Badge>
        </div>
        <p className="mt-2.5 text-2xl font-semibold text-ink sm:text-3xl">{w.word}</p>
        <p className="mt-1 max-w-2xl text-sm text-ink-2 sm:text-base">{w.meaning}</p>
        <div className="mt-3.5 flex flex-wrap gap-2 text-sm">
          {w.synonym ? <Badge tone="teal">Similar: {w.synonym}</Badge> : null}
          {w.antonym ? <Badge tone="rose">Opposite: {w.antonym}</Badge> : null}
        </div>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {q.data.kinds.map((k) => (
          <Card key={k.id} className="flex flex-col p-5 transition-colors hover:border-brand/40">
            <div className="flex items-start justify-between gap-2">
              <p className="text-base font-semibold text-ink">{k.title}</p>
              {k.accuracy !== null ? <Badge tone={accTone(k.accuracy)}>{k.accuracy}%</Badge> : null}
            </div>
            <p className="mt-1.5 flex-1 text-sm text-ink-2">{k.description}</p>
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3">
              <span className="text-xs text-ink-3">{k.accuracy !== null ? `${k.answered} answered` : "Not tried yet"}</span>
              <Button size="sm" variant="secondary" onClick={() => start("/api/v1/exam-prep/english/rounds", { kind: k.id }, "Another round")}>
                Start round
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
