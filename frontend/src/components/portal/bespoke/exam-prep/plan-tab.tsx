"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, CheckCircle2, Circle, Flame, Target, TrendingDown } from "lucide-react";
import { useState } from "react";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, inputClass, Progress, Skeleton } from "@/components/ui/primitives";
import { ApiError, apiFetch } from "@/lib/api/client";
import { PrepOverview, type Target as TargetT } from "@/lib/api/exam-prep-schemas";
import { cn } from "@/lib/utils";
import { accTone, EligibilityBadge, PREP_KEY, type TabProps } from "./shared";

export const useOverview = () => useQuery({ queryKey: [...PREP_KEY, "overview"], queryFn: () => apiFetch("/api/v1/exam-prep", PrepOverview), staleTime: 0, refetchOnMount: "always" });

export function useSaveTargets() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (targets: TargetT[]) => apiFetch("/api/v1/exam-prep/targets", PrepOverview, { method: "PUT", body: { targets } }),
    onSuccess: (o) => {
      qc.setQueryData([...PREP_KEY, "overview"], o);
      void qc.invalidateQueries({ queryKey: PREP_KEY });
    },
  });
}

export function PlanTab({ start, go }: TabProps) {
  const q = useOverview();
  const save = useSaveTargets();
  const [editing, setEditing] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);

  if (q.isPending)
    return (
      <div className="space-y-4">
        <Skeleton className="h-32" />
        <Skeleton className="h-64" />
      </div>
    );
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  const current: TargetT[] = d.targets.map((t) => ({ examId: t.examId, date: t.date }));
  const top = Math.max(1, ...d.week.map((w) => w.rounds + (w.daily ? 1 : 0)));
  const weekSessions = d.week.reduce((sum, w) => sum + w.rounds + (w.daily ? 1 : 0), 0);
  const saveDate = (examId: string) =>
    save.mutate(
      current.map((t) => (t.examId === examId ? { ...t, date: date || null } : t)),
      { onSuccess: () => setEditing(null), onError: (e) => setSaveError(e instanceof ApiError ? e.message : "Could not save the date.") }
    );

  return (
    <div className="space-y-5">
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="brand">{d.profile.degree}</Badge>
              <Badge tone="neutral" className="capitalize">
                {d.profile.year}
              </Badge>
            </div>
            <h2 className="text-xl font-semibold text-ink sm:text-2xl">Your exam preparation guide</h2>
            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs sm:text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/70 px-3 py-1 font-medium text-ink">
                <Flame className={cn("h-4 w-4", d.streak.current ? "text-amber" : "text-ink-3")} aria-hidden="true" />
                {d.streak.current ? `${d.streak.current}-day streak` : "Start a streak today"}
              </span>
              <span className="rounded-full border border-line bg-surface-2/70 px-3 py-1 text-ink-2">
                Best: <strong className="font-semibold text-ink">{d.streak.longest}</strong>
              </span>
              {d.totals.accuracy !== null ? (
                <span className="rounded-full border border-line bg-surface-2/70 px-3 py-1 text-ink-2">
                  <strong className="font-semibold text-ink">{d.totals.accuracy}%</strong> accuracy ({d.totals.answered} Qs)
                </span>
              ) : null}
            </div>
          </div>

          <div className="w-full rounded-xl border border-line bg-surface-2/50 p-3.5 sm:w-auto sm:min-w-[250px]">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-ink-2">
              <span>Last 7 days</span>
              <span className="text-ink-3">{weekSessions} this week</span>
            </div>
            <div
              className="grid grid-cols-7 gap-1.5"
              role="img"
              aria-label={`Practice in the last 7 days: ${d.week.map((w) => `${w.label} ${w.rounds + (w.daily ? 1 : 0)}`).join(", ")}`}
            >
              {d.week.map((w) => {
                const n = w.rounds + (w.daily ? 1 : 0);
                return (
                  <div key={w.day} title={`${w.label}: ${n} session${n === 1 ? "" : "s"}`} className="flex flex-col items-center gap-1">
                    <span className="text-[10px] font-medium tabular-nums text-ink-3">{n || "·"}</span>
                    <div className="flex h-12 w-full items-end rounded-md border border-line/60 bg-surface p-0.5">
                      <div
                        className={cn("w-full rounded-sm transition-all", w.daily ? "bg-brand" : n ? "bg-brand/60" : "bg-transparent")}
                        style={{ height: `${n ? Math.max(20, (n / top) * 100) : 0}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-medium text-ink-3">{w.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <Card>
          <CardHeader
            title="My target exams"
            subtitle="Up to 3 targets. Add your official exam date to track countdown & readiness."
            action={
              <Button size="sm" variant="secondary" onClick={() => go("catalogue")}>
                <Target className="h-4 w-4" aria-hidden="true" /> {d.targets.length ? "Change" : "Choose exams"}
              </Button>
            }
          />
          <CardBody className="space-y-3">
            {!d.targets.length ? <EmptyState title="No target exams yet" body="Open Exams & eligibility to see which exams you qualify for and add up to three targets." /> : null}
            {saveError ? (
              <p role="alert" className="rounded-lg bg-rose-soft/50 px-3 py-2 text-sm text-rose">
                {saveError}
              </p>
            ) : null}
            {d.targets.map((t) => (
              <div key={t.examId} className="rounded-xl border border-line bg-surface-2/30 p-4 transition-colors hover:border-brand/40">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button type="button" className="text-left text-base font-semibold text-ink hover:text-brand" onClick={() => go("catalogue", { examId: t.examId })}>
                      {t.name}
                    </button>
                    <p className="mt-0.5 text-xs text-ink-3">{t.eligibilityNote}</p>
                  </div>
                  <EligibilityBadge value={t.eligibility} />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                  <CalendarDays className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
                  {editing === t.examId ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <label className="sr-only" htmlFor={`date-${t.examId}`}>
                        Exam date for {t.name}
                      </label>
                      <input id={`date-${t.examId}`} type="date" className={cn(inputClass, "h-8 w-auto")} value={date} onChange={(e) => setDate(e.target.value)} />
                      <Button size="sm" onClick={() => saveDate(t.examId)} disabled={save.isPending}>
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </span>
                  ) : (
                    <>
                      <span className="text-ink-2">
                        {t.date
                          ? `${new Date(`${t.date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · ${t.daysLeft! >= 0 ? `${t.daysLeft} days left` : "date passed"}`
                          : "No exam date set"}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditing(t.examId);
                          setDate(t.date ?? "");
                          setSaveError(null);
                        }}
                      >
                        {t.date ? "Change date" : "Set date"}
                      </Button>
                    </>
                  )}
                </div>

                <div className="mt-3 rounded-lg border border-line/70 bg-surface p-3">
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-ink-2">Readiness (from practice)</span>
                    <span className="font-semibold tabular-nums text-ink">{t.readiness === null ? "Practise to see" : `${t.readiness}/100`}</span>
                  </div>
                  <Progress value={t.readiness ?? 0} tone={t.readiness === null ? "neutral" : t.readiness >= 70 ? "teal" : t.readiness >= 45 ? "amber" : "rose"} label={`Readiness for ${t.name}`} />
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {t.sections.map((s) => (
                    <Badge key={s.name} tone={accTone(s.accuracy)}>
                      {s.name}: {s.accuracy === null ? "not practised" : `${s.accuracy}%`}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card className="h-fit">
          <CardHeader title="Today's checklist" subtitle="Small daily steps add up." />
          <CardBody className="space-y-2.5">
            {d.tasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => (t.id === "drill" && t.topicId ? start("/api/v1/exam-prep/practice", { topicId: t.topicId }, "Another drill") : go(t.tab))}
                className={cn(
                  "group flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-all",
                  t.done
                    ? "border-teal/30 bg-teal-soft/25"
                    : "border-line bg-surface hover:border-brand hover:bg-brand-soft/30",
                )}
              >
                <div className="flex min-w-0 items-start gap-3">
                  {t.done ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal" aria-label="Done" />
                  ) : (
                    <Circle className="mt-0.5 h-5 w-5 shrink-0 text-ink-3 group-hover:text-brand" aria-label="To do" />
                  )}
                  <div className="min-w-0">
                    <span className={cn("block text-sm font-medium", t.done ? "text-ink-3 line-through" : "text-ink")}>{t.title}</span>
                    <span className="mt-0.5 block text-xs text-ink-3">{t.detail}</span>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-medium text-ink-3 group-hover:text-brand">
                  {t.done ? <Badge tone="teal">Done</Badge> : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </span>
              </button>
            ))}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Weak topics" subtitle="Topics with at least 5 answers and under 70% accuracy." />
          <CardBody>
            {!d.weakTopics.length ? (
              <EmptyState title="No weak topics flagged" body="Practise a few topics and any area under 70% accuracy will appear here for quick drills." />
            ) : (
              <ul className="space-y-2">
                {d.weakTopics.map((w) => (
                  <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/50 px-3.5 py-2.5">
                    <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
                      <TrendingDown className="h-4 w-4 shrink-0 text-rose" aria-hidden="true" />
                      <span className="truncate">{w.title}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <Badge tone="rose">
                        {w.accuracy}% ({w.answered})
                      </Badge>
                      <Button size="sm" variant="secondary" onClick={() => start("/api/v1/exam-prep/practice", { topicId: w.id }, "Another drill")}>
                        Drill
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Your next 7 days" subtitle="A simple routine built from your targets and weak spots." />
          <CardBody>
            <ol className="space-y-2">
              {d.plan.map((p) => (
                <li key={p.day} className="flex flex-col gap-1 rounded-xl border border-line/70 bg-surface-2/40 px-3.5 py-2 text-sm sm:flex-row sm:items-center sm:gap-3">
                  <span className="w-16 shrink-0 text-xs font-semibold uppercase tracking-wide text-brand">{p.label}</span>
                  <span className="text-ink-2">{p.focus}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3 text-xs text-ink-3">
              <Badge tone="neutral">{d.totals.dailyTests} daily tests</Badge>
              <Badge tone="neutral">{d.totals.mocks} mocks</Badge>
              <Badge tone="neutral">{d.totals.rounds} practice rounds</Badge>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
