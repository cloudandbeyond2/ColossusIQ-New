"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import type { IconName } from "@/config/modules";
import { apiFetch } from "@/lib/api/client";
import { RoleHome } from "@/lib/api/schemas";
import { ChartCard } from "@/components/charts/chart-card";
import { InsightList, KpiGrid, TemplateSkeleton } from "@/components/modules/shared";
import { Fi, ModuleIcon } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, CardHeader, LinkButton, Progress, toneBar } from "@/components/ui/primitives";
import { safeNextPath } from "@/lib/security/redirect";
import { cn, formatNumber } from "@/lib/utils";
import { NoticeStrip } from "./notice-strip";

export function InstitutionHome() {
  const { data, isLoading, isError, error, refetch, isFetching, dataUpdatedAt } = useQuery({
    queryKey: ["home", "institution"],
    queryFn: () => apiFetch("/api/v1/home/institution", RoleHome),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  if (isLoading) return <TemplateSkeleton />;
  if (isError || !data) return <LoadError error={error} onRetry={() => void refetch()} />;

  const college = data.college;
  const actions = data.actions ?? [];
  const shortcuts = data.shortcuts ?? [];

  return (
    <div className="space-y-6">
      {/* Hero Header */}
      <section className="bg-hero-glow relative overflow-hidden rounded-3xl px-5 py-6 text-white shadow-lg shadow-brand/20 sm:px-8 sm:py-7">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.08] [background-image:linear-gradient(to_right,#fff_1px,transparent_1px),linear-gradient(to_bottom,#fff_1px,transparent_1px)] [background-size:28px_28px]"
          aria-hidden
        />
        <Fi name="school" className="pointer-events-none absolute -bottom-8 right-6 hidden text-[160px] text-white/[0.06] sm:block" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur-sm">
                <Fi name="building" /> College Command Center
              </span>
              {college?.code ? (
                <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-white/85">
                  Affiliation #{college.code}
                </span>
              ) : null}
              {college?.city ? (
                <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-white/85">
                  {college.city}
                </span>
              ) : null}
              {college?.type ? (
                <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-white/85">
                  {college.type}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal/25 px-2.5 py-0.5 text-xs font-medium text-white/95">
                <span className="size-1.5 rounded-full bg-teal animate-pulse" aria-hidden />
                Live
                {dataUpdatedAt ? (
                  <span className="hidden text-white/75 sm:inline">
                    · {new Date(dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                  </span>
                ) : null}
              </span>
            </div>
            <h1 className="mt-3 text-xl font-semibold leading-tight sm:text-2xl lg:text-3xl">{data.greeting}</h1>
            <p className="mt-1.5 max-w-2xl text-sm text-white/80">
              {college?.principal ? `${college.principal} · ` : ""}
              Live institutional command center across admissions, faculty, departments, courses and readiness.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="secondary"
              size="md"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="border-none bg-white/15 text-white backdrop-blur-sm hover:bg-white/25"
              aria-label="Refresh dashboard data"
            >
              <RefreshCw className={cn("size-4", isFetching && "animate-spin")} aria-hidden />
              <span className="sm:inline">{isFetching ? "Syncing..." : "Refresh"}</span>
            </Button>
            {actions.map((act) => (
              <LinkButton
                key={act.href}
                href={safeNextPath(act.href, "/institution")}
                variant={act.variant === "gold" ? "gold" : "secondary"}
                size="md"
                className={act.variant === "gold" ? undefined : "border-none bg-white/15 text-white hover:bg-white/25"}
              >
                <Fi name={act.icon} />
                {act.label}
              </LinkButton>
            ))}
          </div>
        </div>
      </section>

      {/* Unread Notices */}
      <NoticeStrip role="institution" />

      {/* Real-time KPI Cards (balanced 2x4 on desktop, 2x4 on tablet, 1-col on narrow mobile) */}
      <KpiGrid kpis={data.kpis} />

      {/* Dynamic Charts — balanced 2-column grid on md/lg+ */}
      {data.charts.length > 0 ? (
        <div className={cn("grid gap-5", data.charts.length > 1 ? "lg:grid-cols-2" : "grid-cols-1")}>
          {data.charts.map((c) => (
            <ChartCard key={c.title} spec={c} />
          ))}
        </div>
      ) : null}

      {/* Attention Queue & AI Institutional Insights — paired evenly side-by-side on lg+ */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="flex flex-col">
          <CardHeader
            title="Needs your attention"
            subtitle={data.queue.length ? `${data.queue.length} actionable item${data.queue.length === 1 ? "" : "s"}` : "All caught up"}
          />
          {data.queue.length > 0 ? (
            <ul className="divide-y divide-line p-2">
              {data.queue.map((q) => (
                <li key={q.title}>
                  <Link
                    href={safeNextPath(q.href, "/institution")}
                    className="group flex items-center gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-surface-2"
                  >
                    <span className={cn("h-9 w-1 shrink-0 rounded-full", toneBar[q.tone])} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink transition-colors group-hover:text-brand">
                        {q.title}
                      </span>
                      <span className="block truncate text-xs text-ink-3">{q.meta}</span>
                    </span>
                    <ArrowRight
                      className="size-4 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex flex-1 items-center justify-center p-6 text-sm text-ink-3">
              No pending actions right now.
            </div>
          )}
        </Card>

        <InsightList insights={data.insights} />
      </div>

      {/* Live Academic Departments Snapshot (responsive table on desktop + card list on mobile) */}
      {data.departments && data.departments.length > 0 ? (
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-ink">Academic Departments Snapshot</h2>
                <Badge tone="sky">{data.departments.length} departments</Badge>
              </div>
              <p className="mt-0.5 text-xs text-ink-3">Live staffing, student enrolment and placement readiness across departments</p>
            </div>
            <LinkButton href="/institution/departments" variant="secondary" size="sm" className="self-start sm:self-auto">
              View all departments <ArrowRight className="size-3.5" />
            </LinkButton>
          </div>

          {/* Desktop & tablet table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2/60 text-xs font-semibold uppercase tracking-wider text-ink-3">
                <tr>
                  <th className="px-5 py-3">Department</th>
                  <th className="px-5 py-3">Head of Department</th>
                  <th className="px-5 py-3 text-right">Faculty</th>
                  <th className="px-5 py-3 text-right">Students</th>
                  <th className="px-5 py-3 text-right">Programmes</th>
                  <th className="min-w-44 px-5 py-3">Placement Readiness</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.departments.map((d) => (
                  <tr key={d.id} className="transition-colors hover:bg-surface-2/40">
                    <td className="px-5 py-3.5 font-medium text-ink">
                      <Link href={`/institution/departments/${encodeURIComponent(d.id)}`} className="hover:text-brand hover:underline">
                        {d.name}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5 text-ink-2">{d.head || "—"}</td>
                    <td className="px-5 py-3.5 text-right font-medium tabular-nums text-ink">{formatNumber(d.faculty)}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-ink-2">{formatNumber(d.students)}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-ink-2">{d.programmes ?? 1}</td>
                    <td className="px-5 py-3.5">
                      {d.students > 0 ? (
                        <div className="flex items-center gap-3">
                          <Progress
                            value={d.readiness}
                            tone={d.readiness >= 75 ? "teal" : d.readiness >= 60 ? "brand" : "amber"}
                            className="flex-1"
                            label={`${d.name} placement readiness`}
                          />
                          <span className="w-10 text-right text-xs font-semibold tabular-nums text-ink">{d.readiness}%</span>
                        </div>
                      ) : (
                        <span className="text-xs text-ink-3">No active cohort</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile card list (zero horizontal table scroll) */}
          <ul className="divide-y divide-line md:hidden">
            {data.departments.map((d) => (
              <li key={d.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/institution/departments/${encodeURIComponent(d.id)}`}
                      className="block truncate text-sm font-semibold text-ink hover:text-brand"
                    >
                      {d.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-ink-3">HOD: {d.head || "—"}</p>
                  </div>
                  {d.students > 0 ? (
                    <Badge tone={d.readiness >= 75 ? "teal" : d.readiness >= 60 ? "brand" : "amber"}>
                      {d.readiness}% ready
                    </Badge>
                  ) : (
                    <Badge tone="neutral">No cohort</Badge>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-surface-2/60 px-3 py-2 text-center text-xs">
                  <div>
                    <span className="block text-[11px] text-ink-3">Faculty</span>
                    <span className="font-semibold tabular-nums text-ink">{formatNumber(d.faculty)}</span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-ink-3">Students</span>
                    <span className="font-semibold tabular-nums text-ink">{formatNumber(d.students)}</span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-ink-3">Programmes</span>
                    <span className="font-semibold tabular-nums text-ink">{d.programmes ?? 1}</span>
                  </div>
                </div>
                {d.students > 0 ? (
                  <Progress
                    value={d.readiness}
                    tone={d.readiness >= 75 ? "teal" : d.readiness >= 60 ? "brand" : "amber"}
                    className="mt-2.5"
                    label={`${d.name} placement readiness`}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {/* Dynamic Quick Access Module Hub (only shows modules enabled for this college & stream) */}
      {shortcuts.length > 0 ? (
        <section aria-label="Quick access modules">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-ink">Quick Access Desks</h2>
              <p className="text-xs text-ink-3">Live shortcuts tailored to your college&apos;s active modules and stream</p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {shortcuts.map((item) => (
              <Link
                key={item.slug}
                href={safeNextPath(item.href, "/institution")}
                className="group relative flex flex-col justify-between rounded-2xl border border-line bg-surface p-4 transition-all hover:border-brand/35 hover:shadow-sm"
              >
                <div>
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-base text-ink transition-colors group-hover:bg-brand-soft group-hover:text-brand">
                      <ModuleIcon name={item.icon as IconName} />
                    </div>
                    {item.badge ? <Badge tone={item.tone ?? "neutral"}>{item.badge}</Badge> : null}
                  </div>
                  <h3 className="text-sm font-semibold text-ink transition-colors group-hover:text-brand">
                    {item.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs text-ink-3">{item.description}</p>
                </div>
                <div className="mt-4 flex items-center gap-1 text-xs font-medium text-brand">
                  Open desk <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" aria-hidden />
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
