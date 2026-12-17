"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { z } from "zod";
import { apiFetch, ApiError } from "@/lib/api/client";
import {
  INTERVIEW_ROUNDS,
  INTERVIEW_STATUSES,
  InterviewScheduleItem,
  InterviewsOverview,
  type InterviewStatus,
  type SubmitInterviewFeedbackInput,
} from "@/lib/api/recruiter-schemas";
import type { Role } from "@/lib/auth/roles";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Badge, Button, buttonClass, Card, EmptyState, Field, inputClass, LinkButton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import {
  CandidateAvatar,
  ConfirmDialog,
  dialogBodyClass,
  dialogFooterClass,
  FormDialog,
  INTERVIEW_STATUS_META,
  RECOMMENDATION_TONE,
  ScoreMeter,
  StatTile,
  Toast,
  useToast,
} from "./recruiter-kit";

type Verdict = SubmitInterviewFeedbackInput["recommendation"];
type Quick = "none" | "today" | "feedback";

const VERDICTS: Array<{ value: Verdict; label: string; hint: string; icon: string }> = [
  { value: "Strong Hire", label: "Strong hire", hint: "Fast-track to the next round or offer", icon: "star" },
  { value: "Hire", label: "Hire", hint: "Meets the bar", icon: "check-circle" },
  { value: "Hold", label: "Hold", hint: "Needs a second review", icon: "pause" },
  { value: "No Hire", label: "No hire", hint: "Does not meet the bar", icon: "cross-circle" },
];

const isToday = (i: InterviewScheduleItem) => i.status === "Scheduled" && i.dateTime.toLowerCase().includes("today");
const awaitingFeedback = (i: InterviewScheduleItem) => i.status === "Completed" && i.recommendation === "Pending Evaluation";
const canJoin = (i: InterviewScheduleItem) => !!i.meetingLink && (i.status === "Scheduled" || i.status === "In Progress" || i.status === "Rescheduled");

export function RecruiterInterviewsModule({ role: _role }: { role?: Role }) {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [status, setStatus] = useState<"All" | InterviewStatus>("All");
  const [round, setRound] = useState("All");
  const [quick, setQuick] = useState<Quick>("none");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"table" | "grid">("table");
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [feedbackFor, setFeedbackFor] = useState<InterviewScheduleItem | null>(null);
  const [cancelling, setCancelling] = useState<InterviewScheduleItem | null>(null);

  // One request for the whole schedule: the status tabs show counts, and filtering happens here.
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["recruiter-interviews", "all"],
    queryFn: () => apiFetch("/api/v1/recruiter/interviews", InterviewsOverview),
  });

  const feedback = useMutation({
    mutationFn: ({ id, input }: { id: string; input: SubmitInterviewFeedbackInput }) => apiFetch(`/api/v1/recruiter/interviews/${id}`, z.any(), { method: "PATCH", body: input }),
    onSuccess: (updated) => {
      void qc.invalidateQueries({ queryKey: ["recruiter-interviews"] });
      void qc.invalidateQueries({ queryKey: ["recruiter-shortlists"] });
      void qc.invalidateQueries({ queryKey: ["home"] });
      setFeedbackFor(null);
      show(`Feedback saved for ${updated.candidateName}: ${updated.recommendation}.`);
    },
    onError: (err) => show(err instanceof ApiError ? err.message : "Could not save the feedback. Try again.", "error"),
  });

  const cancel = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/recruiter/interviews/${id}`, z.any(), { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["recruiter-interviews"] });
      void qc.invalidateQueries({ queryKey: ["home"] });
      show(`Interview with ${cancelling?.candidateName ?? "the candidate"} cancelled.`);
      if (cancelling && previewId === cancelling.id) setPreviewId(null);
      setCancelling(null);
    },
    onError: (err) => show(err instanceof ApiError ? err.message : "Could not cancel the interview. Try again.", "error"),
  });

  const all = useMemo(() => data?.interviews ?? [], [data?.interviews]);
  const base = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((i) => {
      if (round !== "All" && i.round !== round) return false;
      if (quick === "today" && !isToday(i)) return false;
      if (quick === "feedback" && !awaitingFeedback(i)) return false;
      if (q && ![i.candidateName, i.roll, i.roleRequisition, i.panelists].some((v) => v.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [all, round, quick, search]);
  const statusCounts = useMemo(() => Object.fromEntries(INTERVIEW_STATUSES.map((s) => [s, base.filter((i) => i.status === s).length])) as Record<InterviewStatus, number>, [base]);
  const rows = useMemo(() => (status === "All" ? base : base.filter((i) => i.status === status)), [base, status]);
  const preview = previewId ? (all.find((i) => i.id === previewId) ?? null) : null;
  const filtered = status !== "All" || round !== "All" || quick !== "none" || !!search.trim();

  const resetFilters = () => {
    setStatus("All");
    setRound("All");
    setQuick("none");
    setSearch("");
  };
  const toggleQuick = (q: Quick) => {
    setStatus("All");
    setQuick((cur) => (cur === q ? "none" : q));
  };
  const toggleStatus = (s: InterviewStatus) => {
    setQuick("none");
    setStatus((cur) => (cur === s ? "All" : s));
  };

  if (isPending) return <TemplateSkeleton />;
  if (isError) return <LoadError error={error} onRetry={() => void refetch()} />;

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      <section aria-label="Interview overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[60rem]:grid-cols-4">
        <StatTile label="Panels today" value={data.upcomingTodayCount} note="Scheduled for today" tone="brand" icon="calendar-clock" onClick={() => toggleQuick("today")} active={quick === "today"} />
        <StatTile label="Scheduled" value={data.thisWeekCount} note="Upcoming technical and HR rounds" tone="sky" icon="calendar" onClick={() => toggleStatus("Scheduled")} active={status === "Scheduled" && quick === "none"} />
        <StatTile label="Completed" value={data.completedCount} note="Rounds held" tone="teal" icon="check-circle" onClick={() => toggleStatus("Completed")} active={status === "Completed" && quick === "none"} />
        <StatTile
          label="Awaiting feedback"
          value={data.pendingFeedbackCount}
          note={data.pendingFeedbackCount ? "Verdicts still to record" : "Every verdict is in"}
          tone="amber"
          icon="comment-alt"
          onClick={() => toggleQuick("feedback")}
          active={quick === "feedback"}
        />
      </section>

      <Card className="overflow-hidden">
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @5xl:flex-row @5xl:items-center @5xl:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-[1_1_16rem] @5xl:w-72 @5xl:flex-none">
                <Fi name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-3" />
                <label htmlFor="iv-search" className="sr-only">
                  Search interviews
                </label>
                <input
                  id="iv-search"
                  type="search"
                  value={search}
                  maxLength={80}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search candidate, role or panel…"
                  className={cn(inputClass, "h-10 py-0 pl-9!")}
                />
              </div>
              <label htmlFor="iv-round-filter" className="sr-only">
                Round
              </label>
              <select id="iv-round-filter" value={round} onChange={(e) => setRound(e.target.value)} className={cn(inputClass, "h-10 w-auto! py-0", round !== "All" && "border-brand/40! bg-brand-soft/40!")}>
                <option value="All">All rounds</option>
                {INTERVIEW_ROUNDS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              {quick !== "none" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-brand/20 bg-brand-soft py-0.5 pl-2.5 pr-1 text-xs font-medium text-brand">
                  {quick === "today" ? "Today only" : "Awaiting feedback"}
                  <button type="button" onClick={() => setQuick("none")} className="grid size-5 place-items-center rounded-full hover:bg-brand/15" aria-label="Remove filter">
                    <Fi name="cross-small" className="text-[10px]" />
                  </button>
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => void refetch()} disabled={isFetching}>
                <Fi name="refresh" className={cn(isFetching && "animate-spin")} /> {isFetching ? "Refreshing…" : "Refresh"}
              </Button>
              <div className="p-segment shrink-0" role="tablist" aria-label="Layout">
                <button type="button" role="tab" aria-selected={view === "table"} onClick={() => setView("table")} aria-label="Table view" title="Table view">
                  <Fi name="list" />
                </button>
                <button type="button" role="tab" aria-selected={view === "grid"} onClick={() => setView("grid")} aria-label="Card view" title="Card view">
                  <Fi name="apps" />
                </button>
              </div>
            </div>
          </div>
          <div className="-mx-1 overflow-x-auto px-1 pb-0.5">
            <div className="p-segment w-max" role="tablist" aria-label="Filter by status">
              <button type="button" role="tab" aria-selected={status === "All"} onClick={() => setStatus("All")}>
                All <span className="p-count">{base.length}</span>
              </button>
              {INTERVIEW_STATUSES.map((s) => (
                <button key={s} type="button" role="tab" aria-selected={status === s} onClick={() => setStatus(s)}>
                  {s} <span className="p-count">{statusCounts[s]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="p-6">
            {all.length === 0 ? (
              <EmptyState
                title="No interviews yet"
                body="Schedule a panel from Shortlists: open a candidate, then choose Schedule interview."
                action={
                  <LinkButton href="/recruiter/shortlists">
                    <Fi name="square-kanban" /> Go to shortlists
                  </LinkButton>
                }
              />
            ) : (
              <EmptyState
                title="No interviews match"
                body={filtered ? "Try another status, round or search term." : undefined}
                action={
                  <Button variant="secondary" onClick={resetFilters}>
                    <Fi name="rotate-left" /> Reset filters
                  </Button>
                }
              />
            )}
          </div>
        ) : view === "grid" ? (
          <ul className="grid gap-4 p-4 @2xl:grid-cols-2 @6xl:grid-cols-3">
            {rows.map((i) => (
              <li key={i.id}>
                <InterviewCard item={i} onPreview={() => setPreviewId(i.id)} onFeedback={() => setFeedbackFor(i)} onCancel={() => setCancelling(i)} />
              </li>
            ))}
          </ul>
        ) : (
          <>
            <div className="hidden overflow-x-auto @4xl:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3">Candidate</th>
                    <th scope="col" className="px-4 py-3">Round</th>
                    <th scope="col" className="px-4 py-3">When</th>
                    <th scope="col" className="hidden px-4 py-3 @6xl:table-cell">Panel</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Verdict</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((i) => (
                    <tr key={i.id}>
                      <td className="px-4 py-3">
                        <div className="flex min-w-52 items-center gap-3">
                          <CandidateAvatar name={i.candidateName} />
                          <div className="min-w-0">
                            <button type="button" onClick={() => setPreviewId(i.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                              {i.candidateName}
                            </button>
                            <p className="truncate text-xs text-ink-3">{i.roleRequisition}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="whitespace-nowrap text-ink">{i.round}</p>
                        <p className="text-xs text-ink-3">{i.durationMinutes} min</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className={cn("inline-flex items-center gap-1.5", isToday(i) ? "font-medium text-brand" : "text-ink")}>
                          <Fi name="clock" className="text-ink-3" /> {i.dateTime}
                        </span>
                      </td>
                      <td className="hidden max-w-56 px-4 py-3 @6xl:table-cell">
                        <span className="block truncate text-ink-2" title={i.panelists}>
                          {i.panelists}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={INTERVIEW_STATUS_META[i.status].tone}>
                          <Fi name={INTERVIEW_STATUS_META[i.status].icon} /> {i.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <VerdictCell item={i} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" className="p-icon-action" onClick={() => setPreviewId(i.id)} aria-label={`Preview interview with ${i.candidateName}`} title="Preview">
                            <Fi name="eye" />
                          </button>
                          {canJoin(i) ? (
                            <a href={i.meetingLink} target="_blank" rel="noopener noreferrer" className="p-icon-action" aria-label={`Join meeting with ${i.candidateName}`} title="Join meeting">
                              <Fi name="video-camera" />
                            </a>
                          ) : null}
                          {i.status === "Scheduled" ? (
                            <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setCancelling(i)} aria-label={`Cancel interview with ${i.candidateName}`} title="Cancel interview">
                              <Fi name="calendar-xmark" />
                            </button>
                          ) : null}
                          <Button size="sm" variant={awaitingFeedback(i) ? "primary" : "secondary"} onClick={() => setFeedbackFor(i)} className="ml-1">
                            <Fi name="comment-alt" /> {i.status === "Completed" && !awaitingFeedback(i) ? "Edit verdict" : "Feedback"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line @4xl:hidden">
              {rows.map((i) => (
                <li key={i.id} className="flex items-start gap-3 px-4 py-3.5">
                  <CandidateAvatar name={i.candidateName} />
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => setPreviewId(i.id)} className="block max-w-full truncate text-left font-medium text-ink">
                      {i.candidateName}
                    </button>
                    <p className="truncate text-xs text-ink-3">
                      {i.round} · {i.dateTime}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge tone={INTERVIEW_STATUS_META[i.status].tone}>{i.status}</Badge>
                      {i.status === "Completed" ? <Badge tone={RECOMMENDATION_TONE[i.recommendation]}>{i.recommendation}</Badge> : null}
                    </div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => setFeedbackFor(i)}>
                    <Fi name="comment-alt" /> Feedback
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
        {rows.length ? (
          <p className="border-t border-line px-4 py-3 text-xs text-ink-3">
            Showing <span className="font-semibold text-ink">{rows.length}</span> of <span className="font-semibold text-ink">{all.length}</span> interview{all.length === 1 ? "" : "s"}
          </p>
        ) : null}
      </Card>

      <SideDrawer open={!!preview} onClose={() => setPreviewId(null)} label="Interview details" icon="calendar-clock" labelledBy="iv-preview-title">
        {preview ? <InterviewPreview item={preview} onFeedback={() => setFeedbackFor(preview)} onCancel={() => setCancelling(preview)} /> : null}
      </SideDrawer>

      <FormDialog
        open={!!feedbackFor}
        onClose={() => setFeedbackFor(null)}
        title={feedbackFor?.status === "Completed" && !awaitingFeedback(feedbackFor) ? "Update verdict" : "Record interview feedback"}
        description={feedbackFor ? `${feedbackFor.candidateName} · ${feedbackFor.round}` : undefined}
        icon="comment-alt"
      >
        {feedbackFor ? <FeedbackForm item={feedbackFor} busy={feedback.isPending} onCancel={() => setFeedbackFor(null)} onSubmit={(input) => feedback.mutate({ id: feedbackFor.id, input })} /> : null}
      </FormDialog>

      <ConfirmDialog
        open={!!cancelling}
        onClose={() => setCancelling(null)}
        onConfirm={() => cancelling && cancel.mutate(cancelling.id)}
        busy={cancel.isPending}
        icon="calendar-xmark"
        title="Cancel this interview?"
        body={
          cancelling ? (
            <>
              The <strong className="font-semibold text-ink">{cancelling.round}</strong> with <strong className="font-semibold text-ink">{cancelling.candidateName}</strong> ({cancelling.dateTime}) will be cancelled. You can schedule a new round from Shortlists.
            </>
          ) : null
        }
        confirmLabel="Cancel interview"
        cancelLabel="Keep interview"
      />
    </div>
  );
}

function VerdictCell({ item: i }: { item: InterviewScheduleItem }) {
  if (i.status !== "Completed") return <span className="text-xs text-ink-3">—</span>;
  if (i.recommendation === "Pending Evaluation") {
    return (
      <Badge tone="amber">
        <Fi name="hourglass-end" /> Awaiting feedback
      </Badge>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <Badge tone={RECOMMENDATION_TONE[i.recommendation]}>{i.recommendation}</Badge>
      <span className="text-xs tabular-nums text-ink-3">{i.feedbackScore}/100</span>
    </div>
  );
}

function InterviewCard({ item: i, onPreview, onFeedback, onCancel }: { item: InterviewScheduleItem; onPreview: () => void; onFeedback: () => void; onCancel: () => void }) {
  return (
    <article className="card-hover flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex-1 space-y-3.5 p-4">
        <div className="flex items-center justify-between gap-2">
          <Badge tone={INTERVIEW_STATUS_META[i.status].tone}>
            <Fi name={INTERVIEW_STATUS_META[i.status].icon} /> {i.status}
          </Badge>
          <span className={cn("inline-flex items-center gap-1.5 text-xs", isToday(i) ? "font-semibold text-brand" : "text-ink-3")}>
            <Fi name="clock" /> {i.dateTime}
          </span>
        </div>
        <div className="flex items-start gap-3">
          <CandidateAvatar name={i.candidateName} />
          <div className="min-w-0">
            <button type="button" onClick={onPreview} className="block max-w-full truncate text-left font-semibold text-ink hover:text-brand">
              {i.candidateName}
            </button>
            <p className="truncate text-xs text-ink-3">
              {i.roleRequisition} · {i.roll}
            </p>
          </div>
        </div>
        <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line text-xs">
          <div className="flex items-center gap-2 px-3 py-2">
            <dt className="flex w-20 shrink-0 items-center gap-1.5 text-ink-3">
              <Fi name="list" /> Round
            </dt>
            <dd className="min-w-0 truncate text-ink">
              {i.round} · {i.durationMinutes} min
            </dd>
          </div>
          <div className="flex items-center gap-2 px-3 py-2">
            <dt className="flex w-20 shrink-0 items-center gap-1.5 text-ink-3">
              <Fi name="users-alt" /> Panel
            </dt>
            <dd className="min-w-0 truncate text-ink" title={i.panelists}>
              {i.panelists}
            </dd>
          </div>
          <div className="flex items-center gap-2 px-3 py-2">
            <dt className="flex w-20 shrink-0 items-center gap-1.5 text-ink-3">
              <Fi name="marker" /> Where
            </dt>
            <dd className="min-w-0 truncate text-ink" title={i.location}>
              {i.location}
            </dd>
          </div>
        </dl>
        {i.status === "Completed" ? (
          <div className="rounded-xl border border-line bg-surface-2/40 px-3 py-2.5">
            <VerdictCell item={i} />
            {i.feedbackNotes ? <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-ink-2">{i.feedbackNotes}</p> : null}
          </div>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-line bg-surface-2/40 px-4 py-3">
        <div className="flex items-center gap-1">
          {canJoin(i) ? (
            <a href={i.meetingLink} target="_blank" rel="noopener noreferrer" className="p-icon-action" aria-label={`Join meeting with ${i.candidateName}`} title="Join meeting">
              <Fi name="video-camera" />
            </a>
          ) : null}
          {i.status === "Scheduled" ? (
            <button type="button" className="p-icon-action" data-tone="danger" onClick={onCancel} aria-label={`Cancel interview with ${i.candidateName}`} title="Cancel interview">
              <Fi name="calendar-xmark" />
            </button>
          ) : null}
        </div>
        <Button size="sm" variant={awaitingFeedback(i) ? "primary" : "secondary"} onClick={onFeedback}>
          <Fi name="comment-alt" /> {i.status === "Completed" && !awaitingFeedback(i) ? "Edit verdict" : "Feedback"}
        </Button>
      </div>
    </article>
  );
}

function InterviewPreview({ item: i, onFeedback, onCancel }: { item: InterviewScheduleItem; onFeedback: () => void; onCancel: () => void }) {
  const details: Array<[string, string, string]> = [
    ["calendar", "When", i.dateTime],
    ["clock", "Duration", `${i.durationMinutes} minutes`],
    ["list", "Round", i.round],
    ["marker", "Location", i.location || "—"],
  ];
  const panel = i.panelists
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const verdictIn = i.status === "Completed" && i.recommendation !== "Pending Evaluation";
  return (
    <>
      <div className="border-b border-line px-5 py-5">
        <div className="flex items-start gap-3.5">
          <CandidateAvatar name={i.candidateName} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 id="iv-preview-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              {i.candidateName}
            </h2>
            <p className="mt-0.5 text-xs text-ink-3">
              {i.roleRequisition} · <span className="font-mono">{i.roll}</span>
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Badge tone={INTERVIEW_STATUS_META[i.status].tone}>
                <Fi name={INTERVIEW_STATUS_META[i.status].icon} /> {i.status}
              </Badge>
              {isToday(i) ? (
                <Badge tone="brand">
                  <Fi name="bolt" /> Today
                </Badge>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
        <section>
          <h3 className="eyebrow mb-2.5">Schedule</h3>
          <dl className="divide-y divide-line overflow-hidden rounded-xl border border-line text-sm">
            {details.map(([icon, label, value]) => (
              <div key={label} className="grid grid-cols-[7.5rem_1fr] items-center gap-3 px-3.5 py-2.5">
                <dt className="flex items-center gap-2 text-ink-3">
                  <Fi name={icon} /> {label}
                </dt>
                <dd className="min-w-0 text-ink [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
            {i.meetingLink ? (
              <div className="grid grid-cols-[7.5rem_1fr] items-center gap-3 px-3.5 py-2.5">
                <dt className="flex items-center gap-2 text-ink-3">
                  <Fi name="video-camera" /> Meeting
                </dt>
                <dd className="min-w-0">
                  <a href={i.meetingLink} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-brand">
                    <span className="truncate">{i.meetingLink.replace(/^https?:\/\//, "")}</span> <Fi name="arrow-up-right" className="shrink-0 text-[11px]" />
                  </a>
                </dd>
              </div>
            ) : null}
          </dl>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Panel</h3>
          <ul className="space-y-2">
            {panel.map((p) => (
              <li key={p} className="flex items-center gap-2.5 text-sm text-ink">
                <CandidateAvatar name={p.replace(/\(.*\)/, "").trim() || p} size="sm" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{p}</span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Verdict</h3>
          {verdictIn ? (
            <div className="space-y-3 rounded-xl border border-line p-3.5">
              <div className="flex items-center justify-between gap-3">
                <Badge tone={RECOMMENDATION_TONE[i.recommendation]}>{i.recommendation}</Badge>
                <ScoreMeter value={i.feedbackScore} suffix="/100" className="w-40" label={`Panel score ${i.feedbackScore} of 100`} />
              </div>
              {i.feedbackNotes ? <p className="text-sm leading-6 text-ink-2">{i.feedbackNotes}</p> : null}
            </div>
          ) : (
            <p className="flex items-center gap-2 rounded-xl border border-dashed border-line px-3.5 py-3 text-sm text-ink-3">
              <Fi name="hourglass-end" /> {i.status === "Completed" ? "The panel’s verdict hasn’t been recorded yet." : "Feedback can be recorded once the round is held."}
            </p>
          )}
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2/40 px-5 py-4">
        <Button onClick={onFeedback} className="flex-1">
          <Fi name="comment-alt" /> {verdictIn ? "Edit verdict" : "Record feedback"}
        </Button>
        {canJoin(i) ? (
          <a href={i.meetingLink} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}>
            <Fi name="video-camera" /> Join
          </a>
        ) : null}
        {i.status === "Scheduled" ? (
          <Button variant="secondary" className="ui-btn-danger-outline" onClick={onCancel}>
            <Fi name="calendar-xmark" /> Cancel
          </Button>
        ) : null}
      </div>
    </>
  );
}

function FeedbackForm({ item, busy, onCancel, onSubmit }: { item: InterviewScheduleItem; busy: boolean; onCancel: () => void; onSubmit: (input: SubmitInterviewFeedbackInput) => void }) {
  const [score, setScore] = useState(item.feedbackScore || 85);
  const [verdict, setVerdict] = useState<Verdict>(item.recommendation === "Pending Evaluation" ? "Hire" : item.recommendation);
  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        onSubmit({ feedbackScore: score, recommendation: verdict, feedbackNotes: String(fd.get("feedbackNotes") ?? "").trim(), status: "Completed" });
      }}
    >
      <div className={dialogBodyClass}>
        <Field label="Panel score" htmlFor="fb-score" hint="Overall score out of 100.">
          <div className="flex items-center gap-3">
            <input
              id="fb-score"
              type="range"
              min={0}
              max={100}
              step={1}
              value={score}
              onChange={(e) => setScore(Number(e.target.value))}
              className="h-2 flex-1 cursor-pointer accent-[var(--brand)]"
              aria-valuetext={`${score} out of 100`}
            />
            <input
              type="number"
              min={0}
              max={100}
              value={score}
              onChange={(e) => setScore(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              aria-label="Panel score"
              className={cn(inputClass, "h-10 w-20 py-0 text-center tabular-nums")}
            />
          </div>
        </Field>
        <fieldset>
          <legend className="mb-1.5 block text-sm font-medium text-ink">Recommendation</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {VERDICTS.map((v) => {
              const on = verdict === v.value;
              return (
                <label
                  key={v.value}
                  className={cn(
                    "flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/15",
                    on ? "border-brand bg-brand-soft/60" : "border-line hover:bg-surface-2/60",
                  )}
                >
                  <input type="radio" name="recommendation" value={v.value} checked={on} onChange={() => setVerdict(v.value)} className="sr-only" />
                  <Fi name={v.icon} className={cn("mt-0.5 text-sm", on ? "text-brand" : "text-ink-3")} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{v.label}</span>
                    <span className="block text-xs text-ink-3">{v.hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <Field label="Feedback" htmlFor="fb-notes" hint="Problem solving, code quality, design trade-offs and communication.">
          <textarea
            id="fb-notes"
            name="feedbackNotes"
            required
            minLength={2}
            maxLength={2000}
            rows={4}
            defaultValue={item.feedbackNotes}
            placeholder="Summarise how the candidate approached the problems and communicated…"
            className={cn(inputClass, "resize-none")}
          />
        </Field>
      </div>
      <div className={dialogFooterClass}>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          <Fi name={busy ? "spinner" : "check"} className={busy ? "animate-spin" : undefined} />
          {busy ? "Saving…" : "Save verdict"}
        </Button>
      </div>
    </form>
  );
}
