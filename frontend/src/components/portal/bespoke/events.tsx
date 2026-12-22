"use client";

import { useState, useRef, useEffect } from "react";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Search,
  Plus,
  Trash2,
  Edit3,
  X,
  MapPin,
  Users,
  Clock,
  CheckCircle2,
  AlertCircle,
  List,
  LayoutGrid,
  CalendarDays,
  Download,
  ChevronLeft,
  ChevronRight,
} from "@/components/ui/fi-icons";
import { apiFetch } from "@/lib/api/client";
import { CollegeOptions } from "@/lib/api/schemas";
import { can, type Role } from "@/lib/auth/roles";
import { ConfirmDelete } from "@/components/crud/confirm-delete";
import { Button, Card, Field, Spinner, inputClass } from "@/components/ui/primitives";
import { TemplateSkeleton } from "@/components/modules/shared";
import { downloadCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";

/* ── Types ──────────────────────────────────────────── */

const EVENT_TYPES = ["Seminar", "Workshop", "Hackathon", "Cultural", "Sports", "Alumni", "Social service"] as const;
type EventType = typeof EVENT_TYPES[number];

const EVENT_STATUSES = ["Draft", "Published", "Completed", "Cancelled"] as const;
type EventStatus = typeof EVENT_STATUSES[number];

interface CalEvent {
  id: string;
  title: string;
  type: EventType;
  status: EventStatus;
  date: string;
  time?: string;
  venue?: string;
  organizer?: string;
  capacity?: number;
  registered?: number;
  registrationOpen?: boolean;
  description?: string;
  collegeId?: string;
}

const EventSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.string().transform((v): EventType =>
    EVENT_TYPES.includes(v as EventType) ? (v as EventType) : "Seminar"
  ),
  status: z.string().transform((v): EventStatus =>
    EVENT_STATUSES.includes(v as EventStatus) ? (v as EventStatus) : "Published"
  ),
  date: z.string(),
  time: z.string().optional(),
  venue: z.string().optional(),
  organizer: z.string().optional(),
  capacity: z.number().optional(),
  registered: z.number().optional(),
  registrationOpen: z.boolean().optional(),
  description: z.string().optional(),
  collegeId: z.string().optional(),
});

const EventListSchema = z.union([
  z.object({ events: z.array(EventSchema) }).passthrough().transform((r) => ({ events: r.events })),
  z.object({ data: z.array(EventSchema) }).passthrough().transform((r) => ({ events: r.data })),
  z.array(EventSchema).transform((arr) => ({ events: arr })),
  z.unknown().transform(() => ({ events: [] as CalEvent[] })),
]);

type EventForm = Omit<CalEvent, "id">;
const EMPTY_FORM: EventForm = {
  title: "", type: "Seminar", status: "Published", date: "",
  time: "09:00", venue: "", organizer: "", capacity: 100, registrationOpen: true, description: "", collegeId: "",
};

/* ── Helpers ─────────────────────────────────────────── */

const TYPE_COLORS: Record<EventType, string> = {
  Seminar: "bg-brand-soft text-brand",
  Workshop: "bg-violet-soft text-violet",
  Hackathon: "bg-sky-soft text-sky",
  Cultural: "bg-violet-soft text-violet",
  Sports: "bg-teal-soft text-teal",
  Alumni: "bg-amber-soft text-amber",
  "Social service": "bg-teal-soft text-teal",
};

const STATUS_COLORS: Record<EventStatus, string> = {
  Draft: "text-ink-2",
  Published: "text-sky",
  Completed: "text-teal",
  Cancelled: "text-rose",
};

function dateLabel(value: string, options: Intl.DateTimeFormatOptions) {
  const date = new Date(value.slice(0, 10) + "T00:00:00");
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN", options);
}

function EventCard({ event: e, canManage, onEdit, onDelete }: {
  event: CalEvent;
  canManage: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const long = e.description && (e.description.length > 150 || e.description.includes("\n"));
  const capacity = e.capacity ?? 0;
  const registered = e.registered ?? 0;
  return (
    <article className="@container/card min-w-0 rounded-2xl border border-line bg-surface transition-shadow hover:shadow-card">
      <div className="flex h-full flex-col gap-4 p-4 [overflow-wrap:anywhere] @3xl/card:flex-row @3xl/card:items-center @3xl/card:gap-6 @3xl/card:p-5">
        <div className="flex min-w-0 flex-1 items-start gap-3 @3xl/card:gap-5">
          <time dateTime={e.date} className="w-14 shrink-0 overflow-hidden rounded-xl border border-line bg-surface text-center @3xl/card:w-16">
            <span className={cn("block py-1 text-xs font-semibold uppercase tracking-wider", TYPE_COLORS[e.type])}>
              {dateLabel(e.date, { month: "short" })}
            </span>
            <span className="mt-1 block text-2xl font-semibold leading-7 tabular-nums text-ink">{dateLabel(e.date, { day: "numeric" })}</span>
            <span className="block pb-1.5 text-xs text-ink-2">{dateLabel(e.date, { weekday: "short" })}</span>
          </time>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="text-ink-2">{e.type}</span>
              <span className={cn("inline-flex items-center gap-1.5", STATUS_COLORS[e.status])}>
                <span className="size-1.5 rounded-full bg-current" />{e.status}
              </span>
            </div>
            <h3 className="mt-1 text-base font-semibold leading-snug text-ink @3xl/card:text-lg">{e.title}</h3>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs leading-5 text-ink-2 @3xl/card:text-sm">
              {e.time && <span className="inline-flex items-center gap-1.5"><Clock className="size-3.5 shrink-0" />{e.time}</span>}
              {e.venue && <span className="inline-flex items-center gap-1.5"><MapPin className="size-3.5 shrink-0" />{e.venue}</span>}
              {e.organizer && <span className="inline-flex items-center gap-1.5"><Users className="size-3.5 shrink-0" />{e.organizer}</span>}
            </div>
            {e.description && (
              <div className="mt-2 text-sm leading-relaxed text-ink-2">
                <p className={cn("whitespace-pre-line", long && !expanded && "line-clamp-2")}>{e.description}</p>
                {long && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
                  className="font-medium text-brand hover:underline">{expanded ? "Show less" : "Read more"}</button>}
              </div>
            )}
          </div>
        </div>
        {(capacity > 0 || canManage) && (
          <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 @3xl/card:my-auto @3xl/card:justify-end @3xl/card:gap-5 @3xl/card:border-0 @3xl/card:pt-0">
            {capacity > 0 && (
              <div className="min-w-32 flex-1 text-xs text-ink-2 @3xl/card:w-40">
                {e.registered === undefined ? `Capacity · ${capacity}` : (
                  <>
                    <div className="flex justify-between gap-2">
                      <span>Registered</span><span className="font-medium tabular-nums text-ink">{registered}/{capacity}</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                      <div className={cn("h-full rounded-full", registered >= capacity ? "bg-amber" : "bg-teal")}
                        style={{ width: `${Math.min(100, registered / capacity * 100)}%` }} />
                    </div>
                  </>
                )}
              </div>
            )}
            {canManage && (
              <div className="ml-auto flex items-center gap-1">
                <Button variant="secondary" size="sm" onClick={onEdit} aria-label={`Edit ${e.title}`} className="h-9 text-xs!">
                  <Edit3 className="size-3.5" /> Edit
                </Button>
                <Button variant="ghost" size="sm" onClick={onDelete} aria-label={`Delete ${e.title}`} title="Delete event"
                  className="size-9 px-0! text-ink-3! hover:bg-rose-soft! hover:text-rose!">
                  <Trash2 className="size-4" />
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

/* ── Modal ───────────────────────────────────────────── */

function EventModal({ initial, colleges, isAdmin, onClose, onSave, saving, error }: {
  initial: EventForm;
  colleges: Array<{ id: string; name: string }>;
  isAdmin: boolean;
  onClose: () => void;
  onSave: (f: EventForm) => void;
  saving: boolean;
  error?: string;
}) {
  const [form, setForm] = useState<EventForm>(initial);
  const set = <K extends keyof EventForm>(k: K, v: EventForm[K]) => setForm((p) => ({ ...p, [k]: v }));

  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="event-modal-title" onCancel={(e) => { e.preventDefault(); if (!saving) onClose(); }}
      className="m-auto max-h-[92dvh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-2xl bg-surface text-ink shadow-xl backdrop:bg-black/45 backdrop:backdrop-blur-sm">
      <form className="flex max-h-[92dvh] flex-col" onSubmit={(e) => {
        e.preventDefault();
        if (!saving && form.title.trim() && form.date && (form.venue ?? "").trim() && (form.organizer ?? "").trim() && (form.capacity ?? 0) >= 1) {
          onSave(form);
        }
      }}>
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <CalendarDays className="size-5 text-brand" />
          <h2 id="event-modal-title" className="flex-1 text-lg font-semibold">{initial.title ? "Edit event" : "Create event"}</h2>
          <Button variant="ghost" size="sm" aria-label="Close" disabled={saving} onClick={onClose}><X className="size-5" /></Button>
        </div>
        <div className="grid grid-cols-1 gap-4 overflow-y-auto p-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Event title *" htmlFor="event-title">
              <input id="event-title" required maxLength={100} className={inputClass} value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Annual Tech Symposium" />
            </Field>
          </div>
          {isAdmin && colleges.length > 0 && !initial.title && (
            <div className="sm:col-span-2">
              <Field label="College" htmlFor="event-college">
                <select id="event-college" className={inputClass} value={form.collegeId ?? ""} onChange={(e) => set("collegeId", e.target.value)}>
                  <option value="">Select college...</option>
                  {colleges.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
            </div>
          )}
          <Field label="Type" htmlFor="event-type">
            <select id="event-type" className={inputClass} value={form.type} onChange={(e) => set("type", e.target.value as EventType)}>
              {EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Status" htmlFor="event-status">
            <select id="event-status" className={inputClass} value={form.status} onChange={(e) => set("status", e.target.value as EventStatus)}>
              {EVENT_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Date *" htmlFor="event-start-date">
            <input id="event-start-date" required className={inputClass} type="date" value={form.date} onChange={(e) => set("date", e.target.value)} />
          </Field>
          <Field label="Start time *" htmlFor="event-time">
            <input id="event-time" required className={inputClass} type="time" value={form.time ?? "09:00"} onChange={(e) => set("time", e.target.value)} />
          </Field>
          <Field label="Venue *" htmlFor="event-venue">
            <input id="event-venue" required maxLength={80} className={inputClass} value={form.venue ?? ""} onChange={(e) => set("venue", e.target.value)} placeholder="Auditorium, Hall A..." />
          </Field>
          <Field label="Organizer *" htmlFor="event-organizer">
            <input id="event-organizer" required maxLength={80} className={inputClass} value={form.organizer ?? ""} onChange={(e) => set("organizer", e.target.value)} placeholder="Department / Faculty" />
          </Field>
          <Field label="Capacity *" htmlFor="event-capacity">
            <input id="event-capacity" required className={inputClass} type="number" min={1} max={20000} value={form.capacity ?? 100} onChange={(e) => set("capacity", Number(e.target.value))} />
          </Field>
          <div className="flex items-end pb-2">
            <label htmlFor="event-reg-open" className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink">
              <input id="event-reg-open" type="checkbox" className="size-4 accent-brand" checked={form.registrationOpen !== false} onChange={(e) => set("registrationOpen", e.target.checked)} />
              Registrations open
            </label>
          </div>
          <div className="sm:col-span-2">
            <Field label="Description" htmlFor="event-description">
              <textarea id="event-description" maxLength={1500} className={cn(inputClass, "resize-none")} rows={2} value={form.description ?? ""} onChange={(e) => set("description", e.target.value)} placeholder="Brief event description..." />
            </Field>
          </div>
        </div>
        {error && <p role="alert" className="px-5 py-2 text-sm text-rose">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" disabled={saving || !form.title.trim() || !form.date || !(form.venue ?? "").trim() || !(form.organizer ?? "").trim() || (form.capacity ?? 0) < 1}>
            {saving ? <Spinner className="h-4 w-4 mr-2" /> : null}
            {initial.title ? "Save changes" : "Create event"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

/* ── Main component ──────────────────────────────────── */

export function EventsModule({ role }: { role: Role }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<EventType | "All">("All");
  const [statusFilter, setStatusFilter] = useState<EventStatus | "All">("All");
  const [modal, setModal] = useState<{ open: boolean; editing: CalEvent | null }>({ open: false, editing: null });
  const [deleteTarget, setDeleteTarget] = useState<CalEvent | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [view, setView] = useState<"list" | "grid">("list");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 9;

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3000);
  };

  const isAdmin = role === "admin";
  const collegeOptions = useQuery({
    queryKey: ["college-options"],
    queryFn: () => apiFetch("/api/v1/colleges/options", CollegeOptions),
    enabled: isAdmin,
    staleTime: 60_000,
  });
  const colleges = collegeOptions.data?.colleges ?? [];

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["events", role],
    queryFn: () => apiFetch("/api/v1/modules/events", EventListSchema),
    staleTime: 60_000,
  });

  const events = data?.events ?? [];

  const saveMutation = useMutation({
    mutationFn: (payload: EventForm & { id?: string }) =>
      apiFetch(
        payload.id ? `/api/v1/modules/events/${payload.id}` : "/api/v1/modules/events",
        z.unknown(),
        {
          method: payload.id ? "PUT" : "POST",
          body: payload,
        }
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["events"] });
      setModal({ open: false, editing: null });
      showToast(modal.editing ? "Event updated." : "Event created.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/modules/events/${id}`, z.unknown(), { method: "DELETE" }),
    onSuccess: () => {
      setDeleteTarget(null);
      void qc.invalidateQueries({ queryKey: ["events"] });
      showToast("Event removed.");
    },
    onError: (err) => showToast(err instanceof Error ? err.message : "Delete failed.", false),
  });

  const [month, setMonth] = useState("");
  const canManage = can(role, "events:manage") && !isError;
  const visibleStatuses: readonly EventStatus[] = canManage ? EVENT_STATUSES : ["Published", "Completed", "Cancelled"];
  const months = [...new Set(events.map((e) => e.date.slice(0, 7)))].sort();
  const needle = search.trim().toLowerCase();
  const matches = events.filter((e) =>
    (typeFilter === "All" || e.type === typeFilter) &&
    (!month || e.date.startsWith(month)) &&
    (!needle || [e.title, e.venue, e.organizer].some((text) => text?.toLowerCase().includes(needle))),
  );
  const counts: Record<"All" | EventStatus, number> = { All: matches.length, Draft: 0, Published: 0, Completed: 0, Cancelled: 0 };
  for (const event of matches) counts[event.status]++;
  const filtered = matches.filter((e) => statusFilter === "All" || e.status === statusFilter)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
  const groups = new Map<string, CalEvent[]>();
  for (const event of filtered) {
    const key = event.date.slice(0, 7);
    const group = groups.get(key);
    if (group) group.push(event);
    else groups.set(key, [event]);
  }
  // Keep the current and future months first, followed by recent history.
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const orderedGroups = [...groups].sort(([a], [b]) => {
    if (a < currentMonth && b < currentMonth) return b.localeCompare(a);
    if (a < currentMonth) return 1;
    if (b < currentMonth) return -1;
    return a.localeCompare(b);
  });
  const orderedEvents = orderedGroups.flatMap(([, items]) => items);
  const totalPages = Math.max(1, Math.ceil(orderedEvents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const pagedEvents = orderedEvents.slice(pageStart, pageStart + PAGE_SIZE);
  const pagedGroups: Array<[string, CalEvent[]]> = [];
  for (const event of pagedEvents) {
    const key = event.date.slice(0, 7);
    const last = pagedGroups[pagedGroups.length - 1];
    if (last && last[0] === key) last[1].push(event);
    else pagedGroups.push([key, [event]]);
  }
  const hasFilters = search || month || typeFilter !== "All" || statusFilter !== "All";
  function clearFilters() {
    setSearch("");
    setMonth("");
    setTypeFilter("All");
    setStatusFilter("All");
    setPage(1);
  }

  if (isPending) return <TemplateSkeleton />;

  return (
    <div className="@container space-y-5 pb-10">
      {toast && (
        <div className={cn(
          "fixed top-20 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg text-sm font-medium",
          toast.ok ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"
        )}>
          {toast.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {toast.msg}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hidden rounded-xl border border-line bg-surface p-1 @min-[42rem]:inline-flex" role="group" aria-label="Event layout">
          {(["list", "grid"] as const).map((key) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
              className={cn("flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                view === key ? "bg-brand-soft text-brand" : "text-ink-2 hover:bg-surface-2")}>
              {key === "list" ? <List className="size-4" /> : <LayoutGrid className="size-4" />}
              {key === "list" ? "List" : "Grid"}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="secondary" disabled={!filtered.length || isError} onClick={() =>
            downloadCsv(`campus-events-${new Date().toISOString().slice(0, 10)}.csv`, [
              ["Title", "Type", "Date", "Time", "Venue", "Organizer", "Capacity", "Registered", "Status"],
              ...filtered.map((e) => [
                e.title, e.type, e.date, e.time ?? "", e.venue ?? "", e.organizer ?? "",
                e.capacity ?? "", e.registered ?? 0, e.status,
              ]),
            ])
          } className="px-3! text-xs! @lg:text-sm!">
            <Download className="size-4" /> Export CSV
          </Button>
          {canManage && (
            <Button onClick={() => setModal({ open: true, editing: null })} className="px-3! text-xs! @lg:text-sm!">
              <Plus className="size-4" /> Create event
            </Button>
          )}
        </div>
      </div>
      {isError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-soft px-4 py-3 text-sm text-amber">
          {data ? "Could not refresh events. Showing the last available data." : "Unable to load events from the database."}
          <Button variant="secondary" size="sm" onClick={() => void refetch()}>Retry</Button>
        </div>
      )}
      <Card className="space-y-3 p-3 shadow-none! @xl:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-[3_1_18rem]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <input type="search" aria-label="Search events, venues or organizers" className={cn(inputClass, "pl-10!")}
              placeholder="Search events or venues" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </label>
          <select aria-label="Event type" className={cn(inputClass, "min-w-0 flex-[1_1_8rem] cursor-pointer px-2!")}
            value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value as EventType | "All"); setPage(1); }}>
            <option value="All">All types</option>
            {EVENT_TYPES.map((type) => <option key={type}>{type}</option>)}
          </select>
          <select aria-label="Start month" className={cn(inputClass, "min-w-0 flex-[1_1_9rem] cursor-pointer px-2!")}
            value={month} onChange={(e) => { setMonth(e.target.value); setPage(1); }}>
            <option value="">All months</option>
            {months.map((key) => <option key={key} value={key}>{dateLabel(key + "-01", { month: "short", year: "numeric" })}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Event status" className={cn(inputClass, "min-w-0 flex-1 cursor-pointer @3xl:hidden")}
            value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value as EventStatus | "All"); setPage(1); }}>
            {(["All", ...visibleStatuses] as const).map((status) => (
              <option key={status} value={status}>{status === "All" ? "All events" : status} ({counts[status]})</option>
            ))}
          </select>
          {(["All", ...visibleStatuses] as const).map((status) => (
            <button key={status} type="button" aria-pressed={statusFilter === status} onClick={() => { setStatusFilter(status); setPage(1); }}
              className={cn("hidden items-center gap-2 rounded-full px-3 py-2 text-sm font-medium transition-colors @3xl:inline-flex",
                statusFilter === status ? "bg-brand text-white dark:text-slate-950" : "bg-surface-2/70 text-ink-2 hover:bg-brand-soft")}>
              {status === "All" ? "All events" : status}
              <span className={cn("rounded-full px-1.5 text-xs tabular-nums", statusFilter === status ? "bg-white/20" : "bg-surface")}>
                {counts[status]}
              </span>
            </button>
          ))}
          {hasFilters && <Button variant="ghost" size="sm" className="text-xs! text-brand!" onClick={clearFilters}>Clear filters</Button>}
        </div>
      </Card>

      {pagedGroups.map(([key, items]) => (
        <section key={key} className="space-y-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <CalendarDays className="size-4 text-brand" />
            {dateLabel(key + "-01", { month: "long", year: "numeric" })}
            <span className="text-xs font-medium text-ink-3">({items.length})</span>
            <span className="ml-2 h-px flex-1 bg-line" />
          </h2>
          <div className={cn("grid grid-cols-1 gap-3", view === "grid" && "@min-[42rem]:grid-cols-2 @min-[68rem]:grid-cols-3")}>
            {items.map((e) => (
              <EventCard key={e.id} event={e} canManage={canManage}
                onEdit={() => setModal({ open: true, editing: e })} onDelete={() => setDeleteTarget(e)} />
            ))}
          </div>
        </section>
      ))}
      {!filtered.length && (
        <Card className="p-8 text-center shadow-none!">
          <CalendarDays className="mx-auto mb-3 size-8 text-brand" />
          <h2 className="font-semibold text-ink">{hasFilters ? "No matching events" : "No campus events yet"}</h2>
          {hasFilters && <Button variant="secondary" size="sm" className="mt-3" onClick={clearFilters}>Clear filters</Button>}
        </Card>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <p role="status" className="text-xs text-ink-2">
          {orderedEvents.length > 0
            ? `Showing ${pageStart + 1}–${Math.min(pageStart + PAGE_SIZE, orderedEvents.length)} of ${orderedEvents.length} events`
            : `Showing 0 of ${events.length} events`}
          {orderedEvents.length !== events.length ? ` (${events.length} total)` : ""}
        </p>
        {totalPages > 1 && (
          <nav aria-label="Pagination" className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft className="size-4" /> Prev
            </Button>
            <span className="px-2 text-xs font-medium text-ink-2 tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
            >
              Next <ChevronRight className="size-4" />
            </Button>
          </nav>
        )}
      </div>

      {modal.open && (
        <EventModal
          initial={modal.editing ? { ...modal.editing } : EMPTY_FORM}
          colleges={colleges}
          isAdmin={isAdmin}
          error={saveMutation.error?.message}
          onClose={() => { saveMutation.reset(); setModal({ open: false, editing: null }); }}
          onSave={(form) => saveMutation.mutate(modal.editing ? { ...form, id: modal.editing.id } : form)}
          saving={saveMutation.isPending}
        />
      )}

      <ConfirmDelete
        open={Boolean(deleteTarget)}
        recordName={deleteTarget?.title ?? ""}
        singular="Campus event"
        title="Delete this event?"
        description="Are you sure you want to remove this event? Students and staff will no longer see it on the campus events calendar."
        busy={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
