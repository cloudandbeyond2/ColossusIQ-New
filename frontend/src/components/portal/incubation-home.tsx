"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { apiFetch } from "@/lib/api/client";
import { RoleHome } from "@/lib/api/schemas";
import { INCUBATION_STAGES, IncubationPipelineOverview } from "@/lib/api/incubation-schemas";
import { MentorNetworkOverview, MENTOR_AVAILABILITY } from "@/lib/api/mentor-network-schemas";
import { FundingReadinessOverview } from "@/lib/api/funding-readiness-schemas";
import { ChartCard } from "@/components/charts/chart-card";
import { InsightList, TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, EmptyState, LinkButton, toneBar } from "@/components/ui/primitives";
import { safeNextPath } from "@/lib/security/redirect";
import { cn } from "@/lib/utils";
import { AVAILABILITY_META, MENTOR_TYPE_TONE, TIER_META, VENTURE_STAGE_META } from "./bespoke/incubation-kit";
import { PersonAvatar, ScoreMeter, SectionTitle, StatTile } from "./bespoke/portal-kit";
import { NoticeStrip } from "./notice-strip";

/** Where each home KPI leads, and its icon. Matched on the label the server sends. */
const KPI_LINKS: Array<{ match: RegExp; href: string; icon: string }> = [
  { match: /venture|pipeline/i, href: "/incubation/incubation-pipeline", icon: "rocket" },
  { match: /startup/i, href: "/incubation/startups", icon: "bulb" },
  { match: /session/i, href: "/incubation/mentors", icon: "calendar-clock" },
  { match: /mentor/i, href: "/incubation/mentors", icon: "handshake" },
  { match: /funding|ready/i, href: "/incubation/funding-readiness", icon: "coins" },
  { match: /grant/i, href: "/incubation/incubation-pipeline", icon: "hand-holding-usd" },
];

const QUICK_ACTIONS: Array<{ href: string; label: string; icon: string; primary?: boolean }> = [
  { href: "/incubation/incubation-pipeline", label: "Open pipeline", icon: "rocket", primary: true },
  { href: "/incubation/startups", label: "Startups", icon: "bulb" },
  { href: "/incubation/mentors", label: "Mentors", icon: "handshake" },
  { href: "/incubation/funding-readiness", label: "Funding readiness", icon: "coins" },
];

/** Incubation Head home: the pipeline by stage, what needs a decision, funding readiness and mentor capacity. */
export function IncubationHome() {
  const home = useQuery({
    queryKey: ["home", "incubation"],
    queryFn: () => apiFetch("/api/v1/home/incubation", RoleHome),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  // Same keys and URLs as the Pipeline, Mentors and Funding Readiness screens, so their data is shared.
  const pipeline = useQuery({
    queryKey: ["incubation-pipeline", ""],
    queryFn: () => apiFetch("/api/v1/incubation-pipeline?cohort=", IncubationPipelineOverview),
  });
  const mentors = useQuery({
    queryKey: ["incubation-mentors"],
    queryFn: () => apiFetch("/api/v1/incubation/mentors", MentorNetworkOverview),
  });
  const funding = useQuery({
    queryKey: ["funding-readiness", ""],
    queryFn: () => apiFetch("/api/v1/incubation/funding-readiness", FundingReadinessOverview),
  });

  if (home.isPending) return <TemplateSkeleton />;
  if (home.isError) return <LoadError error={home.error} onRetry={() => void home.refetch()} />;

  const data = home.data;
  const syncing = home.isFetching || pipeline.isFetching || mentors.isFetching || funding.isFetching;
  const [collegeLine, cellLine] = data.greeting.split(" — ");
  const refresh = () => {
    void home.refetch();
    void pipeline.refetch();
    void mentors.refetch();
    void funding.refetch();
  };

  const ventures = pipeline.data?.ventures ?? [];
  const stageCounts = INCUBATION_STAGES.map((stage) => ({ stage, count: ventures.filter((v) => v.stage === stage).length }));
  const total = ventures.length;
  const inReview = ventures.filter((v) => v.stage === "Incubation Review");

  const scored = [...(funding.data?.allVentures ?? [])].sort((a, b) => b.readinessScore - a.readinessScore);
  const mentorList = mentors.data?.mentors ?? [];
  const availability = MENTOR_AVAILABILITY.map((a) => ({ a, n: mentorList.filter((m) => m.availability === a).length }));
  const busiestMentors = [...mentorList].sort((a, b) => b.assignedVentures.length - a.assignedVentures.length || b.sessionsCompleted - a.sessionsCompleted).slice(0, 5);

  return (
    <div className="@container space-y-6 pb-6">
      {/* Welcome */}
      <section className="relative isolate overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="p-welcome flex flex-col gap-4 p-5 @3xl:flex-row @3xl:items-start @3xl:justify-between @xl:p-6">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-medium text-ink-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-0.5 text-brand">
                <Fi name="rocket" /> {cellLine ?? "Innovation & Incubation"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-2.5 py-0.5 text-teal">
                <span className="size-1.5 rounded-full bg-teal" aria-hidden />
                {syncing ? "Updating" : "Live"}
              </span>
              {pipeline.data?.cohort ? <span>Cohort {pipeline.data.cohort}</span> : null}
              {home.dataUpdatedAt ? <span>· Updated {new Date(home.dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span> : null}
            </div>
            <h1 className="text-balance text-xl font-semibold leading-tight tracking-tight text-ink [overflow-wrap:anywhere] @xl:text-2xl">{collegeLine}</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-2">
              Move ventures through the pipeline, pair them with mentors and get the strongest startups ready for funding.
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

      <NoticeStrip role="incubation" />

      {/* KPIs */}
      <section aria-label="Incubation overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[52rem]:grid-cols-3">
        {data.kpis.map((k) => {
          const link = KPI_LINKS.find((l) => l.match.test(k.label));
          return <StatTile key={k.label} label={k.label} value={k.value} note={k.delta ?? k.hint} tone={k.tone} icon={link?.icon ?? "chart-histogram"} href={link?.href} />;
        })}
      </section>

      <nav aria-label="Dashboard sections" className="p-dashboard-nav flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1.5 shadow-card print:hidden">
        <a href="#pipeline">
          <Fi name="rocket" /> Pipeline <Badge tone="neutral">{total}</Badge>
        </a>
        <a href="#attention">
          <Fi name="bell" /> Needs attention <Badge tone={data.queue.length ? "amber" : "teal"}>{data.queue.length}</Badge>
        </a>
        <a href="#funding">
          <Fi name="coins" /> Funding readiness
        </a>
        <a href="#mentors">
          <Fi name="handshake" /> Mentor capacity
        </a>
        <a href="#trends">
          <Fi name="chart-histogram" /> Trends
        </a>
      </nav>

      <div className="grid gap-6 @6xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* Pipeline */}
        <section id="pipeline" tabIndex={-1} className="scroll-mt-24" aria-labelledby="pipeline-title">
          <SectionTitle
            id="pipeline-title"
            title="Venture pipeline"
            subtitle={pipeline.data?.cohort ? `Ventures by stage in the ${pipeline.data.cohort} cohort` : "Ventures by stage"}
            action={
              <LinkButton href="/incubation/incubation-pipeline" variant="secondary" size="sm">
                Open pipeline <Fi name="arrow-right" />
              </LinkButton>
            }
          />
          <Card className="overflow-hidden">
            {pipeline.isPending ? (
              <div className="h-56 animate-pulse bg-surface-2/50" />
            ) : total === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="No ventures yet"
                  body="Register the first student venture in the Incubation Pipeline to start tracking it from idea to incubation."
                  action={
                    <LinkButton href="/incubation/incubation-pipeline">
                      <Fi name="plus" /> Add a venture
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
                        <span key={s.stage} className={cn("h-full", toneBar[VENTURE_STAGE_META[s.stage].tone])} style={{ width: `${(s.count / total) * 100}%` }} title={`${s.stage}: ${s.count}`} />
                      ))}
                  </div>
                  <p className="mt-2 text-xs text-ink-3">
                    <span className="font-semibold text-ink">{total}</span> ventures · <span className="font-semibold text-ink">{inReview.length}</span> awaiting panel review ·{" "}
                    <span className="font-semibold text-ink">{stageCounts.find((s) => s.stage === "Incubated")?.count ?? 0}</span> incubated
                  </p>
                </div>
                <ol className="grid divide-y divide-line @3xl:grid-cols-2 @3xl:divide-y-0">
                  {stageCounts.map(({ stage, count }, i) => {
                    const meta = VENTURE_STAGE_META[stage];
                    const pct = total ? Math.round((count / total) * 100) : 0;
                    return (
                      <li key={stage} className="border-line @3xl:border-b @3xl:odd:border-r @3xl:[&:nth-last-child(-n+2)]:border-b-0">
                        <Link href="/incubation/incubation-pipeline" className="group flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-2/60">
                          <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg text-sm", count ? "bg-surface-2 text-ink-2" : "bg-surface-2/50 text-ink-3")}>
                            <Fi name={meta.icon} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2 text-sm">
                              <span className={cn("truncate font-medium", count ? "text-ink" : "text-ink-3")}>
                                {i + 1}. {stage}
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

        {/* Attention */}
        <section id="attention" tabIndex={-1} className="scroll-mt-24" aria-labelledby="attention-title">
          <SectionTitle id="attention-title" title="Needs your attention" subtitle={inReview.length ? `${inReview.length} venture${inReview.length === 1 ? "" : "s"} waiting for a panel decision` : "Next steps across the cell"} />
          <Card>
            {data.queue.length === 0 ? (
              <p className="flex items-center gap-2 px-5 py-6 text-sm text-ink-3">
                <Fi name="check-circle" className="text-teal" /> You’re all caught up.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {data.queue.map((q) => (
                  <li key={q.title}>
                    <Link href={safeNextPath(q.href, "/incubation")} className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2/60">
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
        {/* Funding readiness */}
        <section id="funding" tabIndex={-1} className="scroll-mt-24" aria-labelledby="funding-title">
          <SectionTitle
            id="funding-title"
            title="Funding readiness"
            subtitle={funding.data ? `Average ${funding.data.averageReadinessScore}% · ${funding.data.angelReadyCount} ready for angel or VC talks` : "Startups ranked by readiness score"}
            action={
              <LinkButton href="/incubation/funding-readiness" variant="secondary" size="sm">
                Score startups <Fi name="arrow-right" />
              </LinkButton>
            }
          />
          <Card className="overflow-hidden">
            {funding.isPending ? (
              <div className="h-48 animate-pulse bg-surface-2/50" />
            ) : scored.length === 0 ? (
              <div className="p-5">
                <EmptyState title="No startups to score yet" body="Startups in the portfolio appear here once they are added, ready for a readiness evaluation." />
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto @3xl:block">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr>
                        <th scope="col" className="px-4 py-3">Startup</th>
                        <th scope="col" className="px-4 py-3">Stage</th>
                        <th scope="col" className="px-4 py-3">Readiness</th>
                        <th scope="col" className="px-4 py-3">Tier</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {scored.slice(0, 6).map((v) => (
                        <tr key={v.ventureId}>
                          <td className="px-4 py-3">
                            <Link href="/incubation/funding-readiness" className="flex min-w-44 items-center gap-3">
                              <PersonAvatar name={v.ventureName} size="sm" />
                              <span className="min-w-0">
                                <span className="block truncate font-medium text-ink">{v.ventureName}</span>
                                <span className="block truncate text-xs text-ink-3">{v.domain}</span>
                              </span>
                            </Link>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-ink-2">{v.stage}</td>
                          <td className="px-4 py-3">{v.readinessScore > 0 ? <ScoreMeter value={v.readinessScore} label={`${v.ventureName} readiness`} /> : <span className="text-xs text-ink-3">Not scored</span>}</td>
                          <td className="px-4 py-3">{v.readinessScore > 0 ? <Badge tone={TIER_META[v.readinessTier].tone}>{TIER_META[v.readinessTier].short}</Badge> : <Badge tone="neutral">Pending</Badge>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="divide-y divide-line @3xl:hidden">
                  {scored.slice(0, 6).map((v) => (
                    <li key={v.ventureId} className="flex items-center gap-3 px-4 py-3">
                      <PersonAvatar name={v.ventureName} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-ink">{v.ventureName}</p>
                        <p className="truncate text-xs text-ink-3">
                          {v.domain} · {v.stage}
                        </p>
                      </div>
                      <span className="text-sm font-semibold tabular-nums text-ink">{v.readinessScore}%</span>
                    </li>
                  ))}
                </ul>
                {scored.length > 6 ? (
                  <p className="border-t border-line px-4 py-3 text-xs text-ink-3">
                    Showing the top 6 of {scored.length}.{" "}
                    <Link href="/incubation/funding-readiness" className="font-medium text-brand">
                      See every startup
                    </Link>
                  </p>
                ) : null}
              </>
            )}
          </Card>
        </section>

        {/* Mentors */}
        <section id="mentors" tabIndex={-1} className="scroll-mt-24" aria-labelledby="mentors-title">
          <SectionTitle
            id="mentors-title"
            title="Mentor capacity"
            subtitle="Who is available, and who is guiding the most ventures"
            action={
              <LinkButton href="/incubation/mentors" variant="secondary" size="sm">
                Mentors <Fi name="arrow-right" />
              </LinkButton>
            }
          />
          <Card className="overflow-hidden">
            {mentors.isPending ? (
              <div className="h-48 animate-pulse bg-surface-2/50" />
            ) : mentorList.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="No mentors yet"
                  body="Invite industry, alumni and faculty mentors to guide the ventures in the cell."
                  action={
                    <LinkButton href="/incubation/mentors" variant="secondary">
                      <Fi name="user-add" /> Invite a mentor
                    </LinkButton>
                  }
                />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 divide-x divide-line border-b border-line">
                  {availability.map(({ a, n }) => (
                    <div key={a} className="px-3 py-3 text-center">
                      <p className="text-lg font-semibold tabular-nums text-ink">{n}</p>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-ink-3">
                        <Fi name={AVAILABILITY_META[a].icon} className={cn(AVAILABILITY_META[a].tone === "teal" ? "text-teal" : AVAILABILITY_META[a].tone === "amber" ? "text-amber" : "text-ink-3")} /> {a}
                      </p>
                    </div>
                  ))}
                </div>
                <ul className="divide-y divide-line">
                  {busiestMentors.map((m) => (
                    <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                      <PersonAvatar name={m.name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{m.name}</p>
                        <p className="truncate text-xs text-ink-3">
                          {m.assignedVentures.length} venture{m.assignedVentures.length === 1 ? "" : "s"} · {m.sessionsCompleted} session{m.sessionsCompleted === 1 ? "" : "s"}
                        </p>
                      </div>
                      <Badge tone={MENTOR_TYPE_TONE[m.type]} className="hidden @xl:inline-flex">
                        {m.type}
                      </Badge>
                      <Badge tone={AVAILABILITY_META[m.availability].tone}>{m.availability}</Badge>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </section>
      </div>

      {/* Trends */}
      <section id="trends" tabIndex={-1} className="scroll-mt-24 space-y-6" aria-labelledby="trends-title">
        <SectionTitle id="trends-title" title="Trends" subtitle="How the pipeline is spread across stages and domains" />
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
