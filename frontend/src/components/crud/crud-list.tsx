"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import type { ResourceDef, ResourceRecord } from "@/config/resources";
import type { ModuleDef } from "@/config/modules";
import type { Role } from "@/lib/auth/roles";
import { apiFetch, ApiError } from "@/lib/api/client";
import { CollegeOptions, RecordList } from "@/lib/api/schemas";
import { cleanText, mask } from "@/lib/security/sanitize";
import { ModuleHeader } from "@/components/modules/module-header";
import { Fi } from "@/components/ui/icon";
import { Badge, Button, Card, EmptyState, inputClass, LinkButton, Progress, RoleBadge, Skeleton, Spinner, toneForStatus } from "@/components/ui/primitives";
import { downloadCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { ConfirmDelete } from "./confirm-delete";
import { formatDate, ValueView } from "./fields";
import { clearFlash, setFlash, useFlash } from "./flash";
import { QuestionAiDialog } from "./question-ai-dialog";
import { usesProUi } from "@/lib/portal-theme";
import { PortalList } from "./portal-list";
import { recordKey, recordPathId } from "./record-key";

const PAGE_SIZE = 10;

export function CrudList({
  mod,
  role,
  resource,
  canManage,
  allColleges = false,
}: {
  mod: ModuleDef;
  role: Role;
  resource: ResourceDef;
  canManage: boolean;
  /** University Super Admin viewing every college: show a College column and filter. */
  allColleges?: boolean;
}) {
  const admissions = resource.key === "admissions" && role === "institution";
  const staff = resource.key === "staff" && role === "institution";
  const compactList = staff || admissions || (resource.key === "users" && role === "institution");
  const StatusFilter = admissions ? AdmissionStatusFilter : compactList ? DirectoryStatusFilter : StatusChip;
  const filterLayout = admissions ? "mb-4 grid grid-cols-2 gap-2 @min-[51rem]:grid-cols-5"
    : staff ? "mb-5 grid grid-cols-2 gap-3 @min-[52rem]:grid-cols-5"
    : compactList ? "mb-5 grid grid-cols-2 gap-3 @min-[44rem]:grid-cols-4"
    : "mb-4 flex gap-2 overflow-x-auto pb-1";
  const showCollege = allColleges && Boolean(resource.scoped);
  const [college, setCollege] = useState("");
  const collegeOptions = useQuery({
    queryKey: ["college-options"],
    queryFn: () => apiFetch("/api/v1/colleges/options", CollegeOptions),
    enabled: showCollege,
  });
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("");
  // Dropdown filters such as "Role" (resource.filterFields), keyed by field name; "" = all.
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [toDelete, setToDelete] = useState<ResourceRecord | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [exporting, setExporting] = useState(false);
  const flash = useFlash();

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(cleanText(q, 80));
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (debounced) params.set("q", debounced);
  if (status) params.set("status", status);
  if (showCollege && college) params.set("college", college);
  const filterFields = (resource.filterFields ?? []).flatMap((name) => {
    const f = resource.fields.find((x) => x.name === name);
    return f?.options?.length ? [{ name, label: f.label.replace(/ \(.*\)$/, ""), options: f.options }] : [];
  });
  for (const f of filterFields) if (filters[f.name]) params.set(`filter.${f.name}`, filters[f.name]!);
  const filterKey = filterFields.map((f) => filters[f.name] ?? "").join("|");
  const filtering = Boolean(filterKey.replace(/\|/g, ""));
  const listKey = ["records", resource.key, debounced, status, college, filterKey, page] as const;

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: listKey,
    queryFn: () => apiFetch(`/api/v1/records/${resource.key}?${params.toString()}`, RecordList),
    placeholderData: keepPreviousData,
  });

  const del = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/records/${resource.key}/${encodeURIComponent(id)}`, z.object({ ok: z.literal(true) }), { method: "DELETE" }),
    onSuccess: (_d, id) => {
      setToDelete(null);
      setFlash(`${resource.singular} ${toDelete?.id ?? id} was deleted.`);
      void qc.invalidateQueries({ queryKey: ["records", resource.key] });
    },
  });

  const columns = useMemo(() => resource.fields.filter((f) => f.column), [resource]);
  // Group related fields in compact rows. CSV export still uses the original columns.
  const groupedField = staff ? "designation" : admissions ? "phone" : "email";
  const tableColumns = compactList ? columns.filter((c) => c.name !== groupedField) : columns;
  const primaryColName = useMemo(() => {
    return columns.some((c) => c.name === resource.titleField)
      ? resource.titleField
      : columns[0]?.name;
  }, [columns, resource.titleField]);

  const getHeaderClass = (c: (typeof columns)[number]) => {
    if (c.name === primaryColName) {
      return "min-w-[240px] md:min-w-[280px] lg:min-w-[320px]";
    }
    if (c.name === "role") {
      return "min-w-[130px] xl:min-w-[170px] whitespace-nowrap";
    }
    if (c.name === "department") {
      return "min-w-[220px] lg:min-w-[260px] whitespace-nowrap";
    }
    if (c.name === "code") {
      return "min-w-[110px] whitespace-nowrap";
    }
    if (c.column === "badge" || c.name === "status") {
      return "min-w-[100px] whitespace-nowrap";
    }
    if (c.column === "masked" || c.name === "email") {
      return "min-w-[160px] whitespace-nowrap";
    }
    if (c.column === "number" || c.name === "credits" || c.name === "semester") {
      return "whitespace-nowrap text-center";
    }
    return "whitespace-nowrap";
  };

  const getCellClass = (c: (typeof columns)[number]) => {
    if (c.name === primaryColName) {
      return "min-w-[240px] md:min-w-[280px] lg:min-w-[320px] font-medium text-ink";
    }
    if (c.name === "role") {
      return "min-w-[130px] xl:min-w-[170px] whitespace-nowrap";
    }
    if (c.name === "department") {
      return "min-w-[220px] lg:min-w-[260px] whitespace-normal break-words text-ink-2";
    }
    if (c.name === "code") {
      return "min-w-[110px] whitespace-nowrap font-mono text-ink";
    }
    if (c.column === "badge" || c.name === "status") {
      return "min-w-[100px] whitespace-nowrap";
    }
    if (c.column === "masked" || c.name === "email") {
      return "min-w-[160px] whitespace-nowrap";
    }
    if (c.column === "number" || c.name === "credits" || c.name === "semester") {
      return "whitespace-nowrap text-center tabular-nums text-ink-2";
    }
    if (c.name === "faculty" || c.name === "createdBy") {
      return "min-w-[160px] whitespace-nowrap text-ink-2";
    }
    return "max-w-[200px]";
  };

  const stats = resource.stats ?? [];
  const statusOptions = resource.fields.find((f) => f.name === resource.statusField)?.options ?? [];
  const totalAll = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const base = `/${role}/${mod.slug}`;

  const handleExport = async () => {
    if (!data || data.total === 0 || exporting) return;
    setExporting(true);
    try {
      const exportSize = 50;
      const totalPagesToFetch = Math.min(20, Math.max(1, Math.ceil(data.total / exportSize)));
      const allRows: ResourceRecord[] = [];
      for (let p = 1; p <= totalPagesToFetch; p++) {
        const ep = new URLSearchParams({ page: String(p), pageSize: String(exportSize) });
        if (debounced) ep.set("q", debounced);
        if (status) ep.set("status", status);
        if (showCollege && college) ep.set("college", college);
        for (const f of filterFields) if (filters[f.name]) ep.set(`filter.${f.name}`, filters[f.name]!);
        const pageRes = await apiFetch(`/api/v1/records/${resource.key}?${ep.toString()}`, RecordList);
        allRows.push(...pageRes.items);
        if (allRows.length >= pageRes.total || pageRes.items.length === 0) break;
      }

      const formatExportCell = (c: (typeof columns)[number], val: unknown): string | number => {
        if (val === null || val === undefined) return "";
        if (c.column === "masked") {
          const s = String(val);
          return s ? (s.includes("•") ? s : mask(s)) : "";
        }
        if (Array.isArray(val)) return val.join(", ");
        if (typeof val === "boolean") return val ? "Yes" : "No";
        return typeof val === "number" ? val : String(val);
      };

      downloadCsv(`${resource.key}-${new Date().toISOString().slice(0, 10)}.csv`, [
        [
          "ID",
          ...(showCollege ? ["College"] : []),
          ...columns.map((c) => c.label.replace(/ \(.*\)$/, "")),
          ...stats.map((st) => st.label),
          "Updated",
        ],
        ...allRows.map((r) => [
          r.id,
          ...(showCollege ? [String(r.collegeName ?? "")] : []),
          ...columns.map((c) => formatExportCell(c, r[c.name])),
          ...stats.map((st) => (r[st.name] ?? "")),
          formatDate(r.updatedAt),
        ]),
      ]);
    } finally {
      setExporting(false);
    }
  };

  const askDelete = (r: ResourceRecord) => {
    del.reset();
    setToDelete(r);
  };

  const dialogs = (
    <>
      {aiOpen ? <QuestionAiDialog onClose={() => setAiOpen(false)} /> : null}
      <ConfirmDelete
        open={Boolean(toDelete)}
        recordId={toDelete?.id ?? ""}
        recordName={[toDelete?.[resource.titleField], toDelete?.assignmentId && toDelete.role].filter(Boolean).join(" · ")}
        singular={resource.singular}
        warning={resource.deleteWarning}
        strong={resource.strongDeleteConfirm}
        busy={del.isPending}
        error={del.error instanceof ApiError ? del.error.message : del.error ? "Delete failed." : null}
        onCancel={() => setToDelete(null)}
        onConfirm={() => toDelete && del.mutate(recordPathId(toDelete))}
      />
    </>
  );

  // Principal and Super Admin portals: the same data and actions, in the portal list layout.
  if (usesProUi(role)) {
    return (
      <>
        <PortalList
          mod={mod}
          role={role}
          resource={resource}
          canManage={canManage}
          base={base}
          flash={flash}
          data={data}
          isLoading={isLoading}
          isFetching={isFetching}
          error={error}
          q={q}
          onSearch={setQ}
          searching={q !== "" && cleanText(q, 80) !== debounced}
          status={status}
          onStatus={(s) => { setStatus(s); setPage(1); }}
          statusOptions={statusOptions}
          totalAll={totalAll}
          filterFields={filterFields}
          filters={filters}
          onFilter={(name, value) => { setFilters((cur) => ({ ...cur, [name]: value })); setPage(1); }}
          onClearFilters={() => { setFilters({}); setPage(1); }}
          filtering={filtering}
          page={page}
          pages={pages}
          pageSize={PAGE_SIZE}
          onPage={setPage}
          exporting={exporting}
          onExport={() => void handleExport()}
          onAi={resource.key === "questions" && canManage ? () => setAiOpen(true) : undefined}
          onDelete={askDelete}
          showCollege={showCollege}
          college={college}
          onCollege={(id) => { setCollege(id); setPage(1); }}
          collegeOptions={collegeOptions.data?.colleges}
        />
        {dialogs}
      </>
    );
  }

  return (
    <div className={compactList ? "@container" : undefined}>
      <ModuleHeader
        mod={mod}
        role={role}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size={compactList ? "md" : "lg"}
              onClick={() => void handleExport()}
              disabled={exporting || !data || data.total === 0}
              className={compactList ? "px-3! text-xs! @xl:text-sm!" : "border-none bg-white/15 text-white hover:bg-white/25"}
            >
              {exporting ? <Spinner /> : <Fi name="download" />} Export CSV
            </Button>
            {canManage ? (
              <>
                {resource.key === "questions" ? (
                  <Button variant="secondary" size="lg" onClick={() => setAiOpen(true)}>
                    <Fi name="sparkles" /> Generate with AI
                  </Button>
                ) : null}
                <LinkButton href={`${base}/new`} variant={compactList ? "primary" : "gold"} size={compactList ? "md" : "lg"} className={compactList ? "px-3! text-xs! @xl:text-sm!" : undefined}>
                  <Fi name="plus" /> Add {resource.singular.toLowerCase()}
                </LinkButton>
              </>
            ) : (
              <span className={cn("inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm", compactList ? "bg-surface-2 text-ink-2" : "bg-white/15 text-white/85")}>
                <Fi name="lock" /> View only
              </span>
            )}
          </div>
        }
      />

      {flash ? (
        <div className="animate-fade-up mb-4 flex items-center justify-between gap-3 rounded-2xl border border-teal/30 bg-teal-soft px-4 py-3 text-sm text-ink" role="status">
          <span className="flex items-center gap-2">
            <Fi name="check-circle" className="text-teal" /> {flash}
          </span>
          <button onClick={clearFlash} aria-label="Dismiss" className="rounded-lg p-1 hover:bg-surface">
            <Fi name="cross-small" />
          </button>
        </div>
      ) : null}

      {/* Status summary chips double as filters */}
      {resource.statusField && data ? (
        <div className={filterLayout} role="tablist" aria-label="Filter by status">
          <StatusFilter label={staff ? "All staff" : "All"} count={totalAll} active={status === ""} onClick={() => { setStatus(""); setPage(1); }} />
          {statusOptions.map((s) => (
            <StatusFilter key={s} label={s} count={data.counts[s] ?? 0} active={status === s} onClick={() => { setStatus(s); setPage(1); }} />
          ))}
        </div>
      ) : null}

      <Card className={cn("overflow-hidden", compactList && "shadow-none!")}>
        <div className={cn("flex gap-3 border-b border-line p-4", compactList ? "flex-wrap items-center" : "flex-col sm:flex-row sm:items-center")}>
          <div className={compactList ? "relative min-w-0 flex-[2_1_16rem]" : "relative flex-1"}>
            <Fi name="search" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-3" />
            <label htmlFor="crud-search" className="sr-only">
              Search {resource.title}
            </label>
            <input id="crud-search" value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} placeholder={admissions ? "Search applications by name or ID…" : `Search by name, ID or ${columns.find((c, i) => i > 0 && c.column !== "masked")?.label.replace(/ \(.*\)$/, "").toLowerCase() ?? "details"}…`} className={cn(inputClass, compactList ? "pl-10!" : "pl-10")} />
          </div>
          {filterFields.map((f) => (
            <div key={f.name} className={compactList ? "min-w-0 flex-[1_1_12rem] @xl:max-w-60" : "sm:w-56"}>
              <label htmlFor={`crud-filter-${f.name}`} className="sr-only">
                Filter by {f.label.toLowerCase()}
              </label>
              <select
                id={`crud-filter-${f.name}`}
                value={filters[f.name] ?? ""}
                onChange={(e) => {
                  setFilters((cur) => ({ ...cur, [f.name]: e.target.value }));
                  setPage(1);
                }}
                className={inputClass}
              >
                <option value="">All {f.label.toLowerCase()}s</option>
                {f.options.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
          ))}
          {filtering ? (
            <button type="button" onClick={() => { setFilters({}); setPage(1); }} className="shrink-0 text-sm font-medium text-brand hover:underline">
              Clear filters
            </button>
          ) : null}
          {showCollege ? (
            <div className="relative sm:w-64">
              <Fi name="school" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-3" />
              <label htmlFor="crud-college" className="sr-only">
                Filter by college
              </label>
              <select
                id="crud-college"
                value={college}
                onChange={(e) => {
                  setCollege(e.target.value);
                  setPage(1);
                }}
                className={cn(inputClass, "pl-10")}
              >
                <option value="">All colleges</option>
                {collegeOptions.data?.colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <p className={compactList ? "text-xs font-medium tabular-nums text-ink-2" : "text-sm text-ink-3"} aria-live="polite">
            {isFetching ? "Loading…" : data ? `${data.total} ${data.total === 1 ? "record" : "records"}` : ""}
          </p>
        </div>

        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : error ? (
          <div className="p-6">
            <EmptyState title="Could not load records" body={error instanceof ApiError ? error.message : undefined} />
          </div>
        ) : data && data.items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={debounced || status || filtering ? "No matching records" : `No ${resource.title.toLowerCase()} yet`}
              body={debounced || status || filtering ? "Try a different search, status or filter." : undefined}
              action={canManage && !debounced && !status && !filtering ? <LinkButton href={`${base}/new`}><Fi name="plus" /> Add the first one</LinkButton> : undefined}
            />
          </div>
        ) : data ? (
          <>
            {/* Desktop table */}
            <div className={admissions || staff ? "hidden overflow-x-auto @min-[51rem]:block" : "hidden overflow-x-auto md:block"}>
              <table className="w-full text-sm">
                <thead>
                  <tr className={cn("border-b border-line text-left", compactList ? "bg-surface-2/70 text-xs text-ink-2" : "bg-surface-2/60 text-[11px] uppercase tracking-wider text-ink-3")}>
                    {!compactList && <th scope="col" className="px-4 py-3 font-semibold">ID</th>}
                    {showCollege ? (
                      <th scope="col" className="px-4 py-3 font-semibold">
                        College
                      </th>
                    ) : null}
                    {tableColumns.map((c) => (
                      <th
                        key={c.name}
                        scope="col"
                        className={cn(
                          "px-4 py-3 font-semibold",
                          (admissions || staff) && "px-2.5! first:pl-4!",
                          !compactList && getHeaderClass(c)
                        )}
                      >
                        {staff && c.name === "department" ? "Designation & department"
                          : admissions && admissionLabels[c.name] ? admissionLabels[c.name]
                          : compactList && c.name === primaryColName ? (staff ? "Staff member" : "User")
                          : c.label.replace(/ \(.*\)$/, "")}
                      </th>
                    ))}
                    {stats.map((st) => (
                      <th key={st.name} scope="col" className={cn("whitespace-nowrap px-4 py-3 font-semibold", st.kind === "number" && "text-right")}>
                        {st.label}
                      </th>
                    ))}
                    <th scope="col" className="hidden px-4 py-3 font-semibold 2xl:table-cell">Updated</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((r) => {
                    const key = recordKey(resource.key, r);
                    const isExpanded = Boolean(expandedRows[key]);
                    return (
                    <tr key={key} className="group border-b border-line last:border-0 hover:bg-brand-soft/40">
                      {!compactList && <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-ink-3">{r.id}</td>}
                      {showCollege ? (
                        <td className="max-w-[180px] px-4 py-3">
                          <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-violet-soft px-2 py-1 text-xs font-medium text-violet">
                            <Fi name="school" className="shrink-0 text-[10px]" />
                            <span className="truncate">{String(r.collegeName ?? "—")}</span>
                          </span>
                        </td>
                      ) : null}
                      {tableColumns.map((c) => {
                        const isPrimary = c.name === primaryColName;
                        const valStr = String(r[c.name] ?? "");
                        const isLong = valStr.length > 80;
                        return (
                          <td
                            key={c.name}
                            className={cn(
                              "px-4 py-3 align-middle",
                              compactList ? "px-2.5! first:pl-4! [overflow-wrap:anywhere]" : getCellClass(c)
                            )}
                          >
                            {isPrimary ? (
                              <div className={compactList ? "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3" : "space-y-1"}>
                                {compactList && <span className="row-span-2"><UserAvatar name={valStr} /></span>}
                                <Link
                                  href={`${base}/${encodeURIComponent(recordPathId(r))}`}
                                  className={cn("block hover:text-brand transition-colors", compactList && "text-ink hover:underline")}
                                  title={valStr}
                                >
                                  <span
                                    className={cn(
                                      "break-words leading-relaxed font-semibold",
                                      isExpanded ? "whitespace-pre-wrap" : "whitespace-normal"
                                    )}
                                  >
                                    {valStr || "—"}
                                  </span>
                                </Link>
                                {compactList && (
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs text-ink-3">
                                    <span>{r.id}</span>
                                    {!staff && <span className="text-ink-2">{maskedValue(r[groupedField])}</span>}
                                  </div>
                                )}
                                {isLong && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setExpandedRows((prev) => ({ ...prev, [key]: !isExpanded }));
                                    }}
                                    className={cn("text-[11px] font-semibold text-brand hover:underline inline-flex items-center gap-0.5", compactList && "col-start-2")}
                                  >
                                    {isExpanded ? "Show less" : "…more"}
                                  </button>
                                )}
                              </div>
                            ) : c.name === "code" ? (
                              <Link
                                href={`${base}/${encodeURIComponent(recordPathId(r))}`}
                                className="font-mono font-semibold text-ink hover:text-brand transition-colors"
                                title={valStr}
                              >
                                {valStr || "—"}
                              </Link>
                            ) : admissions && c.name === "hscPercent" && valStr ? (
                              <span className="font-medium tabular-nums text-ink">{valStr}%</span>
                            ) : admissions && c.name === "program" ? (
                              <span className="text-ink-2">{valStr || "—"}</span>
                            ) : staff && c.name === "department" ? (
                              <div className="space-y-1">
                                <p className="font-medium text-ink">{String(r.designation || "—")}</p>
                                <p className="text-xs text-ink-2">{valStr || "—"}</p>
                              </div>
                            ) : staff && c.name === "staffType" ? (
                              <StaffType value={valStr} />
                            ) : c.name === "department" ? (
                              <span className="whitespace-normal break-words leading-relaxed text-ink-2 font-medium" title={valStr}>
                                {valStr || "—"}
                              </span>
                            ) : c.column === "masked" ? (
                              // Contact details stay masked in lists (shoulder-surfing, screenshots); full value only on the detail page.
                              <span className="font-mono text-xs text-ink-2">{maskedValue(r[c.name])}</span>
                            ) : (
                              <ValueView field={c} value={r[c.name]} inTable />
                            )}
                          </td>
                        );
                      })}
                      {stats.map((st) => (
                        <td key={st.name} className={cn("px-4 py-3 align-middle", st.kind === "number" && "text-right tabular-nums")}>
                          <StatView kind={st.kind} label={st.label} value={r[st.name]} />
                        </td>
                      ))}
                      <td className="hidden whitespace-nowrap px-4 py-3 text-xs text-ink-3 2xl:table-cell">{formatDate(r.updatedAt)}</td>
                      <td className="px-4 py-3">
                        <RowActions directory={compactList} base={base} record={r} canManage={canManage} onDelete={() => { del.reset(); setToDelete(r); }} />
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className={cn("divide-y divide-line", admissions || staff ? "@min-[51rem]:hidden" : "md:hidden")}>
              {data.items.map((r) => (
                <li key={recordKey(resource.key, r)} className="p-4">
                  <div className={cn("flex items-start justify-between gap-3", (admissions || staff) && "flex-wrap")}>
                    {compactList && <UserAvatar name={String(r[resource.titleField] ?? "")} />}
                    <Link href={`${base}/${encodeURIComponent(recordPathId(r))}`} className={admissions || staff ? "min-w-32 flex-1" : "min-w-0 flex-1"}>
                      <p className="font-semibold text-ink leading-snug break-words" title={String(r[resource.titleField] ?? r.id)}>
                        {String(r[resource.titleField] ?? r.id)}
                      </p>
                      <p className="font-mono text-xs text-ink-3 mt-0.5">{r.id}</p>
                    </Link>
                    {resource.statusField ? <Badge tone={toneForStatus(String(r[resource.statusField]))}>{String(r[resource.statusField])}</Badge> : null}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {r.role ? <RoleBadge role={String(r.role)} size="sm" /> : null}
                    {showCollege && r.collegeName ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-violet-soft px-1.5 py-0.5 text-[11px] font-medium text-violet">
                        <Fi name="school" className="text-[9px]" />
                        {String(r.collegeName)}
                      </span>
                    ) : null}
                    {resource.subtitleFields
                      .filter((f) => f !== "role")
                      .map((f) => r[f])
                      .filter(Boolean)
                      .map((val) => (
                        <span key={String(val)} className="text-xs text-ink-3">
                          · {String(val)}
                        </span>
                      ))}
                  </div>
                  {admissions && (
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
                      <span className="font-mono">{maskedValue(r.phone)}</span>
                      <span>HSC {r.hscPercent == null ? "—" : `${String(r.hscPercent)}%`}</span>
                      <span>Category {String(r.category || "—")}</span>
                    </div>
                  )}
                  <div className={staff ? "mt-3 flex flex-wrap items-center justify-between gap-2" : "mt-3"}>
                    {staff && <StaffType value={String(r.staffType ?? "")} />}
                    <RowActions directory={compactList} base={base} record={r} canManage={canManage} onDelete={() => { del.reset(); setToDelete(r); }} />
                  </div>
                </li>
              ))}
            </ul>

            {/* Pagination */}
            <div className={cn("flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm", compactList && "flex-wrap bg-surface-2/30")}>
              <span className="text-ink-3">
                Page {data.page} of {pages}
              </span>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
                  <Fi name="angle-left" /> Prev
                </Button>
                <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} aria-label="Next page">
                  Next <Fi name="angle-right" />
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </Card>

      {aiOpen ? <QuestionAiDialog onClose={() => setAiOpen(false)} /> : null}
      <ConfirmDelete
        open={Boolean(toDelete)}
        recordId={toDelete?.id ?? ""}
        recordName={[toDelete?.[resource.titleField], toDelete?.assignmentId && toDelete.role].filter(Boolean).join(" · ")}
        singular={resource.singular}
        warning={resource.deleteWarning}
        strong={resource.strongDeleteConfirm}
        busy={del.isPending}
        error={del.error instanceof ApiError ? del.error.message : del.error ? "Delete failed." : null}
        onCancel={() => setToDelete(null)}
        onConfirm={() => toDelete && del.mutate(recordPathId(toDelete))}
      />
    </div>
  );
}

/** A computed figure (read-only): a number, or a percentage bar. */
function StatView({ kind, label, value }: { kind: "number" | "progress"; label: string; value: unknown }) {
  const n = typeof value === "number" ? value : null;
  if (n === null) return <span className="text-ink-3">—</span>;
  if (kind === "number") return <span className="text-ink-2">{n.toLocaleString("en-IN")}</span>;
  return (
    <span className="flex min-w-[140px] items-center gap-2">
      <Progress value={n} tone={n >= 70 ? "teal" : n >= 55 ? "brand" : "gold"} className="flex-1" label={label} />
      <span className="w-9 text-right text-xs tabular-nums text-ink-2">{n}%</span>
    </span>
  );
}

function maskedValue(value: unknown) {
  return value ? (String(value).includes("•") ? String(value) : mask(String(value))) : "—";
}

type StatusProps = { label: string; count: number; active: boolean; onClick: () => void };

function UserAvatar({ name }: { name: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return (
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand">
      {initials || <Fi name="user" />}
    </span>
  );
}

const admissionLabels: Record<string, string> = {
  fullName: "Applicant", hscPercent: "HSC", program: "Programme", category: "Category", status: "Stage",
};

const admissionIcons: Record<string, string> = {
  All: "users-alt", Enquiry: "comments", Applied: "document", "Documents verified": "diploma",
  Shortlisted: "star", "Offer sent": "envelope", "Fee paid": "credit-card",
  Enrolled: "graduation-cap", Rejected: "cross-circle", Withdrawn: "minus-circle",
};

function AdmissionStatusFilter({ label, count, active, onClick }: StatusProps) {
  const accent = label === "Enrolled" || label === "Fee paid" ? "text-teal"
    : label === "Rejected" ? "text-rose" : label === "Withdrawn" ? "text-ink-3"
    : label === "Shortlisted" || label === "Offer sent" ? "text-amber" : "text-brand";
  return (
    <button role="tab" aria-selected={active} onClick={onClick}
      className={cn(
        "flex items-center gap-2 rounded-xl border px-2.5 py-3 text-left text-xs font-medium transition-colors @5xl:px-3.5 @5xl:text-sm",
        active ? "border-transparent bg-brand-gradient text-white shadow-md shadow-brand/15"
          : "border-line bg-surface text-ink-2 hover:border-brand/50 hover:bg-brand-soft/30",
      )}>
      <Fi name={admissionIcons[label] ?? "document"} className={cn("shrink-0 text-sm", active ? "text-[#ffdc88]" : accent)} />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label === "All" ? "All applications" : label}</span>
      <span className={cn("rounded-lg px-2 py-1 font-semibold tabular-nums", active ? "bg-white/15" : "bg-surface-2 text-ink")}>{count}</span>
    </button>
  );
}

function StaffType({ value }: { value: string }) {
  const icon = value === "Teaching" ? "graduation-cap" : value === "Administrative" ? "briefcase" : "id-badge";
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2">
      <Fi name={icon} className="text-sm text-brand" /> {value || "—"}
    </span>
  );
}

const directoryFilters: Record<string, [string, string]> = {
  Active: ["user-check", "bg-teal-soft text-teal"],
  Suspended: ["user-lock", "bg-rose-soft text-rose"],
  Invited: ["envelope", "bg-amber-soft text-amber"],
  "On leave": ["user-time", "bg-amber-soft text-amber"],
  Resigned: ["user-minus", "bg-rose-soft text-rose"],
  Retired: ["time-past", "bg-surface-2 text-ink-2"],
};

function DirectoryStatusFilter({ label, count, active, onClick }: StatusProps) {
  const [icon, style] = directoryFilters[label] ?? ["users-alt", "bg-brand-soft text-brand"];
  return (
    <button role="tab" aria-selected={active} onClick={onClick}
      className={cn("relative flex min-w-0 items-center gap-2.5 rounded-2xl border p-3 text-left transition-colors @3xl:gap-3 @3xl:p-4",
        label === "All staff" && "col-span-2 @min-[52rem]:col-span-1",
        active ? "border-transparent bg-linear-to-br from-[#252b60] to-[#484598] text-white shadow-md shadow-brand/15"
          : "border-line bg-surface text-ink hover:border-brand/50 hover:bg-brand-soft/20")}>
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-xl @3xl:size-10",
        active ? "bg-white/15 text-[#ffdc88]" : style)}>
        <Fi name={icon} />
      </span>
      <span className="min-w-0">
        <span className={cn("block text-xs font-medium @3xl:text-sm", active ? "text-indigo-100" : "text-ink-2")}>
          {label === "All" ? "All users" : label}
        </span>
        <span className="mt-0.5 block text-xl font-semibold leading-tight tabular-nums @3xl:text-2xl">{count}</span>
      </span>
      {active && <Fi name="check-circle" className="absolute bottom-3 right-3 text-xs text-[#ffdc88] @3xl:bottom-auto @3xl:right-4 @3xl:text-base" />}
    </button>
  );
}

function StatusChip({ label, count, active, onClick }: StatusProps) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition-all",
        active ? "bg-brand-gradient border-transparent text-white shadow-md shadow-brand/20" : "border-line bg-surface text-ink-2 hover:border-brand/40",
      )}
    >
      {label}
      <span className={cn("rounded-full px-1.5 text-xs", active ? "bg-white/20" : "bg-surface-2 text-ink-3")}>{count}</span>
    </button>
  );
}

function RowActions({ directory, base, record, canManage, onDelete }: { directory: boolean; base: string; record: ResourceRecord; canManage: boolean; onDelete: () => void }) {
  const href = `${base}/${encodeURIComponent(recordPathId(record))}`;
  const btn = cn("flex items-center justify-center rounded-lg transition-colors", directory ? "size-9 border border-line bg-surface text-ink-2" : "size-8 text-ink-3");
  return (
    <div className="flex items-center justify-end gap-1">
      <Link href={href} className={cn(btn, "hover:bg-sky-soft hover:text-sky")} aria-label={`View ${record.id}`} title="View">
        <Fi name="eye" />
      </Link>
      {canManage ? (
        <>
          <Link href={`${href}/edit`} className={cn(btn, "hover:bg-brand-soft hover:text-brand")} aria-label={`Edit ${record.id}`} title="Edit">
            <Fi name="pencil" />
          </Link>
          <button onClick={onDelete} className={cn(btn, "hover:bg-rose-soft hover:text-rose")} aria-label={`Delete ${record.id}`} title="Delete">
            <Fi name="trash" />
          </button>
        </>
      ) : null}
    </div>
  );
}
