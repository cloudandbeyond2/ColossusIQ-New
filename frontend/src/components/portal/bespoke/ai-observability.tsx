"use client";

import { Fragment, type MouseEvent, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  RefreshCw,
  Search,
  Server,
} from "@/components/ui/fi-icons";
import { apiFetch } from "@/lib/api/client";
import { ListData } from "@/lib/api/schemas";
import type { Role } from "@/lib/auth/roles";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { LoadError } from "@/components/ui/load-error";
import { TemplateSkeleton } from "@/components/modules/shared";

interface ObservabilityRow {
  id: string;
  time: string;
  provider: string;
  model: string;
  latency: number;
  result: string;
  route: string;
  raw: Record<string, string | number>;
}

const resultTone = (result: string): "teal" | "amber" | "rose" | "neutral" => {
  const lower = result.toLowerCase();
  if (lower.includes("error") || lower.includes("fail") || lower.includes("block")) return "rose";
  if (lower.includes("fallback") || lower.includes("retry") || lower.includes("degrad")) return "amber";
  if (lower.includes("answer") || lower.includes("ok") || lower.includes("success")) return "teal";
  return "neutral";
};

function normalizeRow(row: Record<string, string | number>, index: number): ObservabilityRow {
  const time = String(row.time ?? "—");
  const provider = String(row.provider ?? "unknown");
  const model = String(row.model ?? "—");
  const latency = typeof row.latency === "number" ? row.latency : Number(row.latency) || 0;
  const result = String(row.result ?? "Unknown");
  const route = String(row.route ?? "—");
  return {
    id: `${time}-${provider}-${model}-${index}`,
    time,
    provider,
    model,
    latency,
    result,
    route,
    raw: row,
  };
}

export function AiObservabilityModule({}: { role?: Role | string }) {
  const [search, setSearch] = useState("");
  const [filterProvider, setFilterProvider] = useState("all");
  const [filterModel, setFilterModel] = useState("all");
  const [filterResult, setFilterResult] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["ai-observability"],
    queryFn: () => apiFetch("/api/v1/modules/ai-observability", ListData),
    staleTime: 30_000,
  });

  const rows = useMemo<ObservabilityRow[]>(
    () => (data?.rows ?? []).map((row, idx) => normalizeRow(row, idx)),
    [data?.rows],
  );

  const providers = useMemo(
    () => Array.from(new Set(rows.map((r) => r.provider))).filter(Boolean),
    [rows],
  );
  const models = useMemo(
    () => Array.from(new Set(rows.map((r) => r.model))).filter(Boolean),
    [rows],
  );
  const results = useMemo(
    () => Array.from(new Set(rows.map((r) => r.result))).filter(Boolean),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterProvider !== "all" && r.provider !== filterProvider) return false;
      if (filterModel !== "all" && r.model !== filterModel) return false;
      if (filterResult !== "all" && r.result !== filterResult) return false;
      if (!q) return true;
      return (
        r.provider.toLowerCase().includes(q) ||
        r.model.toLowerCase().includes(q) ||
        r.route.toLowerCase().includes(q) ||
        r.result.toLowerCase().includes(q) ||
        r.time.toLowerCase().includes(q)
      );
    });
  }, [rows, search, filterProvider, filterModel, filterResult]);

  const metrics = useMemo(() => {
    const total = rows.length;
    const avgLatency = total > 0 ? Math.round(rows.reduce((sum, r) => sum + r.latency, 0) / total) : 0;
    const errorCount = rows.filter((r) => resultTone(r.result) === "rose").length;
    const fallbackCount = rows.filter((r) => resultTone(r.result) === "amber").length;
    const healthyCount = total - errorCount;
    const successRate = total > 0 ? Math.round((healthyCount / total) * 100) : 100;
    return { total, avgLatency, errorCount, fallbackCount, successRate };
  }, [rows]);

  const copyDetails = (row: ObservabilityRow) => {
    void navigator.clipboard?.writeText(JSON.stringify(row.raw, null, 2));
    setCopiedId(row.id);
    setTimeout(() => setCopiedId((prev) => (prev === row.id ? null : prev)), 1500);
  };

  if (isLoading) return <TemplateSkeleton />;
  if (error) return <LoadError error={error} onRetry={() => refetch()} />;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-ink-3">
            <span>AI Calls Logged</span>
            <Activity className="size-4 text-brand-500" />
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-ink">{metrics.total}</div>
          <div className="mt-1 text-xs text-ink-3">Recent requests in scope</div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-ink-3">
            <span>Avg Latency</span>
            <Clock className="size-4 text-sky-500" />
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-ink">
            {metrics.avgLatency} ms
          </div>
          <div className="mt-1 text-xs text-ink-3">Across active provider calls</div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-ink-3">
            <span>Healthy Response Rate</span>
            <Server className="size-4 text-teal-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-ink">
            {metrics.successRate}%
          </div>
          <div className="mt-1 text-xs text-ink-3">
            {metrics.fallbackCount} fallback{metrics.fallbackCount === 1 ? "" : "s"} handled
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-ink-3">
            <span>Errors</span>
            <AlertTriangle className="size-4 text-rose-500" />
          </div>
          <div className="mt-2 font-display text-2xl font-semibold text-ink">{metrics.errorCount}</div>
          <div className="mt-1 text-xs text-ink-3">Failed model invocations</div>
        </Card>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search provider, model, route, or result..."
              className="w-full rounded-lg border border-line bg-surface-2 py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-3 focus:border-brand-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by provider"
            value={filterProvider}
            onChange={(e) => setFilterProvider(e.target.value)}
            className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink focus:border-brand-500 focus:outline-none"
          >
            <option value="all">All providers</option>
            {providers.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by model"
            value={filterModel}
            onChange={(e) => setFilterModel(e.target.value)}
            className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink focus:border-brand-500 focus:outline-none"
          >
            <option value="all">All models</option>
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by result"
            value={filterResult}
            onChange={(e) => setFilterResult(e.target.value)}
            className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink focus:border-brand-500 focus:outline-none"
          >
            <option value="all">All results</option>
            {results.map((res) => (
              <option key={res} value={res}>
                {res}
              </option>
            ))}
          </select>

          <Button variant="secondary" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-surface-2 text-xs font-semibold uppercase tracking-wide text-ink-3">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Model</th>
                <th className="px-4 py-3">Route</th>
                <th className="px-4 py-3">Latency</th>
                <th className="px-4 py-3">Result</th>
                <th className="w-10 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-ink-3">
                    {rows.length === 0
                      ? "No AI calls have been recorded yet."
                      : "No observability entries match the current filters."}
                  </td>
                </tr>
              ) : (
                filtered.map((row) => {
                  const isOpen = expanded === row.id;
                  return (
                    <Fragment key={row.id}>
                      <tr
                        onClick={() => setExpanded(isOpen ? null : row.id)}
                        className="cursor-pointer transition-colors hover:bg-surface-2/60"
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-ink-2">
                          {row.time}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-medium text-ink">
                          {row.provider}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-ink-2">
                          {row.model}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-2">
                          {row.route}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-ink">
                          {row.latency} ms
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge tone={resultTone(row.result)}>{row.result}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right text-ink-3">
                          {isOpen ? (
                            <ChevronUp className="size-4" />
                          ) : (
                            <ChevronDown className="size-4" />
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-surface-2/40">
                          <td colSpan={7} className="px-4 py-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-4 text-xs text-ink-2">
                                <span>
                                  <strong className="text-ink">Provider:</strong> {row.provider}
                                </span>
                                <span>
                                  <strong className="text-ink">Model:</strong> {row.model}
                                </span>
                                <span>
                                  <strong className="text-ink">Route:</strong> {row.route}
                                </span>
                                <span>
                                  <strong className="text-ink">Latency:</strong> {row.latency} ms
                                </span>
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={(e: MouseEvent<HTMLButtonElement>) => {
                                  e.stopPropagation();
                                  copyDetails(row);
                                }}
                              >
                                {copiedId === row.id ? (
                                  <>
                                    <Check className="size-3.5 text-teal-600" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="size-3.5" />
                                    Copy JSON
                                  </>
                                )}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="text-xs text-ink-3">
        Showing {filtered.length} of {rows.length} AI observability entries. Click a row to inspect call details.
      </p>
    </div>
  );
}
