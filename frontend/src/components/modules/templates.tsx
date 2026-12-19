"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, ChevronLeft, ChevronRight, Circle, Clock, Copy, Download, Eye, Filter, History, Layers, Plus, Printer, RotateCw, Search, Sparkles, Trash2, X } from "@/components/ui/fi-icons";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { ConfirmDelete } from "@/components/crud/confirm-delete";
import type {
  CalendarData,
  ChatData,
  DashboardData,
  GalleryData,
  GeneratorData,
  ListData,
  ScorecardData,
  SettingsData,
  WorkflowData,
} from "@/lib/api/schemas";
import { GenerateReply, UpdateSettingsReply } from "@/lib/api/schemas";
import type { ModuleDef } from "@/config/modules";
import { findAgent } from "@/config/agents";
import { apiFetch, ApiError } from "@/lib/api/client";
import { cleanText, mask } from "@/lib/security/sanitize";
import { ChartCard, ChartView } from "@/components/charts/chart-card";
import { ChatPanel } from "@/components/ai/chat-panel";
import { SafeMarkdown } from "@/components/ui/safe-markdown";
import { AiLabel, Notice } from "@/components/ui/notices";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  inputClass,
  selectFilterClass,
  Progress,
  Spinner,
  toneBar,
  toneClasses,
  toneForScore,
  toneForStatus,
} from "@/components/ui/primitives";
import { cn, formatNumber } from "@/lib/utils";
import { InsightList, KpiGrid } from "./shared";

/* ── Dashboard ─────────────────────────────────── */
export function DashboardTemplate({ data }: { data: DashboardData }) {
  return (
    <div className="space-y-6">
      <KpiGrid kpis={data.kpis} />
      {data.charts.length > 0 ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {data.charts.map((c) => (
            <ChartCard key={c.title} spec={c} />
          ))}
        </div>
      ) : null}
      {data.insights.length > 0 ? <InsightList insights={data.insights} /> : null}
    </div>
  );
}

/* ── List / detail ─────────────────────────────── */
export function ListTemplate({ data, mod }: { data: ListData; mod: ModuleDef }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<ListData["rows"][number] | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const filterValues = useMemo(
    () => (data.filterKey ? Array.from(new Set(data.rows.map((r) => String(r[data.filterKey!] ?? "")))).sort() : []),
    [data],
  );
  const rows = useMemo(() => {
    const needle = cleanText(q, 80).toLowerCase();
    return data.rows.filter((r) => {
      if (filter !== "all" && data.filterKey && String(r[data.filterKey]) !== filter) return false;
      if (!needle) return true;
      // Masked columns are excluded from search so hidden values can't be probed.
      return data.columns.some((c) => c.kind !== "masked" && String(r[c.key] ?? "").toLowerCase().includes(needle));
    });
  }, [data, q, filter]);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Reset page to 1 when search or filter changes
  useEffect(() => {
    setPage(1);
  }, [q, filter]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const pagedRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return rows.slice(start, start + pageSize);
  }, [rows, page, pageSize]);

  const handleExportCsv = () => {
    if (!rows.length) return;
    const headers = data.columns.map((c) => `"${c.label.replace(/"/g, '""')}"`);
    const csvRows = rows.map((r) =>
      data.columns.map((c) => {
        const val = r[c.key];
        return `"${String(val ?? "").replace(/"/g, '""')}"`;
      }).join(",")
    );
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...csvRows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `${mod.slug}_export_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setToast(`Exported ${rows.length} records to CSV.`);
  };

  const titleKey = data.columns[0]?.key ?? "";

  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <label htmlFor="list-search" className="sr-only">
            Search {mod.title}
          </label>
          <input id="list-search" value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${mod.title.toLowerCase()}…`} className={cn(inputClass, "pl-9")} />
        </div>
        {data.filterKey ? (
          <div className="flex items-center gap-2">
            <Filter className="size-4 text-ink-3" aria-hidden />
            <label htmlFor="list-filter" className="sr-only">
              Filter
            </label>
            <select id="list-filter" value={filter} onChange={(e) => setFilter(e.target.value)} className={cn(selectFilterClass, "w-full sm:w-auto")}>
              <option value="all">All</option>
              {filterValues.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <Button variant="secondary" onClick={handleExportCsv} disabled={rows.length === 0} title="Export current records to CSV">
          <Download className="size-4" /> Export CSV
        </Button>
        {data.primaryAction ? (
          <Button onClick={() => setToast(`"${data.primaryAction}" opens a form once connected to your institution's live backend.`)}>{data.primaryAction}</Button>
        ) : null}
      </div>
      {toast ? (
        <div className="flex items-center justify-between gap-3 border-b border-line bg-sky-soft px-4 py-2 text-sm text-ink" role="status">
          {toast}
          <button onClick={() => setToast(null)} aria-label="Dismiss" className="rounded p-1 hover:bg-surface-2">
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <div className="p-6">
          <EmptyState title="No matching records" body="Try a different search or filter." />
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-3">
                  {data.columns.map((c) => (
                    <th key={c.key} scope="col" className="whitespace-nowrap px-4 py-3 font-medium">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pagedRows.map((r, i) => (
                  <tr key={i} className="cursor-pointer border-b border-line last:border-0 hover:bg-surface-2/60" onClick={() => setSelected(r)}>
                    {data.columns.map((c, j) => (
                      <td key={c.key} className={cn("px-4 py-3 align-middle", j === 0 && "font-medium text-ink")}>
                        {j === 0 ? (
                          <button className="text-left hover:text-brand hover:underline" onClick={() => setSelected(r)}>
                            <CellView kind={c.kind} value={r[c.key]} />
                          </button>
                        ) : (
                          <CellView kind={c.kind} value={r[c.key]} />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Mobile cards */}
          <ul className="divide-y divide-line md:hidden">
            {pagedRows.map((r, i) => (
              <li key={i}>
                <button className="w-full px-4 py-3 text-left" onClick={() => setSelected(r)}>
                  <p className="font-medium text-ink">{String(r[titleKey] ?? "")}</p>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
                    {data.columns.slice(1, 4).map((c) => (
                      <span key={c.key} className="inline-flex items-center gap-1">
                        <span className="text-ink-3">{c.label}:</span> <CellView kind={c.kind} value={r[c.key]} compact />
                      </span>
                    ))}
                  </div>
                </button>
              </li>
            ))}
          </ul>
          {/* Pagination bar */}
          <div className="flex flex-col items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-ink-3 sm:flex-row">
            <div className="flex items-center gap-3">
              <span>
                Showing {Math.min((page - 1) * pageSize + 1, rows.length)}–{Math.min(page * pageSize, rows.length)} of {rows.length} records
                {rows.length !== data.rows.length ? ` (filtered from ${data.rows.length})` : ""}
              </span>
              <div className="flex items-center gap-1.5">
                <span>Rows:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded border border-line bg-surface px-1.5 py-0.5 text-xs text-ink"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="mr-2">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
              >
                <ChevronLeft className="size-3.5" /> Prev
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
              >
                Next <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>
        </>
      )}

      {selected ? (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Details">
          <button className="absolute inset-0 bg-black/30" aria-label="Close details" onClick={() => setSelected(null)} tabIndex={-1} />
          <aside className="absolute inset-y-0 right-0 w-full max-w-md overflow-y-auto border-l border-line bg-surface p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wide text-ink-3">{mod.title}</p>
                <h2 className="mt-1 text-xl font-semibold text-ink">{String(selected[titleKey] ?? "")}</h2>
              </div>
              <button onClick={() => setSelected(null)} className="rounded-lg p-2 hover:bg-surface-2" aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            <dl className="mt-6 space-y-4">
              {data.columns.slice(1).map((c) => (
                <div key={c.key}>
                  <dt className="text-xs font-medium text-ink-3">{c.label}</dt>
                  <dd className="mt-1 text-sm text-ink">
                    <CellView kind={c.kind} value={selected[c.key]} />
                  </dd>
                </div>
              ))}
            </dl>
          </aside>
        </div>
      ) : null}
    </Card>
  );
}

function CellView({ kind, value, compact }: { kind: string; value: string | number | undefined; compact?: boolean }) {
  if (value === undefined) return <span className="text-ink-3">—</span>;
  switch (kind) {
    case "badge":
      return <Badge tone={toneForStatus(String(value))}>{String(value)}</Badge>;
    case "progress": {
      const n = Number(value);
      return compact ? (
        <span>{n}%</span>
      ) : (
        <span className="flex min-w-28 items-center gap-2">
          <Progress value={n} tone={toneForScore(n)} className="h-1.5" />
          <span className="w-9 text-right text-xs tabular-nums text-ink-2">{n}%</span>
        </span>
      );
    }
    case "masked":
      return (
        <span className="font-mono text-xs text-ink-2" title="Masked for privacy">
          {mask(String(value))}
        </span>
      );
    case "number":
      return <span className="tabular-nums">{typeof value === "number" ? formatNumber(value) : value}</span>;
    default:
      return <span>{String(value)}</span>;
  }
}

/* ── Workflow ──────────────────────────────────── */
export function WorkflowTemplate({ data }: { data: WorkflowData }) {
  const done = data.stages.filter((s) => s.status === "done").length;
  const pctDone = Math.round((done / data.stages.length) * 100);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader title={data.title} subtitle={`${done} of ${data.stages.length} stages complete`} />
        <CardBody>
          <ol className="relative space-y-1">
            {data.stages.map((s, i) => (
              <li key={s.title} className="relative flex gap-4 pb-5 last:pb-0">
                {i < data.stages.length - 1 ? <span className={cn("absolute left-3.25 top-7 h-[calc(100%-1.25rem)] w-0.5", s.status === "done" ? "bg-teal" : "bg-line")} aria-hidden /> : null}
                <span
                  className={cn(
                    "relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border-2",
                    s.status === "done" && "border-teal bg-teal text-white",
                    s.status === "active" && "border-gold bg-gold-soft text-amber",
                    s.status === "todo" && "border-line bg-surface text-ink-3",
                  )}
                  aria-hidden
                >
                  {s.status === "done" ? <Check className="size-4" /> : s.status === "active" ? <Sparkles className="size-3.5" /> : <Circle className="size-2.5" />}
                </span>
                <div className="min-w-0 pt-0.5">
                  <p className={cn("text-sm font-semibold", s.status === "todo" ? "text-ink-3" : "text-ink")}>
                    {s.title}
                    {s.status === "active" ? (
                      <Badge tone="gold" className="ml-2">
                        Current
                      </Badge>
                    ) : null}
                    <span className="sr-only"> — {s.status}</span>
                  </p>
                  <p className="text-sm text-ink-2">{s.description}</p>
                  {s.items.length > 0 ? (
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {s.items.map((it) => (
                        <li key={it}>
                          <Badge tone="neutral">{it}</Badge>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </CardBody>
      </Card>
      <div className="space-y-4">
        <Card className="p-5">
          <p className="text-sm font-medium text-ink-2">Overall progress</p>
          <p className="mt-1 font-serif text-4xl font-semibold text-ink">{pctDone}%</p>
          <Progress value={pctDone} tone="teal" className="mt-3" label="Overall progress" />
        </Card>
        <Notice tone="sky">Each stage can be supported by an AI agent, but stage approvals are made by your mentor or faculty.</Notice>
      </div>
    </div>
  );
}

/* ── Scorecard ─────────────────────────────────── */
export function ScorecardTemplate({ data }: { data: ScorecardData }) {
  const radar = {
    type: "radar" as const,
    title: data.headline,
    xKey: "name",
    series: ["Current", "Target"],
    data: data.dimensions.map((d) => ({ name: d.name, Current: d.score, Target: d.target })),
  };
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader title={data.headline} subtitle="Dimension-level view — no single number decides outcomes" />
          <div className="px-3 pb-4">
            <ChartView spec={radar} height={300} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Dimensions" subtitle={`Overall ${data.overall}%`} />
          <CardBody className="space-y-4">
            {data.dimensions.map((d) => (
              <div key={d.name}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-ink">{d.name}</span>
                  <span className="tabular-nums text-ink-2">
                    {d.score}
                    <span className="text-ink-3"> / target {d.target}</span>
                  </span>
                </div>
                <div className="relative">
                  <Progress value={d.score} tone={d.score >= d.target ? "teal" : toneForScore(d.score)} label={d.name} />
                  <span className="absolute -top-0.5 h-3 w-0.5 bg-ink" style={{ left: `${d.target}%` }} aria-hidden />
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
      <div className="grid gap-6 md:grid-cols-3">
        <ListCard title="Strengths" items={data.strengths} tone="teal" />
        <ListCard title="Gaps" items={data.gaps} tone="amber" />
        <ListCard title="Improvement plan" items={data.plan} tone="brand" numbered />
      </div>
    </div>
  );
}

function ListCard({ title, items, tone, numbered }: { title: string; items: string[]; tone: "teal" | "amber" | "brand"; numbered?: boolean }) {
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody>
        <ul className="space-y-2.5">
          {items.map((it, i) => (
            <li key={it} className="flex gap-2.5 text-sm text-ink-2">
              <span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold", toneClasses[tone])}>
                {numbered ? i + 1 : <CheckCircle2 className="size-3.5" aria-hidden />}
              </span>
              {it}
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

/* ── Calendar ──────────────────────────────────── */
export function CalendarTemplate({ data }: { data: CalendarData }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-6">
        {data.days.map((d) => (
          <Card key={d.day}>
            <CardHeader title={d.day} />
            <CardBody>
              <ol className="space-y-2">
                {d.items.map((it) => (
                  <li key={`${it.time}-${it.title}`} className="flex items-center gap-4 rounded-lg border border-line px-4 py-3">
                    <span className="w-24 shrink-0 text-sm font-medium tabular-nums text-ink-2">{it.time}</span>
                    <span className={cn("h-8 w-1 shrink-0 rounded-full", toneBar[it.tone])} aria-hidden />
                    <span className="min-w-0 flex-1 text-sm text-ink">{it.title}</span>
                    <Badge tone={it.tone} className="hidden sm:inline-flex">
                      {it.tag}
                    </Badge>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        ))}
      </div>
      {data.tips.length > 0 ? (
        <div className="space-y-3">
          {data.tips.map((t) => (
            <Notice key={t} tone="sky">
              {t}
            </Notice>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ── Settings ──────────────────────────────────── */
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function SettingsTemplate({ data, mod }: { data: SettingsData; mod?: ModuleDef }) {
  const qc = useQueryClient();
  const initial = useMemo(() => Object.fromEntries(data.sections.flatMap((s) => s.fields.map((f) => [f.id, f.value]))), [data]);
  const [values, setValues] = useState<Record<string, string | boolean>>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setValues(initial);
  }, [initial]);

  const dirty = JSON.stringify(values) !== JSON.stringify(initial);

  const mutation = useMutation({
    mutationFn: async (payload: Record<string, string | boolean>) => {
      if (!mod?.slug) return;
      return apiFetch(`/api/v1/modules/${mod.slug}`, UpdateSettingsReply, {
        method: "PUT",
        body: { values: payload },
      });
    },
    onSuccess: () => {
      setSaved(true);
      setSaveError(null);
      if (mod?.slug) {
        qc.invalidateQueries({ queryKey: ["module", mod.slug] });
      }
      if (mod?.slug === "notifications-config") {
        qc.invalidateQueries({ queryKey: ["notifications"] });
      }
    },
    onError: (err) => {
      setSaveError(err instanceof ApiError ? err.message : "Failed to save settings to the server.");
    },
  });

  const save = () => {
    const next: Record<string, string> = {};
    for (const s of data.sections)
      for (const f of s.fields) {
        const v = values[f.id];
        if (f.type === "color" && (typeof v !== "string" || !COLOR_RE.test(v))) next[f.id] = "Use a hex colour like #1e2a5a.";
        if (f.type === "text" && typeof v === "string" && (cleanText(v, 120).length === 0 || v.length > 120)) next[f.id] = "Required, up to 120 characters.";
        if (f.type === "select" && f.options && !f.options.includes(String(v))) next[f.id] = "Choose a listed option.";
      }
    setErrors(next);
    if (Object.keys(next).length === 0) {
      mutation.mutate(values);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      {data.sections.map((s) => (
        <Card key={s.title}>
          <CardHeader title={s.title} subtitle={s.description} />
          <CardBody className="space-y-5">
            {s.fields.map((f) => {
              const id = `setting-${f.id}`;
              const v = values[f.id];
              if (f.type === "toggle") {
                const isChecked = v === true;
                const toggleValue = () => {
                  setSaved(false);
                  setSaveError(null);
                  setValues((p) => ({ ...p, [f.id]: !(p[f.id] === true) }));
                };
                return (
                  <div
                    key={f.id}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleValue();
                      }
                    }}
                    className={cn(
                      "group flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-3.5 transition-all duration-200",
                      isChecked
                        ? "border-emerald-500/30 bg-emerald-500/3 shadow-sm hover:border-emerald-500/50 hover:bg-emerald-500/6"
                        : "border-line/70 bg-surface hover:border-line hover:bg-surface-2/50",
                    )}
                    onClick={toggleValue}
                  >
                    <div className="min-w-0 flex-1">
                      <label htmlFor={id} className="cursor-pointer text-sm font-semibold text-ink group-hover:text-brand transition-colors">
                        {f.label}
                      </label>
                      {f.help ? <p className="mt-0.5 text-xs text-ink-3 leading-relaxed">{f.help}</p> : null}
                    </div>
                    <button
                      id={id}
                      type="button"
                      role="switch"
                      aria-checked={isChecked}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleValue();
                      }}
                      className={cn(
                        "relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-300 ease-in-out focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:ring-offset-2",
                        isChecked ? "bg-emerald-600 dark:bg-emerald-500 shadow-sm" : "bg-line hover:bg-line-2",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-md ring-0 transition-transform duration-300 ease-in-out",
                          isChecked ? "translate-x-5" : "translate-x-0",
                        )}
                      />
                    </button>
                  </div>
                );
              }
              return (
                <Field key={f.id} label={f.label} htmlFor={id} hint={f.help} error={errors[f.id]}>
                  {f.type === "select" ? (
                    <select
                      id={id}
                      value={String(v)}
                      onChange={(e) => {
                        setSaved(false);
                        setSaveError(null);
                        setValues((p) => ({ ...p, [f.id]: e.target.value }));
                      }}
                      className={inputClass}
                    >
                      {f.options?.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  ) : f.type === "color" ? (
                    <div className="flex items-center gap-3">
                      <input
                        id={id}
                        type="color"
                        value={COLOR_RE.test(String(v)) ? String(v) : "#000000"}
                        onChange={(e) => {
                          setSaved(false);
                          setSaveError(null);
                          setValues((p) => ({ ...p, [f.id]: e.target.value }));
                        }}
                        className="h-10 w-14 cursor-pointer rounded-lg border border-line bg-surface"
                      />
                      <code className="text-sm text-ink-2">{String(v)}</code>
                    </div>
                  ) : (
                    <input
                      id={id}
                      value={String(v)}
                      maxLength={120}
                      onChange={(e) => {
                        setSaved(false);
                        setSaveError(null);
                        setValues((p) => ({ ...p, [f.id]: e.target.value }));
                      }}
                      className={inputClass}
                    />
                  )}
                </Field>
              );
            })}
          </CardBody>
        </Card>
      ))}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Button onClick={save} disabled={!dirty || mutation.isPending}>
            {mutation.isPending ? (
              <>
                <Spinner className="mr-2 size-4" /> Saving…
              </>
            ) : (
              "Save changes"
            )}
          </Button>
          {saved && !dirty ? (
            <span className="inline-flex items-center gap-1 text-sm text-teal" role="status">
              <Check className="size-4" /> Changes saved and applied dynamically to your institution.
            </span>
          ) : null}
        </div>
        {saveError ? (
          <p className="text-sm text-rose" role="alert">
            {saveError}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/* ── Gallery ───────────────────────────────────── */
export function GalleryTemplate({ data }: { data: GalleryData }) {
  const [selectedTag, setSelectedTag] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const item of data.items) {
      if (item.tag) set.add(item.tag);
    }
    return ["All", ...Array.from(set)];
  }, [data.items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return data.items.filter((it) => {
      if (selectedTag !== "All" && it.tag !== selectedTag) return false;
      if (q && !it.title.toLowerCase().includes(q) && !it.description.toLowerCase().includes(q) && !it.tag.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data.items, selectedTag, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Controls Bar: Department Filter & Search */}
      {tags.length > 2 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3 sm:flex-row sm:items-center sm:justify-between shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-ink-3 pl-1 flex items-center gap-1.5">
              <Filter className="size-3.5" />
              Department:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => {
                const isSelected = selectedTag === tag;
                const count = tag === "All" ? data.items.length : data.items.filter((x) => x.tag === tag).length;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(tag)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                      isSelected
                        ? "bg-brand text-white shadow-xs"
                        : "bg-surface-2 text-ink-2 hover:bg-surface-3 hover:text-ink"
                    )}
                  >
                    {tag}
                    <span className={cn("ml-1.5 rounded-full px-1.5 py-0.2 text-[10px]", isSelected ? "bg-white/20 text-white" : "bg-surface text-ink-3")}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative min-w-50 sm:w-60">
            <input
              type="text"
              placeholder="Search labs & practicals..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={cn(inputClass, "h-8 py-1 pl-8 text-xs")}
            />
            <Search className="absolute left-2.5 top-2.5 size-3.5 text-ink-3" />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-2 rounded p-0.5 text-ink-3 hover:text-ink"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Grid */}
      {filteredItems.length === 0 ? (
        <Card className="p-8 text-center border-dashed border-line">
          <p className="text-sm font-medium text-ink">No labs match this department filter.</p>
          <p className="mt-1 text-xs text-ink-3">Try choosing "All" or clearing the search query.</p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSelectedTag("All");
              setSearchQuery("");
            }}
            className="mt-3 text-xs"
          >
            Reset Filters
          </Button>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((it, idx) => (
            <Card key={`${it.title}-${it.tag}-${idx}`} className="flex flex-col p-5 transition-all hover:shadow-lg hover:border-brand/30">
              <div className="flex items-start justify-between gap-2">
                <Badge tone={it.tone}>{it.tag}</Badge>
                {it.meta ? (
                  <span className="text-xs font-semibold text-teal bg-teal-soft/60 px-2 py-0.5 rounded-md border border-teal/20">
                    {it.meta.replace(/\s*\(PostgreSQL\)/i, "")}
                  </span>
                ) : null}
              </div>
              <h3 className="mt-3 font-sans text-base font-semibold text-ink">{it.title}</h3>
              <p className="mt-1 flex-1 text-sm text-ink-2">{it.description}</p>
              {typeof it.progress === "number" ? <Progress value={it.progress} tone={it.tone} className="mt-4" label={`${it.title} progress`} /> : null}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Chat ──────────────────────────────────────── */
export function ChatTemplate({ data, mod }: { data: ChatData; mod: ModuleDef }) {
  const agent = findAgent(mod.agent);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <Card className="flex h-[70vh] min-h-120 flex-col overflow-hidden">
        <ChatPanel agent={mod.agent ?? "mentor"} agentName={agent?.name ?? mod.title} intro={data.intro} suggestions={data.suggestions} context={data.context} className="flex-1" />
      </Card>
      <div className="space-y-4">
        {agent ? (
          <Card className="p-5">
            <p className="text-xs uppercase tracking-wide text-ink-3">Agent</p>
            <p className="mt-1 font-semibold text-ink">{agent.name}</p>
            <p className="mt-1 text-sm text-ink-2">{agent.summary}</p>
          </Card>
        ) : null}
        <Notice tone="sky">Answers marked <strong>Institution source</strong> come from approved documents. Everything else is a general AI explanation — verify before relying on it.</Notice>
      </div>
    </div>
  );
}

/* ── Generator ─────────────────────────────────── */
interface ParsedFlashcard {
  id: number;
  title: string;
  front: string;
  back: string;
  hook?: string;
}

function extractFlashcards(md: string): ParsedFlashcard[] {
  if (!md || !/Flashcard\s+\d+/i.test(md)) return [];
  const cards: ParsedFlashcard[] = [];
  const sections = md.split(/(?:#{1,4}\s*)?Flashcard\s+(\d+)[:\s-]*/i);
  for (let i = 1; i < sections.length; i += 2) {
    const num = parseInt(sections[i] || "0", 10);
    const body = sections[i + 1] || "";
    const lines = body.split("\n");
    const rawTitle = (lines[0] || `Card ${num}`).replace(/^[:\s-]+/, "").trim();

    const frontMatch = body.match(/\*\*Front[^\*]*\*\*:?\s*([\s\S]*?)(?=\n\s*-?\s*\*\*Back|\n\s*###|\n\s*####|$)/i);
    const backMatch = body.match(/\*\*Back[^\*]*\*\*:?\s*([\s\S]*?)(?=\n\s*-?\s*\*\*Memory|\n\s*###|\n\s*####|$)/i);
    const hookMatch = body.match(/\*\*Memory[^\*]*\*\*:?\s*([\s\S]*?)(?=\n\s*###|\n\s*####|$)/i);

    if (frontMatch || backMatch) {
      cards.push({
        id: num || cards.length + 1,
        title: rawTitle || `Card ${cards.length + 1}`,
        front: (frontMatch?.[1] || "").trim().replace(/^-\s*/, ""),
        back: (backMatch?.[1] || "").trim().replace(/^-\s*/, ""),
        hook: hookMatch?.[1]?.trim().replace(/^-\s*/, ""),
      });
    }
  }
  return cards;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatInline(str: string): string {
  const codeSpans: string[] = [];
  const withPlaceholders = str.replace(/`([^`]+)`/g, (_m, code: string) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });
  let out = escapeHtml(withPlaceholders)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx: string) => codeSpans[Number(idx)] ?? "");
  return out;
}

function splitTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableCells(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function formatMarkdownForPrint(md: string): string {
  const lines = md.split(/\r?\n/);
  const html: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i]!;
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith("```")) {
        codeLines.push(lines[i]!);
        i++;
      }
      if (i < lines.length) i++;
      html.push(
        `<pre>${lang ? `<div class="code-lang">${escapeHtml(lang)}</div>` : ""}<code>${escapeHtml(codeLines.join("\n"))}</code></pre>`,
      );
      continue;
    }

    // Horizontal rule
    if (/^-{3,}$/.test(trimmed) || /^\*{3,}$/.test(trimmed)) {
      html.push("<hr/>");
      i++;
      continue;
    }

    // Headings (# .. ####) on a single line
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1]!.length;
      html.push(`<h${level}>${formatInline(hMatch[2]!)}</h${level}>`);
      i++;
      continue;
    }

    // GFM Table
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]!)) {
      const headers = splitTableCells(trimmed);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length) {
        const rowLine = lines[i]!.trim();
        if (!rowLine || !rowLine.includes("|")) break;
        bodyRows.push(splitTableCells(rowLine));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${formatInline(h)}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map((cells) => `<tr>${headers.map((_h, ci) => `<td>${formatInline(cells[ci] ?? "")}</td>`).join("")}</tr>`)
        .join("")}</tbody>`;
      html.push(`<table>${thead}${tbody}</table>`);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith(">")) {
        qLines.push(lines[i]!.trim().replace(/^>\s?/, ""));
        i++;
      }
      html.push(`<blockquote>${qLines.map((l) => formatInline(l)).join("<br/>")}</blockquote>`);
      continue;
    }

    // Unordered or ordered list (with optional indented sub-items)
    const isUl = /^[-*•]\s+/.test(trimmed);
    const isOl = /^\d+[.)]\s+/.test(trimmed);
    if (isUl || isOl) {
      const tag = isOl ? "ol" : "ul";
      const items: string[] = [];
      while (i < lines.length) {
        const cur = lines[i]!;
        const curTrim = cur.trim();
        if (!curTrim) break;
        const subBullet = /^\s{2,}[-*•]\s+(.+)$/.exec(cur);
        if (subBullet && items.length > 0) {
          items[items.length - 1] += `<div class="sub-item">• ${formatInline(subBullet[1]!)}</div>`;
          i++;
          continue;
        }
        const topMatch = isOl ? curTrim.match(/^\d+[.)]\s+(.+)$/) : curTrim.match(/^[-*•]\s+(.+)$/);
        if (!topMatch) break;
        items.push(formatInline(topMatch[1]!));
        i++;
      }
      html.push(`<${tag}>${items.map((item) => `<li>${item}</li>`).join("")}</${tag}>`);
      continue;
    }

    // Paragraph (consecutive plain lines)
    const pLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i]!;
      const curTrim = cur.trim();
      if (
        !curTrim ||
        curTrim.startsWith("```") ||
        /^#{1,4}\s+/.test(curTrim) ||
        /^-{3,}$/.test(curTrim) ||
        curTrim.startsWith(">") ||
        /^[-*•]\s+/.test(curTrim) ||
        /^\d+[.)]\s+/.test(curTrim) ||
        (curTrim.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]!))
      ) {
        break;
      }
      pLines.push(formatInline(curTrim));
      i++;
    }
    html.push(`<p>${pLines.join("<br/>")}</p>`);
  }

  return html.join("\n");
}

function printDocumentDirect({
  markdown,
  flashcards,
  taskName,
  topic,
  modTitle,
}: {
  markdown: string;
  flashcards: ParsedFlashcard[];
  taskName: string;
  topic: string;
  modTitle: string;
}) {
  if (!markdown) return;
  const w = window.open("", "_blank");
  if (!w) return;

  let contentHtml = "";
  if (flashcards.length > 0) {
    contentHtml = `
      <div class="cards-grid">
        ${flashcards
          .map(
            (fc, i) => `
          <div class="fc-card">
            <div class="fc-header">
              <span class="fc-badge">Card ${i + 1} of ${flashcards.length}</span>
              <span class="fc-title">${escapeHtml(fc.title)}</span>
            </div>
            <div class="fc-section">
              <div class="fc-label">Question / Prompt</div>
              <div class="fc-front">${escapeHtml(fc.front)}</div>
            </div>
            <div class="fc-section" style="margin-top: 10px;">
              <div class="fc-label">Answer / Explanation</div>
              <div class="fc-back">${escapeHtml(fc.back)}</div>
            </div>
            ${
              fc.hook
                ? `<div class="fc-hook">
                    <strong>💡 Key Takeaway / Memory Hook:</strong> ${escapeHtml(fc.hook)}
                  </div>`
                : ""
            }
          </div>
        `,
          )
          .join("")}
      </div>
    `;
  } else {
    contentHtml = `<div class="notes-content">${formatMarkdownForPrint(markdown)}</div>`;
  }

  w.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>${escapeHtml(topic)} - ${escapeHtml(taskName)}</title>
        <style>
          @page { size: A4; margin: 15mm; }
          * { box-sizing: border-box; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            color: #0f172a;
            line-height: 1.55;
            margin: 0;
            padding: 24px;
            background: #fff;
          }
          .header {
            border-bottom: 2px solid #2563eb;
            padding-bottom: 12px;
            margin-bottom: 20px;
          }
          .brand {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 1.5px;
            text-transform: uppercase;
            color: #2563eb;
          }
          .title {
            font-size: 20px;
            font-weight: 700;
            margin: 4px 0 6px;
            color: #0f172a;
          }
          .meta {
            font-size: 12px;
            color: #64748b;
          }
          .cards-grid {
            display: flex;
            flex-direction: column;
            gap: 14px;
          }
          .fc-card {
            border: 1px solid #cbd5e1;
            border-radius: 12px;
            padding: 16px;
            background: #f8fafc;
            page-break-inside: avoid;
          }
          .fc-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 8px;
            margin-bottom: 10px;
          }
          .fc-badge {
            font-size: 11px;
            font-weight: 700;
            color: #2563eb;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .fc-title {
            font-size: 11px;
            font-weight: 600;
            color: #475569;
            background: #fff;
            border: 1px solid #e2e8f0;
            border-radius: 9999px;
            padding: 2px 8px;
          }
          .fc-section {
            margin-bottom: 6px;
          }
          .fc-label {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            color: #64748b;
            margin-bottom: 2px;
          }
          .fc-front {
            font-size: 14px;
            font-weight: 600;
            color: #0f172a;
          }
          .fc-back {
            font-size: 13px;
            color: #1e293b;
            white-space: pre-line;
          }
          .fc-hook {
            margin-top: 10px;
            background: #fef3c7;
            border-left: 3px solid #f59e0b;
            padding: 8px 12px;
            border-radius: 6px;
            font-size: 12px;
            color: #92400e;
          }
          .notes-content {
            font-size: 13.5px;
            line-height: 1.65;
            color: #1e293b;
          }
          .notes-content h1, .notes-content h2, .notes-content h3, .notes-content h4 {
            color: #0f172a;
            font-weight: 700;
            margin-top: 20px;
            margin-bottom: 8px;
            page-break-after: avoid;
            break-after: avoid;
          }
          .notes-content h1 { font-size: 18px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
          .notes-content h2 { font-size: 16px; }
          .notes-content h3 { font-size: 15px; }
          .notes-content h4 { font-size: 14px; }
          .notes-content p {
            margin: 8px 0;
          }
          .notes-content hr {
            border: none;
            border-top: 1px solid #e2e8f0;
            margin: 16px 0;
          }
          .notes-content ul, .notes-content ol {
            padding-left: 22px;
            margin: 8px 0 12px;
          }
          .notes-content li {
            margin-bottom: 5px;
          }
          .notes-content .sub-item {
            margin-top: 3px;
            padding-left: 10px;
            color: #334155;
            font-size: 13px;
          }
          .notes-content blockquote {
            margin: 12px 0;
            padding: 10px 14px;
            background: #f8fafc;
            border-left: 3px solid #2563eb;
            border-radius: 0 8px 8px 0;
            color: #334155;
            font-size: 13px;
          }
          .notes-content table {
            width: 100%;
            border-collapse: collapse;
            margin: 14px 0;
            font-size: 12.5px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .notes-content th, .notes-content td {
            border: 1px solid #cbd5e1;
            padding: 7px 10px;
            text-align: left;
            vertical-align: top;
          }
          .notes-content th {
            background: #f1f5f9;
            font-weight: 700;
            color: #0f172a;
          }
          .notes-content tr:nth-child(even) td {
            background: #f8fafc;
          }
          .notes-content pre {
            background: #0f172a;
            color: #f8fafc;
            padding: 12px 14px;
            border-radius: 8px;
            overflow-x: auto;
            font-size: 12px;
            line-height: 1.5;
            margin: 12px 0;
            white-space: pre-wrap;
            word-break: break-word;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .notes-content pre code {
            background: transparent;
            color: inherit;
            padding: 0;
            font-size: inherit;
          }
          .notes-content .code-lang {
            font-size: 10px;
            text-transform: uppercase;
            letter-spacing: 0.8px;
            color: #94a3b8;
            margin-bottom: 6px;
            font-family: sans-serif;
          }
          code {
            background: #f1f5f9;
            color: #0f172a;
            padding: 1.5px 5px;
            border-radius: 4px;
            font-size: 12px;
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          }
          @media print {
            body { padding: 0; }
            .notes-content pre {
              background: #f8fafc;
              color: #0f172a;
              border: 1px solid #cbd5e1;
            }
            .notes-content .code-lang { color: #64748b; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="brand">ColossusIQ · ${escapeHtml(modTitle)} · ${escapeHtml(taskName)}</div>
          <h1 class="title">${escapeHtml(topic)}</h1>
          <div class="meta">Generated on ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</div>
        </div>
        ${contentHtml}
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 250);
          };
        </script>
      </body>
    </html>
  `);
  w.document.close();
}

const DocumentHistoryItemSchema = z.object({
  id: z.string(),
  module: z.string(),
  task: z.string(),
  title: z.string(),
  inputText: z.string().optional().default(""),
  markdown: z.string(),
  createdAt: z.string(),
});
type DocumentHistoryItem = z.infer<typeof DocumentHistoryItemSchema>;

const DocumentHistoryResponseSchema = z.object({
  ok: z.boolean(),
  history: z.array(DocumentHistoryItemSchema),
});

const PREAMBLE_PREFIXES = [
  "institution:",
  "department:",
  "department of ",
  "course:",
  "assessment:",
  "duration:",
  "target level:",
  "class level:",
  "target outcome:",
  "stream:",
  "subject:",
  "date:",
  "max marks:",
  "maximum marks:",
  "time allowed:",
  "anna institute of technology",
];

/** Strips redundant top-of-document institution/course/duration preamble lines for Copilot and preserves key-value line breaks. */
function formatDisplayMarkdown(md: string, stripPreamble = false): string {
  let lines = md.split(/\r?\n/);
  if (stripPreamble) {
    let idx = 0;
    const isPreambleLine = (raw: string) => {
      const s = raw.replace(/^[#>*\s]+|\*+/g, "").trim();
      if (!s || /^---+$/.test(s)) return true;
      const low = s.toLowerCase();
      return PREAMBLE_PREFIXES.some((p) => low.startsWith(p));
    };
    while (idx < lines.length && idx < 14 && isPreambleLine(lines[idx]!)) {
      idx++;
    }
    if (idx > 0 && idx < lines.length) {
      lines = lines.slice(idx);
    }
  }
  let inFence = false;
  return lines
    .map((line, i) => {
      if (line.trim().startsWith("```")) inFence = !inFence;
      if (inFence) return line;
      const next = lines[i + 1];
      if (!next) return line;
      const isKv = /^(?:\*\*)?[A-Z][A-Za-z0-9 /&()-]{1,28}:(?:\*\*)?\s+\S/.test(line.trim());
      const nextIsKv = /^(?:\*\*)?[A-Z][A-Za-z0-9 /&()-]{1,28}:(?:\*\*)?\s+\S/.test(next.trim());
      if (isKv && nextIsKv && !line.endsWith("  ")) {
        return `${line}  `;
      }
      return line;
    })
    .join("\n");
}

const CopilotTopicsResponseSchema = z.object({
  course: z.string(),
  source: z.enum(["gemini", "curriculum", "fallback"]),
  topics: z.array(z.string()),
  customTopics: z.array(z.string()).optional(),
  fallbackReason: z.string().optional(),
});

export function GeneratorTemplate({ data, mod }: { data: GeneratorData; mod: ModuleDef }) {
  const isCopilot = mod.slug === "copilot";
  const hasHistory = mod.slug === "document-ai" || isCopilot;
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<"generate" | "history">("generate");
  const [historySearch, setHistorySearch] = useState("");
  const [toDelete, setToDelete] = useState<{ id: string; title: string } | null>(null);

  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(data.fields.map((f) => [f.name, f.defaultValue ?? f.options?.[0] ?? ""])),
  );
  const [topicRefreshTick, setTopicRefreshTick] = useState<number>(0);
  const [manualTopicMode, setManualTopicMode] = useState<boolean>(false);
  const [copied, setCopied] = useState(false);
  const [activeCardIndex, setActiveCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [viewMode, setViewMode] = useState<"interactive" | "all">("interactive");
  const [currentOutput, setCurrentOutput] = useState<{
    markdown: string;
    title: string;
    task: string;
    source?: "gemini" | "fallback";
    model?: string;
    fallbackReason?: string;
  } | null>(null);

  const selectedCourse = (values.course || "").trim();
  const effectiveCourse = selectedCourse || "General / Any Course";
  const hasSelectedCourse = isCopilot && Boolean(selectedCourse) && selectedCourse !== "General / Any Course";

  const topicsQuery = useQuery({
    queryKey: ["copilot-topics", effectiveCourse, topicRefreshTick],
    queryFn: () =>
      apiFetch(
        `/api/v1/copilot/topics?course=${encodeURIComponent(effectiveCourse)}${topicRefreshTick > 0 ? "&refresh=1" : ""}`,
        CopilotTopicsResponseSchema,
      ),
    enabled: isCopilot,
  });

  const saveCustomTopic = useMutation({
    mutationFn: (body: { course: string; topic: string }) =>
      apiFetch("/api/v1/copilot/topics", CopilotTopicsResponseSchema, { method: "POST", body }),
    onSuccess: (res) => {
      qc.setQueryData(["copilot-topics", effectiveCourse, topicRefreshTick], res);
      void qc.invalidateQueries({ queryKey: ["copilot-topics", effectiveCourse] });
      setManualTopicMode(false);
    },
  });

  // Fetch saved history (Document AI and Faculty AI Copilot)
  const historyQuery = useQuery({
    queryKey: ["document-ai-history", mod.slug],
    queryFn: () =>
      apiFetch(
        `/api/v1/document-ai/history?module=${encodeURIComponent(mod.slug)}`,
        DocumentHistoryResponseSchema,
      ),
    enabled: hasHistory,
  });

  const saveToHistory = useMutation({
    mutationFn: (body: { module: string; task: string; title: string; inputText: string; markdown: string }) =>
      apiFetch("/api/v1/document-ai/history", z.object({ ok: z.boolean(), record: z.any() }), { method: "POST", body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["document-ai-history", mod.slug] });
    },
  });

  const deleteFromHistory = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/document-ai/history/${encodeURIComponent(id)}`, z.object({ ok: z.boolean() }), { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["document-ai-history", mod.slug] });
      setToDelete(null);
    },
  });

  const mutation = useMutation({
    mutationFn: (inputs: Record<string, string>) =>
      apiFetch("/api/v1/ai/generate", GenerateReply, { method: "POST", body: { module: mod.slug, inputs } }),
    onSuccess: (res, inputs) => {
      const task = inputs.tool || inputs.task || "Create flashcards";
      const topicPart = inputs.topic?.trim() || inputs.text?.trim() || inputs.prompt?.trim() || "";
      const title =
        mod.slug === "copilot"
          ? (topicPart || `${task} Draft`).slice(0, 80)
          : topicPart.slice(0, 50) || "Study Document";
      const inputSummary =
        mod.slug === "copilot"
          ? [inputs.course, topicPart, inputs.duration ? `${inputs.duration} min` : "", inputs.level].filter(Boolean).join(" · ")
          : inputs.text || inputs.prompt || "";
      setCurrentOutput({
        markdown: res.markdown,
        title,
        task,
        source: res.source,
        model: res.model,
        fallbackReason: res.fallbackReason,
      });
      if (hasHistory) {
        saveToHistory.mutate({
          module: mod.slug,
          task,
          title,
          inputText: inputSummary,
          markdown: res.markdown,
        });
      }
    },
  });

  const activeMarkdown = currentOutput?.markdown || mutation.data?.markdown || "";
  const activeTask = currentOutput?.task || values.task || mod.title;
  const activeTitle = currentOutput?.title || values.text?.slice(0, 50) || values.prompt?.slice(0, 50) || mod.title;

  const flashcards = useMemo(() => {
    return activeMarkdown ? extractFlashcards(activeMarkdown) : [];
  }, [activeMarkdown]);

  useEffect(() => {
    setActiveCardIndex(0);
    setIsFlipped(false);
    setViewMode("interactive");
  }, [activeMarkdown]);

  const downloadMarkdown = () => {
    if (!activeMarkdown) return;
    const topic = (activeTitle || "document")
      .trim()
      .slice(0, 30)
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .toLowerCase() || "notes";
    const filename = `${topic}-${Date.now().toString().slice(-4)}.md`;
    const blob = new Blob([activeMarkdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const cleanPrintTitle = (title: string, task: string) =>
    task && title.toLowerCase().startsWith(`${task.toLowerCase()}:`)
      ? title.slice(task.length + 1).trim()
      : title;

  const exportPdf = () => {
    if (!activeMarkdown) return;
    printDocumentDirect({
      markdown: formatDisplayMarkdown(activeMarkdown, isCopilot),
      flashcards,
      taskName: activeTask,
      topic: cleanPrintTitle(activeTitle, activeTask),
      modTitle: mod.title,
    });
  };

  const viewHistoryItem = (item: DocumentHistoryItem) => {
    setCurrentOutput({ markdown: item.markdown, title: item.title, task: item.task });
    if (mod.slug === "copilot") {
      setValues((v) => ({ ...v, tool: item.task || v.tool || "Lesson plan" }));
    } else if (item.inputText) {
      setValues((v) => ({ ...v, text: item.inputText, prompt: item.inputText, task: item.task }));
    }
    setActiveTab("generate");
  };

  const [historyPage, setHistoryPage] = useState<number>(1);
  const [historyPageSize, setHistoryPageSize] = useState<number>(6);

  useEffect(() => {
    setHistoryPage(1);
  }, [historySearch]);

  const historyList: DocumentHistoryItem[] = historyQuery.data?.history || [];
  const filteredHistory = historyList.filter((item: DocumentHistoryItem) => {
    if (!historySearch.trim()) return true;
    const q = historySearch.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.task.toLowerCase().includes(q) ||
      Boolean(item.inputText && item.inputText.toLowerCase().includes(q))
    );
  });

  const totalItems = filteredHistory.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / historyPageSize));
  const currentPage = Math.min(historyPage, totalPages);
  const paginatedHistory = filteredHistory.slice((currentPage - 1) * historyPageSize, currentPage * historyPageSize);

  return (
    <div className="space-y-6">
      {/* ── Top Tabs: Generate vs History ── */}
      {hasHistory ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-line pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("generate")}
              className={cn(
                "flex items-center gap-2 rounded-xl px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold transition-all",
                activeTab === "generate"
                  ? "bg-brand text-white shadow-xs"
                  : "bg-surface-2 text-ink-2 hover:bg-surface-3 hover:text-ink",
              )}
            >
              <Sparkles className="size-3.5 sm:size-4" />
              <span>Generate</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={cn(
                "flex items-center gap-2 rounded-xl px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold transition-all",
                activeTab === "history"
                  ? "bg-brand text-white shadow-xs"
                  : "bg-surface-2 text-ink-2 hover:bg-surface-3 hover:text-ink",
              )}
            >
              <History className="size-3.5 sm:size-4" />
              <span>History</span>
              {historyList.length > 0 ? (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-bold",
                    activeTab === "history" ? "bg-white/20 text-white" : "bg-brand/10 text-brand",
                  )}
                >
                  {historyList.length}
                </span>
              ) : null}
            </button>
          </div>

          {saveToHistory.isPending ? (
            <span className="flex items-center gap-1.5 text-xs text-brand font-medium">
              <Spinner /> Saving to history…
            </span>
          ) : null}
        </div>
      ) : null}

      {hasHistory && activeTab === "history" ? (
        <Card>
          <CardHeader
            title={mod.slug === "copilot" ? "Saved Copilot History" : "Saved Document History"}
            subtitle="View, study, export, or delete previous AI-generated materials"
            action={
              <div className="relative w-48 sm:w-64">
                <Search className="absolute left-3 top-2.5 size-3.5 text-ink-3" />
                <input
                  type="text"
                  placeholder="Search history…"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  className={cn(inputClass, "pl-8 text-xs")}
                />
              </div>
            }
          />
          <CardBody>
            {historyQuery.isLoading ? (
              <div className="flex items-center justify-center py-12 text-ink-3">
                <Spinner />
                <span className="ml-2 text-sm">Loading history…</span>
              </div>
            ) : filteredHistory.length === 0 ? (
              <EmptyState
                title="No saved documents found"
                body={
                  historySearch
                    ? "No history matches your search filter."
                    : "Documents you generate will be automatically saved here for quick review, study, and printing."
                }
              />
            ) : (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {paginatedHistory.map((item: DocumentHistoryItem) => (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between rounded-2xl border border-line bg-surface p-4 shadow-2xs hover:border-brand/40 transition-all"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <Badge tone="brand">{item.task}</Badge>
                          <span className="text-[11px] text-ink-3 flex items-center gap-1">
                            <Clock className="size-3" />
                            {new Date(item.createdAt).toLocaleDateString("en-IN", {
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <h4 className="font-semibold text-sm text-ink line-clamp-1">{item.title}</h4>
                        <p className="mt-1.5 text-xs text-ink-3 line-clamp-3 leading-relaxed">
                          {item.inputText || item.markdown.slice(0, 150)}
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-line/60 pt-3">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => viewHistoryItem(item)}
                          className="text-xs font-semibold gap-1.5 px-3"
                        >
                          <Eye className="size-4 stroke-[2.2]" /> View
                        </Button>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              const fc = extractFlashcards(item.markdown);
                              printDocumentDirect({
                                markdown: formatDisplayMarkdown(item.markdown, isCopilot),
                                flashcards: fc,
                                taskName: item.task,
                                topic: cleanPrintTitle(item.title, item.task),
                                modTitle: mod.title,
                              });
                            }}
                            title="Export as PDF"
                            className="text-xs font-semibold gap-1.5 px-2.5 hover:border-brand hover:text-brand"
                          >
                            <Printer className="size-4 stroke-[2.2]" />
                            <span>PDF</span>
                          </Button>
                          <button
                            type="button"
                            onClick={() => setToDelete({ id: item.id, title: item.title })}
                            title="Delete from history"
                            className="flex size-8 items-center justify-center rounded-lg border border-rose/30 bg-rose-soft/60 text-rose font-bold hover:bg-rose hover:text-white transition-all shadow-2xs"
                            aria-label="Delete document"
                          >
                            <Trash2 className="size-4 stroke-[2.2]" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* ── Pagination Footer ── */}
                {totalItems > 0 ? (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-line/70 pt-4 mt-6">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs text-ink-3">
                      <span>
                        Showing{" "}
                        <strong className="text-ink font-semibold">
                          {(currentPage - 1) * historyPageSize + 1}
                        </strong>{" "}
                        to{" "}
                        <strong className="text-ink font-semibold">
                          {Math.min(currentPage * historyPageSize, totalItems)}
                        </strong>{" "}
                        of <strong className="text-ink font-semibold">{totalItems}</strong> documents
                      </span>

                      <span className="text-ink-4 hidden sm:inline">·</span>

                      <label className="flex items-center gap-1.5 text-ink-3">
                        <span>Per page:</span>
                        <select
                          value={historyPageSize}
                          onChange={(e) => {
                            setHistoryPageSize(Number(e.target.value));
                            setHistoryPage(1);
                          }}
                          className="rounded-lg border border-line bg-surface px-2 py-1 text-xs text-ink"
                        >
                          <option value={6}>6</option>
                          <option value={9}>9</option>
                          <option value={18}>18</option>
                          <option value={30}>30</option>
                        </select>
                      </label>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                        disabled={currentPage <= 1}
                        className="text-xs gap-1"
                      >
                        <ChevronLeft className="size-3.5" /> Previous
                      </Button>
                      <span className="text-xs text-ink-2 font-medium px-2">
                        Page {currentPage} of {totalPages}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setHistoryPage((p) => Math.min(totalPages, p + 1))}
                        disabled={currentPage >= totalPages}
                        className="text-xs gap-1"
                      >
                        Next <ChevronRight className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </CardBody>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
          <Card className="h-fit">
            <CardHeader title="Inputs" subtitle={findAgent(mod.agent)?.name} />
            <CardBody>
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleaned = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, cleanText(v, 4000)]));
                  if (isCopilot && !manualTopicMode) {
                    const list = topicsQuery.data?.topics ?? [];
                    const cur = (cleaned.topic ?? "").trim().toLowerCase();
                    if (list.length > 0 && !list.some((t) => t.toLowerCase() === cur)) {
                      cleaned.topic = list[0]!;
                    }
                  }
                  mutation.mutate(cleaned);
                }}
              >
                {data.fields.map((f) => {
                  const id = `gen-${f.name}`;
                  if (isCopilot && f.name === "topic") {
                    const suggestedTopics = topicsQuery.data?.topics ?? [];
                    const showTopicSuggestions = hasSelectedCourse || suggestedTopics.length > 0;
                    const topicValue = (values.topic ?? "").trim();
                    const isSuggestedMatch = suggestedTopics.some((t) => t.toLowerCase() === topicValue.toLowerCase());
                    const canSaveManualTopic = topicValue.length >= 2 && !isSuggestedMatch;
                    const topicSource = topicsQuery.data?.source;

                    return (
                      <div key={f.name} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor={showTopicSuggestions ? "gen-suggested-topic" : id} className="block text-sm font-medium text-ink">
                            Topic
                          </label>
                          {showTopicSuggestions ? (
                            <div className="flex items-center gap-1.5">
                              {topicsQuery.data && hasSelectedCourse ? (
                                <span
                                  title={
                                    topicSource === "gemini"
                                      ? "AI-suggested topics for this course"
                                      : topicSource === "curriculum"
                                      ? "Topics loaded from course syllabus"
                                      : "Suggested course topics"
                                  }
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                                    topicSource === "gemini"
                                      ? "bg-teal-500/10 text-teal-600 dark:text-teal-400"
                                      : topicSource === "curriculum"
                                      ? "bg-brand/10 text-brand"
                                      : "bg-surface-2 text-ink-3",
                                  )}
                                >
                                  {topicSource === "gemini" ? <Sparkles className="size-3" /> : null}
                                  {topicSource === "gemini" ? "AI" : topicSource === "curriculum" ? "Syllabus" : "Auto"}
                                </span>
                              ) : null}
                              {hasSelectedCourse ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setManualTopicMode(false);
                                    setValues((p) => ({ ...p, topic: "" }));
                                    setTopicRefreshTick((n) => n + 1);
                                  }}
                                  disabled={topicsQuery.isFetching}
                                  aria-label="Refresh suggested topics"
                                  title="Refresh suggested topics"
                                  className="inline-flex size-7 items-center justify-center rounded-lg border border-line bg-surface text-ink-2 transition-colors hover:border-brand/40 hover:bg-surface-2 hover:text-brand disabled:opacity-50"
                                >
                                  <RotateCw className={cn("size-3.5", topicsQuery.isFetching && "animate-spin")} />
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>

                        <div className="space-y-2">
                          {showTopicSuggestions && !manualTopicMode && (topicsQuery.isLoading || suggestedTopics.length > 0) ? (
                            topicsQuery.isLoading ? (
                              <div className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-ink-3">
                                <Spinner /> Loading course topics…
                              </div>
                            ) : (
                              <select
                                id="gen-suggested-topic"
                                className={inputClass}
                                value={suggestedTopics.find((t) => t.toLowerCase() === topicValue.toLowerCase()) ?? suggestedTopics[0] ?? ""}
                                onChange={(e) => {
                                  const picked = e.target.value;
                                  if (picked === "__manual__") {
                                    setManualTopicMode(true);
                                    setValues((p) => ({ ...p, topic: "" }));
                                    setTimeout(() => document.getElementById("gen-topic")?.focus(), 0);
                                  } else {
                                    setValues((p) => ({ ...p, topic: picked }));
                                  }
                                }}
                              >
                                {suggestedTopics.map((t) => (
                                  <option key={t} value={t}>
                                    {t}
                                  </option>
                                ))}
                                <option value="__manual__">Enter topic manually…</option>
                              </select>
                            )
                          ) : (
                            <>
                              <input
                                id={id}
                                type="text"
                                maxLength={200}
                                className={inputClass}
                                placeholder={showTopicSuggestions ? "Type a custom topic…" : f.placeholder}
                                value={values[f.name]}
                                onChange={(e) => setValues((p) => ({ ...p, [f.name]: e.target.value }))}
                              />
                              <div className="flex items-center justify-between gap-2">
                                {canSaveManualTopic ? (
                                  <button
                                    type="button"
                                    onClick={() => saveCustomTopic.mutate({ course: effectiveCourse, topic: topicValue })}
                                    disabled={saveCustomTopic.isPending}
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-brand hover:underline disabled:opacity-50"
                                  >
                                    {saveCustomTopic.isPending ? <Spinner /> : <Plus className="size-3" />}
                                    Save to topic list
                                  </button>
                                ) : <span />}
                                {showTopicSuggestions && suggestedTopics.length > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setManualTopicMode(false);
                                      if (!isSuggestedMatch && suggestedTopics[0]) {
                                        setValues((p) => ({ ...p, topic: suggestedTopics[0]! }));
                                      }
                                    }}
                                    className="text-[11px] font-medium text-ink-3 hover:text-brand hover:underline"
                                  >
                                    Pick from list
                                  </button>
                                ) : null}
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <Field key={f.name} label={f.label} htmlFor={id}>
                      {f.type === "select" ? (
                        <select
                          id={id}
                          className={inputClass}
                          value={values[f.name]}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            if (isCopilot && f.name === "course") {
                              setManualTopicMode(false);
                              setValues((p) => ({ ...p, course: nextVal, topic: "" }));
                            } else {
                              setValues((p) => ({ ...p, [f.name]: nextVal }));
                            }
                          }}
                        >
                          {f.options?.map((o) => (
                            <option key={o}>{o}</option>
                          ))}
                        </select>
                      ) : f.type === "textarea" ? (
                        <textarea
                          id={id}
                          rows={5}
                          maxLength={4000}
                          className={inputClass}
                          placeholder={f.placeholder}
                          value={values[f.name]}
                          onChange={(e) => setValues((p) => ({ ...p, [f.name]: e.target.value }))}
                        />
                      ) : (
                        <input
                          id={id}
                          type={f.type === "number" ? "number" : "text"}
                          min={f.type === "number" ? 0 : undefined}
                          max={f.type === "number" ? 10_000_000 : undefined}
                          maxLength={200}
                          className={inputClass}
                          placeholder={f.placeholder}
                          value={values[f.name]}
                          onChange={(e) => setValues((p) => ({ ...p, [f.name]: e.target.value }))}
                        />
                      )}
                    </Field>
                  );
                })}
                <Button type="submit" className="w-full" disabled={mutation.isPending}>
                  {mutation.isPending ? <Spinner /> : <Sparkles className="size-4" />}
                  {data.cta}
                </Button>
              </form>
            </CardBody>
          </Card>

          <Card className="min-h-80 overflow-hidden">
            <CardHeader
              className={activeMarkdown ? "border-b border-line/70 pb-4" : undefined}
              title={
                currentOutput?.title ? (
                  <span className="flex flex-wrap items-center gap-2">
                    {currentOutput.task ? <Badge tone="brand">{currentOutput.task}</Badge> : null}
                    <span className="truncate">{currentOutput.title}</span>
                  </span>
                ) : (
                  "Output"
                )
              }
              subtitle={
                currentOutput?.source === "fallback" ? (
                  <span className="text-xs text-amber">
                    Fallback template ({currentOutput.fallbackReason || "AI unavailable"})
                  </span>
                ) : undefined
              }
              action={
                activeMarkdown ? (
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={exportPdf}
                      title="Export as PDF"
                      className="gap-1.5 text-xs font-medium"
                    >
                      <Printer className="size-3.5" />
                      <span className="hidden sm:inline">PDF</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={downloadMarkdown}
                      title="Download Markdown (.md)"
                      className="gap-1.5 text-xs font-medium"
                    >
                      <Download className="size-3.5" />
                      <span className="hidden sm:inline">.md</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        void navigator.clipboard?.writeText(activeMarkdown).then(() => {
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1500);
                        });
                      }}
                      title="Copy to clipboard"
                      className="gap-1.5 text-xs font-medium"
                    >
                      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                      {copied ? "Copied" : "Copy"}
                    </Button>
                  </div>
                ) : null
              }
            />
            <CardBody>
              {mutation.isError ? (
                <p className="text-sm text-rose" role="alert">
                  {mutation.error instanceof ApiError ? mutation.error.message : "Generation failed."}
                </p>
              ) : mutation.isPending ? (
                <div className="flex items-center gap-2 text-sm text-ink-3">
                  <Spinner /> Generating…
                </div>
              ) : activeMarkdown ? (
                flashcards.length > 0 ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                      <div className="flex items-center gap-1.5 rounded-lg bg-surface-2 p-1 text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => setViewMode("interactive")}
                          className={cn(
                            "flex items-center gap-1.5 rounded-md px-3 py-1 transition-colors",
                            viewMode === "interactive" ? "bg-surface text-brand shadow-xs" : "text-ink-2 hover:text-ink",
                          )}
                        >
                          <Layers className="size-3.5" />
                          <span>Interactive Cards ({flashcards.length})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewMode("all")}
                          className={cn(
                            "rounded-md px-3 py-1 transition-colors",
                            viewMode === "all" ? "bg-surface text-brand shadow-xs" : "text-ink-2 hover:text-ink",
                          )}
                        >
                          <span>Full Notes View</span>
                        </button>
                      </div>
                      <span className="text-xs font-medium text-ink-3">
                        Card {activeCardIndex + 1} of {flashcards.length}
                      </span>
                    </div>

                    {viewMode === "interactive" && flashcards[activeCardIndex] ? (
                      (() => {
                        const card = flashcards[activeCardIndex]!;
                        return (
                          <div className="space-y-4">
                            {/* Active Flashcard Face */}
                            <div
                              onClick={() => setIsFlipped((f) => !f)}
                              className={cn(
                                "group relative flex min-h-65 cursor-pointer select-none flex-col justify-between rounded-2xl border-2 p-6 transition-all duration-300 shadow-xs",
                                isFlipped
                                  ? "border-teal-500/50 bg-teal-500/5 hover:border-teal-500/70 dark:bg-teal-950/20"
                                  : "border-brand/40 bg-brand/5 hover:border-brand/60 dark:bg-brand/10",
                              )}
                            >
                              <div>
                                <div className="mb-3 flex items-center justify-between text-xs font-bold uppercase tracking-wider">
                                  <span className={cn("flex items-center gap-1.5", isFlipped ? "text-teal-600 dark:text-teal-400" : "text-brand")}>
                                    {isFlipped ? "Answer / Explanation" : "Question / Prompt"}
                                  </span>
                                  <span className="rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-ink-2 shadow-2xs">
                                    {card.title}
                                  </span>
                                </div>

                                <div className="py-2 text-ink">
                                  {isFlipped ? (
                                    <div className="space-y-3">
                                      <div className="whitespace-pre-line text-sm leading-relaxed sm:text-base font-normal">
                                        {card.back}
                                      </div>
                                      {card.hook ? (
                                        <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber/30 bg-gold-soft p-3 text-xs text-amber font-medium">
                                          <span className="text-base leading-none">💡</span>
                                          <div>
                                            <strong className="mb-0.5 block font-semibold text-ink">Key Takeaway / Memory Hook:</strong>
                                            {card.hook}
                                          </div>
                                        </div>
                                      ) : null}
                                    </div>
                                  ) : (
                                    <div className="pt-2 text-base font-semibold leading-relaxed text-ink sm:text-lg">
                                      {card.front}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="mt-4 flex items-center justify-between border-t border-line/60 pt-3.5 text-xs text-ink-3">
                                <span className="flex items-center gap-1.5 font-medium text-brand group-hover:underline">
                                  <RotateCw className="size-3.5" />
                                  {isFlipped ? "Click card to flip back to question" : "Click anywhere on card to reveal answer"}
                                </span>
                                <span className="font-semibold text-ink-2">
                                  {activeCardIndex + 1} / {flashcards.length}
                                </span>
                              </div>
                            </div>

                            {/* Navigation Controls */}
                            <div className="flex items-center justify-between pt-1">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={activeCardIndex === 0}
                                onClick={() => {
                                  setIsFlipped(false);
                                  setActiveCardIndex((i) => Math.max(0, i - 1));
                                }}
                                className="flex items-center gap-1 text-xs"
                              >
                                <ChevronLeft className="size-4" /> Previous
                              </Button>

                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                onClick={() => setIsFlipped((f) => !f)}
                                className="flex items-center gap-1.5 text-xs font-semibold"
                              >
                                <RotateCw className="size-3.5" />
                                {isFlipped ? "Show Question" : "Flip to Answer"}
                              </Button>

                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={activeCardIndex === flashcards.length - 1}
                                onClick={() => {
                                  setIsFlipped(false);
                                  setActiveCardIndex((i) => Math.min(flashcards.length - 1, i + 1));
                                }}
                                className="flex items-center gap-1 text-xs"
                              >
                                Next <ChevronRight className="size-4" />
                              </Button>
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                      <div className="space-y-4">
                        <SafeMarkdown>{activeMarkdown}</SafeMarkdown>
                      </div>
                    )}

                    <AiLabel />
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-line/60 bg-surface-2/30 p-4 sm:p-5">
                      <SafeMarkdown>{formatDisplayMarkdown(activeMarkdown, isCopilot)}</SafeMarkdown>
                    </div>
                    <AiLabel />
                  </div>
                )
              ) : (
                <EmptyState title="Nothing generated yet" body="Fill in the inputs and generate. Output is a draft for you to review and edit." />
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* ── Center Delete Confirmation Modal ── */}
      {hasHistory ? (
        <ConfirmDelete
          open={Boolean(toDelete)}
          recordName={toDelete?.title || "Document"}
          singular="Document"
          title="Delete saved document?"
          description={
            <p>
              <span className="font-medium text-ink">{toDelete?.title}</span> will be permanently deleted from your saved history.
            </p>
          }
          busy={deleteFromHistory.isPending}
          error={
            deleteFromHistory.error
              ? deleteFromHistory.error instanceof Error
                ? deleteFromHistory.error.message
                : "Failed to delete document"
              : null
          }
          onCancel={() => setToDelete(null)}
          onConfirm={() => toDelete && deleteFromHistory.mutate(toDelete.id)}
        />
      ) : null}
    </div>
  );
}
