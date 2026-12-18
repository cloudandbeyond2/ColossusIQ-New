"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { z } from "zod";
import { LoadError } from "@/components/ui/load-error";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Badge, Button, Card, EmptyState, Field, Skeleton, inputClass, toneClasses, toneForScore } from "@/components/ui/primitives";
import { Fi } from "@/components/ui/icon";
import { apiFetch } from "@/lib/api/client";
import { downloadCsv } from "@/lib/csv";
import { refreshPlacement } from "@/lib/placement-cache";
import { DRIVE_STATUSES, DRIVE_TYPES, DriveDetail, DriveItem, DriveOverview, packageText, type DriveBody, type DriveStatus } from "@/lib/api/drive-schemas";
import { cn } from "@/lib/utils";
import { problemOf } from "./assignments-shared";
import { DateTile, dayText, DRIVE_STATUS_META, FunnelBar, lpa, READINESS_STATUS_TONE } from "./placement-kit";
import {
  ConfirmDialog,
  dialogBodyClass,
  dialogFooterClass,
  drawerBodyClass,
  drawerFooterClass,
  errorText,
  FilterChip,
  FilterSelect,
  FormDialog,
  FormSection,
  Glance,
  Pager,
  PersonAvatar,
  SearchField,
  StatTile,
  Toast,
  useToast,
  ViewToggle,
} from "./portal-kit";

const KEY = ["drives"] as const;
const Ok = z.object({ ok: z.boolean() });
const PAGE_SIZE = 12;
const rank = (d: DriveItem) => (d.phase === "past" ? 1 : 0);
const needsOutcome = (d: DriveItem) => (d.status === "Open" || d.status === "Draft") && d.phase === "past";

type View = "table" | "cards";
const VIEWS = [
  { id: "table", label: "Table view", icon: "list" },
  { id: "cards", label: "Card view", icon: "apps" },
] as const;

export function DrivesModule() {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const q = useQuery({ queryKey: KEY, queryFn: () => apiFetch("/api/v1/drives", DriveOverview), staleTime: 0, refetchOnMount: "always" });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | DriveStatus>("all");
  const [type, setType] = useState("All");
  const [outcomeOnly, setOutcomeOnly] = useState(false);
  const [view, setView] = useState<View>("table");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<{ drive: DriveItem | null } | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);

  // A drive change also moves the readiness board's eligibility, Placement Analytics and the placement home.
  const refresh = () => refreshPlacement(qc);

  const statusMutation = useMutation({
    mutationFn: ({ drive, next }: { drive: DriveItem; next: DriveStatus }) =>
      apiFetch(`/api/v1/drives/${encodeURIComponent(drive.id)}`, DriveItem, { method: "PUT", body: toBody({ ...fromDrive(drive), status: next }) }),
    onSuccess: (d) => {
      refresh();
      show(`The ${d.company} drive is now marked ${d.status}.`);
    },
    onError: (err) => show(errorText(err, "The status could not be changed. Open the drive to check its details."), "error"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/drives/${encodeURIComponent(id)}`, Ok, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setRemoveId(null);
      setPreviewId(null);
      show("The drive was deleted.");
    },
    onError: (err) => show(errorText(err, "Could not delete the drive. Try again."), "error"),
  });

  const all = useMemo(() => q.data?.items ?? [], [q.data?.items]);
  const narrowed = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return all
      .filter((d) => (type === "All" || d.type === type) && (!outcomeOnly || needsOutcome(d)) && (!needle || `${d.company} ${d.role} ${d.venue}`.toLowerCase().includes(needle)))
      .sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)));
  }, [all, search, type, outcomeOnly]);
  const items = status === "all" ? narrowed : narrowed.filter((d) => d.status === status);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const paged = items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  if (q.isPending) {
    return (
      <div className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;
  const o = q.data;
  const preview = all.find((d) => d.id === previewId) ?? null;
  const removing = all.find((d) => d.id === removeId) ?? null;
  const overdue = all.filter(needsOutcome);
  const filtered = Boolean(search) || type !== "All" || outcomeOnly;

  const go = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const resetFilters = () =>
    go(() => {
      setSearch("");
      setStatus("all");
      setType("All");
      setOutcomeOnly(false);
    });

  const exportCsv = () => {
    if (!items.length) return;
    downloadCsv(`placement-drives-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Company", "Role", "Type", "Date", "Time", "Venue", "Package", "Openings", "Departments", "Min readiness", "Register by", "Status", "Eligible", "Registered", "Shortlisted", "Offers"],
      ...items.map((d) => [
        d.company,
        d.role,
        d.type,
        d.date,
        d.time,
        d.venue,
        packageText(d.packageMin, d.packageMax),
        d.openings,
        d.departments.join(", ") || "All departments",
        d.minReadiness,
        d.deadline,
        d.status,
        d.eligible,
        d.registered,
        d.shortlisted,
        d.offers,
      ]),
    ]);
    show(`Downloaded ${items.length} drive${items.length === 1 ? "" : "s"} as CSV.`);
  };

  const actions = (d: DriveItem) => (
    <div className="flex items-center justify-end gap-1">
      <button type="button" className="p-icon-action" onClick={() => setPreviewId(d.id)} aria-label={`Preview ${d.company} drive`} title="Preview and eligible students">
        <Fi name="eye" />
      </button>
      {o.canEdit ? (
        <>
          <button type="button" className="p-icon-action" onClick={() => setForm({ drive: d })} aria-label={`Edit ${d.company} drive`} title="Edit">
            <Fi name="pencil" />
          </button>
          <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setRemoveId(d.id)} aria-label={`Delete ${d.company} drive`} title="Delete">
            <Fi name="trash" />
          </button>
        </>
      ) : null}
    </div>
  );

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      {/* Overview */}
      <section aria-label="Drive overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-5">
        <StatTile label="Upcoming" value={o.summary.upcoming} note="Draft or open, not yet held" tone="brand" icon="calendar-check" onClick={resetFilters} active={!filtered && status === "all"} />
        <StatTile label="Open now" value={o.summary.open} note="Taking registrations" tone="teal" icon="check-circle" onClick={() => go(() => setStatus(status === "Open" ? "all" : "Open"))} active={status === "Open"} />
        <StatTile label="Completed" value={o.summary.completed} note="Drives held" tone="sky" icon="badge-check" onClick={() => go(() => setStatus(status === "Completed" ? "all" : "Completed"))} active={status === "Completed"} />
        <StatTile label="Offers" value={o.summary.offers} note="Across all drives" tone="gold" icon="trophy" />
        <StatTile label="Average package" value={lpa(o.summary.averagePackage)} note="Completed drives, mid-point" tone="amber" icon="coins" />
      </section>

      {overdue.length ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber/25 bg-amber-soft/50 px-4 py-3 text-sm text-ink">
          <Fi name="exclamation" className="text-amber" />
          <p className="min-w-0 flex-1">
            <strong className="font-semibold">
              {overdue.length} drive{overdue.length === 1 ? "" : "s"}
            </strong>{" "}
            {overdue.length === 1 ? "has" : "have"} passed but {overdue.length === 1 ? "is" : "are"} still open or in draft. Mark {overdue.length === 1 ? "it" : "them"} completed or closed and record the outcome.
          </p>
          <Button variant="secondary" size="sm" onClick={() => go(() => setOutcomeOnly(!outcomeOnly))}>
            <Fi name={outcomeOnly ? "cross-small" : "filter"} /> {outcomeOnly ? "Show all" : "Show these"}
          </Button>
        </div>
      ) : null}

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Filter by status">
                <button type="button" role="tab" aria-selected={status === "all"} onClick={() => go(() => setStatus("all"))}>
                  All <span className="p-count">{narrowed.length}</span>
                </button>
                {DRIVE_STATUSES.map((s) => (
                  <button key={s} type="button" role="tab" aria-selected={status === s} onClick={() => go(() => setStatus(s))}>
                    {s} <span className="p-count">{narrowed.filter((d) => d.status === s).length}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SearchField id="drive-search" label="Search placement drives" value={search} onChange={(v) => go(() => setSearch(v))} placeholder="Search company, role or venue…" className="flex-[1_1_16rem] @4xl:w-72 @4xl:flex-none" />
              <ViewToggle value={view} onChange={setView} options={VIEWS} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect id="drive-type" label="Drive type" value={type} onChange={(v) => go(() => setType(v))} allLabel="All drive types" options={DRIVE_TYPES} />
            {filtered ? (
              <span className="flex flex-wrap items-center gap-1.5">
                {search ? <FilterChip label={`“${search}”`} onRemove={() => go(() => setSearch(""))} /> : null}
                {type !== "All" ? <FilterChip label={type} onRemove={() => go(() => setType("All"))} /> : null}
                {outcomeOnly ? <FilterChip label="Needs outcome" onRemove={() => go(() => setOutcomeOnly(false))} /> : null}
              </span>
            ) : null}
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!items.length}>
                <Fi name="download" /> Export CSV
              </Button>
              {o.canEdit ? (
                <Button size="sm" onClick={() => setForm({ drive: null })}>
                  <Fi name="calendar-plus" /> Schedule drive
                </Button>
              ) : null}
            </span>
          </div>
        </div>

        {/* Content */}
        {o.items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No drives yet"
              body={o.canEdit ? "Schedule your first campus drive. You’ll see how many students meet its rules as soon as you save it." : "The placement officer hasn’t scheduled any drives yet."}
              action={
                o.canEdit ? (
                  <Button onClick={() => setForm({ drive: null })}>
                    <Fi name="calendar-plus" /> Schedule drive
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching drives"
              body="Try another status, drive type or search term."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  <Fi name="rotate-left" /> Reset filters
                </Button>
              }
            />
          </div>
        ) : view === "cards" ? (
          <div className="grid gap-3 p-3 sm:p-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
            {paged.map((d) => (
              <DriveCard key={d.id} d={d} students={o.students} onOpen={() => setPreviewId(d.id)} actions={actions(d)} />
            ))}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto @3xl:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3">Drive</th>
                    <th scope="col" className="px-4 py-3">Date</th>
                    <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Package</th>
                    <th scope="col" className="px-4 py-3">Eligible</th>
                    <th scope="col" className="hidden px-4 py-3 @6xl:table-cell">Registered · shortlisted · offers</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {paged.map((d) => (
                    <tr key={d.id} className={cn(d.phase === "past" && d.status !== "Open" && d.status !== "Draft" && "text-ink-2")}>
                      <td className="px-4 py-3">
                        <div className="flex min-w-52 max-w-72 items-center gap-3">
                          <PersonAvatar name={d.company} size="sm" />
                          <div className="min-w-0">
                            <button type="button" onClick={() => setPreviewId(d.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                              {d.company}
                            </button>
                            <p className="truncate text-xs text-ink-3">
                              {d.role} · {d.type}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="flex items-center gap-1.5 text-ink">
                          {dayText(d.date)}
                          {d.phase === "today" ? <Badge tone="gold">Today</Badge> : null}
                        </span>
                        <span className="text-xs text-ink-3">{d.time || "Time not set"}</span>
                      </td>
                      <td className="hidden whitespace-nowrap px-4 py-3 text-ink @5xl:table-cell">{packageText(d.packageMin, d.packageMax)}</td>
                      <td className="px-4 py-3">
                        <EligibleMeter eligible={d.eligible} pool={o.students} />
                      </td>
                      <td className="hidden whitespace-nowrap px-4 py-3 tabular-nums text-ink-2 @6xl:table-cell">
                        {d.registered || d.shortlisted || d.offers ? (
                          <>
                            {d.registered} <span className="text-ink-3">·</span> {d.shortlisted} <span className="text-ink-3">·</span> <span className="font-semibold text-teal">{d.offers}</span>
                          </>
                        ) : (
                          <span className="text-xs text-ink-3">Not recorded</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {o.canEdit ? (
                          <StatusPill value={d.status} label={`Status of the ${d.company} drive`} disabled={statusMutation.isPending} onChange={(next) => next !== d.status && statusMutation.mutate({ drive: d, next })} />
                        ) : (
                          <Badge tone={DRIVE_STATUS_META[d.status].tone}>{d.status}</Badge>
                        )}
                        {needsOutcome(d) ? <p className="mt-1 text-[11px] text-amber">Needs outcome</p> : null}
                      </td>
                      <td className="px-4 py-3">{actions(d)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line @3xl:hidden">
              {paged.map((d) => (
                <li key={d.id}>
                  <button type="button" onClick={() => setPreviewId(d.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                    <DateTile iso={d.date} tone={d.status === "Draft" ? "neutral" : "brand"} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{d.company}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {d.role} · {d.eligible} eligible
                      </span>
                    </span>
                    <Badge tone={DRIVE_STATUS_META[d.status].tone}>{d.status}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Pager page={current} pageSize={PAGE_SIZE} total={items.length} noun="drives" onPage={setPage} />
      </Card>

      {/* Preview */}
      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewId(null)} label="Drive preview" icon="calendar-check" labelledBy="dp-title">
        {preview ? <DrivePreview d={preview} students={o.students} canEdit={o.canEdit} onEdit={() => setForm({ drive: preview })} onRemove={() => setRemoveId(preview.id)} onExported={(n) => show(`Downloaded ${n} eligible student${n === 1 ? "" : "s"} as CSV.`)} /> : null}
      </SideDrawer>

      <FormDialog
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.drive ? "Edit drive" : "Schedule a drive"}
        description={form?.drive ? `${form.drive.company} · ${form.drive.role}` : "Set the date, package and who is eligible. Eligible students are counted as soon as you save."}
        icon={form?.drive ? "pencil" : "calendar-plus"}
        size="lg"
      >
        {form ? (
          <DriveForm
            drive={form.drive}
            departments={o.departments}
            onClose={() => setForm(null)}
            onSaved={(d, created) => {
              setForm(null);
              refresh();
              show(created ? `${d.company} drive scheduled. ${d.eligible} student${d.eligible === 1 ? " is" : "s are"} eligible.` : `Changes to the ${d.company} drive were saved.`);
            }}
          />
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoveId(null)}
        onConfirm={() => removing && deleteMutation.mutate(removing.id)}
        busy={deleteMutation.isPending}
        title="Delete this drive?"
        body={
          removing ? (
            <>
              <strong className="font-semibold text-ink">
                {removing.company} · {removing.role}
              </strong>{" "}
              on {dayText(removing.date)} will be removed, with its outcome counts. This can’t be undone. If the drive was called off, set its status to Cancelled instead.
            </>
          ) : null
        }
        confirmLabel="Delete drive"
      />
    </div>
  );
}

function EligibleMeter({ eligible, pool }: { eligible: number; pool: number }) {
  const pct = pool ? Math.round((eligible / pool) * 100) : 0;
  return (
    <div className="w-32">
      <p className="flex items-baseline justify-between text-xs text-ink-3">
        <span>
          <span className="text-sm font-semibold tabular-nums text-ink">{eligible}</span> of {pool}
        </span>
        <span className="tabular-nums">{pct}%</span>
      </p>
      <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-2">
        <span className="block h-full rounded-full bg-teal" style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

function StatusPill({ value, onChange, label, disabled }: { value: DriveStatus; onChange: (v: DriveStatus) => void; label: string; disabled?: boolean }) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as DriveStatus)}
      className={cn("h-8 cursor-pointer rounded-full border border-transparent px-3 pr-7 text-xs font-medium outline-none transition focus-visible:ring-4 focus-visible:ring-brand/15 disabled:cursor-wait", toneClasses[DRIVE_STATUS_META[value].tone])}
    >
      {DRIVE_STATUSES.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );
}

function DriveCard({ d, students, onOpen, actions }: { d: DriveItem; students: number; onOpen: () => void; actions: ReactNode }) {
  const meta = DRIVE_STATUS_META[d.status];
  return (
    <article className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs transition-shadow hover:shadow-md">
      <div className="flex items-start gap-3">
        <DateTile iso={d.date} tone={d.status === "Draft" ? "neutral" : "brand"} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onOpen} className="block max-w-full truncate text-left font-semibold text-ink hover:text-brand">
            {d.company}
          </button>
          <p className="truncate text-xs text-ink-3">{d.role}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone={meta.tone}>
              <Fi name={meta.icon} /> {d.status}
            </Badge>
            <Badge tone="neutral">{d.type}</Badge>
            {d.phase === "today" ? <Badge tone="gold">Today</Badge> : null}
          </div>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
        <div className="flex items-center gap-1.5 text-ink-2">
          <dt className="sr-only">Time</dt>
          <Fi name="clock" className="text-ink-3" />
          <dd>{d.time || "Time not set"}</dd>
        </div>
        <div className="flex min-w-0 items-center gap-1.5 text-ink-2">
          <dt className="sr-only">Venue</dt>
          <Fi name="marker" className="text-ink-3" />
          <dd className="truncate">{d.venue || "Venue not set"}</dd>
        </div>
        <div className="flex items-center gap-1.5 font-medium text-ink">
          <dt className="sr-only">Package</dt>
          <Fi name="coins" className="text-ink-3" />
          <dd>{packageText(d.packageMin, d.packageMax)}</dd>
        </div>
        <div className="flex items-center gap-1.5 text-ink-2">
          <dt className="sr-only">Register by</dt>
          <Fi name="hourglass-end" className="text-ink-3" />
          <dd>{d.deadline ? `By ${dayText(d.deadline)}` : "No deadline"}</dd>
        </div>
      </dl>
      <div className="mt-3 rounded-lg bg-surface-2/60 px-3 py-2.5">
        <EligibleMeter eligible={d.eligible} pool={students} />
      </div>
      {d.registered || d.shortlisted || d.offers ? <FunnelBar className="mt-3" registered={d.registered} shortlisted={d.shortlisted} offers={d.offers} /> : null}
      <div className="mt-auto pt-3">
        <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
          <p className="truncate text-[11px] text-ink-3">{d.departments.length ? d.departments.join(", ") : "All departments"}</p>
          {actions}
        </div>
      </div>
    </article>
  );
}

/* ───────────────────────────── preview ───────────────────────────── */
function DrivePreview({ d, students, canEdit, onEdit, onRemove, onExported }: { d: DriveItem; students: number; canEdit: boolean; onEdit: () => void; onRemove: () => void; onExported: (n: number) => void }) {
  const detail = useQuery({ queryKey: ["drive", d.id], queryFn: () => apiFetch(`/api/v1/drives/${encodeURIComponent(d.id)}`, DriveDetail), staleTime: 0, refetchOnMount: "always" });
  const [find, setFind] = useState("");
  const meta = DRIVE_STATUS_META[d.status];
  const list = detail.data?.students ?? [];
  const needle = find.trim().toLowerCase();
  const shown = needle ? list.filter((s) => `${s.name} ${s.rollNo} ${s.department}`.toLowerCase().includes(needle)) : list;

  const download = () => {
    if (!list.length) return;
    downloadCsv(`${d.company.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-eligible-students.csv`, [["Name", "Roll no", "Department", "Readiness total", "Status"], ...list.map((s) => [s.name, s.rollNo, s.department, s.total, s.status])]);
    onExported(list.length);
  };

  return (
    <>
      <div className="border-b border-line px-5 py-5">
        <div className="flex items-start gap-3.5">
          <DateTile iso={d.date} tone={d.status === "Draft" ? "neutral" : "brand"} />
          <div className="min-w-0 flex-1">
            <h2 id="dp-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              {d.company}
            </h2>
            <p className="mt-0.5 text-sm text-ink-2">{d.role}</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Badge tone={meta.tone}>
                <Fi name={meta.icon} /> {d.status}
              </Badge>
              <Badge tone="neutral">{d.type}</Badge>
              {d.phase === "today" ? <Badge tone="gold">Today</Badge> : null}
            </div>
          </div>
        </div>
        {needsOutcome(d) ? (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-soft/60 px-3 py-2 text-xs text-ink">
            <Fi name="exclamation" className="mt-0.5 text-amber" /> The drive date has passed. Mark it Completed or Closed and record how it went.
          </p>
        ) : null}
      </div>

      <div className={drawerBodyClass}>
        <section>
          <h3 className="eyebrow mb-2.5">At a glance</h3>
          <Glance
            items={[
              ["Date", dayText(d.date)],
              ["Time", d.time || "Not set"],
              ["Package", packageText(d.packageMin, d.packageMax)],
              ["Openings", d.openings ? String(d.openings) : "Not stated"],
              ["Register by", d.deadline ? dayText(d.deadline) : "No deadline"],
              ["Venue", d.venue || "Not set"],
            ]}
          />
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Who can apply</h3>
          <div className="space-y-2.5 rounded-xl border border-line px-3.5 py-3 text-sm">
            <p className="flex items-center justify-between gap-2">
              <span className="text-ink-3">Minimum readiness</span>
              <span className="font-medium text-ink">{d.minReadiness ? `${d.minReadiness} / 100` : "No minimum"}</span>
            </p>
            <div>
              <p className="mb-1.5 text-ink-3">Departments</p>
              {d.departments.length ? (
                <ul className="flex flex-wrap gap-1.5">
                  {d.departments.map((x) => (
                    <li key={x} className="rounded-md border border-line bg-surface-2/60 px-2 py-0.5 text-xs text-ink-2">
                      {x}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink">All departments</p>
              )}
            </div>
          </div>
        </section>

        {d.rounds.length ? (
          <section>
            <h3 className="eyebrow mb-2.5">Selection rounds</h3>
            <ol className="space-y-1.5">
              {d.rounds.map((r, i) => (
                <li key={`${r}-${i}`} className="flex items-center gap-2.5 text-sm text-ink">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand">{i + 1}</span>
                  {r}
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {d.registered || d.shortlisted || d.offers ? (
          <section>
            <h3 className="eyebrow mb-2.5">How it went</h3>
            <FunnelBar registered={d.registered} shortlisted={d.shortlisted} offers={d.offers} />
          </section>
        ) : null}

        {d.description ? (
          <section>
            <h3 className="eyebrow mb-2.5">Details</h3>
            <p className="whitespace-pre-wrap text-sm leading-6 text-ink-2">{d.description}</p>
          </section>
        ) : null}

        <section>
          <h3 className="eyebrow mb-2.5 flex items-center justify-between gap-2">
            <span>
              Eligible students · {d.eligible} of {students}
            </span>
            <button type="button" onClick={download} disabled={!list.length} className="inline-flex items-center gap-1 text-xs font-medium normal-case tracking-normal text-brand hover:underline disabled:opacity-40">
              <Fi name="download" className="text-[10px]" /> CSV
            </button>
          </h3>
          {detail.isPending ? (
            <Skeleton className="h-40" />
          ) : detail.isError ? (
            <LoadError error={detail.error} onRetry={() => void detail.refetch()} />
          ) : list.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-3.5 py-3 text-sm text-ink-3">No students meet these rules. Lower the readiness minimum or include more departments to widen the pool.</p>
          ) : (
            <>
              {list.length > 6 ? <SearchField id="dp-find" label="Find an eligible student" value={find} onChange={setFind} placeholder="Find by name, roll no. or department…" className="mb-2" /> : null}
              <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {shown.map((s, i) => (
                  <li key={`${s.rollNo}-${i}`} className="flex items-center gap-3 px-3.5 py-2.5">
                    <PersonAvatar name={s.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{s.name}</p>
                      <p className="truncate text-xs text-ink-3">
                        <span className="font-mono">{s.rollNo}</span> · {s.department}
                      </p>
                    </div>
                    <span className="text-right">
                      <span className={cn("inline-block rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums", toneClasses[toneForScore(s.total)])}>{s.total}</span>
                      <span className={cn("mt-0.5 block text-[10px]", READINESS_STATUS_TONE[s.status] === "teal" ? "text-teal" : READINESS_STATUS_TONE[s.status] === "amber" ? "text-amber" : "text-ink-3")}>{s.status}</span>
                    </span>
                  </li>
                ))}
                {shown.length === 0 ? <li className="px-3.5 py-4 text-center text-sm text-ink-3">No eligible student matches “{find}”.</li> : null}
              </ul>
              {d.eligible > list.length ? <p className="mt-1.5 text-xs text-ink-3">The first {list.length} are shown.</p> : null}
            </>
          )}
          <p className="mt-2 text-xs leading-5 text-ink-3">Roll numbers are masked, as on the Placement Readiness Board. Eligibility uses departments and the readiness total only; add any other rule, such as CGPA, to the drive details.</p>
        </section>
      </div>

      <div className={drawerFooterClass}>
        {canEdit ? (
          <Button onClick={onEdit}>
            <Fi name="pencil" /> Edit drive
          </Button>
        ) : null}
        <Button variant="secondary" onClick={download} disabled={!list.length}>
          <Fi name="download" /> Eligible list
        </Button>
        {canEdit ? (
          <Button variant="secondary" onClick={onRemove} className="ui-btn-danger-outline ml-auto">
            <Fi name="trash" /> Delete
          </Button>
        ) : null}
      </div>
    </>
  );
}

/* ───────────────────────────── schedule / edit ───────────────────────────── */
interface FormState {
  company: string;
  role: string;
  type: (typeof DRIVE_TYPES)[number];
  date: string;
  time: string;
  venue: string;
  packageMin: string;
  packageMax: string;
  openings: string;
  departments: string[];
  minReadiness: string;
  deadline: string;
  description: string;
  rounds: string;
  status: DriveStatus;
  registered: string;
  shortlisted: string;
  offers: string;
}

const fromDrive = (d: DriveItem | null): FormState => ({
  company: d?.company ?? "",
  role: d?.role ?? "",
  type: d?.type ?? "On-campus",
  date: d?.date ?? "",
  time: d?.time ?? "",
  venue: d?.venue ?? "",
  packageMin: d?.packageMin ? String(d.packageMin) : "",
  packageMax: d?.packageMax ? String(d.packageMax) : "",
  openings: d?.openings ? String(d.openings) : "",
  departments: d?.departments ?? [],
  minReadiness: d?.minReadiness ? String(d.minReadiness) : "",
  deadline: d?.deadline ?? "",
  description: d?.description ?? "",
  rounds: (d?.rounds ?? []).join("\n"),
  status: d?.status ?? "Draft",
  registered: d?.registered ? String(d.registered) : "",
  shortlisted: d?.shortlisted ? String(d.shortlisted) : "",
  offers: d?.offers ? String(d.offers) : "",
});

const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

/** The request body, built the same way for the form and the quick status change. */
function toBody(f: FormState): DriveBody {
  return {
    company: f.company,
    role: f.role,
    type: f.type,
    date: f.date,
    time: f.time,
    venue: f.venue,
    packageMin: num(f.packageMin),
    packageMax: num(f.packageMax),
    openings: Math.round(num(f.openings)),
    departments: f.departments,
    minReadiness: Math.round(num(f.minReadiness)),
    deadline: f.deadline,
    description: f.description,
    rounds: f.rounds
      .split("\n")
      .map((r) => r.trim())
      .filter(Boolean),
    status: f.status,
    registered: Math.round(num(f.registered)),
    shortlisted: Math.round(num(f.shortlisted)),
    offers: Math.round(num(f.offers)),
  };
}

function DriveForm({ drive, departments, onClose, onSaved }: { drive: DriveItem | null; departments: string[]; onClose: () => void; onSaved: (d: DriveItem, created: boolean) => void }) {
  const [f, setF] = useState<FormState>(() => fromDrive(drive));
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((x) => ({ ...x, [k]: v }));
  const deptOptions = [...new Set([...departments, ...f.departments])];

  const save = useMutation({
    mutationFn: () => apiFetch(drive ? `/api/v1/drives/${encodeURIComponent(drive.id)}` : "/api/v1/drives", DriveItem, { method: drive ? "PUT" : "POST", body: toBody(f) }),
    onSuccess: (d) => onSaved(d, !drive),
  });
  const { fields, message } = problemOf(save.error, "Could not save the drive. Try again.");
  const toggleDept = (d: string) => set("departments", f.departments.includes(d) ? f.departments.filter((x) => x !== d) : [...f.departments, d]);

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className={dialogBodyClass}>
        {message ? (
          <p className="rounded-xl border border-rose/20 bg-rose-soft px-3.5 py-2.5 text-sm text-rose" role="alert">
            {message}
          </p>
        ) : null}

        <FormSection title="Drive">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Company" htmlFor="dr-company" error={fields.company}>
              <input id="dr-company" className={inputClass} value={f.company} maxLength={100} placeholder="e.g. Zoho Corporation" onChange={(e) => set("company", e.target.value)} />
            </Field>
            <Field label="Role" htmlFor="dr-role" error={fields.role}>
              <input id="dr-role" className={inputClass} value={f.role} maxLength={100} placeholder="Graduate Engineer Trainee" onChange={(e) => set("role", e.target.value)} />
            </Field>
            <Field label="Drive type" htmlFor="dr-type" error={fields.type}>
              <select id="dr-type" className={inputClass} value={f.type} onChange={(e) => set("type", e.target.value as FormState["type"])}>
                {DRIVE_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Status" htmlFor="dr-status" error={fields.status} hint={DRIVE_STATUS_META[f.status].hint}>
              <select id="dr-status" className={inputClass} value={f.status} onChange={(e) => set("status", e.target.value as DriveStatus)}>
                {DRIVE_STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
          </div>
        </FormSection>

        <FormSection title="Schedule">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Drive date" htmlFor="dr-date" error={fields.date}>
              <input id="dr-date" type="date" className={inputClass} value={f.date} onChange={(e) => set("date", e.target.value)} />
            </Field>
            <Field label="Start time (optional)" htmlFor="dr-time" error={fields.time}>
              <input id="dr-time" type="time" className={inputClass} value={f.time} onChange={(e) => set("time", e.target.value)} />
            </Field>
            <Field label="Venue or meeting link (optional)" htmlFor="dr-venue" error={fields.venue}>
              <input id="dr-venue" className={inputClass} value={f.venue} maxLength={150} placeholder="Seminar Hall A" onChange={(e) => set("venue", e.target.value)} />
            </Field>
            <Field label="Register by (optional)" htmlFor="dr-deadline" error={fields.deadline} hint="On or before the drive date.">
              <input id="dr-deadline" type="date" className={inputClass} value={f.deadline} onChange={(e) => set("deadline", e.target.value)} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Package and openings">
          <div className="grid gap-3.5 sm:grid-cols-3">
            <Field label="Lowest package (LPA)" htmlFor="dr-pmin" error={fields.packageMin}>
              <input id="dr-pmin" type="number" min={0} max={500} step="0.1" className={inputClass} value={f.packageMin} onChange={(e) => set("packageMin", e.target.value)} />
            </Field>
            <Field label="Highest package (LPA)" htmlFor="dr-pmax" error={fields.packageMax}>
              <input id="dr-pmax" type="number" min={0} max={500} step="0.1" className={inputClass} value={f.packageMax} onChange={(e) => set("packageMax", e.target.value)} />
            </Field>
            <Field label="Openings (optional)" htmlFor="dr-openings" error={fields.openings}>
              <input id="dr-openings" type="number" min={0} max={5000} className={inputClass} value={f.openings} onChange={(e) => set("openings", e.target.value)} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Who can apply">
          <Field label="Minimum readiness total" htmlFor="dr-ready" error={fields.minReadiness} hint="0 to 100, from the Placement Readiness Board. Leave empty for no minimum.">
            <input id="dr-ready" type="number" min={0} max={100} className={cn(inputClass, "sm:max-w-48")} value={f.minReadiness} onChange={(e) => set("minReadiness", e.target.value)} />
          </Field>
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-ink">Departments allowed</legend>
            <p className="mb-2 text-xs text-ink-3">{f.departments.length === 0 ? "None selected means every department is eligible." : `${f.departments.length} selected.`}</p>
            {deptOptions.length === 0 ? (
              <p className="text-sm text-ink-3">No students are on the readiness board yet, so there are no departments to choose from.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {deptOptions.map((d) => {
                  const on = f.departments.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleDept(d)}
                      className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors", on ? "border-brand/30 bg-brand-soft text-brand" : "border-line text-ink-2 hover:bg-surface-2")}
                    >
                      <Fi name={on ? "check" : "plus"} className="text-[10px]" /> {d}
                    </button>
                  );
                })}
              </div>
            )}
            {fields.departments ? <p className="mt-1.5 text-xs text-rose">{fields.departments}</p> : null}
          </fieldset>
        </FormSection>

        <FormSection title="Selection process">
          <Field label="Selection rounds (optional)" htmlFor="dr-rounds" error={fields.rounds} hint="One per line, in order, up to 8: Aptitude test, Technical interview, HR interview.">
            <textarea id="dr-rounds" rows={3} className={inputClass} value={f.rounds} onChange={(e) => set("rounds", e.target.value)} />
          </Field>
          <Field label="Details (optional)" htmlFor="dr-desc" error={fields.description} hint="Extra eligibility such as CGPA or backlogs, bond, location, what to bring.">
            <textarea id="dr-desc" rows={4} maxLength={1500} className={inputClass} value={f.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
        </FormSection>

        <FormSection title="How it went">
          <p className="-mt-1 text-xs text-ink-3">Fill these in after the drive. Shortlisted and offers can’t be more than registered.</p>
          <div className="grid gap-3.5 sm:grid-cols-3">
            <Field label="Registered" htmlFor="dr-reg" error={fields.registered}>
              <input id="dr-reg" type="number" min={0} className={inputClass} value={f.registered} onChange={(e) => set("registered", e.target.value)} />
            </Field>
            <Field label="Shortlisted" htmlFor="dr-short" error={fields.shortlisted}>
              <input id="dr-short" type="number" min={0} className={inputClass} value={f.shortlisted} onChange={(e) => set("shortlisted", e.target.value)} />
            </Field>
            <Field label="Offers" htmlFor="dr-offers" error={fields.offers}>
              <input id="dr-offers" type="number" min={0} className={inputClass} value={f.offers} onChange={(e) => set("offers", e.target.value)} />
            </Field>
          </div>
        </FormSection>
      </div>
      <div className={dialogFooterClass}>
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          <Fi name={save.isPending ? "spinner" : "check"} className={save.isPending ? "animate-spin" : undefined} /> {save.isPending ? "Saving…" : drive ? "Save changes" : "Schedule drive"}
        </Button>
      </div>
    </form>
  );
}
