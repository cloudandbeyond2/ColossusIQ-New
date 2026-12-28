"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FC, useMemo, useState } from "react";
import { z } from "zod";
import { apiFetch, ApiError } from "@/lib/api/client";
import {
  CreateSupportActionInput,
  EarlyWarningData,
  type EarlyWarningIntervention,
  type EarlyWarningStudent,
  type Tone,
  UpdateReviewStatusInput,
  UpdateReviewStatusResponse,
} from "@/lib/api/schemas";
import { downloadCsv } from "@/lib/csv";
import { TemplateSkeleton } from "@/components/modules/shared";
import { ChartCard } from "@/components/charts/chart-card";
import { Fi } from "@/components/ui/icon";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Spinner, inputClass, toneBar } from "@/components/ui/primitives";
import { SideDrawer } from "@/components/ui/side-drawer";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/auth/roles";
import {
  ConfirmDialog,
  DetailList,
  FilterChip,
  FilterSelect,
  FormDialog,
  FormError,
  Glance,
  Pager,
  PersonAvatar,
  ScoreMeter,
  SearchField,
  Toast,
  dialogBodyClass,
  dialogFooterClass,
  drawerBodyClass,
  drawerFooterClass,
  errorText,
  shortDate,
  useToast,
} from "./portal-kit";

type TabKey = "roster" | "interventions" | "analytics";

const ALL_DEPTS = "All Departments";
const ALL_LEVELS = "All Levels";
const ALL_STATUSES = "All Statuses";
const PAGE_SIZE = 12;

const reviewStatuses = ["Pending review", "In progress", "Resolved"] as const;
const RISK_TONE: Record<EarlyWarningStudent["riskLevel"], Tone> = { Critical: "rose", Moderate: "amber", Watchlist: "sky", "Low Risk": "teal" };
const PLAN_TONE: Record<EarlyWarningIntervention["status"], Tone> = { Scheduled: "amber", "In progress": "sky", Completed: "teal" };
const SEVERITY = { critical: { tone: "rose", text: "Critical" }, moderate: { tone: "amber", text: "Moderate" }, low: { tone: "sky", text: "Low" } } as const;
/** In the order the API sends its KPIs. */
const KPI_ICONS = ["users-alt", "triangle-warning", "clipboard-list", "check-circle", "chart-histogram"];

const STRATEGIES = [
  "1-on-1 Faculty Mentorship",
  "Remedial Course & Lab Sessions",
  "Enroll in Skill Booster & Certification Clinic",
  "Placement Cell Mock Interview Practice",
  "Resume Studio Polish & Career Counsellor Check-in",
  "Academic Counsellor Advisory Session",
] as const;

/** A sensible first choice for the student's strongest signal. */
function suggestedStrategy(s: EarlyWarningStudent | null): string {
  if (!s) return STRATEGIES[0];
  if (s.signals.some((x) => x.type === "academic")) return "1-on-1 Faculty Mentorship";
  if (s.signals.some((x) => x.type === "certification")) return "Enroll in Skill Booster & Certification Clinic";
  if (s.signals.some((x) => x.type === "interview")) return "Placement Cell Mock Interview Practice";
  return "Academic Counsellor Advisory Session";
}

/** Early Warning (HOD, faculty, principal): students who need support, the plans made for them, and trends. */
export const EarlyWarningModule: FC<{ role: Role }> = () => {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [tab, setTab] = useState<TabKey>("roster");
  const [dept, setDept] = useState(ALL_DEPTS);
  const [risk, setRisk] = useState(ALL_LEVELS);
  const [status, setStatus] = useState(ALL_STATUSES);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [studentId, setStudentId] = useState<string | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [planning, setPlanning] = useState<{ student: EarlyWarningStudent | null } | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);

  const queryParams = useMemo(() => {
    const p = new URLSearchParams();
    if (dept !== ALL_DEPTS) p.set("department", dept);
    if (risk !== ALL_LEVELS) p.set("riskLevel", risk);
    if (search.trim()) p.set("q", search.trim());
    const qs = p.toString();
    return qs ? `?${qs}` : "";
  }, [dept, risk, search]);

  const q = useQuery({
    queryKey: ["early-warning", dept, risk, search],
    placeholderData: keepPreviousData,
    queryFn: () => apiFetch(`/api/v1/early-warning${queryParams}`, EarlyWarningData),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["early-warning"] });

  const updateStatus = useMutation({
    mutationFn: (input: UpdateReviewStatusInput) =>
      apiFetch(`/api/v1/early-warning/reviews/${encodeURIComponent(input.studentId)}`, UpdateReviewStatusResponse, { method: "PATCH", body: input }),
    onSuccess: (_data, vars) => {
      refresh();
      show(`Review status changed to “${vars.reviewStatus}”.`);
    },
    onError: (err) => show(errorText(err, "Failed to update the review status"), "error"),
  });

  const removePlan = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/early-warning/interventions/${encodeURIComponent(id)}`, z.object({ ok: z.boolean(), id: z.string() }), { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setRemoveId(null);
      setPlanId(null);
      show("Support plan deleted");
    },
    onError: (err) => show(errorText(err, "Failed to delete support plan"), "error"),
  });

  if (q.isLoading) return <TemplateSkeleton />;
  if (q.error || !q.data) {
    return (
      <EmptyState
        title="Early Warning unavailable"
        body={q.error instanceof ApiError ? q.error.message : "Failed to load early warning indicators."}
        action={
          <Button onClick={() => void q.refetch()}>
            <Fi name="refresh" /> Try again
          </Button>
        }
      />
    );
  }

  const d = q.data;
  const students = d.students.filter((s) => status === ALL_STATUSES || s.reviewStatus === status);
  const plans = d.interventions;
  const total = tab === "roster" ? students.length : plans.length;
  const current = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
  const slice = <T,>(list: T[]) => list.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const filtered = Boolean(search) || dept !== ALL_DEPTS || risk !== ALL_LEVELS || status !== ALL_STATUSES;
  const student = d.students.find((s) => s.id === studentId) ?? null;
  const plan = plans.find((p) => p.id === planId) ?? null;
  const removing = plans.find((p) => p.id === removeId) ?? null;

  const go = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const resetFilters = () =>
    go(() => {
      setSearch("");
      setDept(ALL_DEPTS);
      setRisk(ALL_LEVELS);
      setStatus(ALL_STATUSES);
    });

  const exportCsv = () => {
    downloadCsv(`Early-Warning-Report-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Student Success & Early Warning Audit", d.college.name],
      ["Department Scope", d.department],
      ["Generated", new Date().toLocaleString("en-IN")],
      [],
      ["Student Name", "Roll No", "Department", "Batch", "Quiz Avg (%)", "Certifications", "Mock Interview", "Resume ATS", "Overall Score", "Risk Tier", "Observed Signals", "Recommended Action", "Review Status", "Assigned Mentor", "Last Action Date"],
      ...d.students.map((s) => [
        s.studentName,
        s.rollNo,
        s.department,
        s.batch,
        s.quizAverage,
        s.certificatesCount,
        s.interviewScore,
        s.resumeScore,
        s.overallScore,
        s.riskLevel,
        s.signals.map((sig) => sig.title).join(" | "),
        s.recommendation,
        s.reviewStatus,
        s.assignedMentor || "Unassigned",
        s.lastActionDate || "N/A",
      ]),
    ]);
    show(`Downloaded ${d.students.length} student record${d.students.length === 1 ? "" : "s"} as CSV.`);
  };

  const statusSelect = (s: EarlyWarningStudent, className?: string) => (
    <select
      aria-label={`Review status for ${s.studentName}`}
      value={s.reviewStatus}
      disabled={updateStatus.isPending && updateStatus.variables?.studentId === s.id}
      onChange={(e) => updateStatus.mutate({ studentId: s.id, reviewStatus: e.target.value as (typeof reviewStatuses)[number] })}
      className={cn(inputClass, "h-9 cursor-pointer py-0! text-xs!", className)}
    >
      {reviewStatuses.map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  );

  const tabs: Array<{ id: TabKey; label: string; icon: string; n?: number }> = [
    { id: "roster", label: "Students", icon: "users-alt", n: students.length },
    { id: "interventions", label: "Support plans", icon: "clipboard-list", n: plans.length },
    { id: "analytics", label: "Trends", icon: "chart-histogram" },
  ];

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      <section aria-label="Early warning overview" className="grid grid-cols-1 gap-3.5 @min-[19rem]:grid-cols-2 @min-[48rem]:grid-cols-3 @min-[72rem]:grid-cols-5">
        {d.kpis.map((k, i) => {
          const iconBg =
            k.tone === "rose"
              ? "bg-rose/10 text-rose"
              : k.tone === "amber"
              ? "bg-amber/10 text-amber"
              : k.tone === "sky"
              ? "bg-sky/10 text-sky"
              : "bg-teal/10 text-teal";
          const handleCardClick = () => {
            if (i === 0) {
              go(() => {
                setTab("roster");
                setRisk(ALL_LEVELS);
                setStatus(ALL_STATUSES);
              });
            } else if (i === 1) {
              go(() => {
                setTab("roster");
                setRisk("Critical");
                setStatus(ALL_STATUSES);
              });
            } else if (i === 2) {
              go(() => setTab("interventions"));
            } else if (i === 3) {
              go(() => {
                setTab("roster");
                setRisk(ALL_LEVELS);
                setStatus("Resolved");
              });
            } else if (i === 4) {
              go(() => setTab("analytics"));
            }
          };

          return (
            <button
              key={k.label}
              type="button"
              onClick={handleCardClick}
              title={k.hint}
              className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
            >
              <div className="flex items-center gap-3">
                <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl text-base", iconBg)}>
                  <Fi name={KPI_ICONS[i] ?? "chart-histogram"} />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-ink-2">{k.label}</div>
                  <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">
                    {k.value}
                  </div>
                </div>
              </div>

              {(k.delta ?? k.hint) ? (
                <p className="mt-2.5 truncate text-xs text-ink-3">
                  {k.delta ?? k.hint}
                </p>
              ) : null}
            </button>
          );
        })}
      </section>

      <Card className="overflow-hidden">
        <div className={cn("space-y-3 p-3 sm:p-4", tab !== "analytics" && "border-b border-line")}>
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Early warning views">
                {tabs.map((t) => (
                  <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => go(() => setTab(t.id))}>
                    <Fi name={t.icon} /> {t.label} {t.n !== undefined ? <span className="p-count">{t.n}</span> : null}
                  </button>
                ))}
              </div>
            </div>
            <SearchField id="ew-search" label="Search by student name or roll number" value={search} onChange={(v) => go(() => setSearch(v))} placeholder="Search name or roll no…" className="@4xl:w-72" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect id="ew-dept" label="Department" value={dept} onChange={(v) => go(() => setDept(v))} allLabel="All departments" allValue={ALL_DEPTS} options={d.availableDepartments.filter((x) => x !== ALL_DEPTS)} />
            <FilterSelect id="ew-risk" label="Risk level" value={risk} onChange={(v) => go(() => setRisk(v))} allLabel="All risk levels" allValue={ALL_LEVELS} options={d.availableRiskLevels.filter((x) => x !== ALL_LEVELS)} />
            {tab === "roster" ? <FilterSelect id="ew-status" label="Review status" value={status} onChange={(v) => go(() => setStatus(v))} allLabel="All review statuses" allValue={ALL_STATUSES} options={reviewStatuses} /> : null}
            {filtered ? (
              <span className="flex flex-wrap items-center gap-1.5">
                {search ? <FilterChip label={`“${search}”`} onRemove={() => go(() => setSearch(""))} /> : null}
                {dept !== ALL_DEPTS ? <FilterChip label={dept} onRemove={() => go(() => setDept(ALL_DEPTS))} /> : null}
                {risk !== ALL_LEVELS ? <FilterChip label={risk} onRemove={() => go(() => setRisk(ALL_LEVELS))} /> : null}
                {status !== ALL_STATUSES ? <FilterChip label={status} onRemove={() => go(() => setStatus(ALL_STATUSES))} /> : null}
              </span>
            ) : null}
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <button type="button" className="p-icon-action" onClick={() => void q.refetch()} disabled={q.isFetching} aria-label="Refresh data" title="Refresh">
                <Fi name="refresh" className={q.isFetching ? "animate-spin" : undefined} />
              </button>
              <Button variant="secondary" size="sm" onClick={exportCsv} disabled={q.isPlaceholderData}>
                <Fi name="download" /> Export CSV
              </Button>
              <Button size="sm" onClick={() => setPlanning({ student: null })} disabled={!d.students.length || q.isPlaceholderData}>
                <Fi name="plus" /> Support plan
              </Button>
            </span>
          </div>
        </div>

        {tab === "roster" ? (
          students.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={filtered ? "No matching students" : "No students to review"}
                body={filtered ? "Try another department, risk level, status or search term." : "Students appear here once they have quiz, certificate, interview or resume records."}
                action={filtered ? <ResetButton onClick={resetFilters} /> : undefined}
              />
            </div>
          ) : (
            <div className={cn("transition-opacity", q.isPlaceholderData && "opacity-60")} aria-busy={q.isPlaceholderData}>
              <div className="hidden overflow-x-auto @3xl:block">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface-2/60 text-xs font-medium text-ink-2">
                    <tr>
                      <th scope="col" className="px-4 py-3">Student</th>
                      <th scope="col" className="px-4 py-3">Risk</th>
                      <th scope="col" className="px-4 py-3">Readiness</th>
                      <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Main signal</th>
                      <th scope="col" className="px-4 py-3">Review status</th>
                      <th scope="col" className="px-4 py-3 text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {slice(students).map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3">
                          <div className="flex min-w-48 max-w-72 items-center gap-3">
                            <PersonAvatar name={s.studentName} size="sm" />
                            <div className="min-w-0">
                              <button type="button" onClick={() => setStudentId(s.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                                {s.studentName}
                              </button>
                              <p className="truncate text-xs text-ink-3" title={`${s.department} · ${s.batch}`}>
                                {s.rollNo} · {s.department}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge tone={RISK_TONE[s.riskLevel]}>{s.riskLevel}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <ScoreMeter value={s.overallScore} suffix="" label={`${s.studentName} readiness`} />
                        </td>
                        <td className="hidden max-w-60 px-4 py-3 text-ink-2 @5xl:table-cell">
                          <span className="block truncate" title={s.signals[0]?.title}>
                            {s.signals[0]?.title ?? "No signals"}
                          </span>
                          {s.signals.length > 1 ? <span className="text-xs text-ink-3">and {s.signals.length - 1} more</span> : null}
                        </td>
                        <td className="px-4 py-3">
                          {statusSelect(s, "w-36")}
                          {s.assignedMentor ? <p className="mt-1 max-w-36 truncate text-xs text-ink-3">Lead: {s.assignedMentor}</p> : null}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button type="button" className="p-icon-action" onClick={() => setStudentId(s.id)} aria-label={`Preview ${s.studentName}`} title="Preview">
                              <Fi name="eye" />
                            </button>
                            <Button size="sm" variant="secondary" onClick={() => setPlanning({ student: s })}>
                              Plan support
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-line @3xl:hidden">
                {slice(students).map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => setStudentId(s.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                      <PersonAvatar name={s.studentName} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-ink">{s.studentName}</span>
                        <span className="block truncate text-xs text-ink-3">
                          {s.overallScore}/100 · {s.reviewStatus}
                        </span>
                      </span>
                      <Badge tone={RISK_TONE[s.riskLevel]}>{s.riskLevel}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
              <Pager page={current} pageSize={PAGE_SIZE} total={students.length} noun="students" onPage={setPage} />
            </div>
          )
        ) : null}

        {tab === "interventions" ? (
          plans.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={filtered ? "No matching support plans" : "No support plans yet"}
                body={filtered ? "Try another department, risk level or search term." : "Record mentoring, remedial sessions or counselling for a student."}
                action={
                  filtered ? (
                    <ResetButton onClick={resetFilters} />
                  ) : d.students.length ? (
                    <Button onClick={() => setPlanning({ student: null })}>
                      <Fi name="plus" /> Add a support plan
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto @3xl:block">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface-2/60 text-xs font-medium text-ink-2">
                    <tr>
                      <th scope="col" className="px-4 py-3">Student</th>
                      <th scope="col" className="px-4 py-3">Support</th>
                      <th scope="col" className="px-4 py-3">Lead</th>
                      <th scope="col" className="px-4 py-3">Follow-up date</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="px-4 py-3 text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {slice(plans).map((p) => (
                      <tr key={p.id}>
                        <td className="max-w-60 px-4 py-3">
                          <button type="button" onClick={() => setPlanId(p.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                            {p.studentName}
                          </button>
                          <p className="truncate text-xs text-ink-3">{[p.rollNo, p.department || "General"].filter(Boolean).join(" · ")}</p>
                        </td>
                        <td className="max-w-64 px-4 py-3 text-ink-2">{p.strategy}</td>
                        <td className="px-4 py-3 text-ink-2">{p.facultyLead}</td>
                        <td className="whitespace-nowrap px-4 py-3 tabular-nums text-ink-2">{shortDate(p.targetDate)}</td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge tone={PLAN_TONE[p.status]}>{p.status}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1">
                            <button type="button" className="p-icon-action" onClick={() => setPlanId(p.id)} aria-label={`Preview plan for ${p.studentName}`} title="Preview">
                              <Fi name="eye" />
                            </button>
                            <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setRemoveId(p.id)} aria-label={`Delete support plan ${p.id}`} title="Delete">
                              <Fi name="trash" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-line @3xl:hidden">
                {slice(plans).map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => setPlanId(p.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-ink">{p.studentName}</span>
                        <span className="block truncate text-xs text-ink-3">{p.strategy}</span>
                      </span>
                      <Badge tone={PLAN_TONE[p.status]}>{p.status}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
              <Pager page={current} pageSize={PAGE_SIZE} total={plans.length} noun="support plans" onPage={setPage} />
            </>
          )
        ) : null}
      </Card>

      {tab === "analytics" ? (
        <div className="grid gap-6 @min-[53rem]:grid-cols-2">
          <ChartCard spec={d.riskDistribution} />
          <ChartCard spec={d.signalsBreakdown} />
          <ChartCard spec={d.departmentRiskComparison} />
          <Card>
            <CardHeader title="What the data shows" subtitle="Based on current student records" />
            {d.insights.length ? (
              <ul className="divide-y divide-line border-t border-line">
                {d.insights.map((ins) => (
                  <li key={ins.title} className="flex gap-3.5 px-5 py-4">
                    <span className={cn("w-1 shrink-0 self-stretch rounded-full", toneBar[ins.tone])} aria-hidden />
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-ink">{ins.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-ink-2">{ins.body}</p>
                      <p className="mt-2 flex items-start gap-1.5 text-xs leading-5 text-ink-3">
                        <Fi name="info" className="mt-0.5" /> {ins.evidence}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-t border-line px-5 py-6 text-sm text-ink-3">Nothing to report yet.</p>
            )}
          </Card>
        </div>
      ) : null}

      {/* Student preview */}
      <SideDrawer open={Boolean(student)} onClose={() => setStudentId(null)} label="Student details" icon="user" labelledBy="ew-student">
        {student ? (
          <>
            <div className={drawerBodyClass}>
              <div className="flex items-start gap-3">
                <PersonAvatar name={student.studentName} size="lg" />
                <div className="min-w-0">
                  <h2 id="ew-student" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                    {student.studentName}
                  </h2>
                  <p className="text-sm text-ink-3">
                    {student.rollNo} · {student.batch}
                  </p>
                  <div className="mt-2">
                    <Badge tone={RISK_TONE[student.riskLevel]}>{student.riskLevel}</Badge>
                  </div>
                </div>
              </div>
              <Glance
                items={[
                  ["Readiness", `${student.overallScore}/100`],
                  ["Quiz average", `${student.quizAverage}%`],
                  ["Certificates", student.certificatesCount],
                  ["Mock interview", student.interviewScore],
                  ["Aptitude", student.aptitudeScore],
                  ["Resume", student.resumeScore],
                ]}
              />
              <DetailList
                rows={[
                  ["Department", student.department],
                  ["Mentor", student.assignedMentor ?? "Not assigned"],
                  ["Review status", <span key="status">{statusSelect(student)}</span>],
                ]}
              />
              <section>
                <h3 className="eyebrow mb-2">Signals ({student.signals.length})</h3>
                {student.signals.length ? (
                  <ul className="divide-y divide-line rounded-xl border border-line">
                    {student.signals.map((x) => (
                      <li key={x.id} className="px-3.5 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm font-medium text-ink">{x.title}</p>
                          <Badge tone={SEVERITY[x.severity].tone}>{SEVERITY[x.severity].text}</Badge>
                        </div>
                        <p className="mt-1 text-sm leading-relaxed text-ink-2">{x.detail}</p>
                        <p className="mt-1 text-xs text-ink-3">Source: {x.detectedAt}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-dashed border-line px-3.5 py-3 text-sm text-ink-3">No concerns found for this student.</p>
                )}
              </section>
              <p className="flex items-start gap-2 rounded-xl border border-line bg-surface-2/50 px-3.5 py-3 text-sm leading-relaxed text-ink-2">
                <Fi name="bulb" className="mt-0.5 text-gold" />
                <span>
                  <strong className="block font-semibold text-ink">Suggested action</strong>
                  {student.recommendation}
                </span>
              </p>
              {student.actionNotes ? (
                <section>
                  <h3 className="eyebrow mb-2">Latest notes</h3>
                  <p className="text-sm leading-relaxed text-ink-2">{student.actionNotes}</p>
                  {student.lastActionDate ? <p className="mt-1 text-xs text-ink-3">Recorded {student.lastActionDate}</p> : null}
                </section>
              ) : null}
            </div>
            <div className={drawerFooterClass}>
              <Button onClick={() => setPlanning({ student })}>
                <Fi name="plus" /> Plan support
              </Button>
            </div>
          </>
        ) : null}
      </SideDrawer>

      {/* Support plan preview */}
      <SideDrawer open={Boolean(plan)} onClose={() => setPlanId(null)} label="Support plan" icon="clipboard-list" labelledBy="ew-plan">
        {plan ? (
          <>
            <div className={drawerBodyClass}>
              <div>
                <Badge tone={PLAN_TONE[plan.status]}>{plan.status}</Badge>
                <h2 id="ew-plan" className="mt-2 text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                  {plan.studentName}
                </h2>
                <p className="text-sm text-ink-3">{plan.strategy}</p>
              </div>
              <DetailList
                rows={[
                  ["Roll number", plan.rollNo],
                  ["Department", plan.department || "General"],
                  ["Lead", plan.facultyLead],
                  ["Follow-up date", shortDate(plan.targetDate)],
                  ["Case ID", plan.id],
                ]}
              />
              <section>
                <h3 className="eyebrow mb-2">Notes</h3>
                <p className="whitespace-pre-line text-sm leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{plan.notes || "No notes were added."}</p>
              </section>
            </div>
            <div className={drawerFooterClass}>
              <Button variant="secondary" className="ui-btn-danger-outline ml-auto" onClick={() => setRemoveId(plan.id)}>
                <Fi name="trash" /> Delete plan
              </Button>
            </div>
          </>
        ) : null}
      </SideDrawer>

      <FormDialog open={planning !== null} onClose={() => setPlanning(null)} title={planning?.student ? `Plan support for ${planning.student.studentName}` : "Add a support plan"} description="Choose the support, who leads it and when to follow up." icon="clipboard-list">
        {planning ? (
          <SupportPlanForm
            student={planning.student}
            students={d.students}
            faculty={d.availableFaculty}
            onClose={() => setPlanning(null)}
            onSaved={(name) => {
              refresh();
              setPlanning(null);
              setStudentId(null);
              show(`Support plan saved for ${name}.`);
            }}
          />
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoveId(null)}
        onConfirm={() => removing && removePlan.mutate(removing.id)}
        busy={removePlan.isPending}
        title="Delete this support plan?"
        body={
          <>
            The plan “{removing?.strategy}” for <strong className="font-semibold text-ink">{removing?.studentName}</strong> will be deleted. This can’t be undone.
          </>
        }
        confirmLabel="Delete plan"
      />
    </div>
  );
};

function ResetButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="secondary" onClick={onClick}>
      <Fi name="rotate-left" /> Reset filters
    </Button>
  );
}

function SupportPlanForm({
  student,
  students,
  faculty,
  onClose,
  onSaved,
}: {
  student: EarlyWarningStudent | null;
  students: EarlyWarningStudent[];
  faculty: string[];
  onClose: () => void;
  onSaved: (studentName: string) => void;
}) {
  const leads = faculty.length ? faculty : ["Department Mentor"];
  const [target, setTarget] = useState(student?.id ?? students[0]?.id ?? "");
  const [strategy, setStrategy] = useState(() => suggestedStrategy(student));
  const [lead, setLead] = useState(leads[0]!);
  const [date, setDate] = useState(() => new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const chosen = student ?? students.find((s) => s.id === target) ?? null;

  const create = useMutation({
    mutationFn: (input: CreateSupportActionInput) => apiFetch("/api/v1/early-warning/interventions", CreateSupportActionInput, { method: "POST", body: input }),
    onSuccess: (created) => onSaved(created.studentName),
  });

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate({ studentId: target, studentName: chosen?.studentName ?? "", strategy, facultyLead: lead, targetDate: date, notes });
      }}
    >
      <div className={dialogBodyClass}>
        {create.isError ? <FormError error={create.error} fallback="Failed to record support plan" /> : null}
        {student ? (
          <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 px-3.5 py-3">
            <PersonAvatar name={student.studentName} size="sm" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium text-ink">{student.studentName}</p>
              <p className="truncate text-xs text-ink-3">
                {student.rollNo} · readiness {student.overallScore}/100
              </p>
            </div>
            <Badge tone={RISK_TONE[student.riskLevel]}>{student.riskLevel}</Badge>
          </div>
        ) : (
          <Field label="Student" htmlFor="ew-target">
            <select id="ew-target" className={inputClass} value={target} onChange={(e) => setTarget(e.target.value)} required>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.studentName} ({s.rollNo}) · {s.riskLevel}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Type of support" htmlFor="ew-strategy">
          <select id="ew-strategy" className={inputClass} value={strategy} onChange={(e) => setStrategy(e.target.value)}>
            {STRATEGIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Faculty lead" htmlFor="ew-lead">
            <select id="ew-lead" className={inputClass} value={lead} onChange={(e) => setLead(e.target.value)} required>
              {leads.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Follow-up date" htmlFor="ew-date">
            <input id="ew-date" type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
        </div>
        <Field label="Notes (optional)" htmlFor="ew-notes" hint={`${notes.length}/500`}>
          <textarea id="ew-notes" rows={4} maxLength={500} className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Topics to cover, weak areas or the next meeting" />
        </Field>
      </div>
      <div className={dialogFooterClass}>
        <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? <Spinner /> : <Fi name="check" />} Save plan
        </Button>
      </div>
    </form>
  );
}
