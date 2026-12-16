"use client";

import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Users,
  UserCheck,
  FileText,
  TrendingUp,
  GraduationCap,
  RefreshCw,
  ChevronRight,
  Lightbulb,
} from "@/components/ui/fi-icons";
import { apiFetch } from "@/lib/api/client";
import { DashboardData } from "@/lib/api/schemas";
import type { Role } from "@/lib/auth/roles";
import { TemplateSkeleton } from "@/components/modules/shared";
import { LoadError } from "@/components/ui/load-error";
import { Button, Card, Progress, toneClasses } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

function kpiIcon(label: string) {
  const l = label.toLowerCase();
  if (l.includes("enrolled")) return <UserCheck className="w-5 h-5" />;
  if (l.includes("offer"))    return <FileText className="w-5 h-5" />;
  if (l.includes("average"))  return <GraduationCap className="w-5 h-5" />;
  return <Users className="w-5 h-5" />;
}

function MiniBar({ data, seriesKey }: {
  data: Record<string, string | number>[];
  seriesKey: string;
}) {
  const values = data.map((d) => Number(d[seriesKey]) || 0);
  const max = values.reduce((a, b) => (b > a ? b : a), 1);
  return (
    <div className="flex items-start gap-1 sm:gap-3">
      {data.map((d, i) => {
        const val = values[i] ?? 0;
        const h = Math.round((val / max) * 100);
        const name = String(d.name ?? "");
        return (
          <div key={i} className="flex flex-col items-center gap-2 flex-1 min-w-0 text-center text-xs">
            <div className="flex h-36 w-full flex-col items-center justify-end gap-1 border-b border-line" title={`${name}: ${val}`}>
              <span className="font-semibold text-ink tabular-nums">{val.toLocaleString()}</span>
              <div className="flex w-2/3 max-w-12 items-end" style={{ height: `${h * 0.8}%` }}>
                <div className="w-full rounded-t-md bg-teal" style={{ height: "100%", minHeight: val > 0 ? 4 : 0 }} />
              </div>
            </div>
            <span className="text-ink-2">{name}</span>
          </div>
        );
      })}
    </div>
  );
}

function FunnelRow({ stage, count, max, prev, active, onClick }: {
  stage: string; count: number; max: number; prev?: number; active: boolean; onClick: () => void;
}) {
  const pct = max > 0 ? Math.round((count / max) * 100) : 0;
  const drop = prev !== undefined && prev > 0 ? Math.round(((prev - count) / prev) * 100) : null;
  return (
    <button
      className={cn(
        "w-full cursor-pointer text-left p-2 rounded-lg transition-colors focus-visible:outline-brand",
        active
          ? "bg-brand-soft ring-1 ring-brand/30"
          : "hover:bg-surface-2",
      )}
      aria-expanded={active}
      onClick={onClick}
    >
      <div className="flex items-center justify-between gap-1 mb-2 text-sm">
        <span className="flex items-center gap-1 font-medium text-ink">
          <ChevronRight className={cn("size-4 shrink-0 text-ink-3 transition-transform", active && "rotate-90")} />
          {stage}</span>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {drop !== null && drop > 0 && (
            <span className="rounded-md bg-rose-soft px-1.5 py-0.5 text-xs text-rose font-medium">{drop}% drop</span>
          )}
          <span className="font-semibold text-ink tabular-nums min-w-5 text-right">{count.toLocaleString()}</span>
          <span className="text-xs text-ink-2 tabular-nums w-9 text-right">{pct}%</span>
        </div>
      </div>
      <Progress value={pct} label={stage} className="h-2" />
      {active && (
        <div className="mt-2 pt-2 border-t border-line text-sm text-ink-2">
          <span>
            <strong className="text-ink">{count.toLocaleString()}</strong> applicants reached{" "}
            <strong className="text-ink">{stage}</strong>
            {prev !== undefined && (
              <> &mdash; {(prev - count).toLocaleString()} did not advance from the previous stage</>
            )}
          </span>
        </div>
      )}
    </button>
  );
}

const DONUT_COLORS = ["var(--brand)","var(--teal)","#f59e0b","#10b981","#f43f5e","#8b5cf6","#fb923c"];

function DonutMini({ data }: { data: { name: string; value: number }[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const r = 36; const cx = 44; const cy = 44;
  const circumference = 2 * Math.PI * r;
  const slices = data.reduce<{
    cum: number;
    items: Array<{ name: string; value: number; pct: number; offset: number; dash: number; color: string }>;
  }>(
    (acc, d, i) => {
      const pct = total ? d.value / total : 0;
      const offset = -circumference * acc.cum;
      acc.items.push({ ...d, pct, offset, dash: circumference * pct, color: DONUT_COLORS[i % DONUT_COLORS.length] ?? "#6366f1" });
      return { cum: acc.cum + pct, items: acc.items };
    },
    { cum: 0, items: [] },
  ).items;
  return (
    <div className="flex flex-wrap items-center justify-center gap-5">
      <div className="relative size-32 shrink-0">
        <svg viewBox="0 0 88 88" aria-hidden="true">
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="currentColor" strokeWidth={14} className="text-ink-3/10" />
          {slices.map((s, i) => (
            <circle key={i} cx={cx} cy={cy} r={r} fill="none" stroke={s.color} strokeWidth={14}
              strokeDasharray={`${s.dash} ${circumference}`} strokeDashoffset={s.offset}
              transform={`rotate(-90 ${cx} ${cy})`} className="transition-all duration-500" />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-xs text-ink-2">
          <strong className="text-xl text-ink">{total.toLocaleString()}</strong>Total
        </div>
      </div>
      <div className="flex flex-1 basis-36 flex-col gap-2 min-w-0">
        {slices.map((s, i) => (
          <div key={i} className="flex items-center gap-2 text-sm min-w-0">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
            <span className="break-all text-ink">{s.name}</span>
            <span className="ml-auto text-ink tabular-nums">{s.value.toLocaleString()}</span>
            <span className="w-10 text-right text-ink-2 tabular-nums shrink-0">{Math.round(s.pct * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdmissionInsightsModule({ role: _role }: { role?: Role }) {
  const [activeStage, setActiveStage] = useState<string | null>(null);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["admission-insights"],
    queryFn: () => apiFetch("/api/v1/modules/admission-insights", DashboardData),
    staleTime: 60_000,
  });

  const funnelChart = useMemo(
    () => data?.charts.find((c) => c.title.toLowerCase().includes("funnel")),
    [data],
  );
  const categoryChart = useMemo(
    () => data?.charts.find((c) => c.title.toLowerCase().includes("category") || c.title.toLowerCase().includes("community")),
    [data],
  );
  const programChart = useMemo(
    () => data?.charts.find((c) => c.title.toLowerCase().includes("programme") || c.title.toLowerCase().includes("program")),
    [data],
  );
  const weeklyChart = useMemo(
    () => data?.charts.find((c) => c.title.toLowerCase().includes("week")),
    [data],
  );

  const funnelData = funnelChart?.data ?? [];
  const funnelSeriesKey = funnelChart?.series[0] ?? "Applicants";
  const funnelMax = funnelData.reduce((a, d) => { const v = Number(d[funnelSeriesKey] ?? 0); return v > a ? v : a; }, 0);

  const categoryData = useMemo(
    () => (categoryChart?.data ?? []).map((d) => ({ name: String(d.name ?? ""), value: Number(d.value ?? 0) })),
    [categoryChart],
  );

  const programData = (programChart?.data ?? []).slice(0, 8);
  const programSeriesKey = programChart?.series[0] ?? "Applications";
  const programMax = programData.reduce((a, d) => { const v = Number(d[programSeriesKey] ?? 0); return v > a ? v : a; }, 1);

  if (isLoading) return <TemplateSkeleton />;
  if (isError || !data) return <LoadError error={error} onRetry={() => refetch()} />;

  const { kpis, insights } = data;

  return (
    <div className="space-y-4 pb-8">

      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold text-ink">Admission overview</h2>
        <Button variant="ghost" size="sm" aria-busy={isFetching} onClick={() => refetch()}>
          <RefreshCw className={cn("size-4", isFetching && "motion-safe:animate-spin")} />
          Refresh data
        </Button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {kpis.map((kpi) => (
          <Card key={kpi.label} className="p-3 sm:p-4">
            <div className="flex items-center justify-between gap-1">
              <p className="text-sm font-medium text-ink-2">{kpi.label}</p>
              <div className={cn("hidden shrink-0 rounded-xl p-2 sm:block", toneClasses[kpi.tone ?? "brand"])}>
                {kpiIcon(kpi.label)}
              </div>
            </div>
            <p className="my-1 text-2xl sm:text-3xl font-bold text-ink tabular-nums">{kpi.value}</p>
            {(kpi.delta || kpi.hint) && (
              <p className="text-xs text-ink-2">{kpi.delta ?? kpi.hint}</p>
            )}
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        {/* Admission funnel */}
        {funnelData.length > 0 && (
          <Card className="min-w-0 p-4 sm:p-5 only:col-span-full">
            <div className="mb-3">
              <h3 className="font-semibold text-ink">Admission funnel</h3>
              <p className="mt-1 text-sm text-ink-2">Select a stage for details. Percentages are based on the largest stage ({funnelMax.toLocaleString()}).</p>
            </div>
            <div className="space-y-1">
              {funnelData.map((row, i) => {
                const count = Number(row[funnelSeriesKey] ?? 0);
                const prevRow = i > 0 ? funnelData[i - 1] : undefined;
                const prev = prevRow ? Number(prevRow[funnelSeriesKey] ?? 0) : undefined;
                const stageName = String(row.name ?? "");
                return (
                  <FunnelRow
                    key={stageName}
                    stage={stageName}
                    count={count}
                    max={funnelMax}
                    prev={prev}
                    active={activeStage === stageName}
                    onClick={() => setActiveStage(activeStage === stageName ? null : stageName)}
                  />
                );
              })}
            </div>
          </Card>
        )}
        <div className="grid content-start gap-4 md:grid-cols-2 xl:grid-cols-1 empty:hidden only:col-span-full">
          {categoryData.length > 0 && (
            <Card className="min-w-0 p-4 sm:p-5 only:col-span-full">
              <h3 className="font-semibold text-ink mb-1">{categoryChart?.title ?? "Category Mix"}</h3>
              <p className="text-sm text-ink-2 mb-4">Applicant distribution by community</p>
              <DonutMini data={categoryData} />
            </Card>
          )}
          {programData.length > 0 && (
            <Card className="min-w-0 p-4 sm:p-5 only:col-span-full">
              <h3 className="font-semibold text-ink mb-1">{programChart?.title ?? "Programme Demand"}</h3>
              <p className="text-sm text-ink-2 mb-4">{(programChart?.data.length ?? 0) > 8 ? "Top 8 by applications" : "Applications by programme"}</p>
              <div className="space-y-2.5">
                {programData.map((row, index) => {
                  const count = Number(row[programSeriesKey] ?? 0);
                  const name = String(row.name ?? "");
                  const pct = Math.round((count / programMax) * 100);
                  return (
                    <div key={`${name}-${index}`}>
                      <div className="flex items-center justify-between gap-3 text-sm mb-1">
                        <span className="text-ink break-words">{name}</span>
                        <span className="text-ink font-semibold tabular-nums">{count.toLocaleString()}</span>
                      </div>
                      <Progress value={pct} label={name} tone="teal" />
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* Weekly trend */}
      {weeklyChart && weeklyChart.data.length > 0 && (
        <Card className="min-w-0 p-4 sm:p-5 only:col-span-full">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-semibold text-ink">{weeklyChart.title}</h3>
              <p className="text-sm text-ink-2 mt-1">Applications received over {weeklyChart.data.length} weeks</p>
            </div>
            <TrendingUp className="w-4 h-4 text-ink-3" />
          </div>
          <MiniBar
            data={weeklyChart.data}
            seriesKey={weeklyChart.series[0] ?? "Applications"}
          />
        </Card>
      )}

      {/* Insights */}
      {insights.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-ink-3" />
            <h3 className="font-semibold text-ink">Key Insights</h3>
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            {insights.map((ins) => (
              <Card key={ins.title} className="p-4">
                <p className={cn("mb-2 w-fit rounded-md px-2 py-1 text-sm font-semibold", toneClasses[ins.tone ?? "neutral"])}>{ins.title}</p>
                <p className="text-sm text-ink mb-2">{ins.body}</p>
                <p className="text-xs text-ink-2">Evidence: {ins.evidence}</p>
              </Card>
            ))}
          </div>
        </div>
      )}

    </div>
  );
}
