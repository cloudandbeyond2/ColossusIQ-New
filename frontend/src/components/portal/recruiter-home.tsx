"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { apiFetch } from "@/lib/api/client";
import { RoleHome } from "@/lib/api/schemas";
import { InterviewsOverview, RECRUITER_STAGES, ShortlistsOverview } from "@/lib/api/recruiter-schemas";
import { ChartCard } from "@/components/charts/chart-card";
import { InsightList, TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, buttonClass, Card, EmptyState, LinkButton, toneBar } from "@/components/ui/primitives";
import { safeNextPath } from "@/lib/security/redirect";
import { cn } from "@/lib/utils";
import { CandidateAvatar, INTERVIEW_STATUS_META, SectionTitle, STAGE_META, StatTile } from "./bespoke/recruiter-kit";
import { NoticeStrip } from "./notice-strip";

/** Where each home KPI leads, and its icon. Matched on the label the server sends. */
const KPI_LINKS: Array<{ match: RegExp; href: string; icon: string }> = [
  { match: /profile|talent|candidate/i, href: "/recruiter/talent-search", icon: "users-alt" },
  { match: /shortlist/i, href: "/recruiter/shortlists", icon: "square-kanban" },
  { match: /interview/i, href: "/recruiter/recruiter-interviews", icon: "calendar-clock" },
  { match: /offer|hire/i, href: "/recruiter/shortlists", icon: "envelope" },
];

const QUICK_ACTIONS: Array<{ href: string; label: string; icon: string; primary?: boolean }> = [
  { href: "/recruiter/talent-search", label: "Find talent", icon: "search", primary: true },
  { href: "/recruiter/shortlists", label: "Shortlists", icon: "square-kanban" },
  { href: "/recruiter/recruiter-interviews", label: "Interviews", icon: "calendar-clock" },
];

/** Recruiter home: live pipeline, today's panels and what needs attention, built from the recruiter's own data. */
export function RecruiterHome() {
  const home = useQuery({
    queryKey: ["home", "recruiter"],
    queryFn: () => apiFetch("/api/v1/home/recruiter", RoleHome),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const pipeline = useQuery({
    queryKey: ["recruiter-shortlists", "All"],
    queryFn: () => apiFetch("/api/v1/recruiter/shortlists", ShortlistsOverview),
  });
  const interviews = useQuery({
    queryKey: ["recruiter-interviews", "all"],
    queryFn: () => apiFetch("/api/v1/recruiter/interviews", InterviewsOverview),
  });

  if (home.isPending) return <TemplateSkeleton />;
  if (home.isError) return <LoadError error={home.error} onRetry={() => void home.refetch()} />;

  const data = home.data;
  const syncing = home.isFetching || pipeline.isFetching || interviews.isFetching;
  const [greetingLine, workspace] = data.greeting.split(" · ");
  const refresh = () => {
    void home.refetch();
    void pipeline.refetch();
    void interviews.refetch();
  };

  const shortlists = pipeline.data?.shortlists ?? [];
  const stageCounts = RECRUITER_STAGES.map((stage) => ({ stage, count: shortlists.filter((s) => s.stage === stage).length }));
  const pipelineTotal = shortlists.length;
  const upcoming = (interviews.data?.interviews ?? []).filter((i) => i.status === "Scheduled" || i.status === "Rescheduled" || i.status === "In Progress");
  const awaitingFeedback = (interviews.data?.interviews ?? []).filter((i) => i.status === "Completed" && i.recommendation === "Pending Evaluation").length;

  return (
    <div className="@container space-y-6 pb-6">
      {/* Welcome */}
      <section className="relative isolate overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="p-welcome flex flex-col gap-4 p-5 @3xl:flex-row @3xl:items-start @3xl:justify-between @xl:p-6">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-medium text-ink-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-0.5 text-brand">
                <Fi name="briefcase" /> {data.department ?? "Talent Acquisition"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-2.5 py-0.5 text-teal">
                <span className="size-1.5 rounded-full bg-teal" aria-hidden />
                {syncing ? "Updating" : "Live"}
              </span>
              {home.dataUpdatedAt ? <span>Updated {new Date(home.dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span> : null}
            </div>
            <h1 className="text-balance text-xl font-semibold leading-tight tracking-tight text-ink [overflow-wrap:anywhere] @xl:text-2xl">{greetingLine}</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-2">
              {workspace ? `${workspace}. ` : ""}Find verified students, move shortlisted candidates through each stage and keep interview feedback up to date.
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

      <NoticeStrip role="recruiter" />

      {/* KPIs */}
      <section aria-label="Hiring overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[60rem]:grid-cols-4">
        {data.kpis.map((k) => {
          const link = KPI_LINKS.find((l) => l.match.test(k.label));
          return <StatTile key={k.label} label={k.label} value={k.value} note={k.delta ?? k.hint} tone={k.tone} icon={link?.icon ?? "chart-histogram"} href={link?.href} />;
        })}
      </section>

      <nav aria-label="Dashboard sections" className="p-dashboard-nav flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1.5 shadow-card print:hidden">
        <a href="#pipeline">
          <Fi name="square-kanban" /> Pipeline <Badge tone="neutral">{pipelineTotal}</Badge>
        </a>
        <a href="#interviews">
          <Fi name="calendar-clock" /> Upcoming interviews <Badge tone={upcoming.length ? "brand" : "neutral"}>{upcoming.length}</Badge>
        </a>
        <a href="#follow-ups">
          <Fi name="bell" /> Follow-ups <Badge tone={data.queue.length ? "amber" : "teal"}>{data.queue.length}</Badge>
        </a>
        <a href="#trends">
          <Fi name="chart-histogram" /> Talent trends
        </a>
      </nav>

      <div className="grid gap-6 @6xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* Pipeline */}
        <section id="pipeline" tabIndex={-1} className="scroll-mt-24" aria-labelledby="pipeline-title">
          <SectionTitle
            id="pipeline-title"
            title="Hiring pipeline"
            subtitle="Shortlisted candidates by stage, across every requisition"
            action={
              <LinkButton href="/recruiter/shortlists" variant="secondary" size="sm">
                Open shortlists <Fi name="arrow-right" />
              </LinkButton>
            }
          />
          <Card className="overflow-hidden">
            {pipeline.isPending ? (
              <div className="h-56 animate-pulse bg-surface-2/50" />
            ) : pipelineTotal === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="Your pipeline is empty"
                  body="Shortlist verified candidates from Talent Search to track them through assessment, interviews and offers."
                  action={
                    <LinkButton href="/recruiter/talent-search">
                      <Fi name="search" /> Find talent
                    </LinkButton>
                  }
                />
              </div>
            ) : (
              <>
                <div className="border-b border-line px-5 py-4">
                  <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                    {stageCounts
                      .filter((s) => s.count > 0)
                      .map((s) => (
                        <span key={s.stage} className={cn("h-full", toneBar[STAGE_META[s.stage].tone])} style={{ width: `${(s.count / pipelineTotal) * 100}%` }} title={`${s.stage}: ${s.count}`} />
                      ))}
                  </div>
                  <p className="mt-2 text-xs text-ink-3">
                    <span className="font-semibold text-ink">{pipelineTotal}</span> in pipeline ·{" "}
                    <span className="font-semibold text-ink">{stageCounts.find((s) => s.stage === "Hired")?.count ?? 0}</span> hired ·{" "}
                    <span className="font-semibold text-ink">{stageCounts.find((s) => s.stage === "Rejected")?.count ?? 0}</span> not progressing
                  </p>
                </div>
                <ol className="grid divide-y divide-line @3xl:grid-cols-2 @3xl:divide-y-0">
                  {stageCounts.map(({ stage, count }, i) => {
                    const meta = STAGE_META[stage];
                    const pct = pipelineTotal ? Math.round((count / pipelineTotal) * 100) : 0;
                    return (
                      <li key={stage} className="border-line @3xl:border-b @3xl:odd:border-r @3xl:last:border-b-0">
                        <Link href="/recruiter/shortlists" className="group flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-2/60">
                          <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg text-sm", count ? "bg-surface-2 text-ink-2" : "bg-surface-2/50 text-ink-3")}>
                            <Fi name={meta.icon} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2 text-sm">
                              <span className={cn("truncate font-medium", count ? "text-ink" : "text-ink-3")}>
                                {stage !== "Rejected" ? `${i + 1}. ` : ""}
                                {stage}
                              </span>
                              <span className="font-semibold tabular-nums text-ink">{count}</span>
                            </span>
                            <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-surface-2">
                              <span className={cn("block h-full rounded-full", toneBar[meta.tone])} style={{ width: `${pct}%` }} />
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </Card>
        </section>

        {/* Follow-ups */}
        <section id="follow-ups" tabIndex={-1} className="scroll-mt-24" aria-labelledby="followups-title">
          <SectionTitle id="followups-title" title="Needs your attention" subtitle={awaitingFeedback ? `${awaitingFeedback} interview verdict${awaitingFeedback === 1 ? "" : "s"} still to record` : "Next steps across your hiring"} />
          <Card>
            {data.queue.length === 0 ? (
              <p className="flex items-center gap-2 px-5 py-6 text-sm text-ink-3">
                <Fi name="check-circle" className="text-teal" /> You’re all caught up.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {data.queue.map((q) => (
                  <li key={q.title}>
                    <Link href={safeNextPath(q.href, "/recruiter")} className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2/60">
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

      {/* Upcoming interviews */}
      <section id="interviews" tabIndex={-1} className="scroll-mt-24" aria-labelledby="interviews-title">
        <SectionTitle
          id="interviews-title"
          title="Upcoming interviews"
          subtitle="Scheduled and in-progress panels"
          action={
            <LinkButton href="/recruiter/recruiter-interviews" variant="secondary" size="sm">
              All interviews <Fi name="arrow-right" />
            </LinkButton>
          }
        />
        <Card className="overflow-hidden">
          {interviews.isPending ? (
            <div className="h-40 animate-pulse bg-surface-2/50" />
          ) : upcoming.length === 0 ? (
            <div className="p-5">
              <EmptyState
                title="No interviews scheduled"
                body="Schedule a panel from Shortlists: choose a candidate, then Schedule interview."
                action={
                  <LinkButton href="/recruiter/shortlists" variant="secondary">
                    <Fi name="square-kanban" /> Go to shortlists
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
                      <th scope="col" className="px-4 py-3">Candidate</th>
                      <th scope="col" className="px-4 py-3">Round</th>
                      <th scope="col" className="px-4 py-3">When</th>
                      <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Panel</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="px-4 py-3 text-right">
                        <span className="sr-only">Join</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {upcoming.slice(0, 6).map((i) => (
                      <tr key={i.id}>
                        <td className="px-4 py-3">
                          <div className="flex min-w-48 items-center gap-3">
                            <CandidateAvatar name={i.candidateName} size="sm" />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink">{i.candidateName}</p>
                              <p className="truncate text-xs text-ink-3">{i.roleRequisition}</p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-ink-2">{i.round}</td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 text-ink">
                            <Fi name="clock" className="text-ink-3" /> {i.dateTime}
                          </span>
                          <span className="block text-xs text-ink-3">{i.durationMinutes} min</span>
                        </td>
                        <td className="hidden max-w-56 truncate px-4 py-3 text-ink-2 @5xl:table-cell" title={i.panelists}>
                          {i.panelists}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={INTERVIEW_STATUS_META[i.status].tone}>{i.status}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {i.meetingLink ? (
                            <a href={i.meetingLink} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>
                              <Fi name="video-camera" /> Join
                            </a>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-line @3xl:hidden">
                {upcoming.slice(0, 6).map((i) => (
                  <li key={i.id} className="flex items-start gap-3 px-4 py-3">
                    <CandidateAvatar name={i.candidateName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">{i.candidateName}</p>
                      <p className="truncate text-xs text-ink-3">
                        {i.round} · {i.dateTime}
                      </p>
                    </div>
                    <Badge tone={INTERVIEW_STATUS_META[i.status].tone}>{i.status}</Badge>
                  </li>
                ))}
              </ul>
              {upcoming.length > 6 ? (
                <p className="border-t border-line px-4 py-3 text-xs text-ink-3">
                  Showing 6 of {upcoming.length}.{" "}
                  <Link href="/recruiter/recruiter-interviews" className="font-medium text-brand">
                    See all interviews
                  </Link>
                </p>
              ) : null}
            </>
          )}
        </Card>
      </section>

      {/* Trends */}
      <section id="trends" tabIndex={-1} className="scroll-mt-24 space-y-6" aria-labelledby="trends-title">
        <SectionTitle id="trends-title" title="Talent trends" subtitle="Readiness across the verified talent pool and how your pipeline converts" />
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
