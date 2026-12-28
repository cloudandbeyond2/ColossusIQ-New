"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import { LogbookOverview, type LogbookCompetency, type LogbookLevel, type LogbookRow } from "@/lib/api/logbook-schemas";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, EmptyState, Field, Spinner, inputClass } from "@/components/ui/primitives";
import { SideDrawer } from "@/components/ui/side-drawer";
import { cn } from "@/lib/utils";
import {
  ConfirmDialog,
  DetailList,
  FilterChip,
  FilterSelect,
  FormDialog,
  FormError,
  Pager,
  PersonAvatar,
  SearchField,
  Toast,
  dialogBodyClass,
  dialogFooterClass,
  drawerBodyClass,
  drawerFooterClass,
  errorText,
  useToast,
} from "./portal-kit";

const PAGE_SIZE = 12;
const ALL_DEPTS = "All departments";
const FAILED = "Something went wrong. Please try again.";
const LEVELS: LogbookLevel[] = ["K", "KH", "SH", "P"];
const LEVEL_HELP: Record<LogbookLevel, string> = { K: "Knows", KH: "Knows how", SH: "Shows how", P: "Performs" };
const STATUS_FILTERS = ["All", "Not attempted", "Pending review", "Returned", "Certified"] as const;

type Tone = "neutral" | "teal" | "amber" | "rose" | "sky" | "brand";
const statusTone = (s: string): Tone => (s === "Certified" ? "teal" : s === "Pending review" ? "amber" : s === "Returned" ? "rose" : "neutral");
const levelTone = (l: LogbookLevel): Tone => (l === "P" ? "teal" : l === "SH" ? "amber" : l === "KH" ? "sky" : "neutral");

const ok = z.object({ ok: z.boolean() }).passthrough();
const added = z.object({ added: z.number(), skipped: z.number() });

type NewCompetency = { code: string; description: string; department: string; level: LogbookLevel };

/** "CODE | description | department | level" per line (tabs also work). */
function parseBulk(text: string): { items: NewCompetency[]; error: string | null } {
  const items: NewCompetency[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const [i, line] of lines.entries()) {
    const parts = line.split(/\s*[|\t]\s*/);
    const [code, description, department, level] = parts;
    if (parts.length < 4 || !code || !description || !department) return { items: [], error: `Line ${i + 1}: use CODE | description | department | level` };
    const lv = (level ?? "").toUpperCase() as LogbookLevel;
    if (!LEVELS.includes(lv)) return { items: [], error: `Line ${i + 1}: level must be K, KH, SH or P` };
    items.push({ code, description, department, level: lv });
  }
  return { items, error: null };
}

export function CompetencyLogbookModule() {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [tab, setTab] = useState<"entries" | "catalogue">("entries");
  const [status, setStatus] = useState<string>("All");
  const [dept, setDept] = useState(ALL_DEPTS);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [requesting, setRequesting] = useState<LogbookRow | null>(null);
  const [deciding, setDeciding] = useState<{ row: LogbookRow; decision: "Certified" | "Returned" } | null>(null);
  const [adding, setAdding] = useState<"one" | "list" | null>(null);
  const [removing, setRemoving] = useState<LogbookCompetency | null>(null);

  const query = useQuery({
    queryKey: ["competency-logbook"],
    queryFn: () => apiFetch("/api/v1/competency-logbook", LogbookOverview),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["competency-logbook"] });

  const removeMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/competency-logbook/competencies/${encodeURIComponent(id)}`, ok, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setRemoving(null);
      show("Competency removed, along with any sign-offs recorded against it.");
    },
    onError: (e) => show(errorText(e, "Something went wrong. Please try again."), "error"),
  });

  const data = query.data;
  const needle = search.trim().toLowerCase();
  const matched = useMemo(
    () => (data?.rows ?? []).filter((r) => (dept === ALL_DEPTS || r.department === dept) && (!needle || [r.code, r.description, r.studentName, r.rollNo].some((v) => v.toLowerCase().includes(needle)))),
    [data?.rows, dept, needle],
  );
  const catalogue = useMemo(
    () => (data?.competencies ?? []).filter((c) => (dept === ALL_DEPTS || c.department === dept) && (!needle || `${c.code} ${c.description}`.toLowerCase().includes(needle))),
    [data?.competencies, dept, needle],
  );

  if (query.isLoading) return <TemplateSkeleton />;
  if (query.error || !data) return <LoadError error={query.error} onRetry={() => void query.refetch()} />;

  const reviewer = data.mode === "reviewer";
  const { summary, permissions } = data;
  const showList = reviewer && tab === "catalogue";
  const rows = status === "All" ? matched : matched.filter((r) => r.status === status);
  const total = showList ? catalogue.length : rows.length;
  const current = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
  const slice = <T,>(list: T[]) => list.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const preview = data.rows.find((r) => keyOf(r) === previewKey) ?? null;
  const statuses = STATUS_FILTERS.filter((s) => (reviewer ? s !== "Not attempted" : true));
  const filtered = Boolean(search) || dept !== ALL_DEPTS || status !== "All";
  const pct = !reviewer && summary.total > 0 ? Math.round((summary.certified / summary.total) * 100) : null;

  const go = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const resetFilters = () =>
    go(() => {
      setSearch("");
      setDept(ALL_DEPTS);
      setStatus("All");
    });
  const toggleStatus = (s: string) =>
    go(() => {
      setTab("entries");
      setStatus(status === s ? "All" : s);
    });
  const canRequest = (r: LogbookRow) => !reviewer && permissions.request && (r.status === "Not attempted" || r.status === "Returned");
  const canDecide = (r: LogbookRow) => reviewer && permissions.certify && r.status === "Pending review";

  const addButtons = permissions.manage ? (
    <>
      <Button variant="secondary" size="sm" onClick={() => setAdding("list")}>
        <Fi name="copy-alt" /> Paste a list
      </Button>
      <Button size="sm" onClick={() => setAdding("one")}>
        <Fi name="plus" /> Add competency
      </Button>
    </>
  ) : null;

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      <section aria-label="Logbook overview" className="grid grid-cols-1 gap-3.5 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-4">
        {(reviewer
          ? [
              { label: "Awaiting your review", value: summary.pending, note: "Sign-off requests", iconBg: "bg-amber/10 text-amber", icon: "hourglass-end", onClick: () => toggleStatus("Pending review"), active: status === "Pending review" },
              { label: "Certified", value: summary.certified, note: "Signed off by faculty", iconBg: "bg-teal/10 text-teal", icon: "badge-check", onClick: () => toggleStatus("Certified"), active: status === "Certified" },
              { label: "Returned", value: summary.returned, note: "Sent back to students", iconBg: "bg-rose/10 text-rose", icon: "rotate-left", onClick: () => toggleStatus("Returned"), active: status === "Returned" },
              { label: "Competencies listed", value: data.competencies.length, note: `Across ${data.departments.length} department${data.departments.length === 1 ? "" : "s"}`, iconBg: "bg-brand/10 text-brand", icon: "list-check", onClick: () => go(() => setTab("catalogue")), active: tab === "catalogue" },
            ]
          : [
              { label: "Certified", value: `${summary.certified} / ${summary.total}`, note: pct !== null ? `${pct}% of your logbook` : "No competencies yet", iconBg: "bg-teal/10 text-teal", icon: "badge-check", onClick: () => toggleStatus("Certified"), active: status === "Certified" },
              { label: "Pending review", value: summary.pending, note: "Waiting for faculty", iconBg: "bg-amber/10 text-amber", icon: "hourglass-end", onClick: () => toggleStatus("Pending review"), active: status === "Pending review" },
              { label: "Returned", value: summary.returned, note: "Try these again", iconBg: "bg-rose/10 text-rose", icon: "rotate-left", onClick: () => toggleStatus("Returned"), active: status === "Returned" },
              { label: "Not attempted", value: summary.notAttempted, note: "Still to do", iconBg: "bg-sky/10 text-sky", icon: "list-check", onClick: () => toggleStatus("Not attempted"), active: status === "Not attempted" },
            ]
        ).map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={card.onClick}
            aria-pressed={card.active}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40",
              card.active && "ring-2 ring-brand/30 border-brand/50"
            )}
          >
            <div className="flex items-center gap-3">
              <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl text-base", card.iconBg)}>
                <Fi name={card.icon} />
              </span>
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-ink-2">{card.label}</div>
                <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">
                  {card.value}
                </div>
              </div>
            </div>
            <p className="mt-2.5 truncate text-xs text-ink-3">{card.note}</p>
          </button>
        ))}
      </section>

      <Card className="overflow-hidden">
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              {reviewer ? (
                <div className="p-segment" role="tablist" aria-label="Logbook views">
                  <button type="button" role="tab" aria-selected={tab === "entries"} onClick={() => go(() => setTab("entries"))}>
                    <Fi name="clipboard-list" /> Sign-offs <span className="p-count">{data.rows.length}</span>
                  </button>
                  <button type="button" role="tab" aria-selected={tab === "catalogue"} onClick={() => go(() => setTab("catalogue"))}>
                    <Fi name="list-check" /> Competency list <span className="p-count">{data.competencies.length}</span>
                  </button>
                </div>
              ) : (
                <div className="p-segment" role="tablist" aria-label="Filter by status">
                  {statuses.map((s) => (
                    <button key={s} type="button" role="tab" aria-selected={status === s} onClick={() => go(() => setStatus(s))}>
                      {s} <span className="p-count">{s === "All" ? matched.length : matched.filter((r) => r.status === s).length}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <SearchField id="logbook-search" label="Search the logbook" value={search} onChange={(v) => go(() => setSearch(v))} placeholder={reviewer && !showList ? "Search competency or student…" : "Search competency…"} className="@4xl:w-72" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {reviewer && !showList ? <FilterSelect id="logbook-status" label="Status" value={status} onChange={(v) => go(() => setStatus(v))} allLabel="All statuses" options={statuses.filter((s) => s !== "All")} /> : null}
            <FilterSelect id="logbook-dept" label="Department" value={dept} onChange={(v) => go(() => setDept(v))} allLabel="All departments" allValue={ALL_DEPTS} options={data.departments} />
            {search ? <FilterChip label={`“${search}”`} onRemove={() => go(() => setSearch(""))} /> : null}
            {dept !== ALL_DEPTS ? <FilterChip label={dept} onRemove={() => go(() => setDept(ALL_DEPTS))} /> : null}
            {status !== "All" && !showList ? <FilterChip label={status} onRemove={() => go(() => setStatus("All"))} /> : null}
            {showList ? <span className="ml-auto flex flex-wrap items-center gap-2">{addButtons}</span> : null}
          </div>
        </div>

        {data.competencies.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No competencies listed yet"
              body={permissions.manage ? "Add the college’s competencies. Students can then ask for sign-off on them." : "Your faculty hasn’t added any competencies yet."}
              action={addButtons ? <span className="flex flex-wrap justify-center gap-2">{addButtons}</span> : undefined}
            />
          </div>
        ) : total === 0 ? (
          <div className="p-6">
            <EmptyState
              title={filtered ? "Nothing matches" : "No sign-off requests yet"}
              body={filtered ? "Try another status, department or search term." : "Requests appear here when students ask for sign-off."}
              action={
                filtered ? (
                  <Button variant="secondary" onClick={resetFilters}>
                    <Fi name="rotate-left" /> Reset filters
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : showList ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="bg-surface-2/60 text-xs font-medium text-ink-2">
                <tr>
                  <th scope="col" className="px-4 py-3">Code</th>
                  <th scope="col" className="px-4 py-3">What the student must do</th>
                  <th scope="col" className="px-4 py-3">Department</th>
                  <th scope="col" className="px-4 py-3">Level</th>
                  <th scope="col" className="px-4 py-3 text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {slice(catalogue).map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-ink">{c.code}</td>
                    <td className="px-4 py-3 text-ink-2">{c.description}</td>
                    <td className="px-4 py-3 text-ink-2">{c.department}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <LevelBadge level={c.level} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {permissions.manage ? (
                        <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setRemoving(c)} aria-label={`Remove ${c.code}`} title="Remove">
                          <Fi name="trash" />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto @3xl:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-2/60 text-xs font-medium text-ink-2">
                  <tr>
                    {reviewer ? <th scope="col" className="px-4 py-3">Student</th> : null}
                    <th scope="col" className="px-4 py-3">Competency</th>
                    <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Department</th>
                    <th scope="col" className="px-4 py-3">Level</th>
                    <th scope="col" className="px-4 py-3 text-right">Attempts</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {slice(rows).map((r) => (
                    <tr key={keyOf(r)}>
                      {reviewer ? (
                        <td className="px-4 py-3">
                          <div className="flex min-w-40 max-w-60 items-center gap-3">
                            <PersonAvatar name={r.studentName || "Student"} size="sm" />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink">{r.studentName || "Student"}</p>
                              <p className="truncate text-xs text-ink-3">{r.rollNo}</p>
                            </div>
                          </div>
                        </td>
                      ) : null}
                      <td className="max-w-80 px-4 py-3">
                        <button type="button" onClick={() => setPreviewKey(keyOf(r))} className="font-semibold text-ink hover:text-brand">
                          {r.code}
                        </button>
                        <p className="truncate text-xs text-ink-3" title={r.description}>
                          {r.description}
                        </p>
                      </td>
                      <td className="hidden px-4 py-3 text-ink-2 @5xl:table-cell">{r.department}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <LevelBadge level={r.level} />
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink-2">{r.attempts}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge tone={statusTone(r.status)}>{r.status}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {canRequest(r) ? (
                            <Button size="sm" variant="secondary" onClick={() => setRequesting(r)}>
                              Request sign-off
                            </Button>
                          ) : null}
                          {canDecide(r) ? (
                            <Button size="sm" onClick={() => setDeciding({ row: r, decision: "Certified" })}>
                              Certify
                            </Button>
                          ) : null}
                          <button type="button" className="p-icon-action" onClick={() => setPreviewKey(keyOf(r))} aria-label={`Preview ${r.code}`} title="Preview">
                            <Fi name="eye" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line @3xl:hidden">
              {slice(rows).map((r) => (
                <li key={keyOf(r)}>
                  <button type="button" onClick={() => setPreviewKey(keyOf(r))} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">
                        {r.code}
                        {reviewer ? ` · ${r.studentName || "Student"}` : ""}
                      </span>
                      <span className="block truncate text-xs text-ink-3">{r.description}</span>
                    </span>
                    <Badge tone={statusTone(r.status)}>{r.status}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Pager page={current} pageSize={PAGE_SIZE} total={total} noun={showList ? "competencies" : reviewer ? "sign-offs" : "competencies"} onPage={setPage} />
      </Card>

      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewKey(null)} label="Competency details" icon="clipboard-list" labelledBy="lb-title">
        {preview ? (
          <>
            <div className={drawerBodyClass}>
              <div>
                <Badge tone={statusTone(preview.status)}>{preview.status}</Badge>
                <h2 id="lb-title" className="mt-2 text-lg font-semibold leading-snug text-ink">
                  {preview.code}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-ink-2">{preview.description}</p>
              </div>
              <DetailList
                rows={[
                  ["Student", reviewer ? `${preview.studentName || "Student"}${preview.rollNo ? ` (${preview.rollNo})` : ""}` : ""],
                  ["Department", preview.department],
                  ["Level", `${preview.level} · ${LEVEL_HELP[preview.level]}`],
                  ["Attempts", String(preview.attempts)],
                  ["Certified by", preview.status === "Certified" ? preview.certifiedBy : ""],
                ]}
              />
              <Note title={reviewer ? "Student’s note" : "Your note"} text={preview.notes} />
              <Note title="Faculty remarks" text={preview.remarks} />
            </div>
            {canRequest(preview) || canDecide(preview) ? (
              <div className={drawerFooterClass}>
                {canRequest(preview) ? (
                  <Button onClick={() => setRequesting(preview)}>
                    <Fi name="paper-plane" /> Request sign-off
                  </Button>
                ) : null}
                {canDecide(preview) ? (
                  <>
                    <Button onClick={() => setDeciding({ row: preview, decision: "Certified" })}>
                      <Fi name="badge-check" /> Certify
                    </Button>
                    <Button variant="secondary" onClick={() => setDeciding({ row: preview, decision: "Returned" })}>
                      <Fi name="rotate-left" /> Return
                    </Button>
                  </>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </SideDrawer>

      <FormDialog open={requesting !== null} onClose={() => setRequesting(null)} title={`Request sign-off: ${requesting?.code ?? ""}`} description={requesting?.description} icon="paper-plane">
        {requesting ? (
          <RequestForm
            row={requesting}
            onClose={() => setRequesting(null)}
            onSaved={() => {
              refresh();
              setRequesting(null);
              setPreviewKey(null);
              show("Sign-off requested. Your faculty will review it.");
            }}
          />
        ) : null}
      </FormDialog>

      <FormDialog
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        title={deciding?.decision === "Returned" ? `Return ${deciding.row.code}` : `Certify ${deciding?.row.code ?? ""}`}
        description={deciding ? `${deciding.row.studentName || "Student"}${deciding.row.rollNo ? ` (${deciding.row.rollNo})` : ""} · ${deciding.row.description}` : undefined}
        icon={deciding?.decision === "Returned" ? "rotate-left" : "badge-check"}
        tone={deciding?.decision === "Returned" ? "amber" : "teal"}
      >
        {deciding ? (
          <DecisionForm
            {...deciding}
            onClose={() => setDeciding(null)}
            onSaved={() => {
              refresh();
              show(deciding.decision === "Certified" ? "Competency certified." : "Returned to the student.");
              setDeciding(null);
              setPreviewKey(null);
            }}
          />
        ) : null}
      </FormDialog>

      <FormDialog open={adding !== null} onClose={() => setAdding(null)} title={adding === "list" ? "Paste a list of competencies" : "Add a competency"} description={adding === "list" ? "One per line. Codes already listed are skipped." : "Students can ask for sign-off as soon as it is added."} icon={adding === "list" ? "copy-alt" : "plus"} size={adding === "list" ? "lg" : "md"}>
        {adding ? (
          <AddForm
            mode={adding}
            onClose={() => setAdding(null)}
            onSaved={(r) => {
              refresh();
              setAdding(null);
              show(r.added > 0 ? `Added ${r.added} competenc${r.added === 1 ? "y" : "ies"}${r.skipped ? ` (${r.skipped} already listed)` : ""}.` : "Those competency codes are already listed.");
            }}
          />
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && removeMutation.mutate(removing.id)}
        busy={removeMutation.isPending}
        title="Remove this competency?"
        body={
          <>
            <strong className="font-semibold text-ink">{removing?.code}</strong> will be removed, along with any sign-offs recorded against it. This can’t be undone.
          </>
        }
        confirmLabel="Remove competency"
      />
    </div>
  );
}

const keyOf = (r: LogbookRow) => `${r.competencyId}-${r.studentSub}`;

function LevelBadge({ level }: { level: LogbookLevel }) {
  return (
    <Badge tone={levelTone(level)}>
      {level} · {LEVEL_HELP[level]}
    </Badge>
  );
}

function Note({ title, text }: { title: string; text: string }) {
  if (!text) return null;
  return (
    <section>
      <h3 className="eyebrow mb-2">{title}</h3>
      <p className="whitespace-pre-line rounded-xl border border-line bg-surface-2/50 px-3.5 py-3 text-sm leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{text}</p>
    </section>
  );
}

function Actions({ busy, disabled, onClose, icon, label }: { busy: boolean; disabled?: boolean; onClose: () => void; icon: string; label: string }) {
  return (
    <div className={dialogFooterClass}>
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button type="submit" disabled={busy || disabled}>
        {busy ? <Spinner /> : <Fi name={icon} />} {label}
      </Button>
    </div>
  );
}

function RequestForm({ row, onClose, onSaved }: { row: LogbookRow; onClose: () => void; onSaved: () => void }) {
  const [notes, setNotes] = useState("");
  const send = useMutation({
    mutationFn: () => apiFetch("/api/v1/competency-logbook/requests", ok, { method: "POST", body: { competencyId: row.competencyId, notes } }),
    onSuccess: onSaved,
  });
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate();
      }}
    >
      <div className={dialogBodyClass}>
        {send.isError ? <FormError error={send.error} fallback={FAILED} /> : null}
        {row.status === "Returned" ? <Note title="Faculty remarks" text={row.remarks} /> : null}
        <Field label="Where and with whom you performed it (optional)" htmlFor="lb-notes">
          <textarea id="lb-notes" rows={3} maxLength={500} className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
      <Actions busy={send.isPending} onClose={onClose} icon="paper-plane" label="Send request" />
    </form>
  );
}

function DecisionForm({ row, decision, onClose, onSaved }: { row: LogbookRow; decision: "Certified" | "Returned"; onClose: () => void; onSaved: () => void }) {
  const [remarks, setRemarks] = useState("");
  const returning = decision === "Returned";
  const save = useMutation({
    mutationFn: () =>
      apiFetch(`/api/v1/competency-logbook/entries/${encodeURIComponent(row.entryId)}`, ok, { method: "PATCH", body: { decision, remarks: returning ? remarks : remarks.trim() } }),
    onSuccess: onSaved,
  });
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className={dialogBodyClass}>
        {save.isError ? <FormError error={save.error} fallback={FAILED} /> : null}
        <Note title="Student’s note" text={row.notes} />
        <Field label={returning ? "What does the student need to redo?" : "Remarks for the student (optional)"} htmlFor="lb-remarks">
          <textarea id="lb-remarks" rows={3} required={returning} className={inputClass} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder={returning ? undefined : "e.g. Accurate landmark identification"} />
        </Field>
      </div>
      <Actions busy={save.isPending} disabled={returning && remarks.trim() === ""} onClose={onClose} icon={returning ? "rotate-left" : "badge-check"} label={returning ? "Return to student" : "Certify"} />
    </form>
  );
}

function AddForm({ mode, onClose, onSaved }: { mode: "one" | "list"; onClose: () => void; onSaved: (r: z.infer<typeof added>) => void }) {
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [department, setDepartment] = useState("");
  const [level, setLevel] = useState<LogbookLevel>("SH");
  const [bulk, setBulk] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (items: NewCompetency[]) => apiFetch("/api/v1/competency-logbook/competencies", added, { method: "POST", body: { items } }),
    onSuccess: onSaved,
  });
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        setProblem(null);
        if (mode === "one") return save.mutate([{ code: code.trim(), description: description.trim(), department: department.trim(), level }]);
        const p = parseBulk(bulk);
        if (p.error) return setProblem(p.error);
        if (p.items.length === 0) return setProblem("Paste at least one line.");
        save.mutate(p.items);
      }}
    >
      <div className={dialogBodyClass}>
        {problem ? <FormError error={new Error(problem)} fallback={problem} /> : save.isError ? <FormError error={save.error} fallback={FAILED} /> : null}
        {mode === "one" ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Code" htmlFor="lb-code">
                <input id="lb-code" className={inputClass} placeholder="e.g. PA 7.1" value={code} onChange={(e) => setCode(e.target.value)} required />
              </Field>
              <Field label="Level" htmlFor="lb-level">
                <select id="lb-level" className={inputClass} value={level} onChange={(e) => setLevel(e.target.value as LogbookLevel)}>
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l} · {LEVEL_HELP[l]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Department" htmlFor="lb-department">
              <input id="lb-department" className={inputClass} placeholder="e.g. Pathology" value={department} onChange={(e) => setDepartment(e.target.value)} required />
            </Field>
            <Field label="What the student must be able to do" htmlFor="lb-description">
              <textarea id="lb-description" rows={3} className={inputClass} value={description} onChange={(e) => setDescription(e.target.value)} required />
            </Field>
          </>
        ) : (
          <Field label="Competencies" htmlFor="lb-bulk" hint="CODE | description | department | level (K, KH, SH or P)">
            <textarea id="lb-bulk" rows={9} className={cn(inputClass, "font-mono text-xs!")} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder="PA 7.1 | Define and classify neoplasia | Pathology | K" />
          </Field>
        )}
      </div>
      <Actions busy={save.isPending} onClose={onClose} icon="plus" label={mode === "one" ? "Add competency" : "Add all"} />
    </form>
  );
}
