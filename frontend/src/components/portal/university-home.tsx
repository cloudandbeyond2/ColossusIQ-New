"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { z } from "zod";
import { apiFetch, ApiError } from "@/lib/api/client";
import { RecordEnvelope, ResourceRecordSchema, RoleHome, UniversityOverview, type Tone } from "@/lib/api/schemas";
import { RESOURCES, type RecordValue } from "@/config/resources";
import { TOGGLEABLE_GROUPS } from "@/config/tenancy";
import { STREAM_DEFS, STREAMS, streamOfType, type Stream } from "@/config/streams";
import { ChartCard } from "@/components/charts/chart-card";
import { InsightList, TemplateSkeleton } from "@/components/modules/shared";
import { ArrowRight, RefreshCw } from "@/components/ui/fi-icons";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Badge, Button, Card, EmptyState, IconChip, inputClass, LinkButton, Progress, Spinner, toneBar, toneClasses, toneForStatus } from "@/components/ui/primitives";
import { safeNextPath } from "@/lib/security/redirect";
import { cn, formatNumber } from "@/lib/utils";
import { InstitutionalSetupWizard } from "./institutional-setup-wizard";
import { NoticeStrip } from "./notice-strip";
import { PlatformPanel } from "./platform-panel";

type College = UniversityOverview["colleges"][number];
type CollegeStatus = "" | "Active" | "Onboarding" | "Suspended";

const STATUSES: CollegeStatus[] = ["Active", "Onboarding", "Suspended"];

function seatFill(enrolled: number, capacity: number) {
  return capacity > 0 ? Math.round((enrolled / capacity) * 100) : 0;
}

function SectionTitle({ id, title, subtitle, action }: { id?: string; title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 id={id} className="text-base font-semibold tracking-tight text-ink">
          {title}
        </h2>
        {subtitle ? <p className="mt-0.5 text-xs text-ink-3">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** University Super Admin home: every college at a glance, with quick preview, step-in and status controls. */
export function UniversityHome() {
  const router = useRouter();
  const qc = useQueryClient();
  const [notice, setNotice] = useState<{ tone: "teal" | "rose"; text: string } | null>(null);
  const [stream, setStream] = useState<Stream | "all">("all");
  const [status, setStatus] = useState<CollegeStatus>("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"table" | "grid">("table");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [confirmSuspend, setConfirmSuspend] = useState(false);

  const { data, isLoading, isFetching, error, refetch, dataUpdatedAt } = useQuery({
    queryKey: ["university-overview"],
    queryFn: () => apiFetch("/api/v1/university/overview", UniversityOverview),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const homeQuery = useQuery({
    queryKey: ["home", "admin"],
    queryFn: () => apiFetch("/api/v1/home/admin", RoleHome),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  // Step into a college: re-scope the session, then open its admissions.
  const enter = useMutation({
    mutationFn: (id: string) => apiFetch("/api/v1/auth/scope", z.object({ college: z.string() }), { method: "POST", body: { college: id } }),
    onSuccess: () => {
      qc.clear();
      router.push("/admin/admissions");
      router.refresh();
    },
    onError: (e) => setNotice({ tone: "rose", text: e instanceof ApiError ? e.message : "Could not open that college." }),
  });

  // Suspend / reactivate: read the latest version, then update status (optimistic-concurrency safe).
  const toggle = useMutation({
    mutationFn: async (c: College) => {
      const { record } = await apiFetch(`/api/v1/records/colleges/${c.id}`, RecordEnvelope);
      const values = Object.fromEntries(RESOURCES.colleges!.fields.map((f) => [f.name, record[f.name] ?? null])) as Record<string, RecordValue>;
      values.status = c.status === "Suspended" ? "Active" : "Suspended";
      return apiFetch(`/api/v1/records/colleges/${c.id}`, ResourceRecordSchema, { method: "PUT", body: { data: values, version: record.version } });
    },
    onSuccess: (rec) => {
      setConfirmSuspend(false);
      setNotice({
        tone: "teal",
        text: `${String(rec.name)} is now ${String(rec.status).toLowerCase()}.${rec.status === "Suspended" ? " All of its users have been signed out." : ""}`,
      });
      void qc.invalidateQueries({ queryKey: ["university-overview"] });
      void qc.invalidateQueries({ queryKey: ["college-options"] });
      void qc.invalidateQueries({ queryKey: ["home", "admin"] });
    },
    onError: (e) => setNotice({ tone: "rose", text: e instanceof ApiError ? e.message : "Could not change the college status." }),
  });

  if (isLoading) return <TemplateSkeleton />;
  if (error || !data) return <LoadError error={error} onRetry={() => void refetch()} />;

  const t = data.totals;
  const syncing = isFetching || homeQuery.isFetching;
  const queue = homeQuery.data?.queue ?? [];
  const insights = homeQuery.data?.insights ?? [];

  const byStream = STREAMS.map((s) => {
    const cs = data.colleges.filter((c) => streamOfType(c.type) === s);
    return {
      stream: s,
      colleges: cs.length,
      applications: cs.reduce((a, c) => a + c.counts.applications, 0),
      enrolled: cs.reduce((a, c) => a + c.counts.enrolled, 0),
      capacity: cs.reduce((a, c) => a + c.capacity, 0),
    };
  }).filter((x) => x.colleges > 0);

  const query = search.trim().toLowerCase();
  const visible = data.colleges.filter(
    (c) =>
      (stream === "all" || streamOfType(c.type) === stream) &&
      (!status || c.status === status) &&
      (!query || [c.name, c.city, c.id, c.principal, c.type].some((v) => v?.toLowerCase().includes(query))),
  );
  const filtered = stream !== "all" || Boolean(status) || Boolean(query);
  const preview = previewId ? (data.colleges.find((c) => c.id === previewId) ?? null) : null;

  const comparison = {
    type: "bar" as const,
    title: "College comparison",
    xKey: "name",
    series: ["Applications", "Enrolled", "Active staff"],
    data: data.colleges.map((c) => ({ name: c.name.split(" ").slice(0, 2).join(" "), Applications: c.counts.applications, Enrolled: c.counts.enrolled, "Active staff": c.counts.staff })),
  };
  const statusMix = {
    type: "donut" as const,
    title: "Colleges by status",
    xKey: "name",
    series: ["value"],
    data: [
      { name: "Active", value: t.active },
      { name: "Onboarding", value: t.onboarding },
      { name: "Suspended", value: t.suspended },
    ].filter((d) => d.value > 0),
  };

  const kpis: Array<{ label: string; value: string; note: string; tone: Tone; icon: string; href?: string }> = [
    { label: "Colleges", value: String(t.colleges), note: `${t.active} active · ${t.onboarding} onboarding${t.suspended ? ` · ${t.suspended} suspended` : ""}`, tone: "brand", icon: "building", href: "/admin/colleges" },
    { label: "Students enrolled", value: formatNumber(t.enrolled), note: `${seatFill(t.enrolled, t.capacity)}% of sanctioned seats filled`, tone: "teal", icon: "graduation-cap" },
    { label: "Sanctioned intake", value: formatNumber(t.capacity), note: "Approved annual capacity", tone: "sky", icon: "users-alt" },
    { label: "Applications", value: formatNumber(t.applications), note: `Current cycle · ${formatNumber(t.enrolled)} enrolled`, tone: "amber", icon: "clipboard-list", href: "/admin/admission-insights" },
    { label: "Departments", value: formatNumber(t.departments ?? 0), note: `${formatNumber(t.courses)} active courses`, tone: "gold", icon: "school" },
    { label: "Active staff", value: formatNumber(t.staff), note: `${formatNumber(t.users)} user accounts`, tone: "neutral", icon: "id-badge", href: "/admin/users" },
  ];

  const quickActions: Array<{ href: string; label: string; icon: string; primary?: boolean }> = [
    { href: "/admin/colleges/new", label: "Add college", icon: "plus", primary: true },
    { href: "/admin/colleges", label: "Manage colleges", icon: "building" },
    { href: "/admin/users", label: "Users", icon: "users-alt" },
    { href: "/admin/module-control", label: "Module control", icon: "apps" },
    { href: "/admin/audit-log", label: "Audit log", icon: "time-past" },
  ];

  const openPreview = (id: string) => {
    setConfirmSuspend(false);
    setPreviewId(id);
  };

  const resetFilters = () => {
    setStream("all");
    setStatus("");
    setSearch("");
  };

  const pickStream = (s: Stream) => {
    setStream((cur) => (cur === s ? "all" : s));
    document.getElementById("colleges")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="@container space-y-6 pb-6">
      <InstitutionalSetupWizard />

      {/* Welcome header */}
      <section className="relative isolate overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="p-welcome flex flex-col gap-4 p-5 @3xl:flex-row @3xl:items-start @3xl:justify-between @xl:p-6">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-medium text-ink-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-0.5 text-brand">
                <Fi name="shield-check" /> University Super Admin
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-2.5 py-0.5 text-teal">
                <span className="size-1.5 rounded-full bg-teal" aria-hidden />
                {syncing ? "Updating" : "Live"}
              </span>
              {dataUpdatedAt ? <span>Updated {new Date(dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span> : null}
            </div>
            <h1 className="text-balance text-xl font-semibold leading-tight tracking-tight text-ink [overflow-wrap:anywhere] @xl:text-2xl @5xl:text-[28px]">{data.university}</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-2">
              {t.colleges} colleges, each with its own isolated data. Work across all of them here, or step into one to manage it directly.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void refetch();
              void homeQuery.refetch();
            }}
            disabled={syncing}
            className="shrink-0 self-start"
            aria-label="Refresh dashboard data"
          >
            <RefreshCw className={cn("size-3.5", syncing && "animate-spin")} aria-hidden />
            {syncing ? "Syncing…" : "Refresh"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3.5 @xl:px-6">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-ink-3">Quick actions</span>
          {quickActions.map((a) => (
            <LinkButton key={a.href} href={a.href} variant={a.primary ? "primary" : "secondary"} size="sm">
              <Fi name={a.icon} />
              {a.label}
            </LinkButton>
          ))}
        </div>
      </section>

      {notice ? (
        <div
          className={cn(
            "animate-fade-up flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm text-ink",
            notice.tone === "teal" ? "border-teal/25 bg-teal-soft" : "border-rose/25 bg-rose-soft",
          )}
          role={notice.tone === "rose" ? "alert" : "status"}
        >
          <span className="flex items-center gap-2">
            <Fi name={notice.tone === "teal" ? "check-circle" : "exclamation"} className={notice.tone === "teal" ? "text-teal" : "text-rose"} /> {notice.text}
          </span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss" className="p-icon-action">
            <Fi name="cross-small" />
          </button>
        </div>
      ) : null}

      <NoticeStrip role="admin" />

      {/* KPIs */}
      <section aria-label="University overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[46rem]:grid-cols-3 @min-[80rem]:grid-cols-6">
        {kpis.map((k) => (
          <div key={k.label} className="p-kpi group min-w-0 p-4">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-xs font-medium leading-snug text-ink-2 [overflow-wrap:anywhere] @5xl:text-[13px]">
                {k.href ? (
                  <Link href={k.href} className="after:absolute after:inset-0" aria-label={`${k.label}: ${k.value}. Open`}>
                    {k.label} <ArrowRight aria-hidden className="inline size-3.5 text-brand motion-safe:transition-transform group-hover:translate-x-1" />
                  </Link>
                ) : (
                  k.label
                )}
              </p>
              <IconChip tone={k.tone} className="size-9! rounded-lg! text-[15px]!">
                <Fi name={k.icon} />
              </IconChip>
            </div>
            <p className="mt-1 text-[26px] font-semibold leading-none tracking-tight text-ink tabular-nums">{k.value}</p>
            <p className="mt-2.5 flex items-center gap-1.5 text-xs leading-5 text-ink-3">
              <span className={cn("size-1.5 shrink-0 rounded-full", toneBar[k.tone])} aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">{k.note}</span>
            </p>
          </div>
        ))}
      </section>

      <nav aria-label="Dashboard sections" className="p-dashboard-nav flex flex-wrap gap-1 rounded-xl border border-line bg-surface p-1.5 shadow-card print:hidden">
        <a href="#colleges">
          <Fi name="building" /> Colleges <Badge tone="neutral">{t.colleges}</Badge>
        </a>
        <a href="#streams">
          <Fi name="chart-histogram" /> Streams & trends
        </a>
        <a href="#platform">
          <Fi name="settings" /> Platform
        </a>
        <a href="#attention">
          <Fi name="bell" /> Follow-ups <Badge tone={queue.length ? "amber" : "teal"}>{queue.length}</Badge>
        </a>
        <a href="#activity">
          <Fi name="time-past" /> Activity
        </a>
      </nav>

      {/* Colleges */}
      <section id="colleges" tabIndex={-1} className="scroll-mt-24" aria-labelledby="colleges-title">
        <SectionTitle
          id="colleges-title"
          title="Colleges"
          subtitle="Preview a college, step into it, or change its configuration"
          action={
            <LinkButton href="/admin/colleges" variant="secondary" size="sm">
              View all <Fi name="arrow-right" />
            </LinkButton>
          }
        />
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-line p-3 sm:p-4 @5xl:flex-row @5xl:items-center @5xl:justify-between">
            <div className="p-segment" role="tablist" aria-label="Filter by stream">
              <button type="button" role="tab" aria-selected={stream === "all"} onClick={() => setStream("all")}>
                All streams <span className="p-count">{data.colleges.length}</span>
              </button>
              {byStream.map((x) => (
                <button key={x.stream} type="button" role="tab" aria-selected={stream === x.stream} onClick={() => setStream(x.stream)}>
                  {STREAM_DEFS[x.stream].label.split(" & ")[0]} <span className="p-count">{x.colleges}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 @5xl:flex-nowrap @5xl:justify-end">
              <div className="relative min-w-0 flex-[1_1_14rem] @5xl:w-64 @5xl:flex-none">
                <Fi name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-3" />
                <label htmlFor="college-search" className="sr-only">
                  Search colleges
                </label>
                <input
                  id="college-search"
                  type="search"
                  value={search}
                  maxLength={80}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, city or ID…"
                  className={cn(inputClass, "h-10 py-0 pl-9!")}
                />
              </div>
              <label htmlFor="college-status" className="sr-only">
                Filter by status
              </label>
              <select id="college-status" value={status} onChange={(e) => setStatus(e.target.value as CollegeStatus)} className={cn(inputClass, "h-10 w-auto! py-0")}>
                <option value="">All statuses</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <div className="p-segment shrink-0" role="tablist" aria-label="Layout">
                <button type="button" role="tab" aria-selected={view === "table"} onClick={() => setView("table")} aria-label="Table view" title="Table view">
                  <Fi name="list" />
                </button>
                <button type="button" role="tab" aria-selected={view === "grid"} onClick={() => setView("grid")} aria-label="Card view" title="Card view">
                  <Fi name="apps" />
                </button>
              </div>
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={filtered ? "No matching colleges" : "No colleges yet"}
                body={filtered ? "Try a different stream, status or search." : "Add the first college to start onboarding."}
                action={
                  filtered ? (
                    <Button variant="secondary" onClick={resetFilters}>
                      <Fi name="rotate-left" /> Reset filters
                    </Button>
                  ) : (
                    <LinkButton href="/admin/colleges/new">
                      <Fi name="plus" /> Add college
                    </LinkButton>
                  )
                }
              />
            </div>
          ) : view === "grid" ? (
            <ul className="grid gap-4 p-4 @2xl:grid-cols-2 @6xl:grid-cols-3">
              {visible.map((c) => (
                <li key={c.id}>
                  <CollegeCard
                    college={c}
                    entering={enter.isPending && enter.variables === c.id}
                    enterDisabled={enter.isPending}
                    onEnter={() => enter.mutate(c.id)}
                    onPreview={() => openPreview(c.id)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <>
              <div className="hidden overflow-x-auto @3xl:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className="px-4 py-3">College</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="px-4 py-3 text-right">Applications</th>
                      <th scope="col" className="px-4 py-3 text-right">Enrolled</th>
                      <th scope="col" className="hidden px-4 py-3 text-right @5xl:table-cell">Staff</th>
                      <th scope="col" className="hidden px-4 py-3 text-right @5xl:table-cell">Courses</th>
                      <th scope="col" className="hidden min-w-36 px-4 py-3 @6xl:table-cell">Module areas</th>
                      <th scope="col" className="px-4 py-3 text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {visible.map((c) => {
                      const def = STREAM_DEFS[streamOfType(c.type)];
                      return (
                        <tr key={c.id}>
                          <td className="px-4 py-3 align-middle">
                            <div className="flex min-w-60 items-center gap-3">
                              <StreamTile icon={def.icon} suspended={c.status === "Suspended"} />
                              <div className="min-w-0">
                                <Link href={`/admin/colleges/${encodeURIComponent(c.id)}`} className="block truncate font-semibold text-ink transition-colors hover:text-brand" title={c.name}>
                                  {c.name}
                                </Link>
                                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-ink-3">
                                  <span>{c.type}</span>·<span>{c.city}</span>·<span className="font-mono">{c.id}</span>
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <Badge tone={toneForStatus(c.status)}>{c.status}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right align-middle font-medium tabular-nums text-ink">{formatNumber(c.counts.applications)}</td>
                          <td className="px-4 py-3 text-right align-middle tabular-nums">
                            <span className="font-medium text-ink">{formatNumber(c.counts.enrolled)}</span>
                            <span className="block text-[11px] text-ink-3">of {formatNumber(c.capacity)} seats</span>
                          </td>
                          <td className="hidden px-4 py-3 text-right align-middle tabular-nums text-ink-2 @5xl:table-cell">{formatNumber(c.counts.staff)}</td>
                          <td className="hidden px-4 py-3 text-right align-middle tabular-nums text-ink-2 @5xl:table-cell">{formatNumber(c.counts.courses)}</td>
                          <td className="hidden px-4 py-3 align-middle @6xl:table-cell">
                            <ModuleMeter enabled={c.modules.length} />
                          </td>
                          <td className="px-3 py-3 text-right align-middle">
                            <div className="inline-flex items-center justify-end gap-0.5">
                              <button type="button" onClick={() => openPreview(c.id)} className="p-icon-action" aria-label={`Preview ${c.name}`} title="Quick preview">
                                <Fi name="eye" />
                              </button>
                              <button
                                type="button"
                                onClick={() => enter.mutate(c.id)}
                                disabled={enter.isPending}
                                className="p-icon-action disabled:opacity-50"
                                aria-label={`Enter ${c.name}`}
                                title="Enter college"
                              >
                                {enter.isPending && enter.variables === c.id ? <Spinner /> : <Fi name="sign-in-alt" />}
                              </button>
                              <Link href={`/admin/colleges/${encodeURIComponent(c.id)}/edit`} className="p-icon-action" aria-label={`Configure ${c.name}`} title="Configure">
                                <Fi name="settings" />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-line @3xl:hidden">
                {visible.map((c) => (
                  <li key={c.id} className="p-4">
                    <div className="flex items-start gap-3">
                      <StreamTile icon={STREAM_DEFS[streamOfType(c.type)].icon} suspended={c.status === "Suspended"} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <Link href={`/admin/colleges/${encodeURIComponent(c.id)}`} className="min-w-0 font-semibold leading-snug text-ink [overflow-wrap:anywhere] hover:text-brand">
                            {c.name}
                          </Link>
                          <Badge tone={toneForStatus(c.status)}>{c.status}</Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-ink-3">
                          {c.type} · {c.city} · <span className="font-mono">{c.id}</span>
                        </p>
                        <p className="mt-2 text-xs text-ink-2">
                          {formatNumber(c.counts.applications)} applications · {formatNumber(c.counts.enrolled)} enrolled · {formatNumber(c.counts.staff)} staff
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button size="sm" variant="secondary" onClick={() => openPreview(c.id)}>
                            <Fi name="eye" /> Preview
                          </Button>
                          <Button size="sm" onClick={() => enter.mutate(c.id)} disabled={enter.isPending}>
                            {enter.isPending && enter.variables === c.id ? <Spinner /> : <Fi name="sign-in-alt" />} Enter
                          </Button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-2/40 px-4 py-3 text-sm">
            <p className="text-ink-3" aria-live="polite">
              Showing <span className="font-semibold tabular-nums text-ink">{visible.length}</span> of <span className="font-semibold tabular-nums text-ink">{data.colleges.length}</span> colleges
            </p>
            {filtered ? (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <Fi name="cross-small" /> Clear filters
              </Button>
            ) : null}
          </div>
        </Card>
      </section>

      {/* Streams and trends */}
      <section id="streams" tabIndex={-1} className="scroll-mt-24 space-y-4" aria-labelledby="streams-title">
        <SectionTitle id="streams-title" title="Streams & trends" subtitle="Select a stream to filter the college list" />
        <div className="grid gap-4 @min-[60rem]:grid-cols-[1.5fr_1fr] [&>*]:min-w-0">
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3">Stream</th>
                    <th scope="col" className="px-4 py-3 text-right">Colleges</th>
                    <th scope="col" className="px-4 py-3 text-right">Applications</th>
                    <th scope="col" className="min-w-40 px-4 py-3">Seats filled</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {byStream.map((x) => {
                    const fill = seatFill(x.enrolled, x.capacity);
                    const def = STREAM_DEFS[x.stream];
                    return (
                      <tr key={x.stream} className={cn(stream === x.stream && "[&>td]:bg-brand-soft/60!")}>
                        <td className="px-4 py-3">
                          <button type="button" onClick={() => pickStream(x.stream)} aria-pressed={stream === x.stream} className="flex items-center gap-3 text-left">
                            <StreamTile icon={def.icon} />
                            <span className="min-w-0">
                              <span className="block font-semibold text-ink transition-colors hover:text-brand">{def.label}</span>
                              <span className="block text-xs text-ink-3">{def.regulator}</span>
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums text-ink">{x.colleges}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink-2">{formatNumber(x.applications)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Progress value={fill} tone={fill >= 75 ? "teal" : fill >= 50 ? "brand" : "amber"} className="h-1.5 flex-1" label={`${def.label} seats filled`} />
                            <span className="w-16 text-right text-xs tabular-nums text-ink-2">
                              <span className="font-semibold text-ink">{fill}%</span> of {formatNumber(x.capacity)}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <ChartCard spec={statusMix} />
        </div>
        <ChartCard spec={comparison} />
      </section>

      <section id="platform" tabIndex={-1} className="scroll-mt-24" aria-labelledby="platform-title">
        <SectionTitle id="platform-title" title="Platform" subtitle="AI providers, module access and the controls only the Super Admin runs" />
        <PlatformPanel />
      </section>

      <div id="attention" tabIndex={-1} className="grid scroll-mt-24 grid-cols-1 gap-4 @min-[50rem]:grid-cols-2 [&>*]:min-w-0">
        <Card className="flex flex-col">
          <div className="flex items-center justify-between gap-3 px-5 pt-5">
            <h3 className="flex items-center gap-2.5 text-[15px] font-semibold text-ink">
              <IconChip tone="amber" className="size-8! text-base!">
                <Fi name="bell" />
              </IconChip>
              Needs system attention
            </h3>
            {queue.length ? <Badge tone="amber">{queue.length} open</Badge> : <Badge tone="teal">All clear</Badge>}
          </div>
          {queue.length > 0 ? (
            <ul className="space-y-1 p-3">
              {queue.map((q) => (
                <li key={q.title}>
                  <Link
                    href={safeNextPath(q.href, "/admin")}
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
              <p className="text-sm font-medium text-ink">Nothing needs you right now</p>
              <p className="text-xs text-ink-3">College, AI and configuration issues will show up here.</p>
            </div>
          )}
        </Card>
        {insights.length ? <InsightList insights={insights} /> : <Card className="hidden @min-[50rem]:block" />}
      </div>

      {/* Recent activity */}
      <section id="activity" tabIndex={-1} className="scroll-mt-24" aria-labelledby="activity-title">
        <SectionTitle
          id="activity-title"
          title="Recent university activity"
          subtitle="Latest entries from the audit log"
          action={
            <LinkButton href="/admin/audit-log" variant="secondary" size="sm">
              Full audit log <Fi name="arrow-right" />
            </LinkButton>
          }
        />
        <Card>
          {data.recentAudit.length ? (
            <ol className="divide-y divide-line">
              {data.recentAudit.map((a) => (
                <li key={a.at + a.target} className="flex items-start gap-3 px-5 py-3">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-sm text-ink-2" aria-hidden>
                    <Fi name="time-past" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink [overflow-wrap:anywhere]">
                      <span className="font-medium">{a.action}</span> <span className="text-ink-2">· {a.target}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-ink-3">{a.actor}</p>
                  </div>
                  <time dateTime={a.at} className="shrink-0 text-xs tabular-nums text-ink-3">
                    {new Date(a.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </time>
                </li>
              ))}
            </ol>
          ) : (
            <div className="p-6">
              <EmptyState title="No activity yet" body="College changes, scope switches and record edits will appear here." />
            </div>
          )}
        </Card>
      </section>

      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewId(null)} label="College preview" labelledBy="college-preview-title">
        {preview ? (
          <CollegePreview
            college={preview}
            confirmSuspend={confirmSuspend}
            onAskSuspend={() => setConfirmSuspend(true)}
            onCancelSuspend={() => setConfirmSuspend(false)}
            onToggle={() => toggle.mutate(preview)}
            toggling={toggle.isPending}
            onEnter={() => enter.mutate(preview.id)}
            entering={enter.isPending}
          />
        ) : null}
      </SideDrawer>
    </div>
  );
}

function StreamTile({ icon, suspended = false }: { icon: string; suspended?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-lg text-sm ring-1 ring-inset",
        suspended ? "bg-rose-soft text-rose ring-rose/15" : "bg-brand-soft text-brand ring-brand/10",
      )}
    >
      <Fi name={icon} />
    </span>
  );
}

function ModuleMeter({ enabled }: { enabled: number }) {
  const total = TOGGLEABLE_GROUPS.length;
  return (
    <div className="flex items-center gap-2.5">
      <Progress value={total ? (enabled / total) * 100 : 0} tone={enabled === total ? "teal" : "brand"} className="h-1.5 flex-1" label="Module areas enabled" />
      <span className="text-xs tabular-nums text-ink-2">
        <span className="font-semibold text-ink">{enabled}</span>/{total}
      </span>
    </div>
  );
}

function CollegeCard({ college: c, entering, enterDisabled, onEnter, onPreview }: { college: College; entering: boolean; enterDisabled: boolean; onEnter: () => void; onPreview: () => void }) {
  const def = STREAM_DEFS[streamOfType(c.type)];
  return (
    <div className="card-hover flex h-full flex-col rounded-xl border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <StreamTile icon={def.icon} suspended={c.status === "Suspended"} />
        <div className="min-w-0 flex-1">
          <Link href={`/admin/colleges/${encodeURIComponent(c.id)}`} className="block truncate font-semibold text-ink hover:text-brand" title={c.name}>
            {c.name}
          </Link>
          <p className="mt-0.5 truncate text-xs text-ink-3">
            {c.type} · {c.city} · <span className="font-mono">{c.id}</span>
          </p>
        </div>
        <Badge tone={toneForStatus(c.status)}>{c.status}</Badge>
      </div>
      <dl className="mt-4 grid grid-cols-4 gap-2 text-center">
        {(
          [
            ["Apps", c.counts.applications],
            ["Enrolled", c.counts.enrolled],
            ["Staff", c.counts.staff],
            ["Courses", c.counts.courses],
          ] as const
        ).map(([label, v]) => (
          <div key={label} className="rounded-lg border border-line px-1 py-2">
            <dd className="text-base font-semibold tabular-nums text-ink">{formatNumber(v)}</dd>
            <dt className="text-[11px] text-ink-3">{label}</dt>
          </div>
        ))}
      </dl>
      <div className="mt-4">
        <p className="mb-1.5 flex items-center justify-between text-xs text-ink-3">
          <span>Module areas</span>
          <span>{c.plan}</span>
        </p>
        <ModuleMeter enabled={c.modules.length} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
        <Button size="sm" onClick={onEnter} disabled={enterDisabled}>
          {entering ? <Spinner /> : <Fi name="sign-in-alt" />} Enter college
        </Button>
        <Button size="sm" variant="secondary" onClick={onPreview}>
          <Fi name="eye" /> Preview
        </Button>
        <Link href={`/admin/colleges/${encodeURIComponent(c.id)}/edit`} className="p-icon-action ml-auto" aria-label={`Configure ${c.name}`} title="Configure">
          <Fi name="settings" />
        </Link>
      </div>
    </div>
  );
}

function CollegePreview({
  college: c,
  confirmSuspend,
  onAskSuspend,
  onCancelSuspend,
  onToggle,
  toggling,
  onEnter,
  entering,
}: {
  college: College;
  confirmSuspend: boolean;
  onAskSuspend: () => void;
  onCancelSuspend: () => void;
  onToggle: () => void;
  toggling: boolean;
  onEnter: () => void;
  entering: boolean;
}) {
  const def = STREAM_DEFS[streamOfType(c.type)];
  const fill = seatFill(c.counts.enrolled, c.capacity);
  const glance: Array<[string, string]> = [
    ["Applications", formatNumber(c.counts.applications)],
    ["Enrolled", formatNumber(c.counts.enrolled)],
    ["Seats filled", `${fill}%`],
    ["Active staff", formatNumber(c.counts.staff)],
    ["Departments", formatNumber(c.counts.departments ?? 0)],
    ["Courses", formatNumber(c.counts.courses)],
  ];
  const profile: Array<[string, string]> = [
    ["College type", c.type],
    ["Regulator", def.regulator],
    ["City", c.city],
    ["Principal", c.principal || "—"],
    ["Sanctioned intake", formatNumber(c.capacity)],
    ["Plan", c.plan],
  ];
  const editHref = `/admin/colleges/${encodeURIComponent(c.id)}/edit`;

  return (
    <>
      <div className="border-b border-line px-5 py-5">
        <div className="flex items-start gap-3.5">
          <span className={cn("grid size-12 shrink-0 place-items-center rounded-xl text-lg", c.status === "Suspended" ? "bg-rose-soft text-rose" : "bg-brand-soft text-brand")} aria-hidden>
            <Fi name={def.icon} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="college-preview-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              {c.name}
            </h2>
            <p className="mt-0.5 font-mono text-xs text-ink-3">{c.id}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <Badge tone={toneForStatus(c.status)}>{c.status}</Badge>
              <Badge tone="neutral">{c.plan}</Badge>
              <Badge tone="brand">{def.label}</Badge>
            </div>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
        <section>
          <h3 className="eyebrow mb-2.5">At a glance</h3>
          <div className="grid grid-cols-3 gap-2.5">
            {glance.map(([label, value]) => (
              <div key={label} className="rounded-xl border border-line bg-surface-2/50 px-3 py-2.5">
                <p className="text-xs text-ink-3">{label}</p>
                <p className="mt-1 text-base font-semibold tabular-nums text-ink">{value}</p>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Profile</h3>
          <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line">
            {profile.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[minmax(7rem,38%)_1fr] gap-3 px-3.5 py-2.5 text-sm">
                <dt className="text-ink-3">{label}</dt>
                <dd className="min-w-0 text-ink [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5 flex items-center justify-between">
            Module areas
            <span className="normal-case tracking-normal text-ink-3">
              {c.modules.length} of {TOGGLEABLE_GROUPS.length} on
            </span>
          </h3>
          <ul className="grid grid-cols-2 gap-1.5">
            {TOGGLEABLE_GROUPS.map((g) => {
              const on = c.modules.includes(g);
              return (
                <li key={g} className={cn("flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs", on ? "border-teal/20 bg-teal-soft/60 text-ink" : "border-line text-ink-3")}>
                  <Fi name={on ? "check-circle" : "minus-circle"} className={on ? "text-teal" : "text-ink-3"} />
                  <span className="min-w-0 truncate" title={g}>
                    {g}
                  </span>
                  <span className="sr-only">{on ? "enabled" : "disabled"}</span>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 flex items-center gap-2 text-xs text-ink-3">
            <Fi name="info" /> Core academics, assessment and administration are always on.
          </p>
        </section>
      </div>

      {confirmSuspend ? (
        <div className="border-t border-rose/25 bg-rose-soft/70 px-5 py-4" role="alertdialog" aria-labelledby="suspend-title" aria-describedby="suspend-body">
          <p id="suspend-title" className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Fi name="exclamation" className="text-rose" /> Suspend {c.name}?
          </p>
          <p id="suspend-body" className="mt-1 text-xs leading-5 text-ink-2">
            Everyone at this college is signed out at once and cannot sign in until you reactivate it. Its data is kept.
          </p>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={onCancelSuspend} disabled={toggling}>
              Keep active
            </Button>
            <Button variant="danger" size="sm" onClick={onToggle} disabled={toggling}>
              {toggling ? <Spinner /> : <Fi name="pause" />} Suspend college
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2/40 px-5 py-4">
          <Button onClick={onEnter} disabled={entering} className="flex-1">
            {entering ? <Spinner /> : <Fi name="sign-in-alt" />} Enter college
          </Button>
          <LinkButton href={editHref} variant="secondary">
            <Fi name="settings" /> Configure
          </LinkButton>
          {c.status === "Suspended" ? (
            <Button variant="secondary" onClick={onToggle} disabled={toggling}>
              {toggling ? <Spinner /> : <Fi name="play" />} Reactivate
            </Button>
          ) : c.status === "Active" ? (
            <Button variant="secondary" className="ui-btn-danger-outline" onClick={onAskSuspend}>
              <Fi name="pause" /> Suspend
            </Button>
          ) : (
            <LinkButton href={editHref} variant="secondary">
              <Fi name="rocket-lunch" /> Finish onboarding
            </LinkButton>
          )}
        </div>
      )}
    </>
  );
}
