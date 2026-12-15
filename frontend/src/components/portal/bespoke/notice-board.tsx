"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { ConfirmDelete } from "@/components/crud/confirm-delete";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, inputClass, Skeleton, Spinner } from "@/components/ui/primitives";
import { Segmented } from "@/components/ui/tabs";
import { ApiError, apiFetch } from "@/lib/api/client";
import { AUDIENCE_LABEL, NOTICE_CATEGORIES, NoticeBoard, type NoticeBody, type NoticeView } from "@/lib/api/notice-schemas";
import { cn } from "@/lib/utils";

const KEY = ["notice-board"] as const;
const Done = z.object({ ok: z.boolean() });
type Tab = "inbox" | "compose" | "sent";
type Filter = "all" | "unread" | "important" | "ack";

const PRIORITY_STYLE = { Urgent: { bar: "bg-rose", tone: "rose" }, Important: { bar: "bg-amber", tone: "amber" }, Normal: { bar: "bg-brand/40", tone: "neutral" } } as const;
const CATEGORY_ICON: Record<string, string> = { Academic: "book-alt", Examination: "edit", Event: "calendar", Placement: "briefcase", Holiday: "umbrella-beach", Fees: "money", "Hostel & Transport": "bus-alt", General: "megaphone" };

const EMOJI_MAP: Record<string, { icon: string; color: string }> = {
  "🚀": { icon: "rocket-lunch", color: "text-brand" },
  "✨": { icon: "sparkles", color: "text-gold" },
  "💼": { icon: "briefcase", color: "text-teal" },
  "🏆": { icon: "trophy", color: "text-gold" },
  "🌟": { icon: "sparkles", color: "text-amber" },
  "📍": { icon: "marker", color: "text-rose" },
  "📅": { icon: "calendar", color: "text-brand" },
  "📌": { icon: "thumbtack", color: "text-gold" },
  "📝": { icon: "edit", color: "text-brand" },
  "📢": { icon: "megaphone", color: "text-brand" },
  "🎓": { icon: "graduation-cap", color: "text-brand" },
  "🎉": { icon: "party-horn", color: "text-amber" },
  "🎊": { icon: "party-horn", color: "text-amber" },
  "🚌": { icon: "bus-alt", color: "text-teal" },
  "🏢": { icon: "building", color: "text-ink-3" },
  "🏛️": { icon: "building", color: "text-ink-3" },
  "⏰": { icon: "clock", color: "text-amber" },
  "⚠️": { icon: "triangle-warning", color: "text-rose" },
  "🎯": { icon: "bullseye-arrow", color: "text-rose" },
  "💡": { icon: "bulb", color: "text-amber" },
  "🔥": { icon: "flame", color: "text-rose" },
  "⭐": { icon: "star", color: "text-gold" },
};

function renderTextWithFlaticons(text: string) {
  if (!text) return null;
  const regex = /(\p{Extended_Pictographic})/gu;
  const parts = text.split(regex);
  return parts.map((part, index) => {
    if (!part) return null;
    if (/\p{Extended_Pictographic}/u.test(part)) {
      const matched = EMOJI_MAP[part] ?? { icon: "sparkles", color: "text-brand" };
      return (
        <span key={index} className="inline-flex items-center mx-1 align-baseline">
          <Fi name={matched.icon} className={cn("text-base", matched.color)} />
        </span>
      );
    }
    return part;
  });
}

function getCategoryIcon(category: string, title: string, body?: string) {
  const t = (title + " " + (body ?? "")).toLowerCase();
  if (t.includes("placement") || t.includes("career") || t.includes("job") || t.includes("recruitment") || t.includes("💼") || category === "Placement") return "briefcase";
  if (t.includes("sports") || t.includes("tournament") || t.includes("match") || t.includes("athletic") || t.includes("🏆")) return "trophy";
  if (t.includes("cultural") || t.includes("fest") || t.includes("celebration") || t.includes("gala") || t.includes("🌟") || t.includes("🎉")) return "sparkles";
  if (t.includes("exam") || t.includes("assessment") || t.includes("test") || t.includes("quiz") || category === "Examination") return "edit";
  if (t.includes("seminar") || t.includes("workshop") || t.includes("lecture") || t.includes("conference")) return "chalkboard-user";
  if (t.includes("holiday") || category === "Holiday") return "umbrella-beach";
  if (t.includes("fee") || category === "Fees") return "money";
  if (t.includes("hostel") || t.includes("transport") || t.includes("bus") || category === "Hostel & Transport") return "bus-alt";
  return CATEGORY_ICON[category] ?? "megaphone";
}

const blank = (): NoticeBody => ({ title: "", body: "", category: "Academic", priority: "Normal", audience: "students", department: "", year: 0, pinned: false, requiresAck: false, linkUrl: "", expiresOn: null });
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const ROLE_LABEL: Record<string, string> = { faculty: "Faculty", hod: "HOD", placement: "Placement Office", incubation: "Incubation", institution: "Principal", admin: "University" };

/** Notice Board: important announcements for students and staff, with read and acknowledgement tracking. */
export function NoticeBoardModule() {
  const q = useQuery({ queryKey: KEY, queryFn: () => apiFetch("/api/v1/notice-board", NoticeBoard), refetchInterval: 60_000 });
  const [tab, setTab] = useState<Tab>("inbox");
  if (q.isPending) return <Skeleton className="h-[520px]" />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  const sent = d.notices.filter((n) => n.mine);
  return (
    <div className="@container space-y-4">
      {d.compose && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Notice board" className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
            {([
              ["inbox", "Inbox", "inbox", d.unread],
              ["sent", "Sent by me", "paper-plane", sent.length],
            ] as const).map(([key, label, icon, count]) => (
              <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}
                className={cn("inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  tab === key ? "bg-brand-soft text-brand" : "text-ink-2 hover:bg-surface-2")}>
                <Fi name={icon} /> {label}
                {count > 0 && <span className="text-xs tabular-nums">{count}</span>}
              </button>
            ))}
          </nav>
          {tab !== "compose" && (
            <Button onClick={() => setTab("compose")} className="w-full @sm:w-auto">
              <Fi name="plus" /> New notice
            </Button>
          )}
        </div>
      )}
      {tab === "compose" && d.compose ? (
        <Composer compose={d.compose} onDone={() => setTab("sent")} />
      ) : (
        <Inbox key={tab} sent={tab === "sent"} notices={tab === "sent" ? sent : d.notices} />
      )}
    </div>
  );
}

function useNoticeActions() {
  const qc = useQueryClient();
  const read = useMutation({
    mutationFn: ({ id, acknowledge }: { id: string; acknowledge: boolean }) => apiFetch(`/api/v1/notice-board/${id}/read`, Done, { method: "POST", body: { acknowledge } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/notice-board/${id}`, NoticeBoard, { method: "DELETE" }),
    onSuccess: (b) => qc.setQueryData(KEY, b),
  });
  return { read, remove };
}

function Inbox({ notices, sent }: { notices: NoticeView[]; sent: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [targetId, setTargetId] = useState(() =>
    sent || typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("id"),
  );
  const perPage = 5;
  const [page, setPage] = useState(() =>
    Math.max(1, Math.floor(notices.findIndex((n) => n.id === targetId) / perPage) + 1),
  );
  function resetPage() {
    setPage(1);
    setTargetId(null);
  }
  function clearFilters() {
    setSearch("");
    setCategory("");
    setFilter("all");
    resetPage();
  }

  const needle = search.trim().toLowerCase();
  const matches = notices.filter((n) =>
    (!category || n.category === category) &&
    (!needle || `${n.title} ${n.body} ${n.authorName}`.toLowerCase().includes(needle)),
  );
  const filters: { id: Filter; label: string; icon: string; items: NoticeView[] }[] = [
    { id: "all", label: "All notices", icon: "list", items: matches },
    { id: "important", label: "Important & urgent", icon: "star", items: matches.filter((n) => n.priority !== "Normal") },
  ];
  if (!sent) {
    filters.splice(1, 0, { id: "unread", label: "Unread", icon: "envelope", items: matches.filter((n) => !n.read) });
    filters.push({ id: "ack", label: "To acknowledge", icon: "check-circle",
      items: matches.filter((n) => n.requiresAck && !n.acknowledged && !n.mine) });
  }
  const list = filters.find((f) => f.id === filter)?.items ?? matches;
  const totalPages = Math.max(1, Math.ceil(list.length / perPage));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * perPage;
  const active = filter !== "all" || category || search;
  const paginated = list.slice(start, start + perPage);

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-3 shadow-none! @xl:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-[3_1_17rem]">
            <span className="sr-only">Search notices</span>
            <Fi name="search" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
            <input type="search" className={cn(inputClass, "pl-10!")} placeholder="Search notices or authors"
              value={search} onChange={(e) => { setSearch(e.target.value); resetPage(); }} />
          </label>
          <select aria-label="Category" className={cn(inputClass, "min-w-0 flex-[1_1_12rem] cursor-pointer")}
            value={category} onChange={(e) => { setCategory(e.target.value); resetPage(); }}>
            <option value="">All categories</option>
            {NOTICE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          {active && <Button size="sm" variant="ghost" onClick={clearFilters} className="text-brand">Clear filters</Button>}
        </div>
        <nav aria-label="Filter notices" className="grid grid-cols-2 gap-1.5 @xl:flex @xl:flex-wrap">
          {filters.map(({ id, label, icon, items }) => (
            <button key={id} type="button" aria-pressed={filter === id}
              onClick={() => { setFilter(id); resetPage(); }}
              className={cn("flex min-w-0 items-center justify-between gap-1 rounded-xl px-2 py-2 text-left text-xs font-medium transition-colors @xl:gap-2 @xl:rounded-full @xl:px-3 @2xl:text-sm",
                filter === id ? "bg-brand text-white dark:text-slate-950" : "bg-surface-2/70 text-ink-2 hover:bg-brand-soft")}>
              <Fi name={icon} className="hidden! @xl:inline-flex!" />
              {label}
              <span className={cn("rounded-full px-1.5 text-xs font-semibold tabular-nums",
                filter === id ? "bg-white/20" : id === "ack" && items.length ? "bg-rose-soft text-rose" : "bg-surface text-ink-2")}>
                {items.length}
              </span>
            </button>
          ))}
        </nav>
      </Card>
      {paginated.length ? (
        <section aria-label={sent ? "Sent notices" : "Notices"} className="space-y-3">
          {paginated.map((n) => <NoticeCard key={n.id} n={n} isTarget={targetId === n.id} />)}
        </section>
      ) : (
        <EmptyState
          title={active ? "No matching notices" : sent ? "You haven’t posted a notice yet" : "No notices yet"}
          body={active ? "Try a different search or clear your filters." : sent ? "Your posts will appear here with read and acknowledgement counts." : "Campus announcements will appear here."}
          action={active ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : undefined}
        />
      )}
      {totalPages > 1 && (
        <nav aria-label="Notice pages" className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-2">
          <span aria-live="polite">{start + 1}–{start + paginated.length} of {list.length} notices</span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" disabled={safePage === 1} onClick={() => setPage(safePage - 1)}>
              <Fi name="angle-left" /> Previous
            </Button>
            <select aria-label="Page" className="rounded-lg border border-line bg-surface p-1.5 text-sm"
              value={safePage} onChange={(e) => setPage(Number(e.target.value))}>
              {Array.from({ length: totalPages }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
            <Button variant="secondary" size="sm" disabled={safePage === totalPages} onClick={() => setPage(safePage + 1)}>
              Next <Fi name="angle-right" />
            </Button>
          </div>
        </nav>
      )}
    </div>
  );
}

function NoticeCard({ n, preview = false, isTarget = false }: { n: NoticeView; preview?: boolean; isTarget?: boolean }) {
  const { read, remove } = useNoticeActions();
  const [open, setOpen] = useState(preview || isTarget || n.pinned || n.priority === "Urgent");
  const [showDelete, setShowDelete] = useState(false);
  const style = PRIORITY_STYLE[n.priority];
  const audience = [AUDIENCE_LABEL[n.audience], n.department, n.year ? `Year ${n.year}` : ""].filter(Boolean).join(" · ");
  const long = n.body.length > 240 || n.body.split("\n").length > 4;
  const toggle = () => setOpen((o) => !o);

  useEffect(() => {
    if (isTarget) {
      const el = document.getElementById(`notice-card-${n.id}`);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [isTarget, n.id]);

  return (
    <Card id={`notice-card-${n.id}`} className={cn(
      "relative scroll-mt-24 overflow-hidden shadow-none! transition-colors [overflow-wrap:anywhere]",
      isTarget && "ring-2 ring-brand",
      n.pinned && "border-gold/50!",
      !n.read && !preview && !n.pinned && "border-brand/30!",
    )}>
      {n.priority !== "Normal" && <span className={cn("absolute inset-y-0 left-0 w-1", style.bar)} aria-hidden />}
      <div className="p-4 @xl:p-5">
        <div className="flex items-start gap-3">
          <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl text-lg",
            n.priority === "Urgent" ? "bg-rose-soft text-rose" : n.priority === "Important" ? "bg-amber-soft text-amber" :
            n.category === "Event" ? "bg-violet-soft text-violet" : n.category === "Placement" ? "bg-teal-soft text-teal" : "bg-brand-soft text-brand")}>
            <Fi name={getCategoryIcon(n.category, n.title, n.body)} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span className="font-semibold text-ink-2">{n.category}</span>
              {n.pinned && <Badge tone="gold"><Fi name="thumbtack" /> Pinned</Badge>}
              {n.priority !== "Normal" && <Badge tone={style.tone}>{n.priority}</Badge>}
              {n.expired && <Badge tone="neutral">Expired</Badge>}
              {!n.read && !preview && <span className="inline-flex items-center gap-1.5 font-medium text-brand">
                <span className="size-1.5 rounded-full bg-brand" /> Unread
              </span>}
              <time className="text-ink-3 @lg:ml-auto" dateTime={n.createdAt}>{preview ? "Just now" : when(n.createdAt)}</time>
            </div>
            <h3 className="mt-1 text-base font-semibold leading-snug text-ink @xl:text-lg">{renderTextWithFlaticons(n.title) || "Notice title"}</h3>
          </div>
        </div>
        <div className="@xl:pl-[3.25rem]">
          <p className="mt-1.5 text-xs leading-5 text-ink-2">
            {[n.authorName, n.university ? "University" : ROLE_LABEL[n.authorRole] ?? n.authorRole, audience].filter(Boolean).join(" · ")}
          </p>
          <div className={cn("mt-3 whitespace-pre-line text-sm leading-relaxed text-ink", !open && long && "line-clamp-3")}>
            {renderTextWithFlaticons(n.body) || "Your notice text appears here."}
          </div>
          {read.isError && <p role="alert" className="mt-2 text-sm text-rose">Could not update this notice. Please try again.</p>}
        </div>
        {(long || n.linkUrl || n.expiresOn || n.stats || (!preview && (!n.read || n.canDelete || (n.requiresAck && !n.mine)))) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
          <div className="flex flex-wrap items-center gap-3 text-xs @xl:pl-[3.25rem]">
            {long ? (
              <button type="button" aria-expanded={open} onClick={toggle} className="font-medium text-brand hover:underline">
                {open ? "Show less" : "Read more"}
              </button>
            ) : null}
            {!n.read && !preview ? (
              <button type="button" disabled={read.isPending} onClick={() => read.mutate({ id: n.id, acknowledge: false })} className="font-medium text-brand hover:underline">
                Mark as read
              </button>
            ) : null}
            {n.linkUrl ? (
              <a href={n.linkUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                <Fi name="link-alt" /> Open link
              </a>
            ) : null}
            {n.expiresOn ? <span className="text-ink-3">Valid till {new Date(`${n.expiresOn}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span> : null}
            {n.stats ? (
              <span className="inline-flex items-center gap-1 text-ink-3">
                <Fi name="eye" /> Read by {n.stats.reads}
                {n.requiresAck ? ` · ${n.stats.acknowledged} acknowledged` : ""}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {n.requiresAck && !n.mine && !preview ? (
              n.acknowledged ? (
                <Badge tone="teal">
                  <Fi name="check" /> Acknowledged
                </Badge>
              ) : (
                <Button size="sm" onClick={() => read.mutate({ id: n.id, acknowledge: true })} disabled={read.isPending}>
                  {read.isPending ? <Spinner /> : <Fi name="check" />} Acknowledge
                </Button>
              )
            ) : null}
            {n.canDelete && !preview ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowDelete(true)}
                  disabled={remove.isPending}
                  aria-label={`Remove notice: ${n.title}`} title="Remove notice"
                >
                  <Fi name="trash" />
                </Button>
                {showDelete ? (
                  <ConfirmDelete
                    open={showDelete}
                    recordName={n.title}
                    title="Remove this notice for everyone?"
                    warning="This announcement will be removed from all notice boards and notification bells."
                    confirmLabel="Remove"
                    busy={remove.isPending}
                    error={remove.error instanceof ApiError ? remove.error.message : null}
                    onCancel={() => setShowDelete(false)}
                    onConfirm={() => {
                      remove.mutate(n.id, {
                        onSuccess: () => setShowDelete(false),
                      });
                    }}
                  />
                ) : null}
              </>
            ) : null}
          </div>
        </div>
        )}
      </div>
    </Card>
  );
}

function Composer({ compose, onDone }: { compose: NonNullable<NoticeBoard["compose"]>; onDone: () => void }) {
  const qc = useQueryClient();
  const [b, setB] = useState<NoticeBody>(() => ({ ...blank(), audience: compose.audiences.includes("students") ? "students" : compose.audiences[0]! }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const set = <K extends keyof NoticeBody>(k: K, v: NoticeBody[K]) => setB((x) => ({ ...x, [k]: v }));
  const post = useMutation({
    mutationFn: () => apiFetch("/api/v1/notice-board", NoticeBoard, { method: "POST", body: b }),
    onSuccess: (r) => {
      qc.setQueryData(KEY, r);
      setB(blank());
      setErrors({});
      onDone();
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.fields);
      setMessage(e instanceof ApiError ? e.message : "Could not post the notice.");
    },
  });
  const preview = useMemo<NoticeView>(() => ({ ...b, id: "preview", authorName: "You", authorRole: "", createdAt: new Date().toISOString(), university: compose.reach !== "This college", read: true, acknowledged: false, mine: true, canDelete: false, expired: false, stats: null }), [b, compose.reach]);
  const students = b.audience !== "staff";
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-5 @min-[62rem]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader title="New notice" subtitle={compose.reach} />
        <CardBody>
          <form
            className="@container/form space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setMessage(null);
              post.mutate();
            }}
          >
            <Field label="Title" htmlFor="nb-title" error={errors.title}>
              <input id="nb-title" className={inputClass} maxLength={140} value={b.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Internal assessment II timetable" aria-invalid={!!errors.title} />
            </Field>
            <Field label="Message" htmlFor="nb-body" error={errors.body} hint={`${b.body.length}/3000 · plain text, line breaks are kept`}>
              <textarea id="nb-body" className={cn(inputClass, "min-h-40")} maxLength={3000} value={b.body} onChange={(e) => set("body", e.target.value)} placeholder="Include key dates and what readers need to do." aria-invalid={!!errors.body} />
            </Field>
            <div className="grid gap-4 @min-[34rem]/form:grid-cols-2">
              <Field label="Category" htmlFor="nb-cat">
                <select id="nb-cat" className={inputClass} value={b.category} onChange={(e) => set("category", e.target.value as NoticeBody["category"])}>
                  {NOTICE_CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <div className="space-y-1.5">
                <p className="text-sm font-medium text-ink">Priority</p>
                <Segmented
                  label="Priority"
                  value={b.priority}
                  onChange={(v) => set("priority", v)}
                  options={[
                    { id: "Normal", label: "Normal" },
                    { id: "Important", label: "Important", tone: "text-amber" },
                    { id: "Urgent", label: "Urgent", tone: "text-rose" },
                  ]}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-ink">Audience</p>
              <Segmented label="Audience" value={b.audience} onChange={(v) => setB((x) => ({ ...x, audience: v, ...(v === "staff" ? { department: "", year: 0 } : {}) }))} options={compose.audiences.map((a) => ({ id: a, label: { everyone: "Everyone", students: "Students", staff: "Staff" }[a] }))} />
              {errors.audience ? <p className="text-xs text-rose">{errors.audience}</p> : null}
            </div>
            {students ? (
              <div className="grid gap-4 @min-[34rem]/form:grid-cols-2">
                <Field label="Department" htmlFor="nb-dept" error={errors.department} hint={compose.departments.length ? undefined : "Applies to every department"}>
                  <select id="nb-dept" className={inputClass} value={b.department} onChange={(e) => set("department", e.target.value)} disabled={!compose.departments.length}>
                    <option value="">Every department</option>
                    {compose.departments.map((d) => (
                      <option key={d}>{d}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Year of study" htmlFor="nb-year">
                  <select id="nb-year" className={inputClass} value={b.year} onChange={(e) => set("year", Number(e.target.value))}>
                    <option value={0}>Every year</option>
                    {[1, 2, 3, 4, 5].map((y) => (
                      <option key={y} value={y}>
                        Year {y}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            ) : null}
            <div className="grid gap-4 @min-[34rem]/form:grid-cols-2">
              <Field label="Expiry date (optional)" htmlFor="nb-exp" error={errors.expiresOn} hint="Hidden from readers after this date">
                <input id="nb-exp" type="date" className={inputClass} value={b.expiresOn ?? ""} onChange={(e) => set("expiresOn", e.target.value || null)} />
              </Field>
              <Field label="Link (optional)" htmlFor="nb-link" error={errors.linkUrl} hint="Add a circular or supporting document">
                <input id="nb-link" className={inputClass} value={b.linkUrl} onChange={(e) => set("linkUrl", e.target.value)} placeholder="https://" />
              </Field>
            </div>
            <div className="flex flex-wrap gap-4 rounded-xl bg-brand-soft/50 p-4 text-sm text-ink-2">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={b.requiresAck} onChange={(e) => set("requiresAck", e.target.checked)} className="size-4 accent-brand" /> Ask readers to acknowledge
              </label>
              {compose.canPin ? (
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={b.pinned} onChange={(e) => set("pinned", e.target.checked)} className="size-4 accent-brand" /> Pin to the top
                </label>
              ) : null}
            </div>
            {message ? (
              <p role="alert" className="rounded-xl bg-rose-soft px-3 py-2 text-sm text-rose">
                {message}
              </p>
            ) : null}
            <Button type="submit" className="w-full sm:w-auto" disabled={post.isPending}>
              {post.isPending ? <Spinner /> : <Fi name="paper-plane" />} Post notice
            </Button>
          </form>
        </CardBody>
      </Card>
      <div className="@container min-w-0 space-y-3 @min-[62rem]:sticky @min-[62rem]:top-24">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Fi name="eye" /> Live preview</p>
        <NoticeCard n={preview} preview />
        <p className="text-xs text-ink-3">Unread notices also appear in each reader&apos;s notification bell. Urgent notices are shown first.</p>
      </div>
    </div>
  );
}
