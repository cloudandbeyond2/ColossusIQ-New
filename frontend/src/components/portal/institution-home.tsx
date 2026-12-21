"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ArrowRight, RefreshCw } from "@/components/ui/fi-icons";
import type { IconName } from "@/config/modules";
import { apiFetch } from "@/lib/api/client";
import { RoleHome } from "@/lib/api/schemas";
import { ChartCard } from "@/components/charts/chart-card";
import { InsightList, TemplateSkeleton } from "@/components/modules/shared";
import { Fi, ModuleIcon } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, IconChip, LinkButton, Progress, inputClass, toneBar, toneClasses } from "@/components/ui/primitives";
import { safeNextPath } from "@/lib/security/redirect";
import { cn, formatNumber } from "@/lib/utils";
import { NoticeStrip } from "./notice-strip";

const metricIcons: Record<string, string> = {
  Students: "graduation-cap",
  "Medical / MBBS students": "graduation-cap",
  "Teaching faculty": "chalkboard-user",
  Departments: "building",
  "Active courses": "book-open-cover",
  "Admissions pipeline": "clipboard-list",
  "Placement readiness": "briefcase",
  "Campus events": "calendar",
  "Platform users": "users-alt",
  "Clinical postings": "stethoscope",
  "Avg clinical attendance": "clock",
  "Logbook competencies certified": "diploma",
};

const metricShortcuts: Record<string, string> = {
  "Teaching faculty": "staff",
  Departments: "departments",
  "Admissions pipeline": "admissions",
  "Active courses": "course-management",
  "Platform users": "users",
  "Clinical postings": "clinical-rotations",
};

const sectionLink = "flex min-h-11 items-center justify-center gap-2 rounded-xl px-1 text-xs font-semibold text-ink-2 transition-colors hover:bg-brand-soft hover:text-brand focus-visible:ring-2 focus-visible:ring-brand @xl:text-sm";

function readinessTone(value: number) {
  return value >= 75 ? "teal" : value >= 60 ? "brand" : "amber";
}

function SectionTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-ink">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function InstitutionHome() {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("default");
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
  const query = search.trim().toLowerCase();
  const departments = (data.departments ?? []).filter((d) =>
    [d.name, d.head].some((value) => value?.toLowerCase().includes(query)),
  );
  if (sort === "name") departments.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === "students") departments.sort((a, b) => b.students - a.students);
  if (sort === "readiness") {
    // Departments without an active cohort have no comparable readiness score.
    departments.sort((a, b) => Number(!a.students) - Number(!b.students) || a.readiness - b.readiness);
  }
  const meta = [
    college?.principal ? { icon: "user", label: college.principal } : null,
    college?.city ? { icon: "marker", label: college.city } : null,
    college?.type ? { icon: "school", label: college.type } : null,
    college?.code ? { icon: "id-card-clip-alt", label: `Affiliation #${college.code}` } : null,
  ].filter((m): m is { icon: string; label: string } => m !== null);

  return (
    <div className="@container space-y-6 pb-6">
      {/* Welcome header */}
      <section className="relative isolate overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="p-welcome flex flex-col gap-4 p-5 @3xl:flex-row @3xl:items-start @3xl:justify-between @xl:p-6">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-medium text-ink-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-2.5 py-0.5 text-teal">
                <span className="relative flex size-1.5" aria-hidden>
                  <span className="relative inline-flex size-1.5 rounded-full bg-teal" />
                </span>
                {isFetching ? "Updating" : "Live"}
              </span>
              {dataUpdatedAt ? <span>Updated {new Date(dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span> : null}
            </div>
            <h1 className="text-balance text-xl font-semibold leading-tight tracking-tight text-ink [overflow-wrap:anywhere] @xl:text-2xl @5xl:text-[28px]">{data.greeting}</h1>
            {meta.length > 0 ? (
              <ul className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-2 @3xl:text-[13px]">
                {meta.map((m) => (
                  <li key={m.label} className="inline-flex items-center gap-1.5 [overflow-wrap:anywhere]">
                    <Fi name={m.icon} className="text-ink-3" />
                    {m.label}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <Button variant="secondary" size="sm" onClick={() => void refetch()} disabled={isFetching} className="shrink-0 self-start" aria-label="Refresh dashboard data">
            <RefreshCw className={cn("size-3.5", isFetching && "animate-spin")} aria-hidden />
            {isFetching ? "Syncing…" : "Refresh"}
          </Button>
        </div>
        {actions.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3.5 @xl:px-6">
            <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-ink-3">Quick actions</span>
            {actions.map((act) => (
              <LinkButton
                key={act.href}
                href={safeNextPath(act.href, "/institution")}
                variant={act.variant === "gold" || act.variant === "primary" ? "primary" : "secondary"}
                size="sm"
                className="max-w-full whitespace-normal!"
              >
                <Fi name={act.icon} />
                {act.label}
              </LinkButton>
            ))}
          </div>
        ) : null}
      </section>

      <NoticeStrip role="institution" />

      {/* KPIs */}
      <section aria-label="College overview" className="grid gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-4 @5xl:gap-4">
        {data.kpis.map((kpi) => {
          const shortcut = shortcuts.find((item) => item.slug === metricShortcuts[kpi.label]);
          return (
            <div key={kpi.label} className={cn(
              "group relative flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-3 shadow-card @xl:p-4",
              shortcut && "transition-shadow hover:border-brand/40 hover:shadow-md focus-within:ring-2 focus-within:ring-brand",
            )}>
              <div className="flex items-center gap-2.5">
                <IconChip tone={kpi.tone} className="size-8! rounded-xl! text-sm! @xl:size-9!">
                  <Fi name={metricIcons[kpi.label] ?? "chart-line-up"} />
                </IconChip>
                <p title={kpi.hint} className="min-w-0 flex-1 text-xs font-semibold leading-snug text-ink-2 [overflow-wrap:anywhere] @5xl:text-sm">
                  {shortcut ? (
                    <Link href={safeNextPath(shortcut.href, "/institution")} className="flex items-center justify-between gap-1 after:absolute after:inset-0 after:rounded-2xl group-hover:text-brand" aria-label={`${kpi.label}: ${kpi.value}. Open ${shortcut.title}`}>
                      {kpi.label}
                      <ArrowRight aria-hidden className="hidden size-4 shrink-0 text-ink-3 motion-safe:transition-transform group-hover:translate-x-0.5 group-hover:text-brand @xl:block" />
                    </Link>
                  ) : kpi.label}
                </p>
              </div>
              <p className="mt-3 text-2xl font-semibold leading-none tracking-tight text-ink tabular-nums [overflow-wrap:anywhere] @xl:text-3xl">{kpi.value}</p>
              {kpi.delta || kpi.hint ? (
                <p className="mt-2 flex items-center gap-1.5 text-xs leading-4 text-ink-3">
                  <span className={cn("size-1.5 shrink-0 rounded-full", toneBar[kpi.tone])} aria-hidden />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{kpi.delta || kpi.hint}</span>
                </p>
              ) : null}
            </div>
          );
        })}
      </section>

      <nav aria-label="Dashboard sections" className="grid gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-card print:hidden @min-[19rem]:grid-cols-2 @min-[42rem]:grid-flow-col @min-[42rem]:auto-cols-fr @min-[42rem]:grid-cols-none">
        {data.charts.length > 0 && <a className={sectionLink} href="#trends"><Fi name="chart-histogram" /> Trends</a>}
        <a className={sectionLink} href="#attention"><Fi name="bell" /> Follow-ups <Badge tone={data.queue.length ? "amber" : "teal"}>{data.queue.length}</Badge></a>
        {!!data.departments?.length && <a className={sectionLink} href="#departments"><Fi name="building" /> Departments</a>}
        {shortcuts.length > 0 && <a className={sectionLink} href="#quick-access"><Fi name="apps" /> Quick access</a>}
      </nav>

      {data.charts.length > 0 ? (
        <section id="trends" tabIndex={-1} className="scroll-mt-24" aria-label="Trends">
          <div className={cn("grid gap-4", data.charts.length > 1 ? "@min-[55rem]:grid-cols-2" : "grid-cols-1")}>
            {data.charts.map((c) => (
              <ChartCard key={c.title} spec={c} />
            ))}
          </div>
        </section>
      ) : null}

      <div id="attention" tabIndex={-1} className="grid scroll-mt-24 grid-cols-1 gap-4 @min-[50rem]:grid-cols-2 [&>*]:min-w-0">
        <Card className="flex flex-col">
          <div className="flex items-center justify-between gap-3 px-5 pt-5">
            <h3 className="flex items-center gap-2.5 text-[15px] font-semibold text-ink">
              <IconChip tone="amber" className="size-8! text-base!">
                <Fi name="bell" />
              </IconChip>
              Needs your attention
            </h3>
            {data.queue.length ? <Badge tone="amber">{data.queue.length} open</Badge> : <Badge tone="teal">All clear</Badge>}
          </div>
          {data.queue.length > 0 ? (
            <ul className="space-y-1 p-3">
              {data.queue.map((q) => (
                <li key={q.title}>
                  <Link
                    href={safeNextPath(q.href, "/institution")}
                    className="group flex items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 transition-colors hover:border-line hover:bg-surface-2/60"
                  >
                    <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-sm", toneClasses[q.tone])} aria-hidden>
                      <Fi name="angle-small-right" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink transition-colors group-hover:text-brand">{q.title}</span>
                      <span className="mt-0.5 block text-xs leading-5 text-ink-3 [overflow-wrap:anywhere]">{q.meta}</span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-ink-3 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
              <span className="grid size-11 place-items-center rounded-xl bg-teal-soft text-lg text-teal">
                <Fi name="check-circle" />
              </span>
              <p className="text-sm font-medium text-ink">You&apos;re all caught up</p>
              <p className="text-xs text-ink-3">New approvals and follow-ups will show up here.</p>
            </div>
          )}
        </Card>

        <InsightList insights={data.insights} />
      </div>

      {/* Departments snapshot: table on wide screens, cards on narrow ones */}
      {data.departments && data.departments.length > 0 ? (
        <section id="departments" tabIndex={-1} className="scroll-mt-24" aria-label="Academic departments">
          <SectionTitle
            title="Academic departments"
            subtitle="Live staffing, enrolment and placement readiness"
            action={
              <LinkButton href="/institution/departments" variant="secondary" size="sm">
                View all <Fi name="arrow-right" />
              </LinkButton>
            }
          />
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b border-line p-4 print:hidden">
              <input type="search" aria-label="Search departments or heads" placeholder="Search department or HOD" value={search} onChange={(event) => setSearch(event.target.value)} className={cn(inputClass, "min-w-0 flex-[1_1_16rem]")} />
              <select aria-label="Sort departments" value={sort} onChange={(event) => setSort(event.target.value)} className={cn(inputClass, "w-auto max-w-full")}>
                <option value="default">Default order</option>
                <option value="name">Department A–Z</option>
                <option value="students">Most students</option>
                <option value="readiness">Lowest readiness first</option>
              </select>
              <span role="status" className="text-xs tabular-nums text-ink-2">{departments.length} of {data.departments.length}</span>
            </div>
            {departments.length === 0 ? (
              <div className="flex flex-wrap items-center justify-center gap-3 p-6 text-sm text-ink-2">
                No matching departments.
                <Button size="sm" variant="secondary" onClick={() => setSearch("")}>Clear search</Button>
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto @min-[58rem]:block">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr>
                        <th className="px-5 py-3">Department</th>
                        <th className="px-5 py-3">Head of department</th>
                        <th className="px-5 py-3 text-right">Faculty</th>
                        <th className="px-5 py-3 text-right">Students</th>
                        <th className="px-5 py-3 text-right">Programmes</th>
                        <th className="min-w-52 px-5 py-3">Placement readiness</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {departments.map((d) => (
                        <tr key={d.id}>
                          <td className="px-5 py-3">
                            <Link href={`/institution/departments/${encodeURIComponent(d.id)}`} className="inline-flex items-center gap-2.5 font-semibold text-ink transition-colors hover:text-brand">
                              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-sm text-brand" aria-hidden>
                                <Fi name="building" />
                              </span>
                              {d.name}
                            </Link>
                          </td>
                          <td className="px-5 py-3 text-ink-2">{d.head || "—"}</td>
                          <td className="px-5 py-3 text-right font-medium tabular-nums text-ink">{formatNumber(d.faculty)}</td>
                          <td className="px-5 py-3 text-right tabular-nums text-ink-2">{formatNumber(d.students)}</td>
                          <td className="px-5 py-3 text-right tabular-nums text-ink-2">{d.programmes ?? 1}</td>
                          <td className="px-5 py-3">
                            {d.students > 0 ? (
                              <div className="flex items-center gap-3">
                                <Progress value={d.readiness} tone={readinessTone(d.readiness)} className="h-1.5 flex-1" label={`${d.name} placement readiness`} />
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

                <ul className="divide-y divide-line @min-[58rem]:hidden">
                  {departments.map((d) => (
                    <li key={d.id} className="p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <Link href={`/institution/departments/${encodeURIComponent(d.id)}`} className="block text-sm font-semibold text-ink [overflow-wrap:anywhere] hover:text-brand">
                            {d.name}
                          </Link>
                          <p className="mt-0.5 text-xs text-ink-3">HOD: {d.head || "—"}</p>
                        </div>
                        {d.students > 0 ? <Badge tone={readinessTone(d.readiness)}>{d.readiness}% ready</Badge> : <Badge tone="neutral">No cohort</Badge>}
                      </div>
                      <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                        {[
                          ["Faculty", formatNumber(d.faculty)],
                          ["Students", formatNumber(d.students)],
                          ["Programmes", String(d.programmes ?? 1)],
                        ].map(([label, value]) => (
                          <div key={label} className="rounded-lg border border-line px-2 py-1.5">
                            <dt className="text-[11px] text-ink-3">{label}</dt>
                            <dd className="font-semibold tabular-nums text-ink">{value}</dd>
                          </div>
                        ))}
                      </dl>
                      {d.students > 0 ? <Progress value={d.readiness} tone={readinessTone(d.readiness)} className="mt-3 h-1.5" label={`${d.name} placement readiness`} /> : null}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </section>
      ) : null}

      {/* Quick access desks (only modules enabled for this college & stream) */}
      {shortcuts.length > 0 ? (
        <section id="quick-access" tabIndex={-1} className="scroll-mt-24" aria-label="Quick access">
          <SectionTitle title="Quick access" subtitle="Shortcuts to the desks active for your college" />
          <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @min-[55rem]:grid-cols-4">
            {shortcuts.map((item) => (
              <Link
                key={item.slug}
                href={safeNextPath(item.href, "/institution")}
                className="card-hover group flex flex-col rounded-2xl border border-line bg-surface p-4 shadow-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/15"
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-base text-brand transition-colors group-hover:bg-brand group-hover:text-on-brand">
                    <ModuleIcon name={item.icon as IconName} />
                  </span>
                  {item.badge ? <Badge tone={item.tone ?? "neutral"}>{item.badge}</Badge> : null}
                </div>
                <h3 className="text-sm font-semibold text-ink transition-colors group-hover:text-brand">{item.title}</h3>
                <p className="mt-1 line-clamp-2 flex-1 text-xs leading-5 text-ink-3">{item.description}</p>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand">
                  Open <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
