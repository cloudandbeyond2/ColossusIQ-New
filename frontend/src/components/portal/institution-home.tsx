"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import type { IconName } from "@/config/modules";
import { apiFetch } from "@/lib/api/client";
import { RoleHome } from "@/lib/api/schemas";
import { ChartCard } from "@/components/charts/chart-card";
import { InsightList, TemplateSkeleton } from "@/components/modules/shared";
import { Fi, ModuleIcon } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, CardHeader, IconChip, LinkButton, Progress, toneBar } from "@/components/ui/primitives";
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

function CampusIllustration() {
  return (
    <svg viewBox="0 0 360 220" fill="none" aria-hidden="true"
      className="pointer-events-none absolute bottom-0 right-0 -z-10 hidden w-[32%] max-w-96 @4xl:block">
      <circle cx="237" cy="162" r="139" fill="#a7b8ff" opacity=".08" />
      <circle cx="237" cy="162" r="123" stroke="#d9deff" opacity=".18" />
      <circle cx="298" cy="96" r="24" fill="#ffda85" opacity=".8" />
      <path d="M0 206Q48 145 120 178T250 154T360 138V220H0Z" fill="#202553" opacity=".35" />
      <g stroke="#d8deff" strokeWidth="1.5" strokeLinejoin="round" opacity=".63">
        <path fill="#363e80" d="M62 212V137H350V212M55 137L80 116H330L356 137ZM62 144H350" />
        {[78, 102, 126, 279, 303, 327].map((x) => (
          <path key={x} transform={`translate(${x} 0)`} d="M0 169V157a5 5 0 0 1 10 0v12ZM0 198V186a5 5 0 0 1 10 0v12Z" />
        ))}
        <path fill="#343b78" d="M183 108V71H231V108M177 71L207 50L237 71ZM207 50V27" />
        <circle cx="207" cy="87" r="10" /><path d="M207 81V87L212 90" />
        <path fill="#303875" d="M144 207V135H270V207ZM133 135L207 99L281 135ZM150 129L207 102L264 129Z" />
        {[152, 173, 194, 215, 236, 257].map((x) => (
          <path key={x} transform={`translate(${x} 0)`} d="M-2 142H7V148H-2ZM0 148V199H5V148M-2 199H7V205H-2Z" />
        ))}
        <path d="M138 206H276M132 212H282M126 218H288M38 213H132M282 213H360" />
      </g>
      <path d="M208 27L231 33L208 40Z" fill="#ffda85" />
    </svg>
  );
}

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
    <div className="@container space-y-5 pb-6">
      <section className="relative isolate overflow-hidden rounded-2xl bg-linear-to-br from-[#202553] via-[#303875] to-[#4b4aa0] p-4 text-white shadow-sm @xl:p-6">
        <CampusIllustration />
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-indigo-100">
            <span className="flex items-center gap-1.5 rounded-full bg-emerald-300/15 px-2.5 py-1 text-emerald-100">
              <span className="size-1.5 rounded-full bg-emerald-300" aria-hidden />
              Live
            </span>
            {dataUpdatedAt ? (
              <span>Updated {new Date(dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
            ) : null}
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="h-9 rounded-xl border-white/25! bg-[#202553]/60! px-2.5! text-xs! text-white! hover:bg-[#202553]!"
            aria-label="Refresh dashboard data"
          >
            <RefreshCw className={cn("size-3.5", isFetching && "animate-spin")} aria-hidden />
            {isFetching ? "Syncing…" : "Refresh"}
          </Button>
        </div>
        <div className="relative mt-3 @4xl:mr-[22%]">
          <h1 className="text-balance text-xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere] @xl:text-2xl @5xl:text-[28px]">
            {data.greeting}
          </h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs leading-5 text-indigo-100 [overflow-wrap:anywhere] @3xl:text-sm">
            {college?.principal && <span className="flex items-center gap-1.5"><Fi name="user" />{college.principal}</span>}
            {college?.city && <span className="flex items-center gap-1.5"><Fi name="marker" />{college.city}</span>}
            {college?.type && <span className="flex items-center gap-1.5"><Fi name="school" />{college.type}</span>}
            {college?.code && <span className="flex items-center gap-1.5"><Fi name="id-card-clip-alt" />Affiliation #{college.code}</span>}
          </div>
        </div>
        <div className="relative mt-5 flex flex-wrap items-center gap-2 empty:hidden">
          {actions.map((act) => (
            <LinkButton
              key={act.href}
              href={safeNextPath(act.href, "/institution")}
              variant={act.variant === "gold" ? "gold" : "secondary"}
              size="md"
              className={cn("max-w-full grow gap-1.5! whitespace-normal! @lg:grow-0 px-3! text-xs! @xl:px-4! @xl:text-sm!",
                act.variant === "gold" ? "basis-full @lg:basis-auto bg-[#ffda85]! text-[#22264d]!" : "border-white/20! bg-white/10! text-white! hover:bg-white/20!")}
            >
              <Fi name={act.icon} />
              {act.label}
            </LinkButton>
          ))}
        </div>
      </section>

      <NoticeStrip role="institution" />

      <section aria-label="College overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[50rem]:grid-cols-4">
        {data.kpis.map((kpi) => (
          <Card key={kpi.label} className="min-w-0 p-3 shadow-none! @xl:p-4">
            <div className="flex min-h-9 items-center gap-2">
              <IconChip tone={kpi.tone} className="size-8! rounded-lg! text-sm!">
                <Fi name={metricIcons[kpi.label] ?? "chart-line-up"} />
              </IconChip>
              <p title={kpi.hint} className="min-w-0 text-xs font-medium leading-snug text-ink-2 [overflow-wrap:anywhere] @5xl:text-sm">{kpi.label}</p>
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-ink tabular-nums [overflow-wrap:anywhere]">{kpi.value}</p>
            {(kpi.delta || kpi.hint) && <p className="mt-0.5 text-xs leading-5 text-ink-2">{kpi.delta || kpi.hint}</p>}
          </Card>
        ))}
      </section>

      {data.charts.length > 0 ? (
        <div className={cn("grid gap-4 [&>*]:shadow-none!", data.charts.length > 1 ? "@min-[55rem]:grid-cols-2" : "grid-cols-1")}>
          {data.charts.map((c) => (
            <ChartCard key={c.title} spec={c} />
          ))}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 @min-[50rem]:grid-cols-2 [&>*]:min-w-0 [&>*]:shadow-none!">
        <Card className="flex flex-col">
          <CardHeader
            title={<span className="flex items-center gap-2.5"><IconChip tone="amber" className="size-8! text-base!"><Fi name="bell" /></IconChip>Needs your attention</span>}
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
                      <span className="mt-1 block text-xs leading-5 text-ink-2 [overflow-wrap:anywhere]">{q.meta}</span>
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
        <Card className="overflow-hidden shadow-none!">
          <div className="flex flex-col gap-3 border-b border-line px-5 py-4 @2xl:flex-row @2xl:items-center @2xl:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-ink">Academic Departments Snapshot</h2>
                <Badge tone="sky">{data.departments.length} departments</Badge>
              </div>
              <p className="mt-0.5 text-xs text-ink-3">Live staffing, student enrolment and placement readiness across departments</p>
            </div>
            <LinkButton href="/institution/departments" variant="secondary" size="sm" className="self-start @2xl:self-auto">
              View all departments <ArrowRight className="size-3.5" />
            </LinkButton>
          </div>

          {/* Desktop & tablet table */}
          <div className="hidden overflow-x-auto @min-[58rem]:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-2/60 text-xs font-semibold text-ink-2">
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
          <ul className="divide-y divide-line @min-[58rem]:hidden">
            {data.departments.map((d) => (
              <li key={d.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/institution/departments/${encodeURIComponent(d.id)}`}
                      className="block text-sm font-semibold text-ink [overflow-wrap:anywhere] hover:text-brand"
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
          <div className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @min-[55rem]:grid-cols-4">
            {shortcuts.map((item) => (
              <Link
                key={item.slug}
                href={safeNextPath(item.href, "/institution")}
                className="group relative flex flex-col justify-between rounded-2xl border border-line bg-surface p-4 transition-all hover:border-brand/35 hover:shadow-sm"
              >
                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-base text-brand transition-colors group-hover:bg-brand group-hover:text-white">
                      <ModuleIcon name={item.icon as IconName} />
                    </div>
                    {item.badge ? <Badge tone={item.tone ?? "neutral"}>{item.badge}</Badge> : null}
                  </div>
                  <h3 className="text-sm font-semibold text-ink transition-colors group-hover:text-brand">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-ink-2">{item.description}</p>
                </div>
                <div className="mt-3 flex items-center justify-between gap-1 border-t border-line pt-3 text-xs font-medium text-brand">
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
