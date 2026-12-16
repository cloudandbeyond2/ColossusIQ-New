"use client";

import React, { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import { TemplateSkeleton } from "@/components/modules/shared";
import { LoadError } from "@/components/ui/load-error";
import { Button, Card, Spinner, inputClass } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

// Live API entry schema from GET /api/v1/audit/recent
const RawAuditEntrySchema = z.object({
  at: z.string(),
  actor: z.string(),
  action: z.string(),
  target: z.string(),
  collegeId: z.string().nullable().optional(),
});

interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  tenant: string;
  action: string;
  category: "auth" | "config" | "data" | "ai" | "user" | "billing" | "security" | "content";
  severity: "info" | "warning" | "critical";
  resource: string;
  outcome: "success" | "failure";
}

function classifyAudit(action: string, target: string): Pick<AuditEntry, "category" | "severity" | "outcome"> {
  const hay = `${action} ${target}`.toLowerCase();
  const outcome: AuditEntry["outcome"] = /fail|blocked|denied|reject|error|revoke/.test(hay) ? "failure" : "success";
  const category: AuditEntry["category"] =
    /sign-in|login|mfa|session|password/.test(hay) ? "auth"
    : /billing|fee|waive|payment|clear/.test(hay) ? "billing"
    : /ai|provider|agent/.test(hay) ? "ai"
    : /security|lock|suspend|revok/.test(hay) ? "security"
    : /user|role|staff|permission/.test(hay) ? "user"
    : /content|curriculum|notice|publish/.test(hay) ? "content"
    : /module|integration|setting|brand|college|scope/.test(hay) ? "config"
    : "data";
  const severity: AuditEntry["severity"] =
    outcome === "failure" || /suspend|override|revok|delete|lock/.test(hay) ? "critical"
    : /role|provider|module|waive|security|publish|config|integration/.test(hay) ? "warning"
    : "info";
  return { category, severity, outcome };
}

const ResponseSchema = z.array(RawAuditEntrySchema).transform((rows) =>
  rows.map((r, i): AuditEntry => {
    const meta = classifyAudit(r.action, r.target);
    return {
      id: `${r.at}-${i}`,
      timestamp: r.at,
      actor: r.actor,
      tenant: !r.collegeId || r.collegeId === "all" ? "University" : r.collegeId,
      action: r.action,
      resource: r.target,
      ...meta,
    };
  }),
);

function fmtTs(ts: string) {
  try {
    const d = new Date(ts);
    return d.toLocaleString("en-IN", { hour12: false, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return ts;
  }
}

const SEVERITY_CLASS: Record<string, string> = {
  info: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  warning: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  critical: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
};

const CATEGORY_CLASS: Record<string, string> = {
  auth: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300",
  config: "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300",
  data: "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300",
  ai: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300",
  user: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
  billing: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300",
  security: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  content: "bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300",
};

const OUTCOME_CLASS: Record<string, string> = {
  success: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  failure: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
};

const CATEGORIES = ["all", "auth", "config", "data", "ai", "user", "billing", "security", "content"] as const;
const SEVERITIES = ["all", "info", "warning", "critical"] as const;

interface Props { role: string }

export function AuditLogModule({}: Props) {
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterSeverity, setFilterSeverity] = useState("all");
  const [filterOutcome, setFilterOutcome] = useState("all");
  const [filterTenant, setFilterTenant] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { data: raw, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["audit-log"],
    queryFn: () => apiFetch("/api/v1/audit/recent", ResponseSchema),
    staleTime: 15_000,
  });

  const entries: AuditEntry[] = useMemo(() => raw ?? [], [raw]);

  const tenants = useMemo(() => ["all", ...Array.from(new Set(entries.map((e) => e.tenant).filter(Boolean))).sort()], [entries]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return entries.filter((e) => {
      if (filterCategory !== "all" && e.category !== filterCategory) return false;
      if (filterSeverity !== "all" && e.severity !== filterSeverity) return false;
      if (filterOutcome !== "all" && e.outcome !== filterOutcome) return false;
      if (filterTenant !== "all" && e.tenant !== filterTenant) return false;
      if (q && !(`${e.actor} ${e.action} ${e.resource} ${e.tenant}`.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [entries, search, filterCategory, filterSeverity, filterOutcome, filterTenant]);

  const stats = useMemo(() => {
    const total = filtered.length;
    const critical = filtered.filter((e) => e.severity === "critical").length;
    const failures = filtered.filter((e) => e.outcome === "failure").length;
    const categories = new Set(filtered.map((e) => e.category)).size;
    return { total, critical, failures, categories };
  }, [filtered]);

  const hasFilters = search || filterCategory !== "all" || filterSeverity !== "all" || filterOutcome !== "all" || filterTenant !== "all";

  function clearFilters() {
    setSearch(""); setFilterCategory("all"); setFilterSeverity("all"); setFilterOutcome("all"); setFilterTenant("all");
  }

  function exportCsv() {
    const header = "id,timestamp,actor,tenant,action,category,severity,resource,outcome";
    const rows = filtered.map((e) =>
      `${e.id},${e.timestamp},${JSON.stringify(e.actor)},${JSON.stringify(e.tenant)},${JSON.stringify(e.action)},${e.category},${e.severity},${JSON.stringify(e.resource)},${e.outcome}`
    );
    const csv = [header, ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-log-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyJson() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(filtered, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* silent */ }
  }

  if (isLoading) return <TemplateSkeleton />;
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="p-module-tools flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="p-secondary-title text-2xl font-semibold text-gray-900 dark:text-white">Audit Log</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Security-relevant actions, configuration changes and score overrides — immutable and tamper-evident.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => void refetch()} disabled={isFetching}>
            {isFetching ? <Spinner className="size-3.5" /> : "Refresh"}
          </Button>
          <Button variant="secondary" size="sm" onClick={copyJson} disabled={filtered.length === 0}>{copied ? "Copied!" : "Copy JSON"}</Button>
          <Button variant="secondary" size="sm" onClick={exportCsv} disabled={filtered.length === 0}>Export CSV</Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Total Events", value: stats.total.toLocaleString(), sub: "filtered" },
          { label: "Critical", value: stats.critical.toLocaleString(), sub: "severity", accent: stats.critical > 0 },
          { label: "Failures", value: stats.failures.toLocaleString(), sub: "outcome", accent: stats.failures > 0 },
          { label: "Categories", value: stats.categories.toLocaleString(), sub: "distinct" },
        ].map((s) => (
          <Card key={s.label} className="p-4">
            <p className="text-xs text-gray-500 dark:text-gray-400">{s.label}</p>
            <p className={cn("mt-1 text-xl font-semibold", s.accent ? "text-red-600 dark:text-red-400" : "text-gray-900 dark:text-white")}>
              {s.value}
            </p>
            <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{s.sub}</p>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <input
          className={cn(inputClass, "w-56")}
          placeholder="Search actor, action, IP, detail…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className={cn(inputClass, "w-36")} value={filterTenant} onChange={(e) => setFilterTenant(e.target.value)}>
          {tenants.map((t) => <option key={t} value={t}>{t === "all" ? "All Tenants" : t}</option>)}
        </select>
        <select className={cn(inputClass, "w-32")} value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c === "all" ? "All Categories" : c}</option>)}
        </select>
        <select className={cn(inputClass, "w-32")} value={filterSeverity} onChange={(e) => setFilterSeverity(e.target.value)}>
          {SEVERITIES.map((s) => <option key={s} value={s}>{s === "all" ? "All Severity" : s}</option>)}
        </select>
        <select className={cn(inputClass, "w-28")} value={filterOutcome} onChange={(e) => setFilterOutcome(e.target.value)}>
          {["all", "success", "failure"].map((o) => <option key={o} value={o}>{o === "all" ? "All Outcomes" : o}</option>)}
        </select>
        {hasFilters && (
          <button onClick={clearFilters} className="text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 underline">
            Clear filters
          </button>
        )}
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="bg-gray-50 dark:bg-gray-800/50 text-left text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wide">
              <th className="px-4 py-3 font-medium">Timestamp</th>
              <th className="px-4 py-3 font-medium">Actor</th>
              <th className="px-4 py-3 font-medium">Tenant</th>
              <th className="px-4 py-3 font-medium">Action</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Severity</th>
              <th className="px-4 py-3 font-medium">Resource</th>
              <th className="px-4 py-3 font-medium">Outcome</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-700/50">
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-sm text-gray-400 dark:text-gray-500">
                  No audit entries match your filters.
                </td>
              </tr>
            )}
            {filtered.map((entry) => (
              <React.Fragment key={entry.id}>
                <tr
                  className={cn(
                    "cursor-pointer transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/30",
                    entry.severity === "critical" && entry.outcome === "failure" && "bg-red-50/40 dark:bg-red-900/5",
                    expanded === entry.id && "bg-indigo-50/50 dark:bg-indigo-900/10"
                  )}
                  onClick={() => setExpanded(expanded === entry.id ? null : entry.id)}
                >
                  <td className="px-4 py-3 font-mono text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                    {fmtTs(entry.timestamp)}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-800 dark:text-gray-200 text-sm">{entry.actor}</p>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-300">{entry.tenant || "—"}</td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-700 dark:text-gray-300">{entry.action}</td>
                  <td className="px-4 py-3">
                    <span className={cn("px-2 py-0.5 rounded text-xs font-medium capitalize", CATEGORY_CLASS[entry.category])}>
                      {entry.category}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn("px-2 py-0.5 rounded text-xs font-medium capitalize", SEVERITY_CLASS[entry.severity])}>
                      {entry.severity}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500 dark:text-gray-400 font-mono">{entry.resource || "—"}</td>
                  <td className="px-4 py-3">
                    <span className={cn("px-2 py-0.5 rounded text-xs font-medium capitalize", OUTCOME_CLASS[entry.outcome])}>
                      {entry.outcome}
                    </span>
                  </td>
                </tr>
                {expanded === entry.id && (
                  <tr className="bg-indigo-50/30 dark:bg-indigo-900/5">
                    <td colSpan={8} className="px-6 py-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs text-gray-600 dark:text-gray-400">
                        <div>
                          <p className="font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wide text-[10px] mb-0.5">Timestamp</p>
                          <p className="font-mono">{entry.timestamp}</p>
                        </div>
                        <div>
                          <p className="font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wide text-[10px] mb-0.5">Scope / College</p>
                          <p>{entry.tenant}</p>
                        </div>
                        <div>
                          <p className="font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wide text-[10px] mb-0.5">Target</p>
                          <p className="font-mono">{entry.resource || "—"}</p>
                        </div>
                        <div>
                          <p className="font-medium text-gray-400 dark:text-gray-500 uppercase tracking-wide text-[10px] mb-0.5">Action</p>
                          <p>{entry.action}</p>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-gray-400 dark:text-gray-500">
        Showing {filtered.length} of {entries.length} entries. Click a row to expand detail.
        {" "}Audit entries are immutable and cannot be edited or deleted.
      </p>
    </div>
  );
}
