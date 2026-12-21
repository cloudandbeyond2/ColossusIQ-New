"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { FieldDef, ResourceDef, ResourceRecord } from "@/config/resources";
import type { ModuleDef } from "@/config/modules";
import type { Role } from "@/lib/auth/roles";
import { ApiError } from "@/lib/api/client";
import { mask } from "@/lib/security/sanitize";
import { ModuleHeader } from "@/components/modules/module-header";
import { Fi } from "@/components/ui/icon";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Badge, Button, Card, EmptyState, inputClass, LinkButton, Progress, Skeleton, Spinner, toneForStatus } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { formatDate, ValueView } from "./fields";
import { recordKey, recordPathId } from "./record-key";
import { clearFlash } from "./flash";

/**
 * List view for CRUD resources (admissions, users, colleges, departments, gallery, …) in the
 * Principal and Super Admin portals. Same data, filters and actions as the generic list; only the
 * presentation differs: one toolbar row, segmented status tabs, a calm table (or photo grid),
 * numbered pages and a slide-in preview so a record can be checked without leaving the list.
 * At "All colleges" the Super Admin also gets a College column and filter.
 */
export type PortalListProps = {
  mod: ModuleDef;
  role: Role;
  resource: ResourceDef;
  canManage: boolean;
  base: string;
  flash: string | null;
  data: { items: ResourceRecord[]; total: number; page: number; counts: Record<string, number> } | undefined;
  isLoading: boolean;
  isFetching: boolean;
  error: unknown;
  q: string;
  onSearch: (value: string) => void;
  searching: boolean;
  status: string;
  onStatus: (value: string) => void;
  statusOptions: readonly string[];
  totalAll: number;
  filterFields: Array<{ name: string; label: string; options: readonly string[] }>;
  filters: Record<string, string>;
  onFilter: (name: string, value: string) => void;
  onClearFilters: () => void;
  filtering: boolean;
  page: number;
  pages: number;
  pageSize: number;
  onPage: (page: number) => void;
  exporting: boolean;
  onExport: () => void;
  onAi?: () => void;
  onDelete: (record: ResourceRecord) => void;
  /** Super Admin at "All colleges": College column, filter and preview detail. */
  showCollege?: boolean;
  college?: string;
  onCollege?: (id: string) => void;
  collegeOptions?: Array<{ id: string; name: string }>;
};

const PEOPLE = new Set(["admissions", "users", "staff"]);
/** Resources whose rows are organisations, shown with an icon tile instead of initials. */
const ORG_ICON: Record<string, string> = { colleges: "building", departments: "school" };
const PRIMARY_LABEL: Record<string, string> = { admissions: "Applicant", users: "User", staff: "Staff member" };
const HEADER_LABEL: Record<string, Record<string, string>> = {
  admissions: { hscPercent: "HSC", program: "Programme", category: "Category", status: "Stage" },
};

function maskedValue(value: unknown) {
  return value ? (String(value).includes("•") ? String(value) : mask(String(value))) : "—";
}

function initialsOf(name: string) {
  return name
    .replace(/^(Dr\.|Prof\.|Mr\.|Ms\.|Mrs\.)\s*/i, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function Avatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const initials = initialsOf(name);
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-brand-soft font-semibold text-brand ring-1 ring-inset ring-brand/10",
        size === "lg" ? "size-14 text-base" : "size-9 text-xs",
      )}
    >
      {initials || <Fi name="user" />}
    </span>
  );
}

export function PortalList(props: PortalListProps) {
  const { mod, role, resource, canManage, base, flash, data, isLoading, isFetching, error } = props;
  const columns = resource.fields.filter((f) => f.column);
  const imageField = resource.fields.find((f) => f.type === "image" && f.column);
  const people = PEOPLE.has(resource.key);
  const [view, setView] = useState<"table" | "grid">(imageField ? "grid" : "table");
  const [preview, setPreview] = useState<ResourceRecord | null>(null);
  const showCollege = Boolean(props.showCollege);
  const filtered = Boolean(props.q.trim() || props.status || props.filtering || (showCollege && props.college));
  const resetAll = () => {
    props.onSearch("");
    props.onStatus("");
    props.onClearFilters();
    props.onCollege?.("");
  };

  // Name + ID live together in the first column; contact details go to the subline for people.
  const groupedField = resource.key === "admissions" ? "phone" : people ? "email" : undefined;
  const tableColumns = columns.filter((c) => c.name !== resource.titleField && c.name !== groupedField && c !== imageField);
  const headerLabel = (c: FieldDef) => HEADER_LABEL[resource.key]?.[c.name] ?? c.label.replace(/ \(.*\)$/, "");

  const from = data && data.total > 0 ? (data.page - 1) * props.pageSize + 1 : 0;
  const to = data ? Math.min(data.total, data.page * props.pageSize) : 0;

  return (
    <div className="@container">
      <ModuleHeader
        mod={mod}
        role={role}
        actions={
          <>
            <Button variant="secondary" onClick={props.onExport} disabled={props.exporting || !data || data.total === 0}>
              {props.exporting ? <Spinner /> : <Fi name="download" />} Export CSV
            </Button>
            {canManage ? (
              <>
                {props.onAi ? (
                  <Button variant="secondary" onClick={props.onAi}>
                    <Fi name="sparkles" /> Generate with AI
                  </Button>
                ) : null}
                <LinkButton href={`${base}/new`} variant="primary">
                  <Fi name="plus" /> Add {resource.singular.toLowerCase()}
                </LinkButton>
              </>
            ) : (
              <span className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink-2">
                <Fi name="lock" /> View only
              </span>
            )}
          </>
        }
      />

      {flash ? (
        <div className="animate-fade-up mb-4 flex items-center justify-between gap-3 rounded-xl border border-teal/25 bg-teal-soft px-4 py-2.5 text-sm text-ink" role="status">
          <span className="flex items-center gap-2">
            <Fi name="check-circle" className="text-teal" /> {flash}
          </span>
          <button onClick={clearFlash} aria-label="Dismiss" className="p-icon-action">
            <Fi name="cross-small" />
          </button>
        </div>
      ) : null}

      <Card className="overflow-hidden">
        {/* Toolbar: status tabs on the left, search and filters on the right */}
        <div className="flex flex-col gap-3 border-b border-line p-3 sm:p-4 @5xl:flex-row @5xl:items-center @5xl:justify-between">
          {resource.statusField && data ? (
            <div className="p-segment" role="tablist" aria-label="Filter by status">
              <SegmentButton label="All" count={props.totalAll} active={props.status === ""} onClick={() => props.onStatus("")} />
              {props.statusOptions.map((s) => (
                <SegmentButton key={s} label={s} count={data.counts[s] ?? 0} active={props.status === s} onClick={() => props.onStatus(s)} />
              ))}
            </div>
          ) : (
            <p className="text-sm font-semibold text-ink">{resource.title}</p>
          )}

          <div className="flex flex-wrap items-center gap-2 @5xl:flex-nowrap @5xl:justify-end">
            <div className="relative min-w-0 flex-[1_1_16rem] @5xl:w-72 @5xl:flex-none">
              <Fi name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-3" />
              <label htmlFor="crud-search" className="sr-only">
                Search {resource.title}
              </label>
              <input
                id="crud-search"
                type="search"
                value={props.q}
                maxLength={80}
                onChange={(e) => props.onSearch(e.target.value)}
                placeholder={`Search ${resource.title.toLowerCase()}…`}
                className={cn(inputClass, "h-10 py-0 pl-9!")}
              />
              {props.searching ? <Spinner className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-3" /> : null}
            </div>
            {showCollege ? (
              <div className="relative min-w-0 flex-[1_1_12rem] @5xl:w-56 @5xl:flex-none">
                <Fi name="school" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-3" />
                <label htmlFor="crud-college" className="sr-only">
                  Filter by college
                </label>
                <select id="crud-college" value={props.college ?? ""} onChange={(e) => props.onCollege?.(e.target.value)} className={cn(inputClass, "h-10 py-0 pl-9!")}>
                  <option value="">All colleges</option>
                  {(props.collegeOptions ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {props.filterFields.map((f) => (
              <div key={f.name} className="min-w-0 flex-[1_1_10rem] @5xl:w-44 @5xl:flex-none">
                <label htmlFor={`crud-filter-${f.name}`} className="sr-only">
                  Filter by {f.label.toLowerCase()}
                </label>
                <select
                  id={`crud-filter-${f.name}`}
                  value={props.filters[f.name] ?? ""}
                  onChange={(e) => props.onFilter(f.name, e.target.value)}
                  className={cn(inputClass, "h-10 py-0")}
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
            {props.filtering || (showCollege && props.college) ? (
              <Button variant="ghost" size="sm" onClick={() => { props.onClearFilters(); props.onCollege?.(""); }} className="h-10">
                <Fi name="cross-small" /> Clear
              </Button>
            ) : null}
            {imageField ? (
              <div className="p-segment shrink-0" role="tablist" aria-label="Layout">
                <button type="button" role="tab" aria-selected={view === "grid"} onClick={() => setView("grid")} aria-label="Grid view" title="Grid view">
                  <Fi name="apps" />
                </button>
                <button type="button" role="tab" aria-selected={view === "table"} onClick={() => setView("table")} aria-label="Table view" title="Table view">
                  <Fi name="list" />
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {/* Body */}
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
              title={filtered ? "No matching records" : `No ${resource.title.toLowerCase()} yet`}
              body={filtered ? "Try a different search, status or filter." : `Records you add will appear here.`}
              action={
                canManage && !filtered ? (
                  <LinkButton href={`${base}/new`}>
                    <Fi name="plus" /> Add the first one
                  </LinkButton>
                ) : filtered ? (
                  <Button variant="secondary" onClick={resetAll}>
                    <Fi name="rotate-left" /> Reset filters
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : data && view === "grid" && imageField ? (
          <ul className={cn("grid gap-4 p-4 @lg:grid-cols-2 @3xl:grid-cols-3 @6xl:grid-cols-4 transition-opacity", isFetching && "opacity-60")}>
            {data.items.map((r) => (
              <li key={recordKey(resource.key, r)}>
                <button
                  type="button"
                  onClick={() => setPreview(r)}
                  className="group block w-full overflow-hidden rounded-xl border border-line bg-surface text-left transition-all hover:-translate-y-0.5 hover:border-brand/25 hover:shadow-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/15"
                >
                  <span className="relative block aspect-[4/3] overflow-hidden bg-surface-2">
                    <GridImage field={imageField} value={r[imageField.name]} />
                    {resource.statusField ? (
                      <span className="absolute left-2.5 top-2.5">
                        <Badge tone={toneForStatus(String(r[resource.statusField] ?? ""))} className="bg-surface/95! backdrop-blur">
                          {String(r[resource.statusField] ?? "—")}
                        </Badge>
                      </span>
                    ) : null}
                    <span className="absolute inset-x-0 bottom-0 flex translate-y-2 items-center justify-center gap-1.5 bg-linear-to-t from-black/55 to-transparent pb-3 pt-8 text-xs font-semibold text-white opacity-0 transition-all group-hover:translate-y-0 group-hover:opacity-100">
                      <Fi name="eye" /> Preview
                    </span>
                  </span>
                  <span className="block p-3.5">
                    <span className="block truncate text-sm font-semibold text-ink">{String(r[resource.titleField] ?? r.id)}</span>
                    <span className="mt-1 flex items-center justify-between gap-2 text-xs text-ink-3">
                      <span className="truncate">{resource.subtitleFields.map((f) => r[f]).filter(Boolean).join(" · ") || r.id}</span>
                      <span className="shrink-0 tabular-nums">{formatDate(r.updatedAt)}</span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : data ? (
          <>
            {/* Table (wide screens) */}
            <div className={cn("hidden overflow-x-auto transition-opacity @3xl:block", isFetching && "opacity-60")}>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      {PRIMARY_LABEL[resource.key] ?? columns.find((c) => c.name === resource.titleField)?.label ?? "Name"}
                    </th>
                    {showCollege ? (
                      <th scope="col" className="px-4 py-3">
                        College
                      </th>
                    ) : null}
                    {tableColumns.map((c) => (
                      <th key={c.name} scope="col" className={cn("px-4 py-3", c.column === "number" && "text-right")}>
                        {headerLabel(c)}
                      </th>
                    ))}
                    {(resource.stats ?? []).map((st) => (
                      <th key={st.name} scope="col" className={cn("px-4 py-3", st.kind === "number" && "text-right")}>
                        {st.label}
                      </th>
                    ))}
                    <th scope="col" className="hidden px-4 py-3 @6xl:table-cell">
                      Updated
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.items.map((r) => {
                    const title = String(r[resource.titleField] ?? r.id);
                    return (
                      <tr key={recordKey(resource.key, r)} className="group">
                        <td className="px-4 py-3 align-middle">
                          <div className="flex min-w-56 items-center gap-3">
                            {people ? <Avatar name={title} /> : imageField ? <Thumb field={imageField} value={r[imageField.name]} /> : ORG_ICON[resource.key] ? <OrgTile icon={ORG_ICON[resource.key]!} /> : null}
                            <div className="min-w-0">
                              <Link href={`${base}/${encodeURIComponent(recordPathId(r))}`} className="block truncate font-semibold text-ink transition-colors hover:text-brand" title={title}>
                                {title || "—"}
                              </Link>
                              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
                                <span className="font-mono">{r.id}</span>
                                {groupedField && r[groupedField] ? <span className="font-mono text-ink-2">{maskedValue(r[groupedField])}</span> : null}
                              </p>
                            </div>
                          </div>
                        </td>
                        {showCollege ? (
                          <td className="px-4 py-3 align-middle">
                            <CollegeName name={r.collegeName} />
                          </td>
                        ) : null}
                        {tableColumns.map((c) => (
                          <td key={c.name} className={cn("px-4 py-3 align-middle text-ink-2", c.column === "number" && "text-right tabular-nums")}>
                            {c.column === "masked" ? (
                              <span className="font-mono text-xs">{maskedValue(r[c.name])}</span>
                            ) : resource.key === "admissions" && c.name === "hscPercent" && r[c.name] != null ? (
                              <span className="font-medium tabular-nums text-ink">{String(r[c.name])}%</span>
                            ) : (
                              <span className="block max-w-64">
                                <ValueView field={c} value={r[c.name]} inTable />
                              </span>
                            )}
                          </td>
                        ))}
                        {(resource.stats ?? []).map((st) => (
                          <td key={st.name} className={cn("px-4 py-3 align-middle", st.kind === "number" && "text-right tabular-nums text-ink-2")}>
                            <StatView kind={st.kind} label={st.label} value={r[st.name]} />
                          </td>
                        ))}
                        <td className="hidden whitespace-nowrap px-4 py-3 text-xs text-ink-3 @6xl:table-cell">{formatDate(r.updatedAt)}</td>
                        <td className="px-3 py-3 text-right">
                          <RowActions base={base} record={r} canManage={canManage} onPreview={() => setPreview(r)} onDelete={() => props.onDelete(r)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Cards (narrow screens) */}
            <ul className={cn("divide-y divide-line @3xl:hidden", isFetching && "opacity-60")}>
              {data.items.map((r) => {
                const title = String(r[resource.titleField] ?? r.id);
                return (
                  <li key={recordKey(resource.key, r)} className="flex items-start gap-3 p-4">
                    {people ? <Avatar name={title} /> : imageField ? <Thumb field={imageField} value={r[imageField.name]} /> : ORG_ICON[resource.key] ? <OrgTile icon={ORG_ICON[resource.key]!} /> : null}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`${base}/${encodeURIComponent(recordPathId(r))}`} className="min-w-0 font-semibold leading-snug text-ink [overflow-wrap:anywhere] hover:text-brand">
                          {title}
                        </Link>
                        {resource.statusField ? <Badge tone={toneForStatus(String(r[resource.statusField] ?? ""))}>{String(r[resource.statusField] ?? "—")}</Badge> : null}
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-ink-3">{r.id}</p>
                      {showCollege && r.collegeName ? (
                        <p className="mt-1.5">
                          <CollegeName name={r.collegeName} />
                        </p>
                      ) : null}
                      <p className="mt-1.5 text-xs text-ink-2">
                        {resource.subtitleFields.map((f) => r[f]).filter(Boolean).map(String).join(" · ") || " "}
                      </p>
                      <div className="mt-2.5 flex justify-end">
                        <RowActions base={base} record={r} canManage={canManage} onPreview={() => setPreview(r)} onDelete={() => props.onDelete(r)} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}

        {/* Footer: range + pager */}
        {data && data.total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-2/40 px-4 py-3 text-sm">
            <p className="flex items-center gap-2 text-ink-3" aria-live="polite">
              Showing <span className="font-semibold tabular-nums text-ink">{from}–{to}</span> of <span className="font-semibold tabular-nums text-ink">{data.total}</span>
              {isFetching ? <Spinner className="text-ink-3" /> : null}
            </p>
            <Pager page={props.page} pages={props.pages} onPage={props.onPage} />
          </div>
        ) : null}
      </Card>

      <PreviewDrawer
        record={preview}
        resource={resource}
        base={base}
        canManage={canManage}
        people={people}
        showCollege={showCollege}
        onClose={() => setPreview(null)}
        onDelete={(r) => {
          setPreview(null);
          props.onDelete(r);
        }}
      />
    </div>
  );
}

function OrgTile({ icon }: { icon: string }) {
  return (
    <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-sm text-brand ring-1 ring-inset ring-brand/10">
      <Fi name={icon} />
    </span>
  );
}

function CollegeName({ name }: { name: unknown }) {
  const label = name ? String(name) : "—";
  return (
    <span className="inline-flex max-w-56 items-center gap-1.5 text-sm text-ink-2" title={label}>
      <Fi name="school" className="shrink-0 text-xs text-ink-3" />
      <span className="truncate">{label}</span>
    </span>
  );
}

function SegmentButton({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button type="button" role="tab" aria-selected={active} onClick={onClick}>
      {label}
      <span className="p-count">{count}</span>
    </button>
  );
}

function RowActions({ base, record, canManage, onPreview, onDelete }: { base: string; record: ResourceRecord; canManage: boolean; onPreview: () => void; onDelete: () => void }) {
  const href = `${base}/${encodeURIComponent(recordPathId(record))}`;
  return (
    <div className="inline-flex items-center justify-end gap-0.5">
      <button type="button" onClick={onPreview} className="p-icon-action" aria-label={`Preview ${record.id}`} title="Quick preview">
        <Fi name="eye" />
      </button>
      {canManage ? (
        <>
          <Link href={`${href}/edit`} className="p-icon-action" aria-label={`Edit ${record.id}`} title="Edit">
            <Fi name="pencil" />
          </Link>
          <button type="button" onClick={onDelete} className="p-icon-action" data-tone="danger" aria-label={`Delete ${record.id}`} title="Delete">
            <Fi name="trash" />
          </button>
        </>
      ) : (
        <Link href={href} className="p-icon-action" aria-label={`Open ${record.id}`} title="Open record">
          <Fi name="angle-small-right" />
        </Link>
      )}
    </div>
  );
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  // First, last, current ±1, with gaps.
  const nums = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const items: Array<number | "gap"> = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1]! > 1) items.push("gap");
    items.push(n);
  });
  return (
    <nav aria-label="Pagination" className="flex items-center gap-1">
      <button type="button" className="p-icon-action disabled:pointer-events-none disabled:opacity-40" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
        <Fi name="angle-small-left" />
      </button>
      {items.map((n, i) =>
        n === "gap" ? (
          <span key={`gap-${i}`} className="px-1 text-ink-3">
            …
          </span>
        ) : (
          <button
            key={n}
            type="button"
            onClick={() => onPage(n)}
            aria-current={n === page ? "page" : undefined}
            className={cn(
              "h-8 min-w-8 rounded-lg px-2 text-sm font-medium tabular-nums transition-colors",
              n === page ? "bg-brand text-on-brand shadow-sm" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
            )}
          >
            {n}
          </button>
        ),
      )}
      <button type="button" className="p-icon-action disabled:pointer-events-none disabled:opacity-40" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
        <Fi name="angle-small-right" />
      </button>
    </nav>
  );
}

function StatView({ kind, label, value }: { kind: "number" | "progress"; label: string; value: unknown }) {
  const n = typeof value === "number" ? value : null;
  if (n === null) return <span className="text-ink-3">—</span>;
  if (kind === "number") return <span>{n.toLocaleString("en-IN")}</span>;
  return (
    <span className="flex min-w-36 items-center gap-2">
      <Progress value={n} tone={n >= 70 ? "teal" : n >= 55 ? "brand" : "amber"} className="h-1.5 flex-1" label={label} />
      <span className="w-9 text-right text-xs font-semibold tabular-nums text-ink">{n}%</span>
    </span>
  );
}

function Thumb({ field, value }: { field: FieldDef; value: ResourceRecord[string] | undefined }) {
  return (
    <span className="grid h-10 w-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-surface-2 text-ink-3 [&_img]:h-full! [&_img]:w-full! [&_img]:rounded-none! [&_img]:border-0!">
      {value ? <ValueView field={field} value={value} inTable /> : <Fi name="picture" />}
    </span>
  );
}

function GridImage({ field, value }: { field: FieldDef; value: ResourceRecord[string] | undefined }) {
  return (
    <span className="grid size-full place-items-center text-3xl text-ink-3 [&_img]:size-full! [&_img]:rounded-none! [&_img]:border-0! [&_img]:object-cover [&_img]:transition-transform [&_img]:duration-300 group-hover:[&_img]:scale-[1.03]">
      {value ? <ValueView field={field} value={value} /> : <Fi name="picture" />}
    </span>
  );
}

/** Slide-in quick view of a record, built from the row already loaded in the list (no extra request). */
function PreviewDrawer({
  record,
  resource,
  base,
  canManage,
  people,
  showCollege,
  onClose,
  onDelete,
}: {
  record: ResourceRecord | null;
  resource: ResourceDef;
  base: string;
  canManage: boolean;
  people: boolean;
  showCollege: boolean;
  onClose: () => void;
  onDelete: (record: ResourceRecord) => void;
}) {
  const title = record ? String(record[resource.titleField] ?? record.id) : "";
  const status = record && resource.statusField ? String(record[resource.statusField] ?? "") : "";
  const imageField = resource.fields.find((f) => f.type === "image");
  const href = record ? `${base}/${encodeURIComponent(recordPathId(record))}` : base;

  // Only fields the list actually returned; the full record page has everything else.
  const sections = resource.sections
    .map((section) => ({
      section,
      fields: resource.fields.filter((f) => f.section === section && f !== imageField && f.name !== resource.titleField && record && record[f.name] !== undefined),
    }))
    .filter((s) => s.fields.length > 0);
  const stats = (resource.stats ?? []).filter((st) => record && record[st.name] !== undefined);

  let body: ReactNode = null;
  if (record) {
    body = (
      <>
        <div className="border-b border-line px-5 py-5">
          {imageField && record[imageField.name] ? (
            <div className="mb-4 overflow-hidden rounded-xl border border-line bg-surface-2 [&_img]:h-56! [&_img]:w-full! [&_img]:rounded-none! [&_img]:border-0! [&_img]:object-cover">
              <ValueView field={imageField} value={record[imageField.name]} />
            </div>
          ) : null}
          <div className="flex items-start gap-3.5">
            {people ? <Avatar name={title} size="lg" /> : null}
            <div className="min-w-0 flex-1">
              <h2 id="preview-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                {title}
              </h2>
              <p className="mt-0.5 font-mono text-xs text-ink-3">{record.id}</p>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {status ? <Badge tone={toneForStatus(status)}>{status}</Badge> : null}
                {showCollege && record.collegeName ? (
                  <Badge tone="brand">
                    <Fi name="school" className="text-[10px]" /> {String(record.collegeName)}
                  </Badge>
                ) : null}
                {resource.subtitleFields
                  .filter((f) => f !== resource.statusField)
                  .map((f) => record[f])
                  .filter(Boolean)
                  .map((v) => (
                    <Badge key={String(v)} tone="neutral">
                      {String(v)}
                    </Badge>
                  ))}
              </div>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {stats.length > 0 ? (
            <section>
              <h3 className="eyebrow mb-2.5">At a glance</h3>
              <div className="grid grid-cols-2 gap-2.5">
                {stats.map((st) => (
                  <div key={st.name} className="rounded-xl border border-line bg-surface-2/50 px-3 py-2.5">
                    <p className="text-xs text-ink-3">{st.label}</p>
                    <div className="mt-1 text-base font-semibold text-ink">
                      <StatView kind={st.kind} label={st.label} value={record[st.name]} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {sections.map(({ section, fields }) => (
            <section key={section}>
              <h3 className="eyebrow mb-2.5">{section}</h3>
              <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                {fields.map((f) => (
                  <div key={f.name} className="grid grid-cols-[minmax(7rem,38%)_1fr] gap-3 px-3.5 py-2.5 text-sm">
                    <dt className="text-ink-3">{f.label.replace(/ \(.*\)$/, "")}</dt>
                    <dd className="min-w-0 text-ink [overflow-wrap:anywhere]">
                      {f.column === "masked" || f.sensitive ? <span className="font-mono text-xs">{maskedValue(record[f.name])}</span> : <ValueView field={f} value={record[f.name]} />}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}

          <section>
            <h3 className="eyebrow mb-2.5">Record</h3>
            <dl className="grid grid-cols-2 gap-2.5 text-sm">
              <div className="rounded-xl border border-line px-3 py-2.5">
                <dt className="text-xs text-ink-3">Created</dt>
                <dd className="mt-0.5 font-medium text-ink">{formatDate(record.createdAt)}</dd>
              </div>
              <div className="rounded-xl border border-line px-3 py-2.5">
                <dt className="text-xs text-ink-3">Last updated</dt>
                <dd className="mt-0.5 font-medium text-ink">{formatDate(record.updatedAt)}</dd>
              </div>
            </dl>
            <p className="mt-3 flex items-center gap-2 text-xs text-ink-3">
              <Fi name="info" /> Quick preview from the list. Contact details stay masked; open the record for everything.
            </p>
          </section>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2/40 px-5 py-4">
          <LinkButton href={href} variant="primary" className="flex-1">
            <Fi name="arrow-up-right-from-square" /> Open full record
          </LinkButton>
          {canManage ? (
            <>
              <LinkButton href={`${href}/edit`} variant="secondary">
                <Fi name="pencil" /> Edit
              </LinkButton>
              <Button variant="secondary" className="ui-btn-danger-outline" onClick={() => onDelete(record)} aria-label={`Delete ${record.id}`}>
                <Fi name="trash" />
              </Button>
            </>
          ) : null}
        </div>
      </>
    );
  }

  return (
    <SideDrawer open={Boolean(record)} onClose={onClose} label={`${resource.singular} preview`} labelledBy="preview-title">
      {body}
    </SideDrawer>
  );
}
