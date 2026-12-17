"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type DragEvent } from "react";
import { z } from "zod";
import { apiFetch, ApiError } from "@/lib/api/client";
import {
  INTERVIEW_ROUNDS,
  RECRUITER_ROLES,
  RECRUITER_STAGES,
  ShortlistCandidate,
  ShortlistsOverview,
  type InterviewRound,
  type RecruiterStage,
  type ScheduleInterviewInput,
  type UpdateShortlistStageInput,
} from "@/lib/api/recruiter-schemas";
import type { Role } from "@/lib/auth/roles";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Badge, Button, Card, EmptyState, Field, inputClass, LinkButton, toneClasses } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import {
  CandidateAvatar,
  ConfirmDialog,
  dialogBodyClass,
  dialogFooterClass,
  FormDialog,
  ScoreMeter,
  StatTile,
  STAGE_META,
  Toast,
  useToast,
} from "./recruiter-kit";

type StageFilter = "All" | RecruiterStage | "group:interview" | "group:offer";

const STAGE_GROUPS: Record<"group:interview" | "group:offer", RecruiterStage[]> = {
  "group:interview": ["Technical Interview", "HR Round"],
  "group:offer": ["Offer Extended", "Hired"],
};

const matchesStage = (s: ShortlistCandidate, f: StageFilter) =>
  f === "All" ? true : f === "group:interview" || f === "group:offer" ? STAGE_GROUPS[f].includes(s.stage) : s.stage === f;

const shortDept = (d: string) => d.replace(/\s*Engineering$/i, "").replace(/^Department of\s+/i, "");
const shortDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

export function ShortlistsModule({ role: _role }: { role?: Role }) {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("All");
  const [stage, setStage] = useState<StageFilter>("All");
  const [view, setView] = useState<"table" | "board">("table");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState<ShortlistCandidate | null>(null);
  const [editing, setEditing] = useState<ShortlistCandidate | null>(null);
  const [removing, setRemoving] = useState<ShortlistCandidate | null>(null);
  const [dropTarget, setDropTarget] = useState<RecruiterStage | null>(null);

  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["recruiter-shortlists", roleFilter],
    queryFn: () => apiFetch(`/api/v1/recruiter/shortlists${roleFilter !== "All" ? `?role=${encodeURIComponent(roleFilter)}` : ""}`, ShortlistsOverview),
    placeholderData: keepPreviousData,
  });

  const updateStage = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateShortlistStageInput }) => apiFetch(`/api/v1/recruiter/shortlists/${id}`, z.any(), { method: "PATCH", body: input }),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: ["recruiter-shortlists"] });
      void qc.invalidateQueries({ queryKey: ["home"] });
      setEditing(null);
      show(`${updated.candidateName} moved to ${updated.stage}.`);
    },
    onError: (err) => show(err instanceof ApiError ? err.message : "Could not update the stage. Try again.", "error"),
  });

  const remove = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/recruiter/shortlists/${id}`, z.object({ ok: z.boolean() }), { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["recruiter-shortlists"] });
      void qc.invalidateQueries({ queryKey: ["recruiter-candidates"] });
      void qc.invalidateQueries({ queryKey: ["home"] });
      show(`${removing?.candidateName ?? "Candidate"} removed from ${removing?.roleRequisition ?? "the shortlist"}.`);
      if (removing && previewId === removing.id) setPreviewId(null);
      setRemoving(null);
    },
    onError: (err) => show(err instanceof ApiError ? err.message : "Could not remove this candidate. Try again.", "error"),
  });

  const schedule = useMutation({
    mutationFn: (input: ScheduleInterviewInput) => apiFetch("/api/v1/recruiter/interviews", z.any(), { method: "POST", body: input }),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ["recruiter-shortlists"] });
      void qc.invalidateQueries({ queryKey: ["recruiter-interviews"] });
      void qc.invalidateQueries({ queryKey: ["home"] });
      setScheduling(null);
      show(`Interview scheduled for ${created.candidateName} · ${created.dateTime}.`);
    },
    onError: (err) => show(err instanceof ApiError ? err.message : "Could not schedule the interview. Try again.", "error"),
  });

  const all = useMemo(() => data?.shortlists ?? [], [data?.shortlists]);
  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter((s) => [s.candidateName, s.roll, s.roleRequisition, s.notes, s.department].some((v) => v.toLowerCase().includes(q)));
  }, [all, search]);
  const stageCounts = useMemo(() => Object.fromEntries(RECRUITER_STAGES.map((st) => [st, searched.filter((s) => s.stage === st).length])) as Record<RecruiterStage, number>, [searched]);
  const rows = useMemo(() => searched.filter((s) => matchesStage(s, stage)), [searched, stage]);
  const preview = previewId ? (all.find((s) => s.id === previewId) ?? null) : null;
  const filtered = !!search.trim() || roleFilter !== "All" || stage !== "All";

  const moveTo = (s: ShortlistCandidate, next: RecruiterStage) => {
    if (s.stage !== next) updateStage.mutate({ id: s.id, input: { stage: next } });
  };
  const resetFilters = () => {
    setSearch("");
    setRoleFilter("All");
    setStage("All");
  };
  const toggleStage = (f: StageFilter) => setStage((cur) => (cur === f ? "All" : f));

  const exportCsv = () => {
    if (!rows.length) return;
    const quote = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const headers = ["Candidate Name", "Roll No", "Department", "College", "Role Requisition", "Stage", "Assessment Score", "Placement Readiness", "Interviews Count", "Shortlisted At", "Recruiter Notes"];
    const lines = rows.map((s) => [s.candidateName, s.roll, s.department, s.college, s.roleRequisition, s.stage, s.assessmentScore, `${s.readiness}%`, s.interviewsCount, s.shortlistedAt.slice(0, 10), s.notes].map(quote).join(","));
    const blob = new Blob([[headers.map(quote).join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `candidate-shortlists-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    show(`Downloaded ${rows.length} shortlisted candidate${rows.length === 1 ? "" : "s"} as CSV.`);
  };

  const onDrop = (e: DragEvent, next: RecruiterStage) => {
    e.preventDefault();
    setDropTarget(null);
    const id = e.dataTransfer.getData("text/plain");
    const s = all.find((x) => x.id === id);
    if (s) moveTo(s, next);
  };

  if (isPending) return <TemplateSkeleton />;
  if (isError) return <LoadError error={error} onRetry={() => void refetch()} />;

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      <section aria-label="Pipeline overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[60rem]:grid-cols-4">
        <StatTile label="In pipeline" value={data.totalShortlisted} note={roleFilter === "All" ? "Across every requisition" : roleFilter} tone="brand" icon="users-alt" onClick={() => setStage("All")} active={stage === "All"} />
        <StatTile label="In assessment" value={data.inAssessmentCount} note="Coding and aptitude tests" tone="sky" icon="code-simple" onClick={() => toggleStage("Technical Assessment")} active={stage === "Technical Assessment"} />
        <StatTile label="In interviews" value={data.inInterviewCount} note="Technical and HR rounds" tone="amber" icon="video-camera" onClick={() => toggleStage("group:interview")} active={stage === "group:interview"} />
        <StatTile label="Offers & hires" value={data.offersExtendedCount} note="Offer extended or hired" tone="teal" icon="badge-check" onClick={() => toggleStage("group:offer")} active={stage === "group:offer"} />
      </section>

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @5xl:flex-row @5xl:items-center @5xl:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-[1_1_16rem] @5xl:w-72 @5xl:flex-none">
                <Fi name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-3" />
                <label htmlFor="sl-search" className="sr-only">
                  Search shortlists
                </label>
                <input
                  id="sl-search"
                  type="search"
                  value={search}
                  maxLength={80}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, roll number, role or notes…"
                  className={cn(inputClass, "h-10 py-0 pl-9!")}
                />
              </div>
              <label htmlFor="sl-role-filter" className="sr-only">
                Requisition
              </label>
              <select id="sl-role-filter" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className={cn(inputClass, "h-10 w-auto! py-0", roleFilter !== "All" && "border-brand/40! bg-brand-soft/40!")}>
                <option value="All">All requisitions</option>
                {RECRUITER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!rows.length} title="Download the candidates shown as CSV">
                <Fi name="download" /> Export CSV
              </Button>
              <div className="p-segment shrink-0" role="tablist" aria-label="Layout">
                <button type="button" role="tab" aria-selected={view === "table"} onClick={() => setView("table")} aria-label="Table view" title="Table view">
                  <Fi name="list" />
                </button>
                <button type="button" role="tab" aria-selected={view === "board"} onClick={() => setView("board")} aria-label="Board view" title="Board view">
                  <Fi name="square-kanban" />
                </button>
              </div>
            </div>
          </div>
          {view === "table" ? (
            <div className="-mx-1 overflow-x-auto px-1 pb-0.5">
              <div className="p-segment w-max" role="tablist" aria-label="Filter by stage">
                <button type="button" role="tab" aria-selected={stage === "All"} onClick={() => setStage("All")}>
                  All stages <span className="p-count">{searched.length}</span>
                </button>
                {RECRUITER_STAGES.map((st) => (
                  <button key={st} type="button" role="tab" aria-selected={stage === st} onClick={() => setStage(st)}>
                    {STAGE_META[st].short} <span className="p-count">{stageCounts[st]}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="flex items-center gap-2 text-xs text-ink-3">
              <Fi name="info" /> Drag a card to another column to change its stage, or use the stage menu on the card.
            </p>
          )}
        </div>

        <div className={cn("transition-opacity", (isFetching || updateStage.isPending) && "opacity-70")} aria-busy={isFetching}>
          {all.length === 0 && !filtered ? (
            <div className="p-6">
              <EmptyState
                title="No one shortlisted yet"
                body="Find verified students in Talent Search and shortlist them for a role to start your pipeline."
                action={
                  <LinkButton href="/recruiter/talent-search">
                    <Fi name="search" /> Find talent
                  </LinkButton>
                }
              />
            </div>
          ) : view === "board" ? (
            <div className="overflow-x-auto p-3 sm:p-4">
              <div className="grid auto-cols-[minmax(15rem,1fr)] grid-flow-col gap-3">
                {RECRUITER_STAGES.map((st) => {
                  const items = searched.filter((s) => s.stage === st);
                  const meta = STAGE_META[st];
                  return (
                    <section
                      key={st}
                      aria-label={`${st}: ${items.length}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dropTarget !== st) setDropTarget(st);
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTarget(null);
                      }}
                      onDrop={(e) => onDrop(e, st)}
                      className={cn("flex min-h-64 flex-col rounded-xl border bg-surface-2/40 transition-colors", dropTarget === st ? "border-brand bg-brand-soft/40" : "border-line")}
                    >
                      <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
                        <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
                          <span className={cn("grid size-6 shrink-0 place-items-center rounded-md text-xs", toneClasses[meta.tone])}>
                            <Fi name={meta.icon} />
                          </span>
                          <span className="truncate">{st}</span>
                        </span>
                        <Badge tone="neutral">{items.length}</Badge>
                      </header>
                      <ul className="flex-1 space-y-2 p-2">
                        {items.length === 0 ? (
                          <li className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-xs text-ink-3">Drop a candidate here</li>
                        ) : (
                          items.map((s) => (
                            <li
                              key={s.id}
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData("text/plain", s.id);
                                e.dataTransfer.effectAllowed = "move";
                              }}
                              onDragEnd={() => setDropTarget(null)}
                              className="group cursor-grab rounded-lg border border-line bg-surface p-3 shadow-xs transition-shadow hover:shadow-md active:cursor-grabbing"
                            >
                              <div className="flex items-start gap-2.5">
                                <CandidateAvatar name={s.candidateName} size="sm" />
                                <div className="min-w-0 flex-1">
                                  <button type="button" onClick={() => setPreviewId(s.id)} className="block max-w-full truncate text-left text-sm font-medium text-ink hover:text-brand">
                                    {s.candidateName}
                                  </button>
                                  <p className="truncate text-xs text-ink-3">{s.roleRequisition}</p>
                                </div>
                                <Fi name="grip-dots-vertical" className="mt-1 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
                              </div>
                              <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-ink-3">
                                <span>{s.assessmentScore > 0 ? `Score ${s.assessmentScore}/100` : "Test pending"}</span>
                                <span>{s.readiness}% ready</span>
                              </div>
                              <label htmlFor={`mv-${s.id}`} className="sr-only">
                                Move {s.candidateName} to stage
                              </label>
                              <select
                                id={`mv-${s.id}`}
                                value={s.stage}
                                onChange={(e) => moveTo(s, e.target.value as RecruiterStage)}
                                className={cn(inputClass, "mt-2.5 h-8 py-0 text-xs")}
                              >
                                {RECRUITER_STAGES.map((x) => (
                                  <option key={x} value={x}>
                                    {x}
                                  </option>
                                ))}
                              </select>
                            </li>
                          ))
                        )}
                      </ul>
                    </section>
                  );
                })}
              </div>
            </div>
          ) : rows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No candidates match"
                body="Try another stage, requisition or search term."
                action={
                  <Button variant="secondary" onClick={resetFilters}>
                    <Fi name="rotate-left" /> Reset filters
                  </Button>
                }
              />
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto @4xl:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className="px-4 py-3">Candidate</th>
                      <th scope="col" className="px-4 py-3">Role</th>
                      <th scope="col" className="px-4 py-3">Stage</th>
                      <th scope="col" className="px-4 py-3">Assessment</th>
                      <th scope="col" className="hidden px-4 py-3 @6xl:table-cell">Readiness</th>
                      <th scope="col" className="px-4 py-3 text-right">Interviews</th>
                      <th scope="col" className="hidden px-4 py-3 @7xl:table-cell">Shortlisted</th>
                      <th scope="col" className="px-4 py-3 text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3">
                          <div className="flex min-w-52 items-center gap-3">
                            <CandidateAvatar name={s.candidateName} />
                            <div className="min-w-0">
                              <button type="button" onClick={() => setPreviewId(s.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                                {s.candidateName}
                              </button>
                              <p className="truncate text-xs text-ink-3">
                                <span className="font-mono">{s.roll}</span> · {shortDept(s.department)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="max-w-48 px-4 py-3">
                          <span className="block truncate text-ink-2" title={s.roleRequisition}>
                            {s.roleRequisition}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <StageSelect value={s.stage} onChange={(v) => moveTo(s, v)} label={`Stage for ${s.candidateName}`} />
                        </td>
                        <td className="px-4 py-3">
                          {s.assessmentScore > 0 ? (
                            <ScoreMeter value={s.assessmentScore} suffix="/100" className="w-36" label={`Assessment score ${s.assessmentScore} of 100`} />
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs text-ink-3">
                              <Fi name="hourglass-end" /> Test pending
                            </span>
                          )}
                        </td>
                        <td className="hidden px-4 py-3 @6xl:table-cell">
                          <ScoreMeter value={s.readiness} className="w-32" />
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink">{s.interviewsCount}</td>
                        <td className="hidden whitespace-nowrap px-4 py-3 text-ink-3 @7xl:table-cell">{shortDate(s.shortlistedAt)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button type="button" className="p-icon-action" onClick={() => setPreviewId(s.id)} aria-label={`Preview ${s.candidateName}`} title="Preview">
                              <Fi name="eye" />
                            </button>
                            <button type="button" className="p-icon-action" onClick={() => setScheduling(s)} aria-label={`Schedule interview for ${s.candidateName}`} title="Schedule interview">
                              <Fi name="calendar-plus" />
                            </button>
                            <button type="button" className="p-icon-action" onClick={() => setEditing(s)} aria-label={`Update progress for ${s.candidateName}`} title="Update stage, score and notes">
                              <Fi name="edit" />
                            </button>
                            <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setRemoving(s)} aria-label={`Remove ${s.candidateName}`} title="Remove from shortlist">
                              <Fi name="trash" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-line @4xl:hidden">
                {rows.map((s) => (
                  <li key={s.id} className="space-y-2.5 px-4 py-3.5">
                    <div className="flex items-start gap-3">
                      <CandidateAvatar name={s.candidateName} />
                      <div className="min-w-0 flex-1">
                        <button type="button" onClick={() => setPreviewId(s.id)} className="block max-w-full truncate text-left font-medium text-ink">
                          {s.candidateName}
                        </button>
                        <p className="truncate text-xs text-ink-3">
                          {s.roleRequisition} · {s.roll}
                        </p>
                      </div>
                      <button type="button" className="p-icon-action" onClick={() => setScheduling(s)} aria-label={`Schedule interview for ${s.candidateName}`}>
                        <Fi name="calendar-plus" />
                      </button>
                    </div>
                    <StageSelect value={s.stage} onChange={(v) => moveTo(s, v)} label={`Stage for ${s.candidateName}`} />
                  </li>
                ))}
              </ul>
              <p className="border-t border-line px-4 py-3 text-xs text-ink-3">
                Showing <span className="font-semibold text-ink">{rows.length}</span> of <span className="font-semibold text-ink">{all.length}</span> shortlisted candidate{all.length === 1 ? "" : "s"}
              </p>
            </>
          )}
        </div>
      </Card>

      <SideDrawer open={!!preview} onClose={() => setPreviewId(null)} label="Shortlisted candidate" icon="user" labelledBy="sl-preview-title">
        {preview ? (
          <ShortlistPreview
            s={preview}
            onSchedule={() => setScheduling(preview)}
            onEdit={() => setEditing(preview)}
            onRemove={() => setRemoving(preview)}
            onMove={(v) => moveTo(preview, v)}
            moving={updateStage.isPending}
          />
        ) : null}
      </SideDrawer>

      <FormDialog
        open={!!scheduling}
        onClose={() => setScheduling(null)}
        title="Schedule interview"
        description={scheduling ? `${scheduling.candidateName} · ${scheduling.roleRequisition}` : undefined}
        icon="calendar-plus"
      >
        {scheduling ? (
          <form
            className="contents"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              schedule.mutate({
                shortlistId: scheduling.id,
                round: fd.get("round") as InterviewRound,
                dateTime: String(fd.get("dateTime")).trim(),
                durationMinutes: Number(fd.get("durationMinutes") || 45),
                panelists: String(fd.get("panelists")).trim(),
                meetingLink: String(fd.get("meetingLink") || "https://meet.google.com/technova-live-eval"),
                location: String(fd.get("location") || "Online Video / Room 204"),
              });
            }}
          >
            <div className={dialogBodyClass}>
              <Field label="Interview round" htmlFor="iv-round">
                <select id="iv-round" name="round" className={inputClass}>
                  {INTERVIEW_ROUNDS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
                <Field label="Date and time" htmlFor="iv-when" hint="For example: Tomorrow, 03:00 PM">
                  <input id="iv-when" name="dateTime" required minLength={5} maxLength={60} placeholder="Tomorrow, 03:00 PM" className={inputClass} />
                </Field>
                <Field label="Duration (min)" htmlFor="iv-duration">
                  <input id="iv-duration" type="number" name="durationMinutes" defaultValue={45} min={15} max={120} step={5} className={inputClass} />
                </Field>
              </div>
              <Field label="Panel" htmlFor="iv-panel" hint="Names of the interviewers, separated by commas.">
                <input id="iv-panel" name="panelists" required minLength={2} maxLength={200} placeholder="Vikram Sethi (Principal Architect), Priya M." className={inputClass} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Meeting link" htmlFor="iv-link">
                  <input id="iv-link" name="meetingLink" defaultValue="https://meet.google.com/technova-eval" placeholder="https://meet.google.com/…" className={inputClass} />
                </Field>
                <Field label="Room or location" htmlFor="iv-room">
                  <input id="iv-room" name="location" maxLength={120} defaultValue="Placement Interview Room 204" className={inputClass} />
                </Field>
              </div>
            </div>
            <div className={dialogFooterClass}>
              <Button type="button" variant="secondary" onClick={() => setScheduling(null)} disabled={schedule.isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={schedule.isPending}>
                <Fi name={schedule.isPending ? "spinner" : "calendar-check"} className={schedule.isPending ? "animate-spin" : undefined} />
                {schedule.isPending ? "Scheduling…" : "Schedule interview"}
              </Button>
            </div>
          </form>
        ) : null}
      </FormDialog>

      <FormDialog
        open={!!editing}
        onClose={() => setEditing(null)}
        title="Update progress"
        description={editing ? `${editing.candidateName} · ${editing.roleRequisition}` : undefined}
        icon="edit"
      >
        {editing ? (
          <form
            className="contents"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              updateStage.mutate({
                id: editing.id,
                input: { stage: fd.get("stage") as RecruiterStage, assessmentScore: Number(fd.get("assessmentScore")), notes: String(fd.get("notes") ?? "") },
              });
            }}
          >
            <div className={dialogBodyClass}>
              <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
                <Field label="Hiring stage" htmlFor="ed-stage">
                  <select id="ed-stage" name="stage" defaultValue={editing.stage} className={inputClass}>
                    {RECRUITER_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Assessment (0–100)" htmlFor="ed-score">
                  <input id="ed-score" type="number" name="assessmentScore" min={0} max={100} defaultValue={editing.assessmentScore} className={inputClass} />
                </Field>
              </div>
              <Field label="Notes" htmlFor="ed-notes" hint="Visible to your hiring team only.">
                <textarea id="ed-notes" name="notes" rows={4} maxLength={500} defaultValue={editing.notes} className={cn(inputClass, "resize-none")} />
              </Field>
            </div>
            <div className={dialogFooterClass}>
              <Button type="button" variant="secondary" onClick={() => setEditing(null)} disabled={updateStage.isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateStage.isPending}>
                <Fi name={updateStage.isPending ? "spinner" : "disk"} className={updateStage.isPending ? "animate-spin" : undefined} />
                {updateStage.isPending ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </form>
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.id)}
        busy={remove.isPending}
        title="Remove from shortlist?"
        body={
          removing ? (
            <>
              <strong className="font-semibold text-ink">{removing.candidateName}</strong> will be removed from <strong className="font-semibold text-ink">{removing.roleRequisition}</strong>. Their scores and notes for this role are deleted. You can shortlist them again from Talent Search.
            </>
          ) : null
        }
        confirmLabel="Remove"
        cancelLabel="Keep candidate"
      />
    </div>
  );
}

function StageSelect({ value, onChange, label }: { value: RecruiterStage; onChange: (v: RecruiterStage) => void; label: string }) {
  const tone = STAGE_META[value].tone;
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as RecruiterStage)}
      className={cn("h-8 cursor-pointer rounded-full border border-transparent px-3 pr-7 text-xs font-medium outline-none transition focus-visible:ring-4 focus-visible:ring-brand/15", toneClasses[tone])}
    >
      {RECRUITER_STAGES.map((st) => (
        <option key={st} value={st}>
          {st}
        </option>
      ))}
    </select>
  );
}

function ShortlistPreview({
  s,
  onSchedule,
  onEdit,
  onRemove,
  onMove,
  moving,
}: {
  s: ShortlistCandidate;
  onSchedule: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onMove: (v: RecruiterStage) => void;
  moving: boolean;
}) {
  const flow = RECRUITER_STAGES.filter((st) => st !== "Rejected");
  const current = flow.indexOf(s.stage as (typeof flow)[number]);
  const rejected = s.stage === "Rejected";
  const glance: Array<[string, string]> = [
    ["Assessment", s.assessmentScore > 0 ? `${s.assessmentScore}/100` : "Pending"],
    ["Readiness", `${s.readiness}%`],
    ["Interviews", String(s.interviewsCount)],
  ];
  const next = !rejected && current >= 0 && current < flow.length - 1 ? flow[current + 1] : null;

  return (
    <>
      <div className="border-b border-line px-5 py-5">
        <div className="flex items-start gap-3.5">
          <CandidateAvatar name={s.candidateName} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 id="sl-preview-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              {s.candidateName}
            </h2>
            <p className="mt-0.5 text-xs text-ink-3">
              <span className="font-mono">{s.roll}</span> · {s.department}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3">
              <Fi name="building" /> {s.college}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Badge tone={STAGE_META[s.stage].tone}>
                <Fi name={STAGE_META[s.stage].icon} /> {s.stage}
              </Badge>
              <Badge tone="neutral">
                <Fi name="briefcase" /> {s.roleRequisition}
              </Badge>
            </div>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
        <section>
          <h3 className="eyebrow mb-2.5">At a glance</h3>
          <div className="grid grid-cols-3 gap-2.5">
            {glance.map(([label, value]) => (
              <div key={label} className="rounded-xl border border-line bg-surface-2/50 px-3 py-2.5">
                <p className="text-xs text-ink-3">{label}</p>
                <p className="mt-1 text-base font-semibold tabular-nums text-ink">{value}</p>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5 flex items-center justify-between">
            Hiring stage
            {next ? (
              <button type="button" onClick={() => onMove(next)} disabled={moving} className="inline-flex items-center gap-1 text-xs font-medium normal-case tracking-normal text-brand hover:underline disabled:opacity-50">
                Move to {STAGE_META[next].short} <Fi name="arrow-right" className="text-[10px]" />
              </button>
            ) : null}
          </h3>
          {rejected ? (
            <p className="flex items-center gap-2 rounded-xl border border-rose/25 bg-rose-soft/60 px-3.5 py-2.5 text-sm text-ink">
              <Fi name="cross-circle" className="text-rose" /> Not progressing for this role.
            </p>
          ) : null}
          <ol className="mt-1 space-y-0">
            {flow.map((st, i) => {
              const done = !rejected && i < current;
              const now = !rejected && i === current;
              return (
                <li key={st} className="relative flex gap-3 pb-3 last:pb-0">
                  {i < flow.length - 1 ? <span className={cn("absolute left-[11px] top-6 h-[calc(100%-1rem)] w-px", done ? "bg-teal" : "bg-line")} aria-hidden /> : null}
                  <span
                    className={cn(
                      "relative z-[1] grid size-6 shrink-0 place-items-center rounded-full border text-[10px]",
                      done ? "border-teal bg-teal text-white" : now ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-3",
                    )}
                    aria-hidden
                  >
                    {done ? <Fi name="check" /> : i + 1}
                  </span>
                  <span className={cn("pt-0.5 text-sm", now ? "font-semibold text-ink" : done ? "text-ink-2" : "text-ink-3")}>
                    {st}
                    {now ? <span className="sr-only"> (current stage)</span> : null}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Notes</h3>
          <p className={cn("rounded-xl border border-line px-3.5 py-3 text-sm leading-6", s.notes ? "text-ink-2" : "text-ink-3")}>{s.notes || "No notes yet."}</p>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Timeline</h3>
          <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line text-sm">
            <div className="grid grid-cols-[8rem_1fr] gap-3 px-3.5 py-2.5">
              <dt className="text-ink-3">Shortlisted</dt>
              <dd className="text-ink">{shortDate(s.shortlistedAt)}</dd>
            </div>
            <div className="grid grid-cols-[8rem_1fr] gap-3 px-3.5 py-2.5">
              <dt className="text-ink-3">Last updated</dt>
              <dd className="text-ink">{shortDate(s.updatedAt)}</dd>
            </div>
          </dl>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2/40 px-5 py-4">
        <Button onClick={onSchedule} className="flex-1">
          <Fi name="calendar-plus" /> Schedule interview
        </Button>
        <Button variant="secondary" onClick={onEdit}>
          <Fi name="edit" /> Update
        </Button>
        <Button variant="secondary" className="ui-btn-danger-outline" onClick={onRemove}>
          <Fi name="trash" /> Remove
        </Button>
      </div>
    </>
  );
}
