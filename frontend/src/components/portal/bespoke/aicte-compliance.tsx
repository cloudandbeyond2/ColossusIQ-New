"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api/client";
import { z } from "zod";
import {
  AICTE_COMMITTEE_STATUSES,
  AICTE_MOM_STATUSES,
  AicteActionItem,
  AicteComplianceData,
  CreateAicteActionInput,
  type UpdateAicteCommitteeInput,
  type AicteCommittee,
} from "@/lib/api/schemas";
import { toCsv } from "@/lib/csv";
import { TemplateSkeleton } from "@/components/modules/shared";
import { ConfirmDelete } from "@/components/crud/confirm-delete";
import { ChartCard } from "@/components/charts/chart-card";
import { Fi } from "@/components/ui/icon";
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Progress,
  Spinner,
  inputClass,
  selectFilterClass,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/auth/roles";
import Link from "next/link";

type TabKey = "scorecard" | "departments" | "committees" | "actions";

export function AicteComplianceModule({ role }: { role: Role }) {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<TabKey>("scorecard");
  const [selectedDept, setSelectedDept] = useState<string>("All Departments");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [actionStatusFilter, setActionStatusFilter] = useState<string>("All Statuses");
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [flashMessage, setFlashMessage] = useState<string | null>(null);

  // Modals state
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [showAddActionModal, setShowAddActionModal] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState("Statutory Committees");
  const [newPriority, setNewPriority] = useState<"High" | "Medium" | "Low">("High");
  const [newAssignee, setNewAssignee] = useState("");
  const [newDueDate, setNewDueDate] = useState(() => new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
  const [newNotes, setNewNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const [editing, setEditing] = useState<AicteCommittee | null>(null);
  const [editingPid, setEditingPid] = useState<boolean>(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["aicte-compliance"],
    queryFn: () => apiFetch("/api/v1/aicte-compliance", AicteComplianceData),
    // staff, students and courses change all day, so the ratios are re-read while the page is open
    refetchInterval: 60_000,
  });

  const flash = (message: string) => {
    setFlashMessage(message);
    setTimeout(() => setFlashMessage(null), 4000);
  };

  const committeeMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateAicteCommitteeInput }) =>
      apiFetch(`/api/v1/aicte-compliance/committees/${id}`, z.any(), { method: "PATCH", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["aicte-compliance"] });
      setEditing(null);
      flash("Committee details saved.");
    },
  });

  const pidMutation = useMutation({
    mutationFn: (pid: string) => apiFetch("/api/v1/aicte-compliance/profile", z.any(), { method: "PUT", body: { pid } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["aicte-compliance"] });
      setEditingPid(false);
      flash("AICTE permanent id saved.");
    },
  });

  const deleteActionMutation = useMutation({
    mutationFn: (actionId: string) => apiFetch(`/api/v1/aicte-compliance/actions/${actionId}`, z.any(), { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["aicte-compliance"] });
      setDeleteTarget(null);
      flash("Action removed.");
    },
  });

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refetch();
    setIsRefreshing(false);
    setFlashMessage("Compliance metrics synchronized with live institutional data.");
    setTimeout(() => setFlashMessage(null), 4000);
  };

  // Add Action Mutation
  const addActionMutation = useMutation({
    mutationFn: (input: CreateAicteActionInput) =>
      apiFetch("/api/v1/aicte-compliance/actions", AicteActionItem, {
        method: "POST",
        body: input,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["aicte-compliance"] });
      setShowAddActionModal(false);
      setNewTitle("");
      setNewNotes("");
      setFlashMessage("New AICTE compliance action logged successfully.");
      setTimeout(() => setFlashMessage(null), 4000);
    },
    onError: (err: unknown) => {
      setFormError(err instanceof ApiError ? err.message : "Failed to record compliance action.");
    },
  });

  // Update Action Status Mutation
  const updateStatusMutation = useMutation({
    mutationFn: ({ actionId, status }: { actionId: string; status: "Open" | "In Progress" | "Resolved" }) =>
      apiFetch(`/api/v1/aicte-compliance/actions/${actionId}`, z.any(), {
        method: "PATCH",
        body: { actionId, status },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["aicte-compliance"] });
      setFlashMessage("Action status updated.");
      setTimeout(() => setFlashMessage(null), 3000);
    },
  });

  const handleSubmitAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      setFormError("Action title is required.");
      return;
    }
    const assignee = newAssignee.trim() || (data?.availableFaculty[0] ?? "Principal Office");
    setFormError(null);
    addActionMutation.mutate({
      title: newTitle.trim(),
      category: newCategory,
      priority: newPriority,
      assignedTo: assignee,
      dueDate: newDueDate,
      notes: newNotes.trim(),
    });
  };

  const handleExportCsv = () => {
    if (!data) return;
    const rows: unknown[][] = [
      ["AICTE Compliance Evaluation Report", data.college.name, `PID: ${data.college.pid}`, `AY: ${data.academicYear}`],
      [],
      ["Norm ID", "Category", "Norm Name", "Requirement", "Actual Value", "Score (%)", "Status", "Notes"],
      ...data.norms.map((n) => [
        n.id,
        n.category,
        n.name,
        n.normRequirement,
        n.actualValue,
        `${n.score}%`,
        n.status,
        n.deficiencyNotes,
      ]),
      [],
      ["Department", "Enrolled Students", "Teaching Faculty", "Dept FSR", "Cadre (Prof / Assoc / Asst)", "Courses", "Labs", "Status"],
      ...data.departments.map((d) => [
        d.department,
        d.studentsCount,
        d.facultyCount,
        d.fsrRatio,
        `${d.professors} Prof / ${d.assocProfessors} Assoc / ${d.asstProfessors} Asst`,
        d.coursesCount,
        d.labCoursesCount,
        d.status,
      ]),
    ];

    const csvContent = toCsv(rows);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `aicte-compliance-report-${data.college.code}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const filteredDepartments = useMemo(() => {
    if (!data) return [];
    return data.departments.filter((d) => {
      if (selectedDept !== "All Departments" && d.department !== selectedDept) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (!d.department.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [data, selectedDept, searchQuery]);

  const filteredActions = useMemo(() => {
    if (!data) return [];
    return data.actions.filter((a) => {
      if (actionStatusFilter !== "All Statuses" && a.status !== actionStatusFilter) return false;
      return true;
    });
  }, [data, actionStatusFilter]);

  if (isLoading) {
    return <TemplateSkeleton />;
  }

  if (error || !data) {
    return (
      <EmptyState
        title="Could not load AICTE Compliance Data"
        body={error instanceof ApiError ? error.message : "An unexpected error occurred while fetching institutional compliance metrics."}
        action={<Button onClick={() => void refetch()}>Try Again</Button>}
      />
    );
  }

  return (
    <div className="@container space-y-4 pb-6 [overflow-wrap:anywhere]">
      {flashMessage && (
        <div className="flex items-center justify-between rounded-lg border border-brand/20 bg-brand-soft px-4 py-3 text-sm font-medium text-brand">
          <div className="flex items-center gap-2">
            <Fi name="check" className="h-4 w-4 shrink-0 text-brand" />
            <span>{flashMessage}</span>
          </div>
          <button
            aria-label="Dismiss message"
            onClick={() => setFlashMessage(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold text-ink">{data.college.name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
            <span>AY {data.academicYear}</span>
            <span>PID {data.college.pid}{!data.pidRecorded && " (reference)"}</span>
            {data.canManage && (
              <button type="button" onClick={() => setEditingPid(true)} className="font-medium text-brand hover:underline">
                {data.pidRecorded ? "Change AICTE ID" : "Enter AICTE ID"}
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="grow gap-1.5"
          >
            {isRefreshing ? (
              <Spinner className="h-3.5 w-3.5" />
            ) : (
              <Fi name="refresh" className="h-3.5 w-3.5" />
            )}
            <span>Refresh</span>
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleExportCsv}
            className="grow gap-1.5"
          >
            <Fi name="download" className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </Button>

          {data.canManage && (
            <Button
              size="sm"
              onClick={() => setShowAddActionModal(true)}
              className="grow gap-1.5"
            >
              <Fi name="plus" className="h-3.5 w-3.5" />
              <span>Log Action</span>
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 @min-[50rem]:grid-cols-4">
        {data.kpis.map((kpi) => {
          const isIndex = kpi.label === "AICTE Compliance Index";
          const icon = isIndex ? "shield-check" : kpi.label === "Teaching Faculty" ? "users"
            : kpi.label === "Statutory Committees" ? "clipboard-list" : "chart-pie";
          return (
            <Card key={kpi.label} className={cn("p-3 @3xl:p-4", isIndex && "border-transparent bg-brand-gradient text-white")}>
              <div className={cn("flex items-center justify-between gap-2 text-xs font-medium", isIndex ? "text-indigo-100" : "text-ink-2")}>
                <span>{isIndex ? "Compliance index" : kpi.label}</span>
                <Fi name={icon} className={cn("text-base @max-2xl:hidden!", isIndex ? "text-[#ffdc88]" : "text-brand")} />
              </div>
              <div className={cn("my-1.5 text-2xl font-semibold tracking-tight tabular-nums", !isIndex && "text-ink")}>
                {kpi.value.replace(/ Constituted$/, "")}
                {kpi.value.endsWith(" Constituted") && <span className="ml-1 text-xs font-normal tracking-normal text-ink-2">constituted</span>}
              </div>
              {isIndex ? (
                <Badge tone={data.overallStatus === "Compliant" ? "teal" : data.overallStatus === "Action Required" ? "amber" : "rose"}>
                  {data.overallStatus}
                </Badge>
              ) : kpi.delta && (
                <p className={cn("text-xs", kpi.tone === "teal" ? "text-teal" : kpi.tone === "amber" ? "text-amber" : kpi.tone === "rose" ? "text-rose" : "text-ink-2")}>{kpi.delta}</p>
              )}
            </Card>
          );
        })}
      </div>

      <div role="tablist" aria-label="Compliance sections" className="grid grid-cols-2 gap-1 rounded-2xl border border-line bg-surface p-1 @3xl:grid-cols-4">
        {[
          { key: "scorecard", label: "Scorecard", icon: "shield-check" },
          { key: "departments", label: "Departments", icon: "grid", count: data.departments.length },
          { key: "committees", label: "Committees & disclosures", icon: "users" },
          { key: "actions", label: "Action plan", icon: "list-check", count: data.actions.length },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.key as TabKey)}
              className={cn("flex items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-xs font-medium transition-colors @5xl:text-sm",
                isActive ? "bg-brand-gradient text-white shadow-sm" : "text-ink-2 hover:bg-surface-2 hover:text-ink")}
            >
              <Fi name={tab.icon} className="@max-lg:hidden!" />
              {tab.label}
              {tab.count != null && <span className={cn("rounded-full px-1.5 text-xs", isActive ? "bg-white/20" : "bg-surface-2")}>{tab.count}</span>}
            </button>
          );
        })}
      </div>

      {activeTab === "scorecard" && (
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <h3 className="border-b border-line bg-surface-2/70 px-4 py-3 text-sm font-semibold text-ink">Standards assessment</h3>
            <div className="divide-y divide-line">
              {data.norms.map((norm) => (
                <div key={norm.id} className="grid items-center gap-3 p-4 @3xl:grid-cols-[minmax(0,1fr)_10rem]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-ink">{norm.name}</h4>
                      <Badge tone={norm.status === "Compliant" ? "teal" : norm.status === "Needs Attention" ? "amber" : "rose"}>
                        {norm.status}
                      </Badge>
                      <span className="text-xs text-ink-3">{norm.category}</span>
                    </div>
                    <div className="mt-2 grid gap-2 text-xs text-ink-2 @xl:grid-cols-2">
                      <p><span className="font-medium text-ink">Required</span> · {norm.normRequirement}</p>
                      <p><span className="font-medium text-ink">Recorded</span> · {norm.actualValue}</p>
                    </div>
                    {norm.deficiencyNotes && <p className="mt-1.5 text-xs text-ink-2">{norm.deficiencyNotes}</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <Progress label={norm.name} value={norm.score} tone={norm.score >= 85 ? "teal" : norm.score >= 70 ? "amber" : "rose"} />
                    <span className="min-w-11 text-right text-sm font-semibold tabular-nums text-ink">{norm.score}%</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 @3xl:grid-cols-2">
            <Card className="border-line">
              <div className="flex items-center gap-2 border-b border-line px-5 pt-5 pb-3">
                <Fi name="check" className="h-4 w-4 text-emerald-500" />
                <h3 className="font-semibold text-ink">Strengths</h3>
              </div>
              <CardBody className="p-4">
                <ul className="space-y-2.5 text-sm text-ink-2">
                  {data.strengths.map((str, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                      <span>{str}</span>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>

            <Card className="border-line">
              <div className="flex items-center gap-2 border-b border-line px-5 pt-5 pb-3">
                <Fi name="triangle-warning" className="h-4 w-4 text-amber-500" />
                <h3 className="font-semibold text-ink">Audit observations</h3>
              </div>
              <CardBody className="p-4">
                <ul className="space-y-2.5 text-sm text-ink-2">
                  {data.deficiencies.map((def, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                      <span>{def}</span>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          </div>
          <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-2">
            <ChartCard spec={data.complianceDistribution} />
            <ChartCard spec={data.departmentComparison} />
          </div>
        </div>
      )}

      {/* TAB 2: DEPARTMENT BREAKDOWN */}
      {activeTab === "departments" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 @3xl:flex-row @3xl:items-center @3xl:justify-between">
            <div className="relative min-w-0 flex-1 @3xl:max-w-xs">
              <Fi
                name="search"
                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-2"
              />
              <input
                type="text"
                aria-label="Search departments"
                placeholder="Search departments…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={cn(inputClass, "pl-10! text-sm")}
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-ink-2">Department:</span>
              <select
                aria-label="Department"
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className={cn(selectFilterClass, "min-w-0 max-w-full truncate text-sm")}
              >
                <option value="All Departments">All departments</option>
                {data.departments.map((d) => (
                  <option key={d.department} value={d.department}>
                    {d.department}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 @3xl:grid-cols-2 @min-[72rem]:grid-cols-3">
            {filteredDepartments.map((dept, i) => (
              <Card key={i} className="border-line transition-shadow hover:shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-5 pt-5 pb-3">
                  <h4 className="font-semibold text-ink">{dept.department}</h4>
                  <Badge
                    tone={dept.status === "Compliant" ? "teal" : "amber"}
                  >
                    {dept.status}
                  </Badge>
                </div>
                <CardBody className="space-y-3 p-4 text-xs">
                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-surface-2 p-2.5">
                    <div>
                      <div className="text-ink-2">Enrolled Students</div>
                      <div className="text-base font-bold text-ink">{dept.studentsCount}</div>
                    </div>
                    <div>
                      <div className="text-ink-2">Teaching Faculty</div>
                      <div className="text-base font-bold text-ink">{dept.facultyCount}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                    <span className="text-ink-2">Faculty–student ratio</span>
                    <span className="font-semibold text-ink">{dept.fsrRatio}</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                    <span className="text-ink-2">Faculty mix</span>
                    <span className="font-medium text-ink">
                      {dept.professors} Prof · {dept.assocProfessors} Assoc · {dept.asstProfessors} Asst
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span className="text-ink-2">Courses & labs</span>
                    <span className="font-medium text-ink">
                      {dept.coursesCount} Courses ({dept.labCoursesCount} Labs)
                    </span>
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>

          {filteredDepartments.length === 0 && (
            <EmptyState
              title="No Departments Match Filter"
              body="Try clearing your search query or selecting All Departments."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSelectedDept("All Departments");
                    setSearchQuery("");
                  }}
                >
                  Clear Filters
                </Button>
              }
            />
          )}
        </div>
      )}

      {/* TAB 3: STATUTORY COMMITTEES & MANDATORY DISCLOSURES */}
      {activeTab === "committees" && (
        <div className="space-y-6">
          {/* Mandatory Public Disclosure Card */}
          <Card className="border-brand/20 bg-brand-soft/40">
            <CardBody className="p-5">
              <div className="flex flex-col gap-3 @3xl:flex-row @3xl:items-center @3xl:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Fi name="globe" className="h-4 w-4 text-brand" />
                    <h4 className="font-semibold text-ink">Mandatory disclosure</h4>
                    {(() => {
                      const d = data.norms.find((n) => n.id === "NORM-DISCLOSURE");
                      return d ? (
                        <Badge tone={d.status === "Compliant" ? "teal" : d.status === "Needs Attention" ? "amber" : "rose"}>
                          Profile {d.score}% complete
                        </Badge>
                      ) : null;
                    })()}
                  </div>
                  <p className="mt-1 text-xs text-ink-2">
                    Approved programmes, faculty, grievances and fees.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href={data.mandatoryDisclosureUrl}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 rounded-md bg-brand-gradient px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90"
                  >
                    <span>View disclosure</span>
                    <Fi name="arrow-up-right" className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </CardBody>
          </Card>

          {/* 6 Statutory Committees */}
          <div className="grid grid-cols-1 gap-4 @3xl:grid-cols-2 @min-[72rem]:grid-cols-3">
            {data.committees.map((comm) => (
              <Card key={comm.id} className="border-line">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line px-5 pt-5 pb-3">
                  <div>
                    <h4 className="font-semibold text-ink">{comm.name}</h4>
                    <span className="text-xs text-ink-2">{comm.id}</span>
                  </div>
                  <Badge tone={comm.status === "Constituted & Active" ? "teal" : comm.status === "Pending Reconstitution" ? "amber" : comm.status === "Not Constituted" ? "rose" : "neutral"}>
                    {comm.status}
                  </Badge>
                </div>
                <CardBody className="space-y-2.5 p-4 text-xs">
                  <p className="line-clamp-2 text-ink-2">{comm.mandate}</p>

                  <div className="border-t border-line pt-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-ink-2">Chairperson</span>
                      <span className="text-right font-semibold text-ink">
                        {comm.chairperson || (comm.suggestedChairperson ? `Not assigned (suggest ${comm.suggestedChairperson})` : "Not assigned")}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-ink-2">Members</span>
                    <span className="font-medium text-ink">{comm.recorded ? String(comm.membersCount) : "—"}</span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-ink-2">Last meeting</span>
                    <span className={cn("font-medium", comm.meetingOverdue ? "text-amber-600 dark:text-amber-400" : "text-ink")}>
                      {comm.lastMeetingDate ? new Date(`${comm.lastMeetingDate}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "None recorded"}
                      {comm.meetingOverdue && " · over a year ago"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
                    <span className="text-ink-2">Meeting minutes</span>
                    <span className={cn("font-semibold", comm.momStatus === "Certified by Principal" ? "text-emerald-600 dark:text-emerald-400" : comm.momStatus === "Pending" ? "text-amber-600 dark:text-amber-400" : "text-ink-2")}>
                      {comm.momStatus}
                    </span>
                  </div>

                  {data.canManage && (
                    <div className="border-t border-line pt-2.5">
                      <Button variant="secondary" size="sm" className="w-full gap-1.5" onClick={() => setEditing(comm)}>
                        <Fi name="pencil" className="h-3.5 w-3.5" />
                        <span>{comm.recorded ? "Update details" : "Record committee"}</span>
                      </Button>
                    </div>
                  )}
                </CardBody>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: COMPLIANCE ACTIONS TRACKER */}
      {activeTab === "actions" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 @3xl:flex-row @3xl:items-center @3xl:justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-ink-2">Status</span>
              <select
                aria-label="Filter by status"
                value={actionStatusFilter}
                onChange={(e) => setActionStatusFilter(e.target.value)}
                className={cn(selectFilterClass, "min-w-0 max-w-full truncate text-sm")}
              >
                <option value="All Statuses">All Statuses</option>
                <option value="Open">Open</option>
                <option value="In Progress">In Progress</option>
                <option value="Resolved">Resolved</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-ink-2">
                {data.actionSummary.open} open · {data.actionSummary.inProgress} in progress · {data.actionSummary.resolved} resolved
                {data.actionSummary.overdue > 0 && <strong className="ml-1 text-rose-600 dark:text-rose-400">· {data.actionSummary.overdue} overdue</strong>}
              </span>
            </div>
          </div>

          <Card className="border-line">
            <div className="divide-y divide-line overflow-hidden">
              {filteredActions.map((act) => (
                <div key={act.id} className="p-4 transition-colors hover:bg-surface-2/20">
                  <div className="flex flex-col gap-3 @3xl:flex-row @3xl:items-center @3xl:justify-between">
                    <div className="max-w-xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">{act.title}</span>
                        <Badge
                          tone={act.priority === "High" ? "rose" : act.priority === "Medium" ? "amber" : "neutral"}
                        >
                          {act.priority} Priority
                        </Badge>
                        <span className="text-xs text-ink-2">({act.category})</span>
                      </div>
                      <p className="mt-1 text-xs text-ink-2">{act.notes}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-ink-2">
                        <span>
                          <strong className="text-ink">Assigned to:</strong> {act.assignedTo}
                        </span>
                        <span className={act.overdue ? "text-rose-600 dark:text-rose-400" : undefined}>
                          <strong className={act.overdue ? undefined : "text-ink"}>Due:</strong> {act.dueDate}
                          {act.overdue && " · overdue"}
                        </span>
                        {act.status === "Resolved" && act.resolvedAt && (
                          <span>
                            <strong className="text-ink">Resolved:</strong> {act.resolvedAt}
                          </span>
                        )}
                        {act.createdBy && (
                          <span>
                            <strong className="text-ink">Logged by:</strong> {act.createdBy}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {data.canManage && (
                        <button
                          type="button"
                          title="Remove action"
                          aria-label={`Remove ${act.title}`}
                          disabled={deleteActionMutation.isPending}
                          onClick={() => {
                            deleteActionMutation.reset();
                            setDeleteTarget({ id: act.id, title: act.title });
                          }}
                          className="rounded p-1.5 text-ink-2 hover:bg-surface-2 hover:text-rose-600"
                        >
                          <Fi name="trash" className="h-4 w-4" />
                        </button>
                      )}
                      <select
                        disabled={!data.canManage || updateStatusMutation.isPending}
                        aria-label={`Status for ${act.title}`}
                        value={act.status}
                        onChange={(e) =>
                          updateStatusMutation.mutate({
                            actionId: act.id,
                            status: e.target.value as "Open" | "In Progress" | "Resolved",
                          })
                        }
                        className={cn(
                          inputClass,
                          "w-auto text-xs font-medium",
                          act.status === "Resolved"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : act.status === "In Progress"
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-ink"
                        )}
                      >
                        <option value="Open">Open</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Resolved">Resolved</option>
                      </select>
                    </div>
                  </div>
                </div>
              ))}

              {filteredActions.length === 0 && (
                <div className="p-8 text-center text-xs text-ink-2">
                  {data.actions.length === 0
                    ? "No compliance actions recorded yet."
                    : "No actions match this status."}
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      <ConfirmDelete
        open={data.canManage && deleteTarget !== null}
        recordName={deleteTarget?.title ?? ""}
        singular="Compliance action"
        busy={deleteActionMutation.isPending}
        error={deleteActionMutation.error instanceof ApiError ? deleteActionMutation.error.message : deleteActionMutation.error ? "Could not delete this action. Please try again." : null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteActionMutation.mutate(deleteTarget.id);
        }}
      />

      {editing && (
        <CommitteeModal
          key={editing.id}
          committee={editing}
          faculty={data.availableFaculty}
          saving={committeeMutation.isPending}
          error={committeeMutation.error instanceof ApiError ? committeeMutation.error.message : committeeMutation.error ? "Could not save the committee." : null}
          onClose={() => {
            committeeMutation.reset();
            setEditing(null);
          }}
          onSave={(input) => committeeMutation.mutate({ id: editing.id, input })}
        />
      )}

      {editingPid && (
        <PidModal
          current={data.pidRecorded ? data.college.pid : ""}
          saving={pidMutation.isPending}
          error={pidMutation.error instanceof ApiError ? pidMutation.error.message : pidMutation.error ? "Could not save the AICTE id." : null}
          onClose={() => {
            pidMutation.reset();
            setEditingPid(false);
          }}
          onSave={(pid) => pidMutation.mutate(pid)}
        />
      )}

      {/* Log Action Modal */}
      {showAddActionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <Card className="max-h-[90dvh] w-full max-w-md overflow-y-auto border-line shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 pt-5 pb-3">
              <h3 className="font-semibold text-ink">Log action</h3>
              <button
                onClick={() => setShowAddActionModal(false)}
                className="text-ink-2 hover:text-ink"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmitAction}>
              <CardBody className="space-y-4 p-5 text-xs">
                {formError && (
                  <div className="rounded border border-rose/20 bg-rose-soft p-2.5 text-rose">
                    {formError}
                  </div>
                )}

                <div>
                  <label className="mb-1 block font-medium text-ink">Action Title</label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Schedule Bi-Annual Anti-Ragging Committee Meeting"
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
                  <div>
                    <label className="mb-1 block font-medium text-ink">Category</label>
                    <select
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value)}
                      className={cn(inputClass, "w-full text-xs")}
                    >
                      <option value="Statutory Committees">Statutory Committees</option>
                      <option value="Faculty & Cadre">Faculty & Cadre</option>
                      <option value="Infrastructure & Labs">Infrastructure & Labs</option>
                      <option value="Mandatory Disclosures">Mandatory Disclosures</option>
                      <option value="Curriculum & Approval">Curriculum & Approval</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block font-medium text-ink">Priority</label>
                    <select
                      value={newPriority}
                      onChange={(e) => setNewPriority(e.target.value as "High" | "Medium" | "Low")}
                      className={cn(inputClass, "w-full text-xs")}
                    >
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-medium text-ink">Assignee / Lead</label>
                  <select
                    value={newAssignee}
                    onChange={(e) => setNewAssignee(e.target.value)}
                    className={cn(inputClass, "w-full text-xs")}
                  >
                    <option value="">Select Faculty Lead or Office...</option>
                    <option value="Principal Office">Principal Office</option>
                    {data.availableFaculty.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-medium text-ink">Target Due Date</label>
                  <input
                    type="date"
                    value={newDueDate}
                    onChange={(e) => setNewDueDate(e.target.value)}
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                </div>

                <div>
                  <label className="mb-1 block font-medium text-ink">Notes / Scope</label>
                  <textarea
                    rows={3}
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder="Details on requirements and deliverables..."
                    className={cn(inputClass, "w-full text-xs")}
                  />
                </div>
              </CardBody>

              <div className="flex items-center justify-end gap-2 border-t border-line p-4">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowAddActionModal(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={addActionMutation.isPending}
                >
                  {addActionMutation.isPending ? <Spinner className="size-3.5" /> : "Save Action"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}

function CommitteeModal({
  committee,
  faculty,
  saving,
  error,
  onClose,
  onSave,
}: {
  committee: AicteCommittee;
  faculty: string[];
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (input: UpdateAicteCommitteeInput) => void;
}) {
  const [status, setStatus] = useState<UpdateAicteCommitteeInput["status"]>(
    (AICTE_COMMITTEE_STATUSES as readonly string[]).includes(committee.status) ? (committee.status as UpdateAicteCommitteeInput["status"]) : "Constituted & Active"
  );
  const [chairperson, setChairperson] = useState(committee.chairperson || committee.suggestedChairperson);
  const [members, setMembers] = useState(String(committee.recorded ? committee.membersCount : 5));
  const [lastMeeting, setLastMeeting] = useState(committee.lastMeetingDate);
  const [mom, setMom] = useState<UpdateAicteCommitteeInput["momStatus"]>(
    (AICTE_MOM_STATUSES as readonly string[]).includes(committee.momStatus) ? (committee.momStatus as UpdateAicteCommitteeInput["momStatus"]) : "Pending"
  );
  const [problem, setProblem] = useState<string | null>(null);
  const listId = `aicte-faculty-${committee.id}`;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const count = Number(members);
    if (chairperson.trim().length < 2) return setProblem("Name the chairperson or lead.");
    if (!Number.isInteger(count) || count < 0 || count > 60) return setProblem("Members must be a whole number from 0 to 60.");
    if (lastMeeting && lastMeeting > new Date().toISOString().slice(0, 10)) return setProblem("The last meeting cannot be in the future.");
    setProblem(null);
    onSave({ status, chairperson: chairperson.trim(), membersCount: count, lastMeetingDate: lastMeeting, momStatus: mom });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <Card className="max-h-[90dvh] w-full max-w-md overflow-y-auto border-line shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 pt-5 pb-3">
          <div>
            <h3 className="font-semibold text-ink">{committee.name}</h3>
            <p className="text-xs text-ink-2">{committee.id}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-ink-2 hover:text-ink">
            ✕
          </button>
        </div>
        <form onSubmit={submit}>
          <CardBody className="space-y-4 p-5 text-xs">
            {(problem || error) && <div className="rounded border border-rose/20 bg-rose-soft p-2.5 text-rose">{problem ?? error}</div>}

            <div>
              <label className="mb-1 block font-medium text-ink">Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as UpdateAicteCommitteeInput["status"])} className={cn(inputClass, "w-full text-xs")}>
                {AICTE_COMMITTEE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-medium text-ink">Chairperson / lead</label>
              <input list={listId} value={chairperson} onChange={(e) => setChairperson(e.target.value)} maxLength={120} className={cn(inputClass, "w-full text-xs")} placeholder="Pick a faculty member or type a name" />
              <datalist id={listId}>
                {faculty.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium text-ink">Members</label>
                <input type="number" min={0} max={60} value={members} onChange={(e) => setMembers(e.target.value)} className={cn(inputClass, "w-full text-xs")} />
              </div>
              <div>
                <label className="mb-1 block font-medium text-ink">Last meeting</label>
                <input type="date" value={lastMeeting} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setLastMeeting(e.target.value)} className={cn(inputClass, "w-full text-xs")} />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium text-ink">Meeting minutes (MoM)</label>
              <select value={mom} onChange={(e) => setMom(e.target.value as UpdateAicteCommitteeInput["momStatus"])} className={cn(inputClass, "w-full text-xs")}>
                {AICTE_MOM_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </CardBody>
          <div className="flex items-center justify-end gap-2 border-t border-line p-4">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? <Spinner className="size-3.5" /> : "Save committee"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

function PidModal({
  current,
  saving,
  error,
  onClose,
  onSave,
}: {
  current: string;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (pid: string) => void;
}) {
  const [pid, setPid] = useState(current);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <Card className="max-h-[90dvh] w-full max-w-sm overflow-y-auto border-line shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 pt-5 pb-3">
          <h3 className="font-semibold text-ink">AICTE permanent ID</h3>
          <button onClick={onClose} aria-label="Close" className="text-ink-2 hover:text-ink">
            ✕
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave(pid.trim());
          }}
        >
          <CardBody className="space-y-3 p-5 text-xs">
            {error && <div className="rounded border border-rose/20 bg-rose-soft p-2.5 text-rose">{error}</div>}
            <label className="block font-medium text-ink" htmlFor="aicte-pid">
              Permanent id from your AICTE approval letter
            </label>
            <input id="aicte-pid" value={pid} onChange={(e) => setPid(e.target.value)} maxLength={40} placeholder="e.g. 1-9321458921" className={cn(inputClass, "w-full text-xs")} />
            <p className="text-ink-2">Leave it empty to go back to the reference derived from the college code.</p>
          </CardBody>
          <div className="flex items-center justify-end gap-2 border-t border-line p-4">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? <Spinner className="size-3.5" /> : "Save"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
