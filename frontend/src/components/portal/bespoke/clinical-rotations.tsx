"use client";

import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  Award,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Filter,
  Plus,
  Search,
  ShieldCheck,
  Stethoscope,
  User,
  X,
  Download,
} from "@/components/ui/fi-icons";
import type { ClinicalCase } from "@/lib/api/mock/clinical-data";
import type { Role } from "@/lib/auth/roles";
import { apiFetch } from "@/lib/api/client";
import { loadRecordPages } from "@/lib/api/record-pages";
import { LoadError } from "@/components/ui/load-error";
import {
  Badge,
  Button,
  Card,
  inputClass,
  LinkButton,
} from "@/components/ui/primitives";
import { downloadCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { DialogLayer, Toast, useToast } from "./portal-kit";

type StudentTab = "active" | "competencies" | "roadmap" | "attendance";

interface RotationEntry {
  id: string;
  department: string;
  unit: string;
  duration: string;
  dates: string;
  supervisor: string;
  attendance: number;
  totalDays: number;
  attendedDays: number;
  competenciesCertified: number;
  competenciesRequired: number;
  status: "Completed" | "Ongoing" | "Scheduled" | "Extended";
  clinicalFocus: string;
}

const EMPTY_POSTING: RotationEntry = {
  id: "ROT-NONE",
  department: "No posting",
  unit: "-",
  duration: "-",
  dates: "-",
  supervisor: "-",
  attendance: 0,
  totalDays: 0,
  attendedDays: 0,
  competenciesCertified: 0,
  competenciesRequired: 0,
  status: "Scheduled",
  clinicalFocus: "-",
};

interface ProcedureSkill {
  id: string;
  name: string;
  code: string;
  level: "Shows How" | "Performs";
  status: "Certified" | "Pending Review" | "Rejected";
  certifier?: string;
  date?: string;
  notes?: string;
  studentName?: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-21" -> "21 Oct 2026"; anything else is shown as given. */
function fmtDay(v: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  if (!m) return v ? String(v) : "-";
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? ""} ${m[1]}`;
}

function weeksBetween(a: unknown, b: unknown): string {
  const s = Date.parse(String(a ?? ""));
  const e = Date.parse(String(b ?? ""));
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return "-";
  const weeks = Math.max(1, Math.ceil((Math.round((e - s) / 86400000) + 1) / 7));
  return `${weeks} Week${weeks > 1 ? "s" : ""}`;
}

export function ClinicalRotationsModule({ role }: { role?: Role }) {
  const isFacultyOrAdmin = role === "faculty" || role === "hod" || role === "institution" || role === "admin";
  const [activeTab, setActiveTab] = useState<StudentTab>("active");
  const [caseModalOpen, setCaseModalOpen] = useState(false);
  const [procedureModalOpen, setProcedureModalOpen] = useState(false);
  const [newPatient, setNewPatient] = useState({ bed: "", name: "", age: "", diagnosis: "", complaints: "", faculty: "" });
  const [newProcedure, setNewProcedure] = useState({ code: "", name: "", level: "Performs", notes: "", supervisor: "" });
  const [viewingSkillNotes, setViewingSkillNotes] = useState<ProcedureSkill | null>(null);
  const { toast, show, dismiss } = useToast();

  // ── 1. Fetch Dynamic Rotations Records from API ──
  const { data: apiData, isLoading: isApiLoading, error: rotationError, refetch: retryRotations } = useQuery({
    queryKey: ["records", "rotations"],
    queryFn: ({ signal }) => loadRecordPages("rotations", signal),
  });

  const qc = useQueryClient();

  // ── 2. Live Patient Cases via API ──
  const { data: casesData } = useQuery({
    queryKey: ["clinical", "cases"],
    queryFn: () => apiFetch("/api/v1/clinical/cases", z.any()),
  });
  const caseList: ClinicalCase[] = useMemo(() => casesData?.cases ?? [], [casesData]);

  // ── 3. Live Procedural Skills via API ──
  const { data: dopsData } = useQuery({
    queryKey: ["clinical", "dops"],
    queryFn: () => apiFetch("/api/v1/clinical/dops", z.any()),
  });
  const skillsList: ProcedureSkill[] = useMemo(() => dopsData?.skills ?? [], [dopsData]);

  const createCaseMutation = useMutation({
    mutationFn: (data: Pick<ClinicalCase, "bed" | "patient" | "diagnosis" | "complaints" | "faculty">) =>
      apiFetch("/api/v1/clinical/cases", z.any(), {
        method: "POST",
        body: data,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clinical", "cases"] });
      showToast("Case sheet logged and submitted for faculty verification!");
      setCaseModalOpen(false);
      setNewPatient({ bed: "", name: "", age: "", diagnosis: "", complaints: "", faculty: "" });
    },
  });

  const approveCaseMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch("/api/v1/clinical/cases/approve", z.any(), {
        method: "POST",
        body: { id },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clinical", "cases"] });
      showToast("Case sheet verified and approved in logbook!");
    },
  });

  const submitDopsMutation = useMutation({
    mutationFn: (data: typeof newProcedure) =>
      apiFetch("/api/v1/clinical/dops/submit", z.any(), {
        method: "POST",
        body: data,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clinical", "dops"] });
      showToast("DOPS skill submitted to supervisor for digital sign-off!");
      setProcedureModalOpen(false);
      setNewProcedure({ code: "", name: "", level: "Performs", notes: "", supervisor: "" });
    },
  });

  const approveDopsMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch("/api/v1/clinical/dops/approve", z.any(), {
        method: "POST",
        body: { id },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clinical", "dops"] });
      showToast("DOPS skill signed off and certified!");
    },
  });

  const rejectCaseMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch("/api/v1/clinical/cases/reject", z.any(), { method: "POST", body: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clinical", "cases"] });
      showToast("Case sheet returned as rejected.");
    },
  });

  const rejectDopsMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch("/api/v1/clinical/dops/reject", z.any(), { method: "POST", body: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["clinical", "dops"] });
      showToast("DOPS skill returned as rejected.");
    },
  });

  const showToast = (msg: string) => {
    show(msg);
  };

  // ── 4. Compute Dynamic Rotation Roadmap ──
  const roadmap: RotationEntry[] = useMemo(() => {
    if (apiData?.items && apiData.items.length > 0) {
      // Map live API records
      return apiData.items.map((item, i) => {
        const isScheduled = item.status === "Scheduled";
        const att = isScheduled ? 0 : (typeof item.attendance === "number" ? item.attendance : 0);
        const total = typeof item.totalDays === "number" ? item.totalDays : 0;
        const attended = typeof item.attendedDays === "number" ? item.attendedDays : 0;
        const signed = isScheduled ? 0 : (typeof item.competenciesSigned === "number" ? item.competenciesSigned : 0);
        return {
          id: String(item.id || `ROT-${1001 + i}`),
          department: String(item.department || "-"),
          unit: String(item.unit || "-"),
          duration: weeksBetween(item.startDate, item.endDate),
          dates: item.startDate && item.endDate ? `${fmtDay(item.startDate)} - ${fmtDay(item.endDate)}` : "-",
          supervisor: String(item.supervisor || "-"),
          attendance: att,
          totalDays: total,
          attendedDays: attended,
          competenciesCertified: signed,
          competenciesRequired: typeof item.competenciesRequired === "number" ? item.competenciesRequired : 0,
          status: item.status === "Scheduled" || item.status === "Completed" || item.status === "Extended" ? item.status : "Ongoing",
          clinicalFocus: String(item.remarks || ""),
        };
      });
    }
    return [];
  }, [apiData]);

  // Active ongoing posting
  const activePosting = useMemo(() => {
    return roadmap.find((r) => r.status === "Ongoing") ?? roadmap[0] ?? EMPTY_POSTING;
  }, [roadmap]);

  // Cases and skills waiting for a doctor's sign-off
  const pendingSignoffs = useMemo(
    () =>
      caseList.filter((c: { status?: string }) => c.status === "Pending").length +
      skillsList.filter((x) => x.status === "Pending Review").length,
    [caseList, skillsList],
  );

  // Dynamic count of DOPS certified
  const totalCertifiedSkills = useMemo(() => {
    return skillsList.filter((s) => s.status === "Certified").length;
  }, [skillsList]);

  // ── Tab 1: Cases Search, Filter, Pagination ──
  const [caseSearch, setCaseSearch] = useState("");
  const [caseStatusFilter, setCaseStatusFilter] = useState("all");
  const [casePage, setCasePage] = useState(1);
  const CASE_PAGE_SIZE = 10;

  const filteredCases = useMemo(() => {
    return caseList.filter((c) => {
      const q = caseSearch.toLowerCase().trim();
      const matchesQ =
        !q ||
        c.patient?.toLowerCase().includes(q) ||
        c.diagnosis?.toLowerCase().includes(q) ||
        c.bed?.toLowerCase().includes(q) ||
        c.studentName?.toLowerCase().includes(q);
      const matchesStatus =
        caseStatusFilter === "all" ||
        c.status?.toLowerCase() === caseStatusFilter.toLowerCase();
      return matchesQ && matchesStatus;
    });
  }, [caseList, caseSearch, caseStatusFilter]);

  const totalCasePages = Math.max(1, Math.ceil(filteredCases.length / CASE_PAGE_SIZE));
  const paginatedCases = useMemo(() => {
    const start = (casePage - 1) * CASE_PAGE_SIZE;
    return filteredCases.slice(start, start + CASE_PAGE_SIZE);
  }, [filteredCases, casePage]);

  // ── Tab 2: DOPS Search, Filter, Pagination ──
  const [dopsSearch, setDopsSearch] = useState("");
  const [dopsStatusFilter, setDopsStatusFilter] = useState("all");
  const [dopsPage, setDopsPage] = useState(1);
  const DOPS_PAGE_SIZE = 4;

  const filteredSkills = useMemo(() => {
    return skillsList.filter((s) => {
      const q = dopsSearch.toLowerCase().trim();
      const matchesQ =
        !q ||
        s.name?.toLowerCase().includes(q) ||
        s.code?.toLowerCase().includes(q) ||
        s.certifier?.toLowerCase().includes(q);
      const matchesStatus =
        dopsStatusFilter === "all" ||
        s.status?.toLowerCase() === dopsStatusFilter.toLowerCase();
      return matchesQ && matchesStatus;
    });
  }, [skillsList, dopsSearch, dopsStatusFilter]);

  const totalDopsPages = Math.max(1, Math.ceil(filteredSkills.length / DOPS_PAGE_SIZE));
  const paginatedSkills = useMemo(() => {
    const start = (dopsPage - 1) * DOPS_PAGE_SIZE;
    return filteredSkills.slice(start, start + DOPS_PAGE_SIZE);
  }, [filteredSkills, dopsPage]);

  // ── Tab 3: Roster Search, Filter, Pagination ──
  const [rosterSearch, setRosterSearch] = useState("");
  const [rosterStatusFilter, setRosterStatusFilter] = useState("all");
  const [rosterPage, setRosterPage] = useState(1);
  const ROSTER_PAGE_SIZE = 2;

  const filteredRoadmap = useMemo(() => {
    return roadmap.filter((r) => {
      const q = rosterSearch.toLowerCase().trim();
      const matchesQ =
        !q ||
        r.department?.toLowerCase().includes(q) ||
        r.unit?.toLowerCase().includes(q) ||
        r.supervisor?.toLowerCase().includes(q);
      const matchesStatus =
        rosterStatusFilter === "all" ||
        r.status?.toLowerCase() === rosterStatusFilter.toLowerCase();
      return matchesQ && matchesStatus;
    });
  }, [roadmap, rosterSearch, rosterStatusFilter]);

  const totalRosterPages = Math.max(1, Math.ceil(filteredRoadmap.length / ROSTER_PAGE_SIZE));
  const paginatedRoadmap = useMemo(() => {
    const start = (rosterPage - 1) * ROSTER_PAGE_SIZE;
    return filteredRoadmap.slice(start, start + ROSTER_PAGE_SIZE);
  }, [filteredRoadmap, rosterPage]);

  // ── Tab 4: Attendance Filter ──
  const [attendanceFilter, setAttendanceFilter] = useState("all");

  const filteredAttendance = useMemo(() => {
    const active = roadmap.filter((r) => r.status !== "Scheduled");
    if (attendanceFilter === "eligible") return active.filter((r) => r.attendance >= 80);
    if (attendanceFilter === "below") return active.filter((r) => r.attendance < 80);
    return active;
  }, [roadmap, attendanceFilter]);

  if (rotationError) return <LoadError error={rotationError} onRetry={() => void retryRotations()} />;

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notification */}
      <Toast toast={toast} onDismiss={dismiss} />

      {/* ── 1. Top KPI Summary Cards (Clean, simple layout) ── */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => setActiveTab("roadmap")}
          className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <Stethoscope className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-ink-2">Current Ward</div>
              <div className="mt-0.5 truncate text-lg font-bold leading-tight text-ink" title={activePosting.department}>
                {activePosting.department}
              </div>
            </div>
          </div>
          <p className="mt-2.5 truncate text-xs text-ink-3">{activePosting.unit}</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("attendance")}
          className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal/10 text-teal">
              <ShieldCheck className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-ink-2">Ward Attendance</div>
              <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">
                {isApiLoading ? "..." : `${activePosting.attendance}%`}
              </div>
            </div>
          </div>
          <p className="mt-2.5 truncate text-xs text-ink-3">
            {activePosting.totalDays > 0 ? `${activePosting.attendedDays}/${activePosting.totalDays} days logged` : "NMC minimum 80%"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("competencies")}
          className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky/10 text-sky">
              <Award className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-ink-2">DOPS Certified</div>
              <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">
                {totalCertifiedSkills} <span className="text-xs font-normal text-ink-3">/ {skillsList.length}</span>
              </div>
            </div>
          </div>
          <p className="mt-2.5 truncate text-xs text-ink-3">Signed-off procedures</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("active")}
          className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber/10 text-amber">
              <Clock className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-ink-2">Awaiting Sign-off</div>
              <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">
                {pendingSignoffs}
              </div>
            </div>
          </div>
          <p className="mt-2.5 truncate text-xs text-ink-3">Cases and DOPS skills pending</p>
        </button>
      </div>

      {/* ── 2. Active Posting Bar ── */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="brand">{activePosting.status}</Badge>
              <span className="text-xs text-ink-3">{activePosting.dates}</span>
              {apiData?.total ? (
                <span className="text-xs text-ink-3">· {apiData.total} records</span>
              ) : null}
            </div>
            <h2 className="mt-1.5 text-base font-semibold text-ink">
              {activePosting.department} — {activePosting.unit}
            </h2>
            <p className="text-xs text-ink-3">
              Supervising Professor: <strong className="font-medium text-ink">{activePosting.supervisor}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isFacultyOrAdmin ? (
              <>
                <LinkButton href={`/${role || "faculty"}/clinical-rotations/new`}>
                  <Plus className="size-4" />
                  <span>Schedule Clinical Posting</span>
                </LinkButton>
                <Button variant="secondary" onClick={() => setCaseModalOpen(true)}>
                  <Plus className="size-4" />
                  <span>Log Patient Case</span>
                </Button>
              </>
            ) : (
              <>
                <Button onClick={() => setCaseModalOpen(true)}>
                  <Plus className="size-4" />
                  <span>Clerk Bedside Patient</span>
                </Button>
                <Button variant="secondary" onClick={() => setProcedureModalOpen(true)}>
                  <Award className="size-4" />
                  <span>Submit DOPS Skill</span>
                </Button>
              </>
            )}
          </div>
        </div>
      </Card>

      {/* ── 3. Clean Segment Tabs ── */}
      <div className="overflow-x-auto">
        <div className="p-segment" role="tablist" aria-label="Clinical rotation views">
          <button type="button" role="tab" aria-selected={activeTab === "active"} onClick={() => setActiveTab("active")}>
            <FileText className="size-3.5" /> Clerked Patients <span className="p-count">{caseList.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={activeTab === "competencies"} onClick={() => setActiveTab("competencies")}>
            <Award className="size-3.5" /> DOPS Competencies <span className="p-count">{skillsList.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={activeTab === "roadmap"} onClick={() => setActiveTab("roadmap")}>
            <Calendar className="size-3.5" /> 1-Year Roster <span className="p-count">{roadmap.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={activeTab === "attendance"} onClick={() => setActiveTab("attendance")}>
            <ShieldCheck className="size-3.5" /> NMC Attendance Status
          </button>
        </div>
      </div>

      {/* ── TAB 1: CLERKED PATIENTS (Neat Table Layout) ── */}
      {activeTab === "active" && (
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
                <input
                  type="text"
                  className={cn(inputClass, "h-9 py-1.5 pl-9 text-xs w-full")}
                  placeholder="Search patient, bed number, diagnosis..."
                  value={caseSearch}
                  onChange={(e) => {
                    setCaseSearch(e.target.value);
                    setCasePage(1);
                  }}
                />
              </div>
              <div className="relative flex items-center">
                <Filter className="pointer-events-none absolute left-3 size-3.5 text-ink-3" />
                <select
                  className={cn(inputClass, "!w-auto min-w-[130px] h-9 py-1.5 pl-8 pr-8 text-xs font-medium")}
                  value={caseStatusFilter}
                  onChange={(e) => {
                    setCaseStatusFilter(e.target.value);
                    setCasePage(1);
                  }}
                >
                  <option value="all">All Status</option>
                  <option value="Approved">Approved</option>
                  <option value="Pending">Pending</option>
                </select>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="h-9 shrink-0 whitespace-nowrap text-xs"
              disabled={!filteredCases.length}
              onClick={() =>
                downloadCsv(`clinical-cases-${new Date().toISOString().slice(0, 10)}.csv`, [
                  ["Patient", "Bed", "Diagnosis", "Student", "Date", "Status"],
                  ...filteredCases.map((c) => [
                    c.patient ?? "",
                    c.bed ?? "",
                    c.diagnosis ?? "",
                    c.studentName ?? "",
                    c.date ?? "",
                    c.status ?? "",
                  ]),
                ])
              }
            >
              <Download className="size-3.5" /> Export CSV
            </Button>
          </div>

          {paginatedCases.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold text-ink">No matching patient cases</p>
              <p className="mt-1 text-xs text-ink-3">Try adjusting your search query or status filter.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="border-b border-line bg-surface-2/60 text-xs font-semibold uppercase tracking-wider text-ink-3">
                  <tr>
                    <th className="px-4 py-3">Patient &amp; Bed</th>
                    <th className="px-4 py-3">Diagnosis &amp; Clerking Notes</th>
                    <th className="px-4 py-3">Clerked By</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {paginatedCases.map((c) => (
                    <tr key={c.id} className="transition-colors hover:bg-surface-2/40">
                      <td className="px-4 py-3 align-top">
                        <div className="font-semibold text-ink">{c.patient}</div>
                        <div className="mt-0.5 text-xs text-ink-3">{c.bed}</div>
                      </td>
                      <td className="px-4 py-3 align-top max-w-md">
                        <div className="font-medium text-ink">{c.diagnosis}</div>
                        {c.complaints ? (
                          <p className="mt-0.5 line-clamp-2 text-xs text-ink-3" title={c.complaints}>
                            {c.complaints}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 align-top whitespace-nowrap text-xs">
                        <div className="font-medium text-ink">{c.studentName || "Student"}</div>
                        <div className="mt-0.5 text-ink-3">{fmtDay(c.date)}</div>
                      </td>
                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <Badge tone={c.status === "Approved" ? "teal" : "amber"}>{c.status}</Badge>
                        {c.status === "Approved" ? (
                          <div className="mt-1 text-[11px] text-ink-3">
                            Verified by {c.verifiedBy || c.faculty || "faculty"}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                        {c.status === "Pending" ? (
                          isFacultyOrAdmin ? (
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs text-ink-3"
                                onClick={() => rejectCaseMutation.mutate(c.id)}
                                disabled={rejectCaseMutation.isPending}
                              >
                                Reject
                              </Button>
                              <Button
                                size="sm"
                                className="h-7 px-2.5 text-xs"
                                onClick={() => approveCaseMutation.mutate(c.id)}
                                disabled={approveCaseMutation.isPending}
                              >
                                <Check className="size-3" /> Approve
                              </Button>
                            </div>
                          ) : (
                            <span className="text-xs italic text-ink-3">Awaiting sign-off</span>
                          )
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-teal">
                            <CheckCircle2 className="size-3.5" /> Signed off
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {filteredCases.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-line px-4 py-3 text-xs text-ink-3 sm:flex-row sm:items-center sm:justify-between">
              <span>
                Showing {Math.min(1 + (casePage - 1) * CASE_PAGE_SIZE, filteredCases.length)}–{Math.min(casePage * CASE_PAGE_SIZE, filteredCases.length)} of {filteredCases.length} cases
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={casePage <= 1}
                  onClick={() => setCasePage((p) => p - 1)}
                >
                  <ChevronLeft className="size-3.5" /> Prev
                </Button>
                <span className="px-2 font-medium text-ink">
                  Page {casePage} of {totalCasePages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={casePage >= totalCasePages}
                  onClick={() => setCasePage((p) => p + 1)}
                >
                  Next <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* ── TAB 2: DOPS PROCEDURAL SKILLS ── */}
      {activeTab === "competencies" && (
        <div className="space-y-4">
          {/* Toolbar: Search & Status Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
              <input
                type="text"
                className={cn(inputClass, "pl-9 w-full")}
                placeholder="Search procedure name, NMC code (e.g. SU15.1)..."
                value={dopsSearch}
                onChange={(e) => {
                  setDopsSearch(e.target.value);
                  setDopsPage(1);
                }}
              />
            </div>
            <div className="p-module-tools flex items-center gap-2 shrink-0">
              <div className="relative flex items-center">
                <Filter className="pointer-events-none absolute left-3 size-3.5 text-ink-3" />
                <select
                  className={cn(inputClass, "!w-auto min-w-[150px] h-10 py-2 pl-8 pr-8 text-xs leading-normal font-medium")}
                  value={dopsStatusFilter}
                  onChange={(e) => {
                    setDopsStatusFilter(e.target.value);
                    setDopsPage(1);
                  }}
                >
                  <option value="all">All Status</option>
                  <option value="Certified">Certified</option>
                  <option value="Pending Review">Pending Review</option>
                  <option value="To be Attempted">To be Attempted</option>
                </select>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="h-10 shrink-0 whitespace-nowrap text-xs"
                disabled={!filteredSkills.length}
                onClick={() =>
                  downloadCsv(`dops-competencies-${new Date().toISOString().slice(0, 10)}.csv`, [
                    ["NMC Code", "Procedural Skill", "Level", "Status", "Supervisor", "Date", "Notes"],
                    ...filteredSkills.map((s) => [
                      s.code,
                      s.name,
                      s.level,
                      s.status,
                      s.certifier ?? "",
                      s.date ? fmtDay(s.date) : "",
                      s.notes ?? "",
                    ]),
                  ])
                }
              >
                <Download className="size-3.5" /> Export CSV
              </Button>
            </div>
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface-2/70 text-xs font-semibold uppercase tracking-wider text-ink-3">
                    <th className="px-5 py-3.5 whitespace-nowrap">NMC Code</th>
                    <th className="px-5 py-3.5 min-w-[280px]">Procedural Skill</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">Level</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">Status</th>
                    <th className="px-5 py-3.5 whitespace-nowrap">Supervisor & Date</th>
                    <th className="px-5 py-3.5 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {paginatedSkills.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-xs text-ink-3">
                        No matching DOPS competencies found for your filter.
                      </td>
                    </tr>
                  ) : (
                    paginatedSkills.map((s) => (
                      <tr key={s.id} className="transition-colors hover:bg-surface-2/40">
                        <td className="px-5 py-4 whitespace-nowrap font-mono text-xs font-bold text-brand">{s.code}</td>
                        <td className="px-5 py-4">
                          <div className="font-medium text-ink">{s.name}</div>
                          {s.notes ? (
                            <div className="mt-1.5 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setViewingSkillNotes(s)}
                                className="inline-flex items-center gap-1 rounded-md bg-brand/10 hover:bg-brand/20 px-2 py-0.5 text-[11px] font-semibold text-brand transition-colors"
                              >
                                <FileText className="size-3" />
                                <span>View Notes</span>
                              </button>
                              <span className="text-xs text-ink-3 italic line-clamp-1 max-w-sm">
                                “{s.notes}”
                              </span>
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-4 text-center whitespace-nowrap">
                          <Badge tone="neutral" className="whitespace-nowrap font-mono text-[11px]">
                            {s.level}
                          </Badge>
                        </td>
                        <td className="px-4 py-4 text-center whitespace-nowrap">
                          <Badge tone={s.status === "Certified" ? "brand" : s.status === "Pending Review" ? "gold" : "neutral"} className="whitespace-nowrap">
                            {s.status}
                          </Badge>
                        </td>
                        <td className="px-5 py-4 whitespace-nowrap text-xs">
                          {s.certifier ? (
                            <div>
                              <p className="font-medium text-ink">{s.certifier}</p>
                              {s.date ? <p className="mt-0.5 text-ink-3">{fmtDay(s.date)}</p> : null}
                            </div>
                          ) : (
                            <span className="text-ink-3">—</span>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          {s.status === "Certified" ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600">
                              <CheckCircle2 className="size-4" /> Verified
                            </span>
                          ) : s.status === "Pending Review" ? (
                            isFacultyOrAdmin ? (
<span className="inline-flex items-center gap-2">
<button type="button" onClick={() => rejectDopsMutation.mutate(s.id)} disabled={rejectDopsMutation.isPending} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink-3 hover:bg-surface-2" title="Return this skill to the student">Reject</button>
<button
 type="button"
 onClick={() => approveDopsMutation.mutate(s.id)}
                                disabled={approveDopsMutation.isPending}
                                className="rounded-lg bg-brand hover:bg-brand/90 text-white px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-all"
                                title="Supervisor digital sign-off"
                              >
                                <Check className="size-3.5" />
                                Sign Off
</button>
</span>
) : (
                              <span className="text-xs text-amber-600 font-medium italic">Awaiting Sign-off</span>
                            )
                          ) : (
                            <span className="text-xs font-medium text-red-600">Rejected</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* DOPS Table Pagination */}
            {filteredSkills.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-line px-5 py-3 text-xs text-ink-3">
                <span>
                  Showing {Math.min(1 + (dopsPage - 1) * DOPS_PAGE_SIZE, filteredSkills.length)}–{Math.min(dopsPage * DOPS_PAGE_SIZE, filteredSkills.length)} of {filteredSkills.length} competencies
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={dopsPage <= 1}
                    onClick={() => setDopsPage((p) => p - 1)}
                  >
                    <ChevronLeft className="size-3.5" /> Prev
                  </Button>
                  <span className="px-2 font-medium text-ink">
                    Page {dopsPage} of {totalDopsPages}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={dopsPage >= totalDopsPages}
                    onClick={() => setDopsPage((p) => p + 1)}
                  >
                    Next <ChevronRight className="size-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ── TAB 3: 1-YEAR ROSTER ROADMAP (DYNAMIC FROM API) ── */}
      {activeTab === "roadmap" && (
        <div className="space-y-4">
          {isFacultyOrAdmin && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-2xl bg-surface-2 p-5 border border-line">
              <div>
                <h4 className="text-sm font-semibold text-ink">Hospital Clinical Postings Master</h4>
                <p className="mt-0.5 text-xs text-ink-3">Schedule student rotation postings across medical wards and unit chiefs.</p>
              </div>
              <LinkButton href={`/${role || "faculty"}/clinical-rotations/new`}>
                <Plus className="size-4" />
                <span>Add Clinical Posting</span>
              </LinkButton>
            </div>
          )}

          {/* Toolbar: Search & Status Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
              <input
                type="text"
                className={cn(inputClass, "pl-9 w-full")}
                placeholder="Search department, unit, supervisor..."
                value={rosterSearch}
                onChange={(e) => {
                  setRosterSearch(e.target.value);
                  setRosterPage(1);
                }}
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="relative flex items-center">
                <Filter className="pointer-events-none absolute left-3 size-3.5 text-ink-3" />
                <select
                  className={cn(inputClass, "!w-auto min-w-[150px] h-10 py-2 pl-8 pr-8 text-xs leading-normal font-medium")}
                  value={rosterStatusFilter}
                  onChange={(e) => {
                    setRosterStatusFilter(e.target.value);
                    setRosterPage(1);
                  }}
                >
                  <option value="all">All Status</option>
                  <option value="Ongoing">Ongoing</option>
                  <option value="Scheduled">Scheduled</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="h-10 shrink-0 whitespace-nowrap text-xs"
                disabled={!filteredRoadmap.length}
                onClick={() =>
                  downloadCsv(`clinical-postings-${new Date().toISOString().slice(0, 10)}.csv`, [
                    ["Department", "Unit / Ward", "Duration", "Dates", "Supervisor", "Attendance (%)", "Status"],
                    ...filteredRoadmap.map((r) => [
                      r.department,
                      r.unit,
                      r.duration,
                      r.dates,
                      r.supervisor,
                      r.attendance,
                      r.status,
                    ]),
                  ])
                }
              >
                <Download className="size-3.5" /> Export CSV
              </Button>
            </div>
          </div>

          {paginatedRoadmap.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-sm font-semibold text-ink">No matching clinical postings</p>
              <p className="mt-1 text-xs text-ink-3">Try adjusting your search query or status filter.</p>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {paginatedRoadmap.map((r, i) => (
                <Card
                  key={r.id}
                  className={cn(
                    "p-5 transition-all",
                    r.status === "Ongoing" && "border-brand shadow-sm"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="flex size-6 items-center justify-center rounded-lg bg-surface-2 text-xs font-semibold text-ink">
                        {(rosterPage - 1) * ROSTER_PAGE_SIZE + i + 1}
                      </span>
                      <Badge tone={r.status === "Ongoing" ? "brand" : "neutral"}>
                        {r.status}
                      </Badge>
                    </div>
                    <span className="text-xs font-semibold text-brand">{r.duration}</span>
                  </div>

                  <h4 className="mt-3 text-base font-semibold text-ink">{r.department}</h4>
                  <p className="mt-0.5 text-xs text-ink-3">{r.unit}</p>
                  <p className="mt-1 text-xs text-ink-3">Supervised by <strong className="font-semibold text-ink">{r.supervisor}</strong></p>

                  <div className="mt-4 flex items-center justify-between border-t border-line/60 pt-3 text-xs">
                    <span className="text-ink-3">{r.dates}</span>
                    <span className="font-semibold text-ink">
                      {r.status === "Scheduled" || r.attendance === 0 ? "Upcoming" : `${r.attendance}% Attended`}
                    </span>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* Roster Pagination */}
          {filteredRoadmap.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-line pt-3 text-xs text-ink-3">
              <span>
                Showing {Math.min(1 + (rosterPage - 1) * ROSTER_PAGE_SIZE, filteredRoadmap.length)}–{Math.min(rosterPage * ROSTER_PAGE_SIZE, filteredRoadmap.length)} of {filteredRoadmap.length} postings
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={rosterPage <= 1}
                  onClick={() => setRosterPage((p) => p - 1)}
                >
                  <ChevronLeft className="size-3.5" /> Prev
                </Button>
                <span className="px-2 font-medium text-ink">
                  Page {rosterPage} of {totalRosterPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={rosterPage >= totalRosterPages}
                  onClick={() => setRosterPage((p) => p + 1)}
                >
                  Next <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── TAB 4: NMC ATTENDANCE BREAKDOWN ── */}
      {activeTab === "attendance" && (
        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-semibold text-ink">
                  NMC Attendance Eligibility Rule
                </h3>
                <p className="mt-1 text-xs text-ink-3">
                  Under National Medical Commission regulations, a minimum of 80% clinical attendance in each posting is mandatory to appear for the university examination.
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-2 px-5 py-3 text-center shrink-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Current Average</span>
                <p className="text-2xl font-semibold text-brand">
                  {Math.round(
                    roadmap.filter((r) => r.attendance > 0).reduce((acc, r) => acc + r.attendance, 0) /
                      Math.max(1, roadmap.filter((r) => r.attendance > 0).length)
                  )}%
                </p>
              </div>
            </div>
          </Card>

          {/* Filter Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3.5">
            <span className="text-xs font-medium text-ink-2">
              Departmental Attendance Breakdown ({filteredAttendance.length} Postings)
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <div className="relative flex items-center">
                <Filter className="pointer-events-none absolute left-3 size-3.5 text-ink-3" />
                <select
                  className={cn(inputClass, "!w-auto min-w-[160px] h-10 py-2 pl-8 pr-8 text-xs leading-normal font-medium")}
                  value={attendanceFilter}
                  onChange={(e) => setAttendanceFilter(e.target.value)}
                >
                  <option value="all">All Departments</option>
                  <option value="eligible">Eligible (&ge;80%)</option>
                  <option value="below">Below 80%</option>
                </select>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="h-10 shrink-0 whitespace-nowrap text-xs"
                disabled={!filteredAttendance.length}
                onClick={() =>
                  downloadCsv(`clinical-attendance-${new Date().toISOString().slice(0, 10)}.csv`, [
                    ["Department", "Unit / Ward", "Supervisor", "Attendance (%)", "Days Attended", "Total Days", "Eligibility"],
                    ...filteredAttendance.map((r) => [
                      r.department,
                      r.unit,
                      r.supervisor,
                      r.attendance,
                      r.attendedDays,
                      r.totalDays,
                      r.attendance >= 80 ? "Eligible" : "Below 80%",
                    ]),
                  ])
                }
              >
                <Download className="size-3.5" /> Export CSV
              </Button>
            </div>
          </div>

          {filteredAttendance.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-sm font-semibold text-ink">No departments match this filter</p>
              <p className="mt-1 text-xs text-ink-3">Try choosing “All Departments” to view all active attendance.</p>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredAttendance.map((r) => (
                <Card key={r.id} className="p-5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-ink">{r.department}</h4>
                    <Badge tone={r.attendance >= 80 ? "brand" : "gold"}>
                      {r.attendance >= 80 ? "Eligible" : "Below 80%"}
                    </Badge>
                  </div>

                  <div className="mt-3 flex items-baseline justify-between text-xs">
                    <span className="text-ink-3">Attendance</span>
                    <span className="font-semibold text-ink">{r.attendance}%{r.totalDays > 0 ? ` (${r.attendedDays}/${r.totalDays}d)` : ""}</span>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-line">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all",
                        r.attendance >= 80 ? "bg-brand" : "bg-amber"
                      )}
                      style={{ width: `${r.attendance}%` }}
                    />
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── MODAL: CLERK BEDSIDE PATIENT ── */}
      {caseModalOpen && (
        <DialogLayer onClose={() => setCaseModalOpen(false)} label="Clerk bedside patient">
          <Card className="w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h3 className="text-base font-semibold text-ink">Clerk Bedside Patient</h3>
                <p className="text-xs text-ink-3">Document patient case history for {activePosting.department}.</p>
              </div>
              <button
                type="button"
                onClick={() => setCaseModalOpen(false)}
                className="flex size-8 items-center justify-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-ink">Bed Number</label>
                  <input
                    type="text"
                    placeholder="e.g. Bed 27"
                    value={newPatient.bed}
                    onChange={(e) => setNewPatient({ ...newPatient, bed: e.target.value })}
                    className={cn(inputClass, "mt-1 w-full")}
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink">Patient Name & Age</label>
                  <input
                    type="text"
                    placeholder="e.g. Ramesh K., 48 M"
                    value={newPatient.name}
                    onChange={(e) => setNewPatient({ ...newPatient, name: e.target.value })}
                    className={cn(inputClass, "mt-1 w-full")}
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-ink">Chief Complaints</label>
                <input
                  type="text"
                  placeholder="e.g. Right hypochondriac pain x 3 days, vomiting"
                  value={newPatient.complaints}
                  onChange={(e) => setNewPatient({ ...newPatient, complaints: e.target.value })}
                  className={cn(inputClass, "mt-1 w-full")}
                />
              </div>

              <div>
                <label className="font-semibold text-ink">Provisional Diagnosis</label>
                <input
                  type="text"
                  placeholder="e.g. Acute Cholecystitis"
                  value={newPatient.diagnosis}
                  onChange={(e) => setNewPatient({ ...newPatient, diagnosis: e.target.value })}
                  className={cn(inputClass, "mt-1 w-full")}
                />
              </div>

              <div>
                <label className="font-semibold text-ink">Supervising Faculty</label>
                <input
                  type="text"
                  placeholder={activePosting.supervisor !== "-" ? activePosting.supervisor : "Doctor who will verify this case"}
                  value={newPatient.faculty}
                  onChange={(e) => setNewPatient({ ...newPatient, faculty: e.target.value })}
                  className={cn(inputClass, "mt-1 w-full")}
                />
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-line pt-3">
              <Button variant="secondary" onClick={() => setCaseModalOpen(false)}>
                Cancel
              </Button>
              <Button
                disabled={createCaseMutation.isPending}
                onClick={() => {
                  if (!newPatient.name || !newPatient.diagnosis) {
                    alert("Please enter patient name and diagnosis.");
                    return;
                  }
                  createCaseMutation.mutate({
                    bed: newPatient.bed,
                    patient: newPatient.name,
                    diagnosis: newPatient.diagnosis,
                    complaints: newPatient.complaints,
                    faculty: newPatient.faculty || (activePosting.supervisor !== "-" ? activePosting.supervisor : ""),
                  });
                }}
              >
                {createCaseMutation.isPending ? "Submitting..." : "Submit Case Sheet"}
              </Button>
            </div>
          </Card>
        </DialogLayer>
      )}

      {/* ── MODAL: SUBMIT DOPS SKILL ── */}
      {procedureModalOpen && (
        <DialogLayer onClose={() => setProcedureModalOpen(false)} label="Submit procedural skill">
          <Card className="w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h3 className="text-base font-semibold text-ink">Submit DOPS Procedural Skill</h3>
                <p className="text-xs text-ink-3">Request faculty certification for procedure performed in {activePosting.department}.</p>
              </div>
              <button
                type="button"
                onClick={() => setProcedureModalOpen(false)}
                className="flex size-8 items-center justify-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-ink">NMC Code</label>
                  <input
                    type="text"
                    placeholder="e.g. SU15.1"
                    value={newProcedure.code}
                    onChange={(e) => setNewProcedure({ ...newProcedure, code: e.target.value })}
                    className={cn(inputClass, "mt-1 w-full")}
                  />
                </div>
                <div className="col-span-2">
                  <label className="font-semibold text-ink">Procedural Skill</label>
                  <input
                    type="text"
                    placeholder="e.g. Incision and drainage of superficial abscess"
                    value={newProcedure.name}
                    onChange={(e) => setNewProcedure({ ...newProcedure, name: e.target.value })}
                    className={cn(inputClass, "mt-1 w-full")}
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-ink">Competency Level</label>
                <select
                  value={newProcedure.level}
                  onChange={(e) => setNewProcedure({ ...newProcedure, level: e.target.value })}
                  className={cn(inputClass, "mt-1 w-full")}
                >
                  <option value="Shows How">Shows How</option>
                  <option value="Performs">Performs</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-ink">Observing Doctor</label>
                <input
                  type="text"
                  placeholder={activePosting.supervisor !== "-" ? activePosting.supervisor : "Doctor who observed the procedure"}
                  value={newProcedure.supervisor}
                  onChange={(e) => setNewProcedure({ ...newProcedure, supervisor: e.target.value })}
                  className={cn(inputClass, "mt-1 w-full")}
                />
              </div>

              <div>
                <label className="font-semibold text-ink">Clinical Notes & Reflection</label>
                <textarea
                  rows={3}
                  placeholder="Describe aseptic precautions, anatomical landmarks, patient communication..."
                  value={newProcedure.notes}
                  onChange={(e) => setNewProcedure({ ...newProcedure, notes: e.target.value })}
                  className={cn(inputClass, "mt-1 w-full")}
                />
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-line pt-3">
              <Button variant="secondary" onClick={() => setProcedureModalOpen(false)}>
                Cancel
              </Button>
              <Button
                disabled={submitDopsMutation.isPending}
                onClick={() => {
                  if (!newProcedure.code.trim() || !newProcedure.name.trim() || !newProcedure.supervisor.trim()) {
                    alert("Please enter the NMC code, the procedure and the observing doctor.");
                    return;
                  }
                  submitDopsMutation.mutate({
                    code: newProcedure.code,
                    name: newProcedure.name,
                    level: newProcedure.level,
                    notes: newProcedure.notes,
                    supervisor: newProcedure.supervisor,
                  });
                }}
              >
                {submitDopsMutation.isPending ? "Submitting..." : "Request Sign-off"}
              </Button>
            </div>
          </Card>
        </DialogLayer>
      )}

      {/* ── MODAL: VIEW CLINICAL REFLECTION & NOTES ── */}
      {viewingSkillNotes && (
        <DialogLayer onClose={() => setViewingSkillNotes(null)} label="Skill notes">
          <Card className="w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <Badge tone="brand" className="font-mono">{viewingSkillNotes.code}</Badge>
                  <Badge tone={viewingSkillNotes.status === "Certified" ? "brand" : "gold"}>
                    {viewingSkillNotes.status}
                  </Badge>
                </div>
                <h3 className="mt-2 text-base font-semibold text-ink">
                  {viewingSkillNotes.name}
                </h3>
                <p className="mt-0.5 text-xs text-ink-3">
                  Student: <strong className="text-ink">{viewingSkillNotes.studentName || "Student"}</strong> · Level: {viewingSkillNotes.level}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingSkillNotes(null)}
                className="flex size-8 items-center justify-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-4">
              <label className="text-xs font-semibold uppercase tracking-wider text-ink-3">
                Student Clinical Reflection & Procedural Notes
              </label>
              <div className="mt-1.5 rounded-xl border border-line bg-surface-2 p-4 text-xs leading-relaxed text-ink italic">
                “{viewingSkillNotes.notes || "No notes documented."}”
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-line pt-3 text-xs">
              <span className="text-ink-3">
                {viewingSkillNotes.certifier ? `Supervisor: ${viewingSkillNotes.certifier}` : "Awaiting supervisor verification"}
              </span>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={() => setViewingSkillNotes(null)}>
                  Close
                </Button>
                {isFacultyOrAdmin && viewingSkillNotes.status === "Pending Review" && (
                  <button
                    type="button"
                    onClick={() => {
                      approveDopsMutation.mutate(viewingSkillNotes.id);
                      setViewingSkillNotes(null);
                    }}
                    disabled={approveDopsMutation.isPending}
                    className="rounded-lg bg-brand hover:bg-brand/90 text-white px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-all"
                  >
                    <Check className="size-3.5" />
                    Sign Off This Skill
                  </button>
                )}
              </div>
            </div>
          </Card>
        </DialogLayer>
      )}
    </div>
  );
}
