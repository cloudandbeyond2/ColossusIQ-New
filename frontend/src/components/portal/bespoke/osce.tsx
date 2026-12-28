"use client";

import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { apiFetch } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { z } from "zod";
import type { Role } from "@/lib/auth/roles";
import { OsceOverviewSchema, OsceOverview, OsceStation, CreateOsceStationInput, CreateOsceSessionInput, CreateSkillsLabBookingInput, GradeStudentOsceInput } from "@/lib/api/osce-schemas";
import { Card, CardBody, Badge, Button, Progress, inputClass, EmptyState, toneForStatus } from "@/components/ui/primitives";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { toCsv } from "@/lib/csv";
import { DialogLayer, Toast, useToast } from "./portal-kit";

type TabKey = "stations" | "sessions" | "bookings" | "results" | "equipment";

export function OsceModule({ role }: { role: Role }) {
  const qc = useQueryClient();
  const [today] = useState(() => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10));
  const [nextWeek] = useState(() => new Date(Date.now() + 5.5 * 3_600_000 + 7 * 86_400_000).toISOString().slice(0, 10));
  const [activeTab, setActiveTab] = useState<TabKey>("stations");
  const [domainFilter, setDomainFilter] = useState<string>("All Domains");
  const [deptFilter, setDeptFilter] = useState<string>("All Departments");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const { toast, show, dismiss } = useToast();
  const [selectedStationForDetail, setSelectedStationForDetail] = useState<OsceStation | null>(null);

  // Modals
  const [showAddStationModal, setShowAddStationModal] = useState<boolean>(false);
  const [showAddSessionModal, setShowAddSessionModal] = useState<boolean>(false);
  const [showBookingModal, setShowBookingModal] = useState<boolean>(false);
  const [showGradeModal, setShowGradeModal] = useState<boolean>(false);

  // Form states - Add Station
  const [stationTitle, setStationTitle] = useState("");
  const [stationDept, setStationDept] = useState("");
  const [stationDomain, setStationDomain] = useState<"Procedure" | "Communication" | "Emergency" | "Data interpretation" | "Physical Exam">("Procedure");
  const [stationDuration, setStationDuration] = useState(8);
  const [stationTotalMarks, setStationTotalMarks] = useState(20);
  const [stationPassMarks, setStationPassMarks] = useState(14);
  const [stationNmcCode, setStationNmcCode] = useState("IM-12.1");
  const [stationRoom, setStationRoom] = useState("Skills Cubicle 2");
  const [stationManikin, setStationManikin] = useState("Adult Simulator Arm");
  const stationCriticalReq = true;
  const [stationCriticalDesc, setStationCriticalDesc] = useState("Verify patient identity and ensure sterile technique throughout.");
  const [checklistSteps, setChecklistSteps] = useState<Array<{ step: string; maxMarks: number; isCritical: boolean; category: "Preparation" | "Execution" | "Patient Safety" | "Communication" }>>([
    { step: "Patient introduction, consent and hand hygiene", maxMarks: 4, isCritical: false, category: "Preparation" },
    { step: "Correct execution of core clinical procedure / maneuver", maxMarks: 10, isCritical: true, category: "Execution" },
    { step: "Sharps safety and patient post-procedure monitoring", maxMarks: 6, isCritical: true, category: "Patient Safety" },
  ]);

  // Form states - Add Session
  const [sessionTitle, setSessionTitle] = useState("");
  const [sessionBatch, setSessionBatch] = useState("");
  const [sessionDept, setSessionDept] = useState("");
  const [sessionDate, setSessionDate] = useState(nextWeek);
  const [sessionTime, setSessionTime] = useState("09:00 AM - 01:00 PM");
  const [sessionVenue, setSessionVenue] = useState("");
  const [sessionCandidates, setSessionCandidates] = useState(50);
  const [sessionExaminer, setSessionExaminer] = useState("");

  // Form states - Book Lab
  const [bookApplicantName, setBookApplicantName] = useState("");
  const [bookApplicantRole, setBookApplicantRole] = useState<"Student" | "Resident" | "Faculty">(role === "student" ? "Student" : "Faculty");
  const [bookRoom, setBookRoom] = useState("");
  const [bookEquipment, setBookEquipment] = useState("");
  const [bookDate, setBookDate] = useState(today);
  const [bookTime, setBookTime] = useState("14:00 - 15:30");
  const [bookPurpose, setBookPurpose] = useState<"Independent Practice" | "Faculty-Guided Demo" | "Remediation Training">("Independent Practice");
  const [bookNotes, setBookNotes] = useState("");

  // Form states - Grade Student
  const [gradeStudentName, setGradeStudentName] = useState("");
  const [gradeRollNo, setGradeRollNo] = useState("");
  const [gradeBatch, setGradeBatch] = useState("");
  const [gradeStationId, setGradeStationId] = useState("");
  const [gradeScore, setGradeScore] = useState(0);
  const [gradeCriticalMet, setGradeCriticalMet] = useState(true);
  const [gradeRemarks, setGradeRemarks] = useState("");
  const [gradeCbmeCertified, setGradeCbmeCertified] = useState(true);
  const [gradeSessionId, setGradeSessionId] = useState("");

  // add-equipment form
  const [showEquipmentModal, setShowEquipmentModal] = useState(false);
  const [eqName, setEqName] = useState("");
  const [eqSerial, setEqSerial] = useState("");
  const [eqCategory, setEqCategory] = useState("");
  const [eqRoom, setEqRoom] = useState("");
  const [eqStatus, setEqStatus] = useState<"Operational" | "Calibration Due" | "Maintenance">("Operational");
  const [eqInspected, setEqInspected] = useState(today);
  const [eqNextService, setEqNextService] = useState("");
  const [eqHours, setEqHours] = useState(0);

  const flash = show;

  const { data, isLoading, error, refetch } = useQuery<OsceOverview>({
    queryKey: ["osce-overview"],
    queryFn: () => apiFetch("/api/v1/osce", OsceOverviewSchema),
  });

  // Mutations
  const createStationMutation = useMutation({
    mutationFn: (input: CreateOsceStationInput) =>
      apiFetch("/api/v1/osce/stations", z.any(), { method: "POST", body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["osce-overview"] });
      setShowAddStationModal(false);
      flash("New OSCE Clinical Station & Rubric registered successfully!");
    },
    onError: (err: Error) => flash(`Error creating station: ${err.message}`, "error"),
  });

  const toggleStationMutation = useMutation({
    mutationFn: (stationId: string) =>
      apiFetch(`/api/v1/osce/stations/${stationId}/toggle`, z.any(), { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["osce-overview"] });
      flash("Station status updated.");
    },
    onError: (err: Error) => flash(`Error: ${err.message}`, "error"),
  });

  const createSessionMutation = useMutation({
    mutationFn: (input: CreateOsceSessionInput) =>
      apiFetch("/api/v1/osce/sessions", z.any(), { method: "POST", body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["osce-overview"] });
      setShowAddSessionModal(false);
      flash("OSCE Examination Circuit scheduled successfully!");
    },
    onError: (err: Error) => flash(`Error scheduling session: ${err.message}`, "error"),
  });

  const createBookingMutation = useMutation({
    mutationFn: (input: CreateSkillsLabBookingInput) =>
      apiFetch("/api/v1/osce/bookings", z.any(), { method: "POST", body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["osce-overview"] });
      setShowBookingModal(false);
      flash("Skills Lab practice slot request submitted!");
    },
    onError: (err: Error) => flash(`Error booking slot: ${err.message}`, "error"),
  });

  const updateBookingStatusMutation = useMutation({
    mutationFn: ({ bookingId, status }: { bookingId: string; status: "Approved" | "Pending Review" | "Completed" | "Rejected" }) =>
      apiFetch(`/api/v1/osce/bookings/${bookingId}/status`, z.any(), { method: "PATCH", body: { status } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["osce-overview"] });
      flash("Booking status updated.");
    },
    onError: (err: Error) => flash(`Error: ${err.message}`, "error"),
  });

  const gradeStudentMutation = useMutation({
    mutationFn: (input: GradeStudentOsceInput) =>
      apiFetch("/api/v1/osce/grade", z.any(), { method: "POST", body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["osce-overview"] });
      setShowGradeModal(false);
      setGradeStudentName("");
      setGradeRollNo("");
      setGradeRemarks("");
      flash("Student clinical evaluation recorded.");
    },
    onError: (err: Error) => flash(`Error grading student: ${err.message}`, "error"),
  });

  const sessionStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/api/v1/osce/sessions/${id}/status`, z.any(), { method: "PATCH", body: { status } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["osce-overview"] });
      flash("Exam circuit status updated.");
    },
    onError: (err: Error) => flash(`Error: ${err.message}`, "error"),
  });

  const createEquipmentMutation = useMutation({
    mutationFn: (input: Record<string, unknown>) =>
      apiFetch("/api/v1/osce/equipment", z.any(), { method: "POST", body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["osce-overview"] });
      setShowEquipmentModal(false);
      setEqName("");
      setEqSerial("");
      flash("Equipment added to the inventory.");
    },
    onError: (err: Error) => flash(`Error adding equipment: ${err.message}`, "error"),
  });

  const updateEquipmentMutation = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
      apiFetch(`/api/v1/osce/equipment/${id}`, z.any(), { method: "PATCH", body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["osce-overview"] });
      flash("Equipment updated.");
    },
    onError: (err: Error) => flash(`Error: ${err.message}`, "error"),
  });

  const stationList = data?.stations;
  const resultList = data?.results;
  const filteredStations = useMemo(() => {
    if (!stationList) return [];
    return stationList.filter((st) => {
      const matchDomain = domainFilter === "All Domains" || st.domain === domainFilter;
      const matchDept = deptFilter === "All Departments" || st.department === deptFilter;
      const matchQuery =
        !searchQuery.trim() ||
        st.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        st.nmcCompetencyCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
        st.room.toLowerCase().includes(searchQuery.toLowerCase()) ||
        st.manikinEquipment.toLowerCase().includes(searchQuery.toLowerCase());
      return matchDomain && matchDept && matchQuery;
    });
  }, [stationList, domainFilter, deptFilter, searchQuery]);

  const filteredResults = useMemo(() => {
    if (!resultList) return [];
    if (!searchQuery.trim()) return resultList;
    return resultList.filter(
      (r) =>
        r.studentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.rollNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.stationName.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [resultList, searchQuery]);

  const triggerDownload = (filename: string, csvContent: string) => {
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportCsv = () => {
    if (!data) return;
    if (activeTab === "stations") {
      const header = ["Station #", "Title", "Department", "Domain", "Duration (mins)", "Total Marks", "Pass Marks", "NMC Code", "Room", "Manikin", "Status", "Pass Rate"];
      const rows = data.stations.map((s) => [s.number, s.title, s.department, s.domain, s.durationMinutes, s.totalMarks, s.passMarks, s.nmcCompetencyCode, s.room, s.manikinEquipment, s.status, `${s.passRate}%`]);
      triggerDownload(`osce_stations_directory_${new Date().toISOString().slice(0, 10)}.csv`, toCsv([header, ...rows]));
    } else if (activeTab === "results") {
      const header = ["Student Name", "Roll No", "Batch", "Station", "Score", "Total", "Percentage", "Grade", "Critical Step", "Remarks", "CBME Certified"];
      const rows = data.results.map((r) => [r.studentName, r.rollNo, r.batch, r.stationName, r.score, r.total, `${r.scorePercent}%`, r.grade, r.criticalStepMet ? "Satisfied" : "Missed", r.evaluatorRemarks, r.cbmeCertified ? "Yes" : "No"]);
      triggerDownload(`osce_student_evaluations_${new Date().toISOString().slice(0, 10)}.csv`, toCsv([header, ...rows]));
    } else if (activeTab === "bookings") {
      const header = ["Applicant", "Role", "Room", "Equipment", "Date", "Time", "Purpose", "Status", "Notes"];
      const rows = data.bookings.map((b) => [b.applicantName, b.applicantRole, b.stationOrRoom, b.equipment, b.date, b.timeSlot, b.purpose, b.status, b.notes]);
      triggerDownload(`skills_lab_bookings_${new Date().toISOString().slice(0, 10)}.csv`, toCsv([header, ...rows]));
    } else if (activeTab === "equipment") {
      const header = ["Name", "Serial No", "Category", "Room", "Status", "Last Inspection", "Next Maintenance", "Weekly Utilization", "NMC Compliance"];
      const rows = data.equipment.map((e) => [e.name, e.serialNo, e.category, e.room, e.status, e.lastInspection, e.nextMaintenance, `${e.utilizationHoursWeek} hrs`, e.nmcComplianceStatus]);
      triggerDownload(`skills_lab_equipment_${new Date().toISOString().slice(0, 10)}.csv`, toCsv([header, ...rows]));
    } else {
      const header = ["Title", "Batch", "Department", "Date", "Time", "Venue", "Total Candidates", "Evaluated", "Lead Examiner", "Status"];
      const rows = data.sessions.map((s) => [s.title, s.batch, s.department, s.date, s.timeSlot, s.venue, s.totalCandidates, s.evaluatedCount, s.leadExaminer, s.status]);
      triggerDownload(`osce_circuits_${new Date().toISOString().slice(0, 10)}.csv`, toCsv([header, ...rows]));
    }
    flash("CSV export downloaded successfully!");
  };

  if (isLoading) return <TemplateSkeleton />;
  if (error || !data) {
    return (
      <div className="p-6">
        <EmptyState
          title="Failed to Load OSCE & Skills Lab Data"
          body={error instanceof Error ? error.message : "Unable to reach OSCE services."}
          action={<Button onClick={() => refetch()}>Retry</Button>}
        />
      </div>
    );
  }

  const { kpis } = data;
  const canManage = data.permissions.manage;

  return (
    <div className="space-y-6">
      {/* Flash Toast */}
      <Toast toast={toast} onDismiss={dismiss} />

      {/* ── 1. KPI Cards (Clean, simple layout) ── */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setActiveTab("stations")}
          className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <Fi name="clipboard-list-check" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-ink-2">Active Stations</div>
              <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">{kpis.activeStations}</div>
            </div>
          </div>
          <p className="mt-2.5 truncate text-xs text-ink-3">Across {data.departments.length} clinical depts</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("results")}
          className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal/10 text-teal">
              <Fi name="trophy" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-ink-2">Avg Pass Rate</div>
              <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">{kpis.averagePassRate}%</div>
            </div>
          </div>
          <p className="mt-2.5 truncate text-xs text-ink-3">Across evaluated OSCE stations</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("results")}
          className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky/10 text-sky">
              <Fi name="memo-circle-check" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-ink-2">CBME Certified</div>
              <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">{kpis.certifiedCompetencies}</div>
            </div>
          </div>
          <p className="mt-2.5 truncate text-xs text-ink-3">Synced to NMC Logbook</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("bookings")}
          className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber/10 text-amber">
              <Fi name="calendar" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-ink-2">Pending Bookings</div>
              <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">{kpis.pendingBookings}</div>
            </div>
          </div>
          <p className="mt-2.5 truncate text-xs text-ink-3">{kpis.highFidelitySimulators} Simulators Active</p>
        </button>
      </div>

      {/* ── 2. Skills Lab Quick Actions Bar ── */}
      <Card className="p-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">NMC CBME Framework</Badge>
            <span className="text-xs text-ink-3">Phase 3 MSR Skills Lab</span>
            {role === "hod" && (
              <Badge tone="amber">Head of Department</Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <>
                <Button size="sm" variant="primary" onClick={() => setShowAddStationModal(true)} className="h-9 gap-1.5 text-xs">
                  <Fi name="plus" /> Add Station
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (data.stations.length > 0) {
                      setGradeStationId(data.stations[0]?.id || "");
                    }
                    setShowGradeModal(true);
                  }}
                  className="h-9 gap-1.5 text-xs"
                >
                  <Fi name="memo-circle-check" /> Grade Candidate
                </Button>
              </>
            )}
            <Button size="sm" variant="secondary" onClick={() => setShowBookingModal(true)} className="h-9 gap-1.5 text-xs">
              <Fi name="calendar" /> Book Lab Slot
            </Button>
            <Button size="sm" variant="secondary" onClick={handleExportCsv} className="h-9 gap-1.5 text-xs">
              <Fi name="download" /> Export CSV
            </Button>
            <Button size="sm" variant="ghost" onClick={() => refetch()} className="h-9 text-xs" title="Refresh">
              <Fi name="refresh" />
            </Button>
          </div>
        </div>
      </Card>

      {/* ── 3. Clean Segment Tabs ── */}
      <div className="overflow-x-auto">
        <div className="p-segment" role="tablist" aria-label="OSCE and skills lab views">
          {([
            { id: "stations", icon: "clipboard-list-check", label: "OSCE Stations & Rubrics", count: data.stations.length },
            { id: "sessions", icon: "calendar", label: "Exam Circuits & Sessions", count: data.sessions.length },
            { id: "bookings", icon: "dashboard", label: "Skills Lab Bookings", count: data.bookings.length },
            { id: "results", icon: "test", label: "Student Results & Logbook", count: data.results.length },
            { id: "equipment", icon: "shield-check", label: "Simulators & NMC Norms", count: data.equipment.length },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
            >
              <Fi name={tab.icon} /> {tab.label} <span className="p-count">{tab.count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1: Stations (Neat Table Layout) */}
      {activeTab === "stations" && (
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Fi name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 text-sm" />
              <input
                type="text"
                placeholder="Search stations, NMC codes, manikins..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={cn(inputClass, "h-9 py-1.5 pl-9 text-xs w-full")}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                aria-label="Filter by Domain"
                value={domainFilter}
                onChange={(e) => setDomainFilter(e.target.value)}
                className={cn(inputClass, "!w-auto min-w-[145px] h-9 py-1.5 pr-8 text-xs font-medium")}
              >
                <option value="All Domains">All Domains</option>
                <option value="Procedure">Procedure (Hands-on)</option>
                <option value="Communication">Communication &amp; Counseling</option>
                <option value="Emergency">Emergency &amp; Resuscitation</option>
                <option value="Data interpretation">Data Interpretation</option>
                <option value="Physical Exam">Physical Examination</option>
              </select>

              <select
                aria-label="Filter by Department"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className={cn(inputClass, "!w-auto min-w-[155px] h-9 py-1.5 pr-8 text-xs font-medium")}
              >
                <option value="All Departments">All Departments</option>
                {data.departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredStations.length === 0 ? (
            <div className="p-8">
              <EmptyState
                title="No Stations Found"
                body="No clinical stations matched your search and filter criteria."
                action={
                  <Button
                    onClick={() => {
                      setDomainFilter("All Domains");
                      setDeptFilter("All Departments");
                      setSearchQuery("");
                    }}
                  >
                    Clear Filters
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] text-left text-sm">
                <thead className="border-b border-line bg-surface-2/60 text-xs font-semibold uppercase tracking-wider text-ink-3">
                  <tr>
                    <th className="px-4 py-3">Station</th>
                    <th className="px-4 py-3">Domain &amp; NMC Code</th>
                    <th className="px-4 py-3">Duration / Pass</th>
                    <th className="px-4 py-3">Room &amp; Equipment</th>
                    <th className="px-4 py-3">Pass Rate</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredStations.map((station) => (
                    <tr key={station.id} className="transition-colors hover:bg-surface-2/40">
                      <td className="px-4 py-3 align-top max-w-xs">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-brand/10 px-1.5 py-0.5 text-[11px] font-semibold text-brand">
                            #{station.number}
                          </span>
                          <span className="font-semibold text-ink">{station.title}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-ink-3">{station.department}</div>
                        {station.criticalStepRequired ? (
                          <div className="mt-1 text-[11px] text-amber-700 dark:text-amber-300 truncate" title={station.criticalStepDescription}>
                            Must-pass: {station.criticalStepDescription}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 align-top whitespace-nowrap text-xs">
                        <div className="font-medium text-ink">{station.domain}</div>
                        <div className="mt-0.5 font-mono text-teal-600 dark:text-teal-400">{station.nmcCompetencyCode}</div>
                      </td>
                      <td className="px-4 py-3 align-top whitespace-nowrap text-xs text-ink">
                        <div>{station.durationMinutes} mins</div>
                        <div className="mt-0.5 text-ink-3">{station.passMarks}/{station.totalMarks} pass</div>
                      </td>
                      <td className="px-4 py-3 align-top max-w-[200px] text-xs">
                        <div className="font-medium text-ink truncate">{station.room}</div>
                        <div className="mt-0.5 text-ink-3 truncate" title={station.manikinEquipment}>{station.manikinEquipment}</div>
                      </td>
                      <td className="px-4 py-3 align-top whitespace-nowrap text-xs font-semibold text-teal">
                        {station.passRate}%
                      </td>
                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <Badge tone={toneForStatus(station.status)}>{station.status}</Badge>
                      </td>
                      <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSelectedStationForDetail(station)}
                            className="h-7 px-2 text-xs text-brand"
                          >
                            Rubric ({station.checklistCount})
                          </Button>
                          {canManage && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => toggleStationMutation.mutate(station.id)}
                              className="h-7 px-2 text-xs"
                            >
                              {station.status === "Active" ? "Set Maint." : "Set Active"}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Tab 2: Sessions */}
      {activeTab === "sessions" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-sm text-muted-foreground">
              Objective Structured Clinical Examination circuits and timed station track rotations.
            </p>
            {canManage && (
              <Button size="sm" variant="primary" onClick={() => setShowAddSessionModal(true)}>
                <Fi name="plus" className="mr-1" /> Schedule Exam Circuit
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.sessions.length === 0 && (
              <div className="md:col-span-2 lg:col-span-3">
                <EmptyState title="No exam circuits scheduled" body={canManage ? "Schedule the first OSCE circuit for a batch." : "Nothing is scheduled yet."} />
              </div>
            )}
            {data.sessions.map((sess) => (
              <Card key={sess.id} className="border-line">
                <CardBody className="p-4 space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300">
                      {sess.batch}
                    </span>
                    <Badge tone={toneForStatus(sess.status)}>
                      {sess.status}
                    </Badge>
                  </div>

                  <div>
                    <h3 className="font-semibold text-base">{sess.title}</h3>
                    <p className="text-xs text-ink-3 mt-0.5">{sess.department}</p>
                  </div>

                  <div className="bg-surface-2 p-2.5 rounded-lg text-xs space-y-1.5 border border-line/40">
                    <div className="flex justify-between items-center">
                      <span className="text-ink-3">Date & Slot:</span>
                      <span className="font-medium text-ink">{sess.date} ({sess.timeSlot})</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-ink-3">Circuit Venue:</span>
                      <span className="font-medium text-ink truncate max-w-[170px]">{sess.venue}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-ink-3">Stations:</span>
                      <span className="font-medium text-teal-600 dark:text-teal-400">{sess.stationsAssigned} Active Stations</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-ink-3">Lead Examiner:</span>
                      <span className="font-medium text-ink truncate max-w-[170px]">{sess.leadExaminer}</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-ink-3 mb-1">
                      <span>Evaluated Candidates:</span>
                      <span className="font-semibold text-ink">
                        {sess.evaluatedCount} / {sess.totalCandidates}
                      </span>
                    </div>
                    <Progress value={(sess.evaluatedCount / (sess.totalCandidates || 1)) * 100} />
                  </div>

                  <div className="pt-2 border-t border-line flex justify-end items-center gap-2 text-xs">
                    {canManage && (
                      <select
                        value={sess.status}
                        onChange={(e) => sessionStatusMutation.mutate({ id: sess.id, status: e.target.value })}
                        className="rounded border border-line bg-surface px-2 py-1 text-xs text-ink"
                        aria-label="Circuit status"
                      >
                        {["Scheduled", "In Progress", "Completed", "Results Published"].map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    )}
                    <Link
                      href={`/${role}/competency-logbook`}
                      className="px-2.5 py-1 rounded bg-surface-2 hover:bg-surface border border-line text-ink transition-colors font-medium flex items-center gap-1"
                    >
                      Logbook Sync ↗
                    </Link>
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Bookings */}
      {activeTab === "bookings" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center flex-wrap gap-2">
            <div>
              <h3 className="text-base font-semibold">Skills Simulation Lab Bookings</h3>
              <p className="text-xs text-muted-foreground">
                Reservations for procedural manikin suites, lapbox trainers, and vascular task trainers.
              </p>
            </div>
            <Button size="sm" variant="primary" onClick={() => setShowBookingModal(true)}>
              <Fi name="plus" className="mr-1" /> Book Practice Slot
            </Button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-sm">
            <table className="w-full text-xs text-left">
              <thead className="bg-surface-2 border-b border-line text-ink-3 uppercase tracking-wider font-semibold">
                <tr>
                  <th className="p-3">Applicant</th>
                  <th className="p-3">Station / Room</th>
                  <th className="p-3">Equipment</th>
                  <th className="p-3">Date & Time</th>
                  <th className="p-3">Purpose</th>
                  <th className="p-3">Status</th>
                  {canManage && <th className="p-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.bookings.map((booking) => (
                  <tr key={booking.id} className="hover:bg-muted/20">
                    <td className="p-3">
                      <p className="font-semibold text-foreground">{booking.applicantName}</p>
                      <p className="text-[10px] text-muted-foreground">{booking.applicantRole}</p>
                    </td>
                    <td className="p-3 font-medium">{booking.stationOrRoom}</td>
                    <td className="p-3 text-muted-foreground">{booking.equipment}</td>
                    <td className="p-3">
                      <span className="font-mono">{booking.date}</span>
                      <p className="text-[10px] text-muted-foreground">{booking.timeSlot}</p>
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded bg-muted font-medium">{booking.purpose}</span>
                    </td>
                    <td className="p-3">
                      <Badge tone={toneForStatus(booking.status)}>
                        {booking.status}
                      </Badge>
                    </td>
                    {canManage && (
                      <td className="p-3 text-right space-x-1">
                        {booking.status === "Pending Review" && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => updateBookingStatusMutation.mutate({ bookingId: booking.id, status: "Approved" })}
                              className="text-xs h-7 px-2 text-emerald-600 hover:text-emerald-700"
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => updateBookingStatusMutation.mutate({ bookingId: booking.id, status: "Rejected" })}
                              className="text-xs h-7 px-2 text-rose-600 hover:text-rose-700"
                            >
                              Reject
                            </Button>
                          </>
                        )}
                        {booking.status === "Approved" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => updateBookingStatusMutation.mutate({ bookingId: booking.id, status: "Completed" })}
                            className="text-xs h-7 px-2 text-sky-600 hover:text-sky-700"
                          >
                            Mark Done
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Results */}
      {activeTab === "results" && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3 justify-between items-stretch md:items-center">
            <div>
              <h3 className="text-base font-semibold">Student Clinical Performance & Logbook</h3>
              <p className="text-xs text-muted-foreground">
                Individual station grading sheets, critical step certifications, and evaluator feedback.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Search candidate name, roll no, station..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`${inputClass} text-xs md:w-64`}
              />
              {canManage && (
                <Button
                  size="sm"
                  onClick={() => {
                    if (data.stations.length > 0) setGradeStationId(data.stations[0]?.id || "");
                    setShowGradeModal(true);
                  }}
                  className="shrink-0"
                >
                  <Fi name="plus" className="mr-1" /> Grade Candidate
                </Button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-sm">
            <table className="w-full text-xs text-left">
              <thead className="bg-surface-2 border-b border-line text-ink-3 uppercase tracking-wider font-semibold">
                <tr>
                  <th className="p-3">Candidate</th>
                  <th className="p-3">Station</th>
                  <th className="p-3 whitespace-nowrap">Score</th>
                  <th className="p-3 whitespace-nowrap">Grade</th>
                  <th className="p-3 whitespace-nowrap">Critical Step</th>
                  <th className="p-3">Examiner Remarks</th>
                  <th className="p-3 whitespace-nowrap">CBME Logbook</th>
                  <th className="p-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredResults.map((result) => (
                  <tr key={result.id} className="hover:bg-muted/20">
                    <td className="p-3">
                      <p className="font-semibold text-foreground">{result.studentName}</p>
                      <p className="text-[10px] text-muted-foreground font-mono">{result.rollNo} • {result.batch}</p>
                    </td>
                    <td className="p-3 font-medium min-w-[180px] max-w-xs whitespace-normal break-words">{result.stationName}</td>
                    <td className="p-3">
                      <span className="font-semibold text-foreground">
                        {result.score} / {result.total}
                      </span>
                      <p className="text-[10px] text-muted-foreground">{result.scorePercent}%</p>
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          result.grade === "Distinction"
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            : result.grade === "Pass"
                            ? "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300"
                            : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                        }`}
                      >
                        {result.grade}
                      </span>
                    </td>
                    <td className="p-3">
                      {result.criticalStepMet ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                          <Fi name="check" /> Satisfied
                        </span>
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1">
                          <Fi name="triangle-warning" /> Missed
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-muted-foreground min-w-[240px] max-w-md whitespace-normal break-words leading-relaxed text-xs">
                      {result.evaluatorRemarks || "—"}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      {result.cbmeCertified ? (
                        <span className="inline-flex items-center whitespace-nowrap px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-medium text-xs border border-emerald-400/30">
                          Certified (SH)
                        </span>
                      ) : (
                        <span className="inline-flex items-center whitespace-nowrap px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 font-medium text-xs border border-amber-400/30">
                          Pending Remediation
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      {result.grade === "Remediation Needed" ? (
                        <Link
                          href={`/${role}/early-warning`}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium px-3 py-1.5 rounded-lg border border-amber-500/30 bg-amber-50 hover:bg-amber-100/80 text-amber-800 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 dark:text-amber-200 transition-all shadow-xs"
                        >
                          <span>Remediation Alert</span>
                          <span className="text-amber-600 dark:text-amber-400 font-bold">↗</span>
                        </Link>
                      ) : (
                        <Link
                          href={`/${role}/competency-logbook`}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold px-3 py-1.5 rounded-lg border border-teal-500/30 bg-teal-50 hover:bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:hover:bg-teal-900/60 dark:text-teal-200 transition-all shadow-xs hover:border-teal-500/50"
                        >
                          <span>View in Logbook</span>
                          <span className="text-teal-600 dark:text-teal-400 font-bold">↗</span>
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 5: Equipment */}
      {activeTab === "equipment" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="text-base font-semibold">Skills Lab Equipment & Simulation Infrastructure</h3>
              <p className="text-xs text-muted-foreground">
                National Medical Commission (NMC) MSR compliance status, calibration logs, and manikin maintenance.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canManage && (
                <Button size="sm" variant="primary" onClick={() => setShowEquipmentModal(true)}>
                  <Fi name="plus" className="mr-1" /> Add Equipment
                </Button>
              )}
              <Link
                href={`/${role}/nmc-compliance`}
                className="text-xs px-3 py-1.5 rounded-lg bg-brand hover:bg-brand/90 text-white font-medium flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <span>🛡️</span> Council Compliance Report ↗
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.equipment.length === 0 && (
              <div className="md:col-span-2 lg:col-span-3">
                <EmptyState title="No simulators or equipment recorded" body={canManage ? "Add the manikins and trainers your skills lab owns." : "The inventory has not been set up yet."} />
              </div>
            )}
            {data.equipment.map((eq) => (
              <Card key={eq.id} className="border-line">
                <CardBody className="p-4 space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-2 text-ink-3 border border-line">
                      {eq.serialNo}
                    </span>
                    <Badge tone={toneForStatus(eq.status)}>
                      {eq.status}
                    </Badge>
                  </div>

                  <div>
                    <h4 className="font-semibold text-base text-ink">{eq.name}</h4>
                    <p className="text-xs text-ink-3">{eq.category}</p>
                  </div>

                  <div className="bg-surface-2 p-2.5 rounded-lg text-xs space-y-1.5 border border-line/40">
                    <div className="flex justify-between items-center">
                      <span className="text-ink-3">Location:</span>
                      <span className="font-medium text-ink">{eq.room}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-ink-3">Weekly Utilization:</span>
                      <span className="font-semibold text-teal-600 dark:text-teal-400">{eq.utilizationHoursWeek} hrs/week</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-ink-3">Last Inspected:</span>
                      <span className="font-mono text-ink-3">{eq.lastInspection}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-ink-3">Next Service:</span>
                      <span className="font-mono text-ink-3">{eq.nextMaintenance}</span>
                    </div>
                  </div>

                  {canManage && (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-ink-3">Condition:</span>
                      <select
                        value={eq.status}
                        onChange={(e) => updateEquipmentMutation.mutate({ id: eq.id, status: e.target.value })}
                        className="rounded border border-line bg-surface px-2 py-1 text-xs text-ink"
                        aria-label="Equipment condition"
                      >
                        {["Operational", "Calibration Due", "Maintenance"].map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="pt-2 border-t border-line flex justify-between items-center text-xs">
                    <span className="text-ink-3">NMC Norm Status:</span>
                    <span
                      className={`font-semibold ${
                        eq.nmcComplianceStatus === "Fully Compliant"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {eq.nmcComplianceStatus}
                    </span>
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        </div>
      )}

      <datalist id="osce-depts">
        {data.departments.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
      <datalist id="osce-batches">
        {data.batches.map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>

      {/* Add Equipment Modal */}
      {showEquipmentModal && (
        <DialogLayer onClose={() => setShowEquipmentModal(false)} label="Add simulator or equipment">
          <div className="bg-card border border-border rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-bold">Add Simulator / Equipment</h3>
              <button type="button" onClick={() => setShowEquipmentModal(false)} className="p-icon-action shrink-0" aria-label="Close">
<Fi name="cross-small" />
</button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Name</label>
                  <input value={eqName} onChange={(e) => setEqName(e.target.value)} className={inputClass} placeholder="e.g. Resusci Anne QCPR" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Serial No.</label>
                  <input value={eqSerial} onChange={(e) => setEqSerial(e.target.value)} className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Category</label>
                  <input value={eqCategory} onChange={(e) => setEqCategory(e.target.value)} className={inputClass} placeholder="e.g. High Fidelity Manikin" />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Room</label>
                  <input value={eqRoom} onChange={(e) => setEqRoom(e.target.value)} className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Condition</label>
                  <select value={eqStatus} onChange={(e) => setEqStatus(e.target.value as typeof eqStatus)} className={inputClass}>
                    <option>Operational</option>
                    <option>Calibration Due</option>
                    <option>Maintenance</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Weekly use (hrs)</label>
                  <input type="number" min={0} value={eqHours} onChange={(e) => setEqHours(Number(e.target.value))} className={inputClass} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Last inspection</label>
                  <input type="date" value={eqInspected} onChange={(e) => setEqInspected(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Next service</label>
                  <input type="date" value={eqNextService} onChange={(e) => setEqNextService(e.target.value)} className={inputClass} />
                </div>
              </div>
            </div>
            <div className="pt-3 border-t border-border flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setShowEquipmentModal(false)}>Cancel</Button>
              <Button
                onClick={() =>
                  createEquipmentMutation.mutate({
                    name: eqName,
                    serialNo: eqSerial,
                    category: eqCategory,
                    room: eqRoom,
                    status: eqStatus,
                    lastInspection: eqInspected,
                    nextMaintenance: eqNextService,
                    utilizationHoursWeek: eqHours,
                  })
                }
                disabled={!eqName || !eqSerial || !eqCategory || !eqRoom || createEquipmentMutation.isPending}
                variant="primary"
              >
                {createEquipmentMutation.isPending ? "Adding..." : "Add Equipment"}
              </Button>
            </div>
          </div>
        </DialogLayer>
      )}

      {/* Station Detail Modal */}
      {selectedStationForDetail && (
        <DialogLayer onClose={() => setSelectedStationForDetail(null)} label={selectedStationForDetail.title}>
          <div className="w-full max-w-2xl rounded-2xl bg-surface border border-line shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto text-ink animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-start pb-3 border-b border-line">
              <div>
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300">
                  Station #{selectedStationForDetail.number} • {selectedStationForDetail.domain}
                </span>
                <h3 className="text-xl font-bold mt-1 text-ink">{selectedStationForDetail.title}</h3>
                <p className="text-xs text-ink-3">
                  {selectedStationForDetail.department} • NMC Code:{" "}
                  <span className="font-mono text-teal-600 dark:text-teal-400 font-semibold">
                    {selectedStationForDetail.nmcCompetencyCode}
                  </span>
                </p>
              </div>
              <button type="button" onClick={() => setSelectedStationForDetail(null)} className="p-icon-action shrink-0" aria-label="Close">
<Fi name="cross-small" />
</button>
            </div>

            {selectedStationForDetail.criticalStepRequired && (
              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-900 dark:text-amber-200">
                <span className="font-bold flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                  <Fi name="triangle-warning" /> Mandatory Critical Safety Step:
                </span>
                <p className="mt-1">{selectedStationForDetail.criticalStepDescription}</p>
              </div>
            )}

            <div>
              <h4 className="text-sm font-semibold mb-2 text-ink">Checklist Scoring Rubric ({selectedStationForDetail.checklist.length} Steps)</h4>
              <div className="space-y-2">
                {selectedStationForDetail.checklist.map((step, idx) => (
                  <div key={step.id} className="p-2.5 rounded-lg border border-line bg-surface-2 flex justify-between items-start gap-3 text-xs">
                    <div className="flex gap-2">
                      <span className="font-semibold text-ink-3">{idx + 1}.</span>
                      <div>
                        <p className="font-medium text-ink">{step.step}</p>
                        <div className="flex gap-2 mt-1">
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-surface text-ink-3 border border-line">{step.category}</span>
                          {step.isCritical && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-700 dark:text-rose-300 font-semibold">
                              Critical Step
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="font-semibold text-teal-600 dark:text-teal-400 shrink-0">
                      {step.maxMarks} marks
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-line flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setSelectedStationForDetail(null)}>
                Close
              </Button>
            </div>
          </div>
        </DialogLayer>
      )}

      {/* Add Station Modal */}
      {showAddStationModal && (
        <DialogLayer onClose={() => setShowAddStationModal(false)} label="Add OSCE station">
          <div className="w-full max-w-2xl rounded-2xl bg-surface border border-line shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto text-ink animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-center pb-3 border-b border-line">
              <div>
                <h3 className="text-lg font-bold text-ink">Add New OSCE Clinical Station</h3>
                <p className="text-xs text-ink-3">Configure clinical competency, manikin station and checklist rubric</p>
              </div>
              <button type="button" onClick={() => setShowAddStationModal(false)} className="p-icon-action shrink-0" aria-label="Close">
<Fi name="cross-small" />
</button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-ink-2 block mb-1">Station Title</label>
                <input
                  type="text"
                  value={stationTitle}
                  onChange={(e) => setStationTitle(e.target.value)}
                  placeholder="e.g. Lumbar Puncture Procedure on Sim Manikin"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Clinical Department</label>
                  <input list="osce-depts" value={stationDept} onChange={(e) => setStationDept(e.target.value)} className={inputClass} placeholder="e.g. General Medicine" />
                </div>
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Domain</label>
                  <select
                    value={stationDomain}
                    onChange={(e) => setStationDomain(e.target.value as typeof stationDomain)}
                    className={inputClass}
                  >
                    <option value="Procedure">Procedure</option>
                    <option value="Communication">Communication</option>
                    <option value="Emergency">Emergency</option>
                    <option value="Data interpretation">Data interpretation</option>
                    <option value="Physical Exam">Physical Exam</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Duration (Mins)</label>
                  <input
                    type="number"
                    value={stationDuration}
                    onChange={(e) => setStationDuration(Number(e.target.value))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Total Marks</label>
                  <input
                    type="number"
                    value={stationTotalMarks}
                    onChange={(e) => setStationTotalMarks(Number(e.target.value))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Pass Marks</label>
                  <input
                    type="number"
                    value={stationPassMarks}
                    onChange={(e) => setStationPassMarks(Number(e.target.value))}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">NMC Competency Code</label>
                  <input
                    type="text"
                    value={stationNmcCode}
                    onChange={(e) => setStationNmcCode(e.target.value)}
                    placeholder="e.g. IM-11.4 or SU-17.2"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Room / Cubicle</label>
                  <input
                    type="text"
                    value={stationRoom}
                    onChange={(e) => setStationRoom(e.target.value)}
                    placeholder="e.g. Skills Lab Room 3"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-ink-2 block mb-1">Manikin / Simulator Equipment</label>
                <input
                  type="text"
                  value={stationManikin}
                  onChange={(e) => setStationManikin(e.target.value)}
                  placeholder="e.g. Spinal Injection Simulator"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="font-semibold text-ink-2 block mb-1">Mandatory Must-Pass Critical Step</label>
                <textarea
                  value={stationCriticalDesc}
                  onChange={(e) => setStationCriticalDesc(e.target.value)}
                  rows={2}
                  className={inputClass}
                />
              </div>

              {/* Checklist steps editor */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="font-semibold text-ink">Checklist Rubric Steps</label>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setChecklistSteps([
                        ...checklistSteps,
                        { step: "New clinical checklist step", maxMarks: 4, isCritical: false, category: "Execution" },
                      ])
                    }
                    className="text-xs h-6 px-2"
                  >
                    + Add Step
                  </Button>
                </div>
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {checklistSteps.map((item, idx) => (
                    <div key={idx} className="flex gap-2 items-center">
                      <input
                        type="text"
                        value={item.step}
                        onChange={(e) => {
                          const updated = [...checklistSteps];
                          const cur = updated[idx];
                          if (cur) cur.step = e.target.value;
                          setChecklistSteps(updated);
                        }}
                        className={`${inputClass} flex-1 text-xs`}
                      />
                      <input
                        type="number"
                        value={item.maxMarks}
                        onChange={(e) => {
                          const updated = [...checklistSteps];
                          const cur = updated[idx];
                          if (cur) cur.maxMarks = Number(e.target.value);
                          setChecklistSteps(updated);
                        }}
                        className={`${inputClass} !w-16 text-xs`}
                      />
                      <label className="text-[10px] flex items-center gap-1 shrink-0">
                        <input
                          type="checkbox"
                          checked={item.isCritical}
                          onChange={(e) => {
                            const updated = [...checklistSteps];
                            const cur = updated[idx];
                            if (cur) cur.isCritical = e.target.checked;
                            setChecklistSteps(updated);
                          }}
                        />
                        Crit
                      </label>
                      <button type="button" onClick={() => setChecklistSteps(checklistSteps.filter((_, i) => i !== idx))} className="p-icon-action shrink-0" aria-label="Remove">
<Fi name="cross-small" />
</button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-line flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setShowAddStationModal(false)}>
                Cancel
              </Button>
              <Button
                onClick={() =>
                  createStationMutation.mutate({
                    title: stationTitle,
                    department: stationDept,
                    domain: stationDomain,
                    durationMinutes: stationDuration,
                    totalMarks: stationTotalMarks,
                    passMarks: stationPassMarks,
                    nmcCompetencyCode: stationNmcCode,
                    room: stationRoom,
                    manikinEquipment: stationManikin,
                    criticalStepRequired: stationCriticalReq,
                    criticalStepDescription: stationCriticalDesc,
                    checklist: checklistSteps,
                  })
                }
                disabled={!stationTitle || createStationMutation.isPending}
                variant="primary"
              >
                {createStationMutation.isPending ? "Creating..." : "Save Station"}
              </Button>
            </div>
          </div>
        </DialogLayer>
      )}

      {/* Schedule Session Modal */}
      {showAddSessionModal && (
        <DialogLayer onClose={() => setShowAddSessionModal(false)} label="Schedule OSCE exam circuit">
          <div className="w-full max-w-lg rounded-2xl bg-surface border border-line shadow-2xl p-6 space-y-4 text-ink overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-center pb-3 border-b border-line">
              <div>
                <h3 className="text-lg font-bold text-ink">Schedule OSCE Exam Circuit</h3>
                <p className="text-xs text-ink-3">Set exam rotation circuits, batches and lead examiner</p>
              </div>
              <button type="button" onClick={() => setShowAddSessionModal(false)} className="p-icon-action shrink-0" aria-label="Close">
<Fi name="cross-small" />
</button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-ink-2 block mb-1">Session Title</label>
                <input
                  type="text"
                  value={sessionTitle}
                  onChange={(e) => setSessionTitle(e.target.value)}
                  placeholder="e.g. Phase 3 Part 2 Comprehensive Clinical OSCE"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Target Batch</label>
                  <input
                    type="text"
                    list="osce-batches"
                    value={sessionBatch}
                    onChange={(e) => setSessionBatch(e.target.value)}
                    placeholder="e.g. MBBS 2024 Batch"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Department / Board</label>
                  <input
                    type="text"
                    list="osce-depts"
                    value={sessionDept}
                    onChange={(e) => setSessionDept(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Date</label>
                  <input
                    type="date"
                    value={sessionDate}
                    onChange={(e) => setSessionDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Time Slot</label>
                  <input
                    type="text"
                    value={sessionTime}
                    onChange={(e) => setSessionTime(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-ink-2 block mb-1">Circuit Venue</label>
                <input
                  type="text"
                  value={sessionVenue}
                  onChange={(e) => setSessionVenue(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Total Candidates</label>
                  <input
                    type="number"
                    value={sessionCandidates}
                    onChange={(e) => setSessionCandidates(Number(e.target.value))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Lead Examiner</label>
                  <input
                    type="text"
                    value={sessionExaminer}
                    onChange={(e) => setSessionExaminer(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-line flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setShowAddSessionModal(false)}>
                Cancel
              </Button>
              <Button
                onClick={() =>
                  createSessionMutation.mutate({
                    title: sessionTitle,
                    batch: sessionBatch,
                    department: sessionDept,
                    date: sessionDate,
                    timeSlot: sessionTime,
                    venue: sessionVenue,
                    totalCandidates: sessionCandidates,
                    leadExaminer: sessionExaminer,
                  })
                }
                disabled={!sessionTitle || !sessionBatch || !sessionDept || !sessionVenue || !sessionExaminer || createSessionMutation.isPending}
                variant="primary"
              >
                {createSessionMutation.isPending ? "Scheduling..." : "Schedule Circuit"}
              </Button>
            </div>
          </div>
        </DialogLayer>
      )}

      {/* Book Lab Slot Modal */}
      {showBookingModal && (
        <DialogLayer onClose={() => setShowBookingModal(false)} label="Book simulation lab slot">
          <div className="w-full max-w-lg rounded-2xl bg-surface border border-line shadow-2xl p-6 space-y-4 text-ink overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-center pb-3 border-b border-line">
              <div>
                <h3 className="text-lg font-bold text-ink">Book Skills Simulation Lab Slot</h3>
                <p className="text-xs text-ink-3">Reserve manikin suites, task trainers, or simulation cubicles</p>
              </div>
              <button type="button" onClick={() => setShowBookingModal(false)} className="p-icon-action shrink-0" aria-label="Close">
<Fi name="cross-small" />
</button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Applicant Name</label>
                  <input
                    type="text"
                    value={role === "student" ? data.viewer.name : bookApplicantName}
                    disabled={role === "student"}
                    onChange={(e) => setBookApplicantName(e.target.value)}
                    placeholder={data.viewer.name}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Role</label>
                  <select
                    value={bookApplicantRole}
                    onChange={(e) => setBookApplicantRole(e.target.value as typeof bookApplicantRole)}
                    className={inputClass}
                  >
                    <option value="Student">Student</option>
                    <option value="Resident">Resident</option>
                    <option value="Faculty">Faculty</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Room / Cubicle</label>
                  <input
                    type="text"
                    value={bookRoom}
                    onChange={(e) => setBookRoom(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Equipment / Manikin</label>
                  <input
                    type="text"
                    value={bookEquipment}
                    onChange={(e) => setBookEquipment(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Date</label>
                  <input
                    type="date"
                    value={bookDate}
                    onChange={(e) => setBookDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Time Slot</label>
                  <input
                    type="text"
                    value={bookTime}
                    onChange={(e) => setBookTime(e.target.value)}
                    placeholder="e.g. 14:00 - 15:30"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-ink-2 block mb-1">Practice Purpose</label>
                <select
                  value={bookPurpose}
                  onChange={(e) => setBookPurpose(e.target.value as typeof bookPurpose)}
                  className={inputClass}
                >
                  <option value="Independent Practice">Independent Practice</option>
                  <option value="Faculty-Guided Demo">Faculty-Guided Demo</option>
                  <option value="Remediation Training">Remediation Training</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-ink-2 block mb-1">Notes / Skill Objectives</label>
                <textarea
                  value={bookNotes}
                  onChange={(e) => setBookNotes(e.target.value)}
                  placeholder="Mention specific procedure you will be practicing..."
                  rows={2}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="pt-3 border-t border-line flex justify-end gap-2.5">
              <Button variant="secondary" onClick={() => setShowBookingModal(false)}>
                Cancel
              </Button>
              <Button
                onClick={() =>
                  createBookingMutation.mutate({
                    applicantName: bookApplicantName || data.viewer.name,
                    applicantRole: bookApplicantRole,
                    stationOrRoom: bookRoom,
                    equipment: bookEquipment,
                    date: bookDate,
                    timeSlot: bookTime,
                    purpose: bookPurpose,
                    notes: bookNotes,
                  })
                }
                disabled={!bookRoom || !bookEquipment || !bookTime || createBookingMutation.isPending}
                variant="primary"
              >
                {createBookingMutation.isPending ? "Submitting..." : "Submit Reservation"}
              </Button>
            </div>
          </div>
        </DialogLayer>
      )}

      {/* Grade Candidate Modal */}
      {showGradeModal && (
        <DialogLayer onClose={() => setShowGradeModal(false)} label="Grade candidate">
          <div className="w-full max-w-lg rounded-2xl bg-surface border border-line shadow-2xl p-6 space-y-4 text-ink overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-center pb-3 border-b border-line">
              <div>
                <h3 className="text-lg font-bold text-ink">Grade Candidate Clinical Performance</h3>
                <p className="text-xs text-ink-3">Evaluate checklist steps, critical safety criteria and CBME logbook certification</p>
              </div>
              <button type="button" onClick={() => setShowGradeModal(false)} className="p-icon-action shrink-0" aria-label="Close">
<Fi name="cross-small" />
</button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Student Full Name</label>
                  <input
                    type="text"
                    value={gradeStudentName}
                    onChange={(e) => setGradeStudentName(e.target.value)}
                    placeholder="e.g. Ramesh Kumar"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Roll / Register Number</label>
                  <input
                    type="text"
                    value={gradeRollNo}
                    onChange={(e) => setGradeRollNo(e.target.value)}
                    placeholder="e.g. MED22-065"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">MBBS Batch</label>
                  <input
                    type="text"
                    list="osce-batches"
                    value={gradeBatch}
                    onChange={(e) => setGradeBatch(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink-2 block mb-1">Assigned Station</label>
                  <select
                    value={gradeStationId}
                    onChange={(e) => setGradeStationId(e.target.value)}
                    className={inputClass}
                  >
                    {data.stations.map((s) => (
                      <option key={s.id} value={s.id}>
                        Station {s.number}: {s.title} ({s.totalMarks}m)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-semibold text-ink-2 block mb-1">Exam Circuit (optional)</label>
                <select value={gradeSessionId} onChange={(e) => setGradeSessionId(e.target.value)} className={inputClass}>
                  <option value="">Not part of a scheduled circuit</option>
                  {data.sessions.map((sx) => (
                    <option key={sx.id} value={sx.id}>{sx.title} ({sx.date})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-ink-2 block mb-1">Marks Awarded</label>
                <input
                  type="number"
                  value={gradeScore}
                  onChange={(e) => setGradeScore(Number(e.target.value))}
                  className={inputClass}
                />
              </div>

              <div className="p-2.5 rounded-lg bg-surface-2 border border-line space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gradeCriticalMet}
                    onChange={(e) => setGradeCriticalMet(e.target.checked)}
                  />
                  <span className="font-semibold text-ink">
                    Candidate Satisfied All Mandatory Critical Steps
                  </span>
                </label>
                <p className="text-[11px] text-ink-3 ml-5">
                  If unchecked, score will automatically be flagged for skills remediation regardless of total marks.
                </p>
              </div>

              <div>
                <label className="font-semibold text-ink-2 block mb-1">Evaluator Feedback & Recommendations</label>
                <textarea
                  value={gradeRemarks}
                  onChange={(e) => setGradeRemarks(e.target.value)}
                  placeholder="e.g. Good communication; ensure needle angle remains consistent during deep tissue suture."
                  rows={2}
                  className={inputClass}
                />
              </div>

              <div className="p-2.5 rounded-lg bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gradeCbmeCertified}
                    onChange={(e) => setGradeCbmeCertified(e.target.checked)}
                  />
                  <span className="font-semibold text-teal-800 dark:text-teal-200">
                    Certify Skill Level in NMC Competency Logbook (SH Level)
                  </span>
                </label>
              </div>
            </div>

            <div className="pt-3 border-t border-line flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setShowGradeModal(false)}>
                Cancel
              </Button>
              <Button
                onClick={() =>
                  gradeStudentMutation.mutate({
                    studentName: gradeStudentName,
                    rollNo: gradeRollNo,
                    batch: gradeBatch,
                    stationId: gradeStationId || (data.stations[0]?.id || ""),
                    sessionId: gradeSessionId,
                    score: gradeScore,
                    criticalStepMet: gradeCriticalMet,
                    evaluatorRemarks: gradeRemarks,
                    cbmeCertified: gradeCbmeCertified,
                  })
                }
                disabled={!gradeStudentName || !gradeRollNo || !gradeBatch || data.stations.length === 0 || gradeStudentMutation.isPending}
                variant="primary"
              >
                {gradeStudentMutation.isPending ? "Recording..." : "Save Evaluation"}
              </Button>
            </div>
          </div>
        </DialogLayer>
      )}
    </div>
  );
}
