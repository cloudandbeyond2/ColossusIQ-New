"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, CardHeader, Field, inputClass, Skeleton, Spinner } from "@/components/ui/primitives";
import { ApiError, apiFetch } from "@/lib/api/client";
import { CollegeFees, type CollegeStudentFee } from "@/lib/api/billing-schemas";
import { cn } from "@/lib/utils";
import { money } from "./fee-payment";

const KEY = ["fees", "college"] as const;
const day = (iso: string | null) => (iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
const Sent = z.object({ sent: z.number(), view: CollegeFees });
type Filter = "all" | "Due" | "Paid" | "Waived" | "pending";

function getVisiblePageNumbers(current: number, total: number): (number | "...")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, "...", total];
  }
  if (current >= total - 3) {
    return [1, "...", total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, "...", current - 1, current, current + 1, "...", total];
}

const statusOf = (s: CollegeStudentFee) => (s.status === "Due" && s.pendingOffline ? { label: "Awaiting verification", tone: "sky" as const } : s.status === "Due" ? { label: "Due", tone: "amber" as const } : { label: s.status, tone: "teal" as const });

/** Principal: every student's app fee status for this year, and fee reminders sent through the portal. */
export function StudentFeesModule() {
  const qc = useQueryClient();
  // Payments and offline approvals happen elsewhere, so the list refreshes itself while the page is open.
  const q = useQuery({ queryKey: KEY, queryFn: () => apiFetch("/api/v1/fees/college", CollegeFees), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [compose, setCompose] = useState<"selected" | "all" | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  if (q.isPending) return <Skeleton className="h-[560px]" />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;

  if (!d.configured) {
    return (
      <Card className="flex items-start gap-3 p-5 text-sm text-ink-2">
        <Fi name="info" className="mt-0.5 text-sky" />
        <p>The University has not opened fee collection for this academic year yet. Once it does, every student&rsquo;s fee status appears here.</p>
      </Card>
    );
  }

  const count = (f: (s: CollegeStudentFee) => boolean) => d.students.filter(f).length;
  const paid = count((s) => s.status === "Paid");
  const waived = count((s) => s.status === "Waived");
  const pending = count((s) => s.status === "Due" && s.pendingOffline);
  const due = count((s) => s.status === "Due");
  const rows = d.students.filter((s) => (filter === "all" ? true : filter === "pending" ? s.status === "Due" && s.pendingOffline : s.status === filter) && (!search || `${s.name} ${s.email}`.toLowerCase().includes(search.toLowerCase())));
  const dueRows = rows.filter((s) => s.status === "Due");
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;
  const paginatedRows = rows.slice(start, start + pageSize);
  const allPicked = dueRows.length > 0 && dueRows.every((s) => picked.has(s.userSub));
  const toggle = (sub: string) => setPicked((p) => {
    const n = new Set(p);
    if (n.has(sub)) n.delete(sub);
    else n.add(sub);
    return n;
  });

  const csv = () => {
    const esc = (v: string | number) => {
      let s = String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [["Student", "Email", "Fee", "Status", "Cleared on", "Last reminder"], ...rows.map((s) => [s.name, s.email, s.amount, statusOf(s).label, s.clearedAt?.slice(0, 10) ?? "", s.lastReminder?.slice(0, 10) ?? ""])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.map((l) => l.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `student-fees-${d.academicYear}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div className="@container space-y-4">
      <div className="grid gap-4 @4xl:grid-cols-[1.3fr_1fr]">
        <section className="rounded-2xl bg-brand-gradient p-5 text-white shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold"><Fi name="wallet" /> Fee collection</h2>
            <span className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-medium">Academic year {d.academicYear}</span>
          </div>
          <div className="my-5 flex flex-wrap justify-between gap-4">
            <Money label="Collected" value={money(d.summary.collected, d.currency)} tone="text-teal-200" />
            <Money label="Still to collect" value={money(d.summary.outstanding, d.currency)} tone={d.summary.outstanding ? "text-amber-200" : "text-white"} />
            <Money label="Total payable" value={money(d.summary.expected, d.currency)} />
          </div>
          <div className="mb-2 flex justify-between text-xs">
            <span>Collection progress</span>
            <strong>{d.summary.rate}%</strong>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuenow={d.summary.rate} aria-valuemin={0} aria-valuemax={100} aria-label="Share of payable fees collected">
            <div className="h-full rounded-full bg-teal-300 transition-all" style={{ width: `${d.summary.rate}%` }} />
          </div>
        </section>
        <Card className="flex flex-col justify-between gap-3 px-5 py-4">
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <div className="grow">
              <p className="flex items-center gap-2 text-xs text-ink-2"><Fi name="credit-card" /> App fee per student</p>
              <p className="mt-1 text-lg font-semibold text-ink">{money(d.fee, d.currency)}</p>
            </div>
            <div className="grow">
              <p className="flex items-center gap-2 text-xs text-ink-2"><Fi name="calendar" /> Due by</p>
              <p className="mt-1 text-lg font-semibold text-ink">{day(d.dueDate)}</p>
            </div>
          </div>
          <p className="border-t border-line pt-3 text-xs leading-relaxed text-ink-2">Students see a reminder on every page from {day(d.reminderFrom)}.{d.lockActive ? ` Unpaid student accounts are locked since ${day(d.lockDate)}.` : ` Unpaid accounts lock after ${day(d.lockDate)} if the University has locking on.`}</p>
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-ink-3">
            <span>Updated {new Date(q.dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
            <Button size="sm" variant="ghost" onClick={() => void q.refetch()} disabled={q.isFetching}>
              {q.isFetching ? <Spinner /> : <Fi name="refresh" />} Refresh
            </Button>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-2 @3xl:grid-cols-5 @3xl:gap-3" role="group" aria-label="Filter students by fee status">
        <Stat icon="users-alt" label="Students" value={d.students.length} onClick={() => { setFilter("all"); setPage(1); }} active={filter === "all"} />
        <Stat icon="check-circle" label="Paid" value={paid} tone="teal" onClick={() => { setFilter("Paid"); setPage(1); }} active={filter === "Paid"} />
        <Stat icon="receipt" label="Waived" value={waived} onClick={() => { setFilter("Waived"); setPage(1); }} active={filter === "Waived"} />
        <Stat icon="clock" label="Awaiting verification" value={pending} tone="sky" onClick={() => { setFilter("pending"); setPage(1); }} active={filter === "pending"} />
        <Stat icon="bell" label="Due" value={due} tone="rose" onClick={() => { setFilter("Due"); setPage(1); }} active={filter === "Due"} />
      </div>

      <Card className="overflow-hidden">
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-ink">Student fee records</h2>
            <div className="flex flex-wrap gap-2">
              <Button className="grow" size="sm" variant="secondary" onClick={csv} disabled={!rows.length}>
                <Fi name="download" /> Export CSV
              </Button>
              {d.canRemind ? (
                <>
                  <Button className="grow" size="sm" variant="secondary" disabled={!picked.size} onClick={() => setCompose("selected")}>
                    <Fi name="bell" /> Remind selected ({picked.size})
                  </Button>
                  <Button className="grow" size="sm" disabled={!due} onClick={() => setCompose("all")}>
                    <Fi name="megaphone" /> Remind all unpaid ({due})
                  </Button>
                </>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full @2xl:max-w-xs">
              <Fi name="search" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3" />
              <input aria-label="Search students" placeholder="Search by name or email" className={cn(inputClass, "pl-10")} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
            <p className="text-xs text-ink-2">The University verifies offline payments. Due includes students awaiting verification.</p>
          </div>
        </div>
        {rows.length ? (
          <div className="relative overflow-x-auto">
            <table className="block w-full text-sm @4xl:table">
              <thead className="block bg-surface-2 text-left text-xs text-ink-2 @4xl:table-header-group">
                <tr className="block @4xl:table-row">
                  <th className="block font-medium @4xl:table-cell @4xl:w-10">
                    {d.canRemind ? <label className="flex items-center gap-2 py-3 pl-4"><input type="checkbox" className="size-4 cursor-pointer accent-brand disabled:cursor-default" aria-label="Select every student with a fee due" checked={allPicked} disabled={!dueRows.length} onChange={() => setPicked(allPicked ? new Set() : new Set(dueRows.map((s) => s.userSub)))} /><span className="@4xl:hidden">Select all due students in these results</span></label> : null}
                  </th>
                  <th className="hidden px-2 py-3 font-medium @4xl:table-cell">Student</th>
                  <th className="hidden px-2 py-3 font-medium @4xl:table-cell">Fee</th>
                  <th className="hidden px-2 py-3 font-medium @4xl:table-cell">Status</th>
                  <th className="hidden px-2 py-3 font-medium @4xl:table-cell">Paid via</th>
                  <th className="hidden px-2 py-3 font-medium @4xl:table-cell">Cleared on</th>
                  <th className="hidden px-2 py-3 font-medium @4xl:table-cell">Last reminder</th>
                  <th className="hidden @4xl:table-cell"><span className="sr-only">Details</span></th>
                </tr>
              </thead>
              <tbody className="block @4xl:table-row-group">
                {paginatedRows.map((s) => {
                  const st = statusOf(s);
                  return (
                    <tr key={s.userSub} className={cn("grid grid-cols-2 items-center gap-3 border-t border-line p-4 hover:bg-brand-soft/30 @4xl:table-row", picked.has(s.userSub) && "bg-brand-soft/50")}>
                      <td className="relative z-10 col-start-2 row-start-1 justify-self-end @4xl:pl-4">{d.canRemind && s.status === "Due" ? <input type="checkbox" className="size-4 cursor-pointer accent-brand disabled:cursor-default" aria-label={`Select ${s.name}`} checked={picked.has(s.userSub)} onChange={() => toggle(s.userSub)} /> : null}</td>
                      <td className="col-span-2 col-start-1 row-start-1 pr-7 [overflow-wrap:anywhere] @4xl:max-w-64 @4xl:px-2 @4xl:py-3">
                        <p className="font-medium text-ink">{s.name || "Student"}</p>
                        <p className="text-xs text-ink-3">
                          {s.email || "—"}
                          {!s.signedIn && s.status === "Due" ? " · not signed in this year" : ""}
                        </p>
                      </td>
                      <td className="font-semibold tabular-nums text-ink @4xl:px-2"><span className="block text-xs font-normal text-ink-3 @4xl:hidden">Fee</span>{money(s.amount, d.currency)}</td>
                      <td className="@4xl:px-2">
                        <Badge className="whitespace-normal" tone={st.tone}>{st.label}</Badge>
                      </td>
                      <td className="capitalize text-ink-2 @4xl:px-2"><span className="block text-xs text-ink-3 normal-case @4xl:hidden">Paid via</span>{s.method || "—"}</td>
                      <td className="text-ink-2 @4xl:px-2"><span className="block text-xs text-ink-3 normal-case @4xl:hidden">Cleared on</span>{day(s.clearedAt)}</td>
                      <td className="text-ink-2 @4xl:px-2"><span className="block text-xs text-ink-3 normal-case @4xl:hidden">Last reminder</span>{s.status === "Due" ? day(s.lastReminder) : "—"}</td>
                      <td className="text-right @4xl:pr-3">
                        <Button size="sm" variant="secondary" onClick={() => setOpen(s.userSub)} aria-label={`Payment details for ${s.name || "student"}`}>
                          Details
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="border-t border-line p-8 text-center text-sm text-ink-2">No students match.</p>
        )}

        {rows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3.5 text-xs text-ink-3">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                Showing <strong className="text-ink">{(currentPage - 1) * pageSize + 1}</strong> to{" "}
                <strong className="text-ink">{Math.min(currentPage * pageSize, rows.length)}</strong> of{" "}
                <strong className="text-ink">{rows.length}</strong> students
              </span>
              <div className="flex items-center gap-1.5 sm:border-l sm:border-line sm:pl-3">
                <span>Per page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded-lg border border-line bg-surface px-2 py-1 text-xs text-ink focus:border-brand focus:outline-none"
                  aria-label="Students per page"
                >
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-2 text-ink-3">
                Page {currentPage} of {totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="gap-1 px-2.5 h-8 text-xs"
              >
                <Fi name="angle-left" /> Prev
              </Button>

              {/* Numbered Page Buttons */}
              <div className="hidden sm:flex items-center gap-1">
                {getVisiblePageNumbers(currentPage, totalPages).map((pNum, idx) =>
                  pNum === "..." ? (
                    <span key={`dots-${idx}`} className="px-1 text-ink-3">
                      ...
                    </span>
                  ) : (
                    <button
                      key={pNum}
                      type="button"
                      onClick={() => setPage(pNum)}
                      className={cn(
                        "size-8 rounded-lg text-xs font-medium transition-colors",
                        pNum === currentPage
                          ? "bg-brand text-white shadow-sm font-semibold"
                          : "text-ink-2 hover:bg-surface-2 hover:text-ink border border-line"
                      )}
                      aria-label={`Go to page ${pNum}`}
                      aria-current={pNum === currentPage ? "page" : undefined}
                    >
                      {pNum}
                    </button>
                  )
                )}
              </div>

              <Button
                variant="secondary"
                size="sm"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="gap-1 px-2.5 h-8 text-xs"
              >
                Next <Fi name="angle-right" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {d.sent.length ? (
        <Card>
          <CardHeader title="Reminders sent" subtitle="Students see these in a popup and in their notifications until their fee is cleared." />
          <ul className="divide-y divide-line">
            {d.sent.map((n) => (
              <li key={n.id} className="px-5 py-3 text-sm">
                <p className="text-ink">{n.message}</p>
                <p className="mt-1 text-xs text-ink-3">
                  To {n.to} · {n.sentBy} · {new Date(n.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {open ? <Detail data={d} sub={open} onClose={() => setOpen(null)} /> : null}

      {compose ? (
        <Compose
          data={d}
          students={compose === "selected" ? [...picked] : undefined}
          count={compose === "selected" ? picked.size : due}
          onClose={() => setCompose(null)}
          onSent={(view) => {
            qc.setQueryData(KEY, view);
            setPicked(new Set());
            setCompose(null);
          }}
        />
      ) : null}
    </div>
  );
}

function Money({ label, value, tone = "text-white" }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <p className="text-xs text-white/85">{label}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

const payTone = (s: string) => (s === "Paid" ? ("teal" as const) : s === "Pending verification" ? ("sky" as const) : s === "Created" ? ("neutral" as const) : ("rose" as const));

/** One student's fee: status, how it was settled, and every payment attempt this year. */
function Detail({ data: d, sub, onClose }: { data: CollegeFees; sub: string; onClose: () => void }) {
  const s = d.students.find((x) => x.userSub === sub);
  if (!s) return null;
  const st = statusOf(s);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={`Fee details for ${s.name}`}>
      <Card className="[overflow-wrap:anywhere] max-h-[85vh] w-full max-w-lg space-y-4 overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-lg font-semibold text-ink">{s.name || "Student"}</p>
            <p className="text-sm text-ink-3">{s.email || "No email on file"}</p>
          </div>
          <Badge tone={st.tone}>{st.label}</Badge>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-xs text-ink-3">Fee for {d.academicYear}</dt>
            <dd className="font-medium text-ink">{money(s.amount, d.currency)}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-3">Cleared on</dt>
            <dd className="font-medium text-ink">{day(s.clearedAt)}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-3">Settled by</dt>
            <dd className="font-medium capitalize text-ink">{s.method || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-3">Last reminder</dt>
            <dd className="font-medium text-ink">{day(s.lastReminder)}</dd>
          </div>
        </dl>
        {!s.signedIn && s.status === "Due" ? <p className="text-xs text-ink-3">This student has not opened Fees &amp; Payments this year.</p> : null}
        <div>
          <p className="mb-2 text-sm font-medium text-ink">Payments this year</p>
          {s.payments.length ? (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {s.payments.map((p) => (
                <li key={`${p.receiptNo}-${p.at}`} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                  <div>
                    <p className="text-ink">
                      {money(p.amount, d.currency)} · <span className="capitalize">{p.via}</span>
                    </p>
                    <p className="text-xs text-ink-3">
                      {p.receiptNo ? `Receipt ${p.receiptNo} · ` : ""}
                      {p.reference ? `Ref ${p.reference} · ` : ""}
                      {day(p.at)}
                    </p>
                    {p.note ? <p className="mt-1 text-xs text-ink-3">Note: {p.note}</p> : null}
                  </div>
                  <Badge tone={payTone(p.status)}>{p.status}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-3">No payment has been made or submitted yet.</p>
          )}
          {s.pendingOffline ? <p className="mt-2 text-xs text-ink-3">An offline payment is waiting for the University to verify it.</p> : null}
        </div>
        <div className="flex justify-end">
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </Card>
    </div>
  );
}

function Stat({ icon, label, value, tone, active, onClick }: { icon: string; label: string; value: number; tone?: "teal" | "sky" | "rose"; active: boolean; onClick: () => void }) {
  const color = tone === "teal" ? "bg-teal/10 text-teal" : tone === "sky" ? "bg-sky/10 text-sky" : tone === "rose" ? "bg-rose/10 text-rose" : "bg-brand-soft text-brand";
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className={cn(
      "flex items-center gap-2 rounded-2xl border p-3 text-left transition-colors first:col-span-2 @3xl:first:col-span-1 focus-visible:ring-2 focus-visible:ring-brand",
      active ? "border-brand bg-brand-soft ring-1 ring-brand" : "border-line bg-surface hover:border-brand/50"
    )}>
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-xl", active ? "bg-brand-gradient text-white" : color)}><Fi name={icon} /></span>
      <span className="min-w-0">
        <span className="block text-xs font-medium text-ink-2">{label}</span>
        <span className="block text-xl font-semibold tabular-nums text-ink">{value.toLocaleString("en-IN")}</span>
      </span>
    </button>
  );
}

function Compose({ data: d, students, count, onClose, onSent }: { data: CollegeFees; students?: string[]; count: number; onClose: () => void; onSent: (view: CollegeFees) => void }) {
  const [message, setMessage] = useState(`Dear student, your ColossusIQ app fee of ${money(d.fee, d.currency)} for ${d.academicYear} is due by ${day(d.dueDate)}. Please pay under Fees & Payments to avoid your account being locked. — College office`);
  const [error, setError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: () => apiFetch("/api/v1/fees/college/remind", Sent, { method: "POST", body: { ...(students ? { students } : {}), message } }),
    onSuccess: (r) => onSent(r.view),
    onError: (e) => setError(e instanceof ApiError ? e.message : "Could not send the reminder."),
  });
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Send fee reminder">
      <Card className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto p-5">
        <div>
          <p className="text-lg font-semibold text-ink">Send fee reminder</p>
          <p className="text-sm text-ink-3">
            To {students ? `${count} selected student${count === 1 ? "" : "s"}` : `all ${count} students whose fee is due`}. They see it in a popup and in their notifications until the fee is cleared.
          </p>
        </div>
        <Field label="Message" htmlFor="remind-msg" hint={`${message.length}/500`}>
          <textarea id="remind-msg" rows={5} className={inputClass} value={message} maxLength={500} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        {error ? (
          <p className="text-sm text-rose" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={send.isPending || message.trim().length < 5} onClick={() => (setError(null), send.mutate())}>
            {send.isPending ? <Spinner /> : <Fi name="paper-plane" />} Send reminder
          </Button>
        </div>
      </Card>
    </div>
  );
}
