"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import { ReadinessBoard, StaffQuizRow } from "@/lib/api/learning-schemas";
import { EarlyWarningData, RoleHome, type EarlyWarningStudent, type Tone } from "@/lib/api/schemas";
import { LIVE_REFRESH_MS, PLACEMENT_KEYS } from "@/lib/placement-cache";
import { ChartCard } from "@/components/charts/chart-card";
import { InsightList, TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, EmptyState, LinkButton, toneBar, toneForStatus } from "@/components/ui/primitives";
import { safeNextPath } from "@/lib/security/redirect";
import { cn } from "@/lib/utils";
import { READINESS_STATUS_TONE } from "./bespoke/placement-kit";
import { PersonAvatar, ScoreMeter, SectionTitle, StatTile } from "./bespoke/portal-kit";
import { NoticeStrip } from "./notice-strip";

/** Where each home KPI leads, and its icon. Matched on the label the server sends. */
const KPI_LINKS: Array<{ match: RegExp; href: string; icon: string }> = [
  { match: /student/i, href: "/hod/students", icon: "graduation-cap" },
  { match: /pass/i, href: "/hod/department-academics", icon: "badge-check" },
  { match: /readiness/i, href: "/hod/placement-board", icon: "target" },
  { match: /faculty/i, href: "/hod/department-faculty", icon: "users-alt" },
];

const QUICK_ACTIONS: Array<{ href: string; label: string; icon: string; primary?: boolean }> = [
  { href: "/hod/early-warning", label: "Review at-risk students", icon: "triangle-warning", primary: true },
  { href: "/hod/department-faculty", label: "Faculty", icon: "users-alt" },
  { href: "/hod/department-academics", label: "Academic performance", icon: "chart-histogram" },
  { href: "/hod/department-skills", label: "Skill gaps", icon: "chart-line-up" },
  { href: "/hod/quiz-builder", label: "Create a quiz", icon: "clipboard-list" },
];

const RISK_TONE: Record<EarlyWarningStudent["riskLevel"], Tone> = { Critical: "rose", Moderate: "amber", Watchlist: "sky", "Low Risk": "teal" };
const RISK_ORDER: Record<EarlyWarningStudent["riskLevel"], number> = { Critical: 0, Moderate: 1, Watchlist: 2, "Low Risk": 3 };
const READINESS = ["Placement ready", "Almost ready", "Needs work"] as const;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Head of Department home: students who need support, what is waiting on the HOD, quiz results, readiness and trends. */
export function HodHome() {
  const home = useQuery({
    queryKey: ["home", "hod"],
    queryFn: () => apiFetch("/api/v1/home/hod", RoleHome),
    refetchInterval: LIVE_REFRESH_MS,
    refetchIntervalInBackground: false,
  });
  // Same keys and URLs as the Early Warning, Quiz Builder and Readiness Board screens, so their data is shared.
  const early = useQuery({ queryKey: ["early-warning", "All Departments", "All Levels", ""], queryFn: () => apiFetch("/api/v1/early-warning", EarlyWarningData), retry: false });
  const quizzes = useQuery({ queryKey: ["quizzes"], queryFn: () => apiFetch("/api/v1/quizzes", z.array(StaffQuizRow)), retry: false });
  const board = useQuery({ queryKey: PLACEMENT_KEYS.board, queryFn: () => apiFetch("/api/v1/placement/board", ReadinessBoard), retry: false });

  if (home.isPending) return <TemplateSkeleton />;
  if (home.isError) return <LoadError error={home.error} onRetry={() => void home.refetch()} />;

  const data = home.data;
  const syncing = home.isFetching || early.isFetching || quizzes.isFetching || board.isFetching;
  const [salutation, ...rest] = data.greeting.split(" · ");
  const office = rest.join(" · ");
  const refresh = () => {
    void home.refetch();
    void early.refetch();
    void quizzes.refetch();
    void board.refetch();
  };

  // The shared lists can cover the whole college, so narrow them to this HOD's department when it is known.
  const dept = data.department;
  const inDept = (d: string) => !dept || same(d, dept);

  const flagged = (early.data?.students ?? [])
    .filter((s) => inDept(s.department) && s.riskLevel !== "Low Risk" && s.reviewStatus !== "Resolved")
    .sort((a, b) => RISK_ORDER[a.riskLevel] - RISK_ORDER[b.riskLevel] || a.overallScore - b.overallScore);

  const results = (quizzes.data ?? [])
    .filter((q) => inDept(q.department) && q.students > 0)
    .sort((a, b) => a.passRate - b.passRate || a.average - b.average);

  const rows = (board.data?.rows ?? []).filter((r) => inDept(r.department));
  const counts = READINESS.map((s) => ({ s, n: rows.filter((r) => r.status === s).length }));
  const avgTotal = rows.length ? Math.round(rows.reduce((a, r) => a + r.total, 0) / rows.length) : 0;
  const gapCounts = new Map<string, number>();
  for (const r of rows) for (const g of r.gaps) gapCounts.set(g, (gapCounts.get(g) ?? 0) + 1);
  const topGaps = [...gapCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

  return (
    <div className="@container space-y-6 pb-6">
      {/* Welcome */}
      <section className="relative isolate overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="p-welcome flex flex-col gap-4 p-5 @3xl:flex-row @3xl:items-start @3xl:justify-between @xl:p-6">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-medium text-ink-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-0.5 text-brand">
                <Fi name="school" /> {office || "Head of Department"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-2.5 py-0.5 text-teal">
                <span className="size-1.5 rounded-full bg-teal" aria-hidden />
                {syncing ? "Updating" : "Live"}
              </span>
              {home.dataUpdatedAt ? <span>Updated {new Date(home.dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span> : null}
            </div>
            <h1 className="text-balance text-xl font-semibold leading-tight tracking-tight text-ink [overflow-wrap:anywhere] @xl:text-2xl">{salutation}</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-2">See who needs support, how courses are performing and what is waiting for your review.</p>
          </div>
          <Button variant="secondary" size="sm" onClick={refresh} disabled={syncing} className="shrink-0 self-start" aria-label="Refresh dashboard data">
            <Fi name="refresh" className={cn(syncing && "animate-spin")} /> {syncing ? "Syncing…" : "Refresh"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3.5 @xl:px-6">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-ink-3">Quick actions</span>
          {QUICK_ACTIONS.map((a) => (
            <LinkButton key={a.href} href={a.href} variant={a.primary ? "primary" : "secondary"} size="sm">
              <Fi name={a.icon} /> {a.label}
            </LinkButton>
          ))}
        </div>
      </section>

      <NoticeStrip role="hod" />

      {/* KPIs */}
      <section aria-label="Department overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-4">
        {data.kpis.map((k) => {
          const link = KPI_LINKS.find((l) => l.match.test(k.label));
          return <StatTile key={k.label} label={k.label} value={k.value} note={k.delta ?? k.hint} tone={k.tone} icon={link?.icon ?? "chart-histogram"} href={link?.href} />;
        })}
      </section>

      <nav aria-label="Dashboard sections" className="p-dashboard-nav flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1.5 shadow-card print:hidden">
        <a href="#support">
          <Fi name="triangle-warning" /> Students to support {early.data ? <Badge tone={flagged.length ? "amber" : "teal"}>{flagged.length}</Badge> : null}
        </a>
        <a href="#attention">
          <Fi name="bell" /> Waiting for you <Badge tone="neutral">{data.queue.length}</Badge>
        </a>
        <a href="#results">
          <Fi name="clipboard-list" /> Quiz results
        </a>
        <a href="#readiness">
          <Fi name="target" /> Placement readiness
        </a>
        <a href="#trends">
          <Fi name="chart-histogram" /> Trends
        </a>
      </nav>

      <div className="grid gap-6 @6xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* Students to support */}
        <section id="support" tabIndex={-1} className="min-w-0 scroll-mt-24" aria-labelledby="support-title">
          <SectionTitle
            id="support-title"
            title="Students to support"
            subtitle="Open early-warning cases, highest risk first"
            action={
              <LinkButton href="/hod/early-warning" variant="secondary" size="sm">
                All cases <Fi name="arrow-right" />
              </LinkButton>
            }
          />
          <Card className="overflow-hidden">
            {early.isPending ? (
              <div className="h-56 animate-pulse bg-surface-2/50" />
            ) : early.isError ? (
              <p className="px-5 py-6 text-sm text-ink-3">Early-warning cases could not be loaded right now.</p>
            ) : flagged.length === 0 ? (
              <p className="flex items-center gap-2 px-5 py-6 text-sm text-ink-3">
                <Fi name="check-circle" className="text-teal" /> No open cases. Students appear here when their results show signs of difficulty.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {flagged.slice(0, 5).map((s) => (
                    <li key={s.id}>
                      <Link href="/hod/early-warning" className="group flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-surface-2/60 @xl:px-5">
                        <PersonAvatar name={s.studentName} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-medium text-ink">{s.studentName}</span>
                            <Badge tone={RISK_TONE[s.riskLevel]}>{s.riskLevel}</Badge>
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-ink-3">
                            {s.rollNo} · {s.reviewStatus}
                            {s.assignedMentor ? ` · ${s.assignedMentor}` : ""}
                          </span>
                        </span>
                        <span className="hidden w-36 shrink-0 @3xl:block">
                          <span className="mb-1 block text-xs text-ink-3">Overall score</span>
                          <ScoreMeter value={s.overallScore} label={`${s.studentName} overall score`} />
                        </span>
                        <Fi name="angle-small-right" className="text-ink-3 transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </li>
                  ))}
                </ul>
                {flagged.length > 5 ? (
                  <p className="border-t border-line px-5 py-3 text-xs text-ink-3">
                    Showing 5 of {flagged.length}.{" "}
                    <Link href="/hod/early-warning" className="font-medium text-brand">
                      See every case
                    </Link>
                  </p>
                ) : null}
              </>
            )}
          </Card>
        </section>

        {/* Waiting for you */}
        <section id="attention" tabIndex={-1} className="min-w-0 scroll-mt-24" aria-labelledby="attention-title">
          <SectionTitle id="attention-title" title="Waiting for you" subtitle="Reviews and approvals in your department" />
          <Card>
            {data.queue.length === 0 ? (
              <p className="flex items-center gap-2 px-5 py-6 text-sm text-ink-3">
                <Fi name="check-circle" className="text-teal" /> You’re all caught up.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {data.queue.map((q) => (
                  <li key={q.title}>
                    <Link href={safeNextPath(q.href, "/hod")} className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2/60">
                      <span className={cn("h-9 w-1 shrink-0 rounded-full", toneBar[q.tone])} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-ink">{q.title}</span>
                        <span className="mt-0.5 block text-xs text-ink-3">{q.meta}</span>
                      </span>
                      <Fi name="angle-small-right" className="text-ink-3 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
      </div>

      <div className="grid gap-6 @6xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* Quiz results */}
        <section id="results" tabIndex={-1} className="min-w-0 scroll-mt-24" aria-labelledby="results-title">
          <SectionTitle
            id="results-title"
            title="Quiz results"
            subtitle="Lowest pass rate first, so you see the courses that need help"
            action={
              <LinkButton href="/hod/quiz-builder" variant="secondary" size="sm">
                All quizzes <Fi name="arrow-right" />
              </LinkButton>
            }
          />
          <Card className="overflow-hidden">
            {quizzes.isPending ? (
              <div className="h-56 animate-pulse bg-surface-2/50" />
            ) : quizzes.isError ? (
              <p className="px-5 py-6 text-sm text-ink-3">Quiz results could not be loaded right now.</p>
            ) : results.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="No quiz results yet"
                  body="Results appear here once students in your department attempt a published quiz."
                  action={
                    <LinkButton href="/hod/quiz-builder" variant="secondary">
                      <Fi name="plus" /> Create a quiz
                    </LinkButton>
                  }
                />
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto @3xl:block">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr>
                        <th scope="col" className="px-4 py-3">Quiz</th>
                        <th scope="col" className="px-4 py-3 text-right">Students</th>
                        <th scope="col" className="px-4 py-3 text-right">Average</th>
                        <th scope="col" className="px-4 py-3">Pass rate</th>
                        <th scope="col" className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {results.slice(0, 6).map((q) => (
                        <tr key={q.id}>
                          <td className="max-w-72 px-4 py-3">
                            <p className="truncate font-medium text-ink">{q.title}</p>
                            <p className="truncate text-xs text-ink-3">{q.course}</p>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-ink-2">{q.students}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-ink-2">{q.average}%</td>
                          <td className="px-4 py-3">
                            <ScoreMeter value={q.passRate} label={`${q.title} pass rate`} />
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={toneForStatus(q.status)}>{q.status}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="divide-y divide-line @3xl:hidden">
                  {results.slice(0, 6).map((q) => (
                    <li key={q.id} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{q.title}</p>
                        <p className="truncate text-xs text-ink-3">
                          {q.students} student{q.students === 1 ? "" : "s"} · average {q.average}%
                        </p>
                      </div>
                      <span className="text-right text-sm font-semibold tabular-nums text-ink">
                        {q.passRate}%<span className="block text-[11px] font-normal text-ink-3">passed</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </section>

        {/* Readiness */}
        <section id="readiness" tabIndex={-1} className="min-w-0 scroll-mt-24" aria-labelledby="readiness-title">
          <SectionTitle
            id="readiness-title"
            title="Placement readiness"
            subtitle={rows.length ? `${rows.length} students · average ${avgTotal}/100` : "Readiness of your department"}
            action={
              <LinkButton href="/hod/placement-board" variant="secondary" size="sm">
                Board <Fi name="arrow-right" />
              </LinkButton>
            }
          />
          <Card className="overflow-hidden">
            {board.isPending ? (
              <div className="h-48 animate-pulse bg-surface-2/50" />
            ) : board.isError ? (
              <p className="px-5 py-6 text-sm text-ink-3">Readiness scores could not be loaded right now.</p>
            ) : rows.length === 0 ? (
              <div className="p-5">
                <EmptyState title="No readiness scores yet" body="Students appear here once they have quiz marks, certificates, aptitude, mock interview or resume scores." />
              </div>
            ) : (
              <>
                <div className="px-5 py-4">
                  <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                    {counts
                      .filter((c) => c.n > 0)
                      .map((c) => (
                        <span key={c.s} className={cn("h-full", toneBar[READINESS_STATUS_TONE[c.s] ?? "neutral"])} style={{ width: `${(c.n / rows.length) * 100}%` }} />
                      ))}
                  </div>
                  <ul className="mt-3.5 space-y-2 text-sm">
                    {counts.map((c) => (
                      <li key={c.s} className="flex items-center gap-2 text-ink-2">
                        <span className={cn("size-2 rounded-full", toneBar[READINESS_STATUS_TONE[c.s] ?? "neutral"])} aria-hidden />
                        <span className="flex-1">{c.s}</span>
                        <span className="font-semibold tabular-nums text-ink">{c.n}</span>
                        <span className="w-10 text-right text-xs tabular-nums text-ink-3">{Math.round((c.n / rows.length) * 100)}%</span>
                      </li>
                    ))}
                  </ul>
                </div>
                {topGaps.length ? (
                  <div className="border-t border-line px-5 py-3.5">
                    <p className="eyebrow mb-2">Most common gaps</p>
                    <ul className="flex flex-wrap gap-1.5">
                      {topGaps.map(([g, n]) => (
                        <li key={g} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/60 px-2.5 py-1 text-xs text-ink-2">
                          {g} <span className="font-semibold tabular-nums text-ink">{n}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            )}
          </Card>
        </section>
      </div>

      {/* Trends */}
      <section id="trends" tabIndex={-1} className="scroll-mt-24 space-y-6" aria-labelledby="trends-title">
        <SectionTitle id="trends-title" title="Trends" subtitle="Pass rates by course and how ready the department is for placement" />
        <div className="grid gap-6 @5xl:grid-cols-2">
          {data.charts.map((c) => (
            <ChartCard key={c.title} spec={c} />
          ))}
        </div>
        <InsightList insights={data.insights} />
      </section>
    </div>
  );
}
