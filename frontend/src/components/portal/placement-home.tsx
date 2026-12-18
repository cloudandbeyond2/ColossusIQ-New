"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { apiFetch } from "@/lib/api/client";
import { RoleHome } from "@/lib/api/schemas";
import { DriveOverview, packageText } from "@/lib/api/drive-schemas";
import { EmployerOverview } from "@/lib/api/employer-schemas";
import { ReadinessBoard } from "@/lib/api/learning-schemas";
import { LIVE_REFRESH_MS, PLACEMENT_KEYS } from "@/lib/placement-cache";
import { ChartCard } from "@/components/charts/chart-card";
import { InsightList, TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, EmptyState, LinkButton, toneBar } from "@/components/ui/primitives";
import { safeNextPath } from "@/lib/security/redirect";
import { cn } from "@/lib/utils";
import { DateTile, DRIVE_STATUS_META, EMPLOYER_TIER_TONE, lpa, READINESS_STATUS_TONE } from "./bespoke/placement-kit";
import { PersonAvatar, ScoreMeter, SectionTitle, StatTile } from "./bespoke/portal-kit";
import { NoticeStrip } from "./notice-strip";

/** Where each home KPI leads, and its icon. Matched on the label the server sends. */
const KPI_LINKS: Array<{ match: RegExp; href: string; icon: string }> = [
  { match: /offer/i, href: "/placement/placement-analytics", icon: "badge-check" },
  { match: /ready/i, href: "/placement/placement-board", icon: "user-check" },
  { match: /package|ctc/i, href: "/placement/placement-analytics", icon: "coins" },
  { match: /drive/i, href: "/placement/drives", icon: "calendar-check" },
  { match: /resume|ats/i, href: "/placement/placement-board", icon: "document" },
  { match: /interview/i, href: "/placement/placement-board", icon: "microphone" },
];

const QUICK_ACTIONS: Array<{ href: string; label: string; icon: string; primary?: boolean }> = [
  { href: "/placement/drives", label: "Schedule a drive", icon: "calendar-plus", primary: true },
  { href: "/placement/placement-board", label: "Readiness board", icon: "target" },
  { href: "/placement/jobs", label: "Job matching", icon: "briefcase" },
  { href: "/placement/employers", label: "Employers", icon: "building" },
];

const STATUSES = ["Placement ready", "Almost ready", "Needs work"] as const;

/** Placement Officer home: upcoming drives, what needs attention, batch readiness, top recruiters and trends. */
export function PlacementHome() {
  const home = useQuery({
    queryKey: PLACEMENT_KEYS.home,
    queryFn: () => apiFetch("/api/v1/home/placement", RoleHome),
    refetchInterval: LIVE_REFRESH_MS,
    refetchIntervalInBackground: false,
  });
  // Same keys and URLs as the Drives, Readiness Board and Employers screens, so their data is shared.
  const drives = useQuery({ queryKey: PLACEMENT_KEYS.drives, queryFn: () => apiFetch("/api/v1/drives", DriveOverview), retry: false });
  const board = useQuery({ queryKey: PLACEMENT_KEYS.board, queryFn: () => apiFetch("/api/v1/placement/board", ReadinessBoard), retry: false });
  const employers = useQuery({ queryKey: ["employers"], queryFn: () => apiFetch("/api/v1/employers", EmployerOverview), retry: false });

  if (home.isPending) return <TemplateSkeleton />;
  if (home.isError) return <LoadError error={home.error} onRetry={() => void home.refetch()} />;

  const data = home.data;
  const syncing = home.isFetching || drives.isFetching || board.isFetching || employers.isFetching;
  const [salutation, office, ...rest] = data.greeting.split(" · ");
  const college = rest.join(" · ");
  const refresh = () => {
    void home.refetch();
    void drives.refetch();
    void board.refetch();
    void employers.refetch();
  };

  const upcoming = (drives.data?.items ?? [])
    .filter((d) => d.phase !== "past" && d.status !== "Cancelled" && d.status !== "Completed")
    .sort((a, b) => a.date.localeCompare(b.date));
  const overdue = (drives.data?.items ?? []).filter((d) => d.phase === "past" && (d.status === "Open" || d.status === "Draft"));

  const rows = board.data?.rows ?? [];
  const statusCounts = STATUSES.map((s) => ({ s, n: rows.filter((r) => r.status === s).length }));
  const avgTotal = rows.length ? Math.round(rows.reduce((a, r) => a + r.total, 0) / rows.length) : 0;
  const gapCounts = new Map<string, number>();
  for (const r of rows) for (const g of r.gaps) gapCounts.set(g, (gapCounts.get(g) ?? 0) + 1);
  const topGaps = [...gapCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const byDept = [...rows.reduce((m, r) => m.set(r.department, [...(m.get(r.department) ?? []), r]), new Map<string, typeof rows>()).entries()]
    .map(([dept, list]) => ({
      dept,
      n: list.length,
      avg: Math.round(list.reduce((a, r) => a + r.total, 0) / list.length),
      ready: list.filter((r) => r.status === "Placement ready").length,
    }))
    .sort((a, b) => b.avg - a.avg);

  const topRecruiters = [...(employers.data?.items ?? [])].sort((a, b) => b.totalHires - a.totalHires || b.highestPackage - a.highestPackage).slice(0, 5);

  return (
    <div className="@container space-y-6 pb-6">
      {/* Welcome */}
      <section className="relative isolate overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="p-welcome flex flex-col gap-4 p-5 @3xl:flex-row @3xl:items-start @3xl:justify-between @xl:p-6">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-medium text-ink-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-0.5 text-brand">
                <Fi name="briefcase" /> {office ?? "Training & Placement Office"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-2.5 py-0.5 text-teal">
                <span className="size-1.5 rounded-full bg-teal" aria-hidden />
                {syncing ? "Updating" : "Live"}
              </span>
              {college ? <span className="[overflow-wrap:anywhere]">{college}</span> : null}
              {home.dataUpdatedAt ? <span>· Updated {new Date(home.dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span> : null}
            </div>
            <h1 className="text-balance text-xl font-semibold leading-tight tracking-tight text-ink [overflow-wrap:anywhere] @xl:text-2xl">{salutation}</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-2">
              Plan campus drives, track who is placement ready and keep your recruiter relationships moving.
            </p>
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

      <NoticeStrip role="placement" />

      {/* KPIs */}
      <section aria-label="Placement overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[52rem]:grid-cols-3">
        {data.kpis.map((k) => {
          const link = KPI_LINKS.find((l) => l.match.test(k.label));
          return <StatTile key={k.label} label={k.label} value={k.value} note={k.delta ?? k.hint} tone={k.tone} icon={link?.icon ?? "chart-histogram"} href={link?.href} />;
        })}
      </section>

      <nav aria-label="Dashboard sections" className="p-dashboard-nav flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1.5 shadow-card print:hidden">
        <a href="#drives">
          <Fi name="calendar-check" /> Upcoming drives <Badge tone="neutral">{upcoming.length}</Badge>
        </a>
        <a href="#attention">
          <Fi name="bell" /> Needs attention <Badge tone={data.queue.length ? "amber" : "teal"}>{data.queue.length}</Badge>
        </a>
        <a href="#readiness">
          <Fi name="target" /> Batch readiness
        </a>
        <a href="#recruiters">
          <Fi name="building" /> Top recruiters
        </a>
        <a href="#trends">
          <Fi name="chart-histogram" /> Trends
        </a>
      </nav>

      <div className="grid gap-6 @6xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* Upcoming drives */}
        <section id="drives" tabIndex={-1} className="scroll-mt-24" aria-labelledby="drives-title">
          <SectionTitle
            id="drives-title"
            title="Upcoming drives"
            subtitle={drives.data ? `${drives.data.summary.open} open for registration · ${drives.data.students} students on the readiness board` : "Next campus drives by date"}
            action={
              <LinkButton href="/placement/drives" variant="secondary" size="sm">
                All drives <Fi name="arrow-right" />
              </LinkButton>
            }
          />
          <Card className="overflow-hidden">
            {drives.isPending ? (
              <div className="h-56 animate-pulse bg-surface-2/50" />
            ) : drives.isError ? (
              <p className="px-5 py-6 text-sm text-ink-3">Drives could not be loaded right now.</p>
            ) : upcoming.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="No upcoming drives"
                  body="Schedule the next campus drive and you’ll see how many students meet its rules as soon as you save it."
                  action={
                    <LinkButton href="/placement/drives">
                      <Fi name="calendar-plus" /> Schedule a drive
                    </LinkButton>
                  }
                />
              </div>
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {upcoming.slice(0, 5).map((d) => {
                    const meta = DRIVE_STATUS_META[d.status];
                    const pool = drives.data?.students ?? 0;
                    const share = pool ? Math.round((d.eligible / pool) * 100) : 0;
                    return (
                      <li key={d.id}>
                        <Link href="/placement/drives" className="group flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-surface-2/60 @xl:px-5">
                          <DateTile iso={d.date} tone={d.status === "Draft" ? "neutral" : "brand"} />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate font-medium text-ink">{d.company}</span>
                              {d.phase === "today" ? <Badge tone="gold">Today</Badge> : null}
                              <Badge tone={meta.tone}>{d.status}</Badge>
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-ink-3">
                              {d.role} · {d.type}
                              {d.time ? ` · ${d.time}` : ""} · {packageText(d.packageMin, d.packageMax)}
                            </span>
                          </span>
                          <span className="hidden w-36 shrink-0 @3xl:block">
                            <span className="flex items-baseline justify-between text-xs text-ink-3">
                              Eligible <span className="text-sm font-semibold tabular-nums text-ink">{d.eligible}</span>
                            </span>
                            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-2">
                              <span className="block h-full rounded-full bg-teal" style={{ width: `${share}%` }} />
                            </span>
                          </span>
                          <Fi name="angle-small-right" className="text-ink-3 transition-transform group-hover:translate-x-0.5" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                {upcoming.length > 5 ? (
                  <p className="border-t border-line px-5 py-3 text-xs text-ink-3">
                    Showing the next 5 of {upcoming.length}.{" "}
                    <Link href="/placement/drives" className="font-medium text-brand">
                      See every drive
                    </Link>
                  </p>
                ) : null}
              </>
            )}
            {overdue.length ? (
              <p className="flex items-start gap-2 border-t border-amber/20 bg-amber-soft/50 px-5 py-3 text-xs text-ink-2">
                <Fi name="exclamation" className="mt-0.5 text-amber" />
                <span>
                  {overdue.length} drive{overdue.length === 1 ? " has" : "s have"} passed but {overdue.length === 1 ? "is" : "are"} still {overdue.length === 1 ? overdue[0]!.status.toLowerCase() : "open or draft"}.{" "}
                  <Link href="/placement/drives" className="font-medium text-brand">
                    Record the outcome
                  </Link>
                </span>
              </p>
            ) : null}
          </Card>
        </section>

        {/* Attention */}
        <section id="attention" tabIndex={-1} className="scroll-mt-24" aria-labelledby="attention-title">
          <SectionTitle id="attention-title" title="Needs your attention" subtitle="Next steps across the placement office" />
          <Card>
            {data.queue.length === 0 ? (
              <p className="flex items-center gap-2 px-5 py-6 text-sm text-ink-3">
                <Fi name="check-circle" className="text-teal" /> You’re all caught up.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {data.queue.map((q) => (
                  <li key={q.title}>
                    <Link href={safeNextPath(q.href, "/placement")} className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2/60">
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
        {/* Batch readiness */}
        <section id="readiness" tabIndex={-1} className="scroll-mt-24" aria-labelledby="readiness-title">
          <SectionTitle
            id="readiness-title"
            title="Batch readiness"
            subtitle={rows.length ? `${rows.length} students · average readiness ${avgTotal}/100` : "Readiness by department"}
            action={
              <LinkButton href="/placement/placement-board" variant="secondary" size="sm">
                Readiness board <Fi name="arrow-right" />
              </LinkButton>
            }
          />
          <Card className="overflow-hidden">
            {board.isPending ? (
              <div className="h-56 animate-pulse bg-surface-2/50" />
            ) : board.isError ? (
              <p className="px-5 py-6 text-sm text-ink-3">The readiness board could not be loaded right now.</p>
            ) : rows.length === 0 ? (
              <div className="p-5">
                <EmptyState title="No readiness scores yet" body="Students appear here once they have quiz marks, certificates, aptitude, mock interview or resume scores." />
              </div>
            ) : (
              <>
                <div className="border-b border-line px-5 py-4">
                  <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                    {statusCounts
                      .filter((c) => c.n > 0)
                      .map((c) => (
                        <span key={c.s} className={cn("h-full", toneBar[READINESS_STATUS_TONE[c.s] ?? "neutral"])} style={{ width: `${(c.n / rows.length) * 100}%` }} title={`${c.s}: ${c.n}`} />
                      ))}
                  </div>
                  <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-3">
                    {statusCounts.map((c) => (
                      <li key={c.s} className="inline-flex items-center gap-1.5">
                        <span className={cn("size-2 rounded-full", toneBar[READINESS_STATUS_TONE[c.s] ?? "neutral"])} aria-hidden />
                        {c.s} <span className="font-semibold tabular-nums text-ink">{c.n}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="hidden overflow-x-auto @3xl:block">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr>
                        <th scope="col" className="px-4 py-3">Department</th>
                        <th scope="col" className="px-4 py-3 text-right">Students</th>
                        <th scope="col" className="px-4 py-3">Average readiness</th>
                        <th scope="col" className="px-4 py-3 text-right">Placement ready</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {byDept.slice(0, 6).map((d) => (
                        <tr key={d.dept}>
                          <td className="max-w-64 truncate px-4 py-3 font-medium text-ink">{d.dept}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-ink-2">{d.n}</td>
                          <td className="px-4 py-3">
                            <ScoreMeter value={d.avg} suffix="" label={`${d.dept} average readiness`} />
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-ink">
                            {d.ready} <span className="text-xs text-ink-3">({Math.round((d.ready / d.n) * 100)}%)</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="divide-y divide-line @3xl:hidden">
                  {byDept.slice(0, 6).map((d) => (
                    <li key={d.dept} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{d.dept}</p>
                        <p className="text-xs text-ink-3">
                          {d.n} students · {d.ready} ready
                        </p>
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-ink">{d.avg}</span>
                    </li>
                  ))}
                </ul>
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

        {/* Top recruiters */}
        <section id="recruiters" tabIndex={-1} className="scroll-mt-24" aria-labelledby="recruiters-title">
          <SectionTitle
            id="recruiters-title"
            title="Top recruiters"
            subtitle={employers.data ? `${employers.data.summary.activePartners} active partners · ${employers.data.summary.activeMous} active MoUs` : "Companies hiring the most from campus"}
            action={
              <LinkButton href="/placement/employers" variant="secondary" size="sm">
                Employers <Fi name="arrow-right" />
              </LinkButton>
            }
          />
          <Card className="overflow-hidden">
            {employers.isPending ? (
              <div className="h-48 animate-pulse bg-surface-2/50" />
            ) : employers.isError ? (
              <p className="px-5 py-6 text-sm text-ink-3">Employers could not be loaded right now.</p>
            ) : topRecruiters.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="No employers yet"
                  body="Add your recruiter relationships to track MoUs, contacts and hiring outcomes."
                  action={
                    <LinkButton href="/placement/employers" variant="secondary">
                      <Fi name="plus" /> Add an employer
                    </LinkButton>
                  }
                />
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {topRecruiters.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                    <PersonAvatar name={e.company} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{e.company}</p>
                      <p className="truncate text-xs text-ink-3">
                        {e.totalHires} hires in 3 years · avg {lpa(e.averagePackage)}
                      </p>
                    </div>
                    <Badge tone={EMPLOYER_TIER_TONE[e.tier]}>{e.tier}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
      </div>

      {/* Trends */}
      <section id="trends" tabIndex={-1} className="scroll-mt-24 space-y-6" aria-labelledby="trends-title">
        <SectionTitle id="trends-title" title="Trends" subtitle="Offers, departments, the hiring funnel and how readiness is spread" />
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
