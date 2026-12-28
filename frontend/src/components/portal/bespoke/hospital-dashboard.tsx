"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api/client";
import { z } from "zod";
import {
  HospitalOverviewSchema,
  HospitalDepartment,
  HospitalRotationItem,
  UpdateHospitalCensusInput,
  CertifyRotationInput,
} from "@/lib/api/hospital-schemas";
import { toCsv } from "@/lib/csv";
import { TemplateSkeleton } from "@/components/modules/shared";
import { ChartView } from "@/components/charts/chart-card";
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
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/auth/roles";
import { ConfirmDialog, DialogLayer, Toast, useToast } from "./portal-kit";

type TabKey = "overview" | "departments" | "rotations" | "nmc-compliance" | "census-log";

export function HospitalDashboardModule({}: { role: Role }) {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [selectedCategory, setSelectedCategory] = useState<string>("All Categories");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const { toast, show, dismiss } = useToast();
  const [removingDept, setRemovingDept] = useState<{ id: string; name: string } | null>(null);

  // Census modal state
  const [showCensusModal, setShowCensusModal] = useState<boolean>(false);
  const [selectedDeptForCensus, setSelectedDeptForCensus] = useState<string>("");
  const [censusOpd, setCensusOpd] = useState<number>(120);
  const [censusIpd, setCensusIpd] = useState<number>(10);
  const [censusOccupiedBeds, setCensusOccupiedBeds] = useState<number>(110);
  const [censusSurgeries, setCensusSurgeries] = useState<number>(0);
  const [censusDeliveries, setCensusDeliveries] = useState<number>(0);
  const [censusNotes, setCensusNotes] = useState<string>("");
  const [censusIcu, setCensusIcu] = useState<number>(0);
  const [censusDischarges, setCensusDischarges] = useState<number>(0);
  const [censusCases, setCensusCases] = useState<string>("");

  // department set-up and hospital facilities
  const [deptModal, setDeptModal] = useState<{ id: string | null } | null>(null);
  const [dName, setDName] = useState("");
  const [dCategory, setDCategory] = useState<HospitalDepartment["category"]>("Medicine & Allied");
  const [dHod, setDHod] = useState("");
  const [dBeds, setDBeds] = useState(0);
  const [dIcu, setDIcu] = useState(0);
  const [dTarget, setDTarget] = useState(0);
  const [dUnits, setDUnits] = useState("");
  const [deptError, setDeptError] = useState<string | null>(null);
  const [showFacilities, setShowFacilities] = useState(false);
  const [fName, setFName] = useState("");
  const [fLab, setFLab] = useState("");
  const [fWhole, setFWhole] = useState("");
  const [fComponent, setFComponent] = useState("");
  const [fLicensed, setFLicensed] = useState(false);
  const [facilitiesError, setFacilitiesError] = useState<string | null>(null);
  const [censusError, setCensusError] = useState<string | null>(null);

  // Rotation sign-off modal state
  const [showCertifyModal, setShowCertifyModal] = useState<boolean>(false);
  const [certifyingRotation, setCertifyingRotation] = useState<HospitalRotationItem | null>(null);
  const [certifyCompetencies, setCertifyCompetencies] = useState<number>(1);
  const [certifyAttendance, setCertifyAttendance] = useState<number>(90);
  const [certifyRemarks, setCertifyRemarks] = useState<string>("");
  const [certifyError, setCertifyError] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["hospital-overview"],
    queryFn: () => apiFetch("/api/v1/hospital/overview", HospitalOverviewSchema),
    refetchInterval: 30_000,
  });

  const flash = show;

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refetch();
    setIsRefreshing(false);
  };

  const censusMutation = useMutation({
    mutationFn: (input: UpdateHospitalCensusInput) =>
      apiFetch("/api/v1/hospital/census", z.any(), { method: "POST", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["hospital-overview"] });
      setShowCensusModal(false);
      setCensusNotes("");
      setCensusError(null);
      flash("Ward census recorded successfully and NMC compliance norms recalculated.");
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        setCensusError(err.message);
      } else {
        setCensusError("Failed to record census. Please check the values entered.");
      }
    },
  });

  const certifyMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: CertifyRotationInput }) =>
      apiFetch(`/api/v1/hospital/rotations/${id}/certify`, z.any(), { method: "POST", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["hospital-overview"] });
      setShowCertifyModal(false);
      setCertifyingRotation(null);
      setCertifyRemarks("");
      setCertifyError(null);
      flash("Clinical rotation certified. CBME logbook updated.");
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        setCertifyError(err.message);
      } else {
        setCertifyError("Failed to certify clinical rotation.");
      }
    },
  });

  const errText = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

  const deptMutation = useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: Record<string, unknown> }) =>
      id
        ? apiFetch(`/api/v1/hospital/departments/${id}`, z.any(), { method: "PUT", body: input })
        : apiFetch("/api/v1/hospital/departments", z.any(), { method: "POST", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["hospital-overview"] });
      setDeptModal(null);
      setDeptError(null);
      flash("Department saved.");
    },
    onError: (err: unknown) => setDeptError(errText(err, "Couldn't save the department.")),
  });

  const removeDeptMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/hospital/departments/${id}`, z.any(), { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["hospital-overview"] });
      flash("Department removed.");
    },
    onError: (err: unknown) => flash(errText(err, "Couldn't remove the department."), "error"),
  });

  const facilitiesMutation = useMutation({
    mutationFn: (input: Record<string, unknown>) => apiFetch("/api/v1/hospital/profile", z.any(), { method: "PUT", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["hospital-overview"] });
      setShowFacilities(false);
      setFacilitiesError(null);
      flash("Hospital facilities saved; NMC norms recalculated.");
    },
    onError: (err: unknown) => setFacilitiesError(errText(err, "Couldn't save the facilities.")),
  });

  const openDeptModal = (dept?: HospitalDepartment) => {
    setDeptModal({ id: dept?.id ?? null });
    setDName(dept?.name ?? "");
    setDCategory(dept?.category ?? "Medicine & Allied");
    setDHod(dept?.hod ?? "");
    setDBeds(dept?.teachingBeds ?? 0);
    setDIcu(dept?.icuBeds ?? 0);
    setDTarget(dept?.cbmeTargetCases ?? 0);
    setDUnits(dept?.units.join(", ") ?? "");
    setDeptError(null);
  };

  const openFacilities = () => {
    const pr = data?.profile;
    setFName(pr?.hospitalName ?? "");
    setFLab(pr?.labTestsDaily != null ? String(pr.labTestsDaily) : "");
    setFWhole(pr?.bloodWholeUnits != null ? String(pr.bloodWholeUnits) : "");
    setFComponent(pr?.bloodComponentUnits != null ? String(pr.bloodComponentUnits) : "");
    setFLicensed(pr?.bloodBankLicensed ?? false);
    setFacilitiesError(null);
    setShowFacilities(true);
  };

  const openCensusModalFor = (dept?: HospitalDepartment) => {
    if (dept) {
      setSelectedDeptForCensus(dept.name);
      setCensusOpd(dept.opdDaily);
      setCensusIpd(dept.ipdAdmissionsDaily);
      setCensusOccupiedBeds(dept.occupiedBeds);
      setCensusSurgeries(0);
      setCensusDeliveries(0);
      setCensusIcu(dept.icuOccupied);
      setCensusDischarges(0);
      setCensusCases(dept.studentCasesWeekly > 0 ? String(dept.studentCasesWeekly) : "");
    } else if (data && data.departments.length > 0) {
      const first = data.departments[0];
      if (first) {
        setSelectedDeptForCensus(first.name);
        setCensusOpd(first.opdDaily);
        setCensusIpd(first.ipdAdmissionsDaily);
        setCensusOccupiedBeds(first.occupiedBeds);
        setCensusIcu(first.icuOccupied);
        setCensusCases(first.studentCasesWeekly > 0 ? String(first.studentCasesWeekly) : "");
      }
      setCensusSurgeries(0);
      setCensusDeliveries(0);
      setCensusDischarges(0);
    }
    setCensusNotes("");
    setCensusError(null);
    setShowCensusModal(true);
  };

  const openCertifyModalFor = (rot: HospitalRotationItem) => {
    setCertifyingRotation(rot);
    setCertifyCompetencies(rot.competenciesSigned + 1);
    setCertifyAttendance(rot.attendance);
    setCertifyRemarks("");
    setCertifyError(null);
    setShowCertifyModal(true);
  };

  const handleCensusSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeptForCensus) {
      setCensusError("Please select a department.");
      return;
    }
    censusMutation.mutate({
      department: selectedDeptForCensus,
      opd: Number(censusOpd),
      ipdAdmissions: Number(censusIpd),
      occupiedBeds: Number(censusOccupiedBeds),
      surgeries: Number(censusSurgeries) || undefined,
      deliveries: Number(censusDeliveries) || undefined,
      icuOccupied: Number(censusIcu) || undefined,
      discharges: Number(censusDischarges) || undefined,
      casesPerStudent: censusCases.trim() === "" ? undefined : Number(censusCases),
      notes: censusNotes.trim() || undefined,
    });
  };

  const handleCertifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!certifyingRotation) return;
    certifyMutation.mutate({
      id: certifyingRotation.id,
      input: {
        rotationId: certifyingRotation.id,
        competenciesSigned: Number(certifyCompetencies),
        attendance: Number(certifyAttendance),
        remarks: certifyRemarks.trim() || undefined,
      },
    });
  };

  const filteredDepartments = useMemo(() => {
    if (!data) return [];
    return data.departments.filter((d) => {
      const matchesCat = selectedCategory === "All Categories" || d.category === selectedCategory;
      const matchesSearch =
        d.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        d.hod.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCat && matchesSearch;
    });
  }, [data, selectedCategory, searchQuery]);

  const exportCsv = () => {
    if (!data) return;
    const header = ["Department", "Category", "HOD", "Teaching Beds", "Occupied Beds", "Occupancy %", "Daily OPD", "Daily IPD", "Status"];
    const rows = data.departments.map((d) => [
      d.name,
      d.category,
      d.hod,
      d.teachingBeds,
      d.occupiedBeds,
      `${d.occupancyPercent}%`,
      d.opdDaily,
      d.ipdAdmissionsDaily,
      d.status,
    ]);
    const csvContent = toCsv([header, ...rows]);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `teaching-hospital-census-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportNmcCsv = () => {
    if (!data) return;
    const header = ["Norm ID", "Requirement", "Current Observed", "Mandated Standard", "Compliance Status", "Remediation"];
    const rows = data.nmcNorms.map((n) => [
      n.id,
      n.title,
      n.currentValue,
      n.normRequirement,
      n.status,
      n.remediation || "N/A",
    ]);
    const csvContent = toCsv([header, ...rows]);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `nmc-msr-compliance-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (isLoading) return <TemplateSkeleton />;
  if (error || !data) {
    return (
      <EmptyState
        title="Failed to load Teaching Hospital data"
        body="Could not connect to the hospital information system or live census feed."
        action={<Button variant="primary" onClick={() => refetch()}>Try Again</Button>}
      />
    );
  }

  const { kpis, departments, nmcNorms, recentLogs, activeRotations, monthlyTrends } = data;
  const isOccupancyCompliant = kpis.occupancyRate >= 80;
  const canManage = data.permissions.manage;
  const canCertify = data.permissions.certify;

  // Chart data for departmental beds
  const deptBedChartData = departments.slice(0, 7).map((d) => ({
    dept: d.name.replace("General ", "Gen. ").replace("Respiratory ", "Resp. "),
    Occupied: d.occupiedBeds,
    Available: Math.max(0, d.teachingBeds - d.occupiedBeds),
  }));

  return (
    <div className="space-y-6">
      {/* Flash Banner */}
      <Toast toast={toast} onDismiss={dismiss} />
      <ConfirmDialog
        open={Boolean(removingDept)}
        onClose={() => setRemovingDept(null)}
        onConfirm={() => removingDept && removeDeptMutation.mutate(removingDept.id, { onSettled: () => setRemovingDept(null) })}
        busy={removeDeptMutation.isPending}
        title="Remove this department?"
        body={
          <>
            <strong className="font-semibold text-ink">{removingDept?.name}</strong> and its census history will be removed. This can’t be undone.
          </>
        }
        confirmLabel="Remove department"
      />

      {/* Tabs & Actions Toolbar */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="overflow-x-auto">
          <div className="p-segment" role="tablist" aria-label="Teaching hospital views">
            {[
              { key: "overview", label: "Overview & Live Census", icon: "dashboard" },
              { key: "departments", label: "Wards & Departments", count: departments.length, icon: "building" },
              { key: "rotations", label: "CBME Rotations", count: activeRotations.length, icon: "stethoscope" },
              { key: "nmc-compliance", label: "NMC Council Audit", count: nmcNorms.length, icon: "shield-check" },
              { key: "census-log", label: "Audit Trail", count: recentLogs.length, icon: "scroll" },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                onClick={() => setActiveTab(tab.key as TabKey)}
              >
                <Fi name={tab.icon} /> {tab.label}
                {tab.count !== undefined ? <span className="p-count">{tab.count}</span> : null}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            title="Refresh"
          >
            {isRefreshing ? <Spinner className="size-3.5" /> : <Fi name="refresh" className="text-xs" />}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={exportCsv}
            className="flex items-center gap-1.5"
          >
            <Fi name="document" className="text-xs" />
            Export Census CSV
          </Button>
          {canManage && (
            <>
              <Button variant="secondary" size="sm" onClick={openFacilities} className="flex items-center gap-1.5">
                <Fi name="hospital" className="text-xs" />
                Hospital Facilities
              </Button>
              <Button variant="secondary" size="sm" onClick={() => openDeptModal()} className="flex items-center gap-1.5">
                <Fi name="plus" className="text-xs" />
                Add Department
              </Button>
              {departments.length > 0 && (
                <Button variant="primary" size="sm" onClick={() => openCensusModalFor()} className="flex items-center gap-1.5">
                  <Fi name="plus" className="text-xs" />
                  Update Daily Census
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {departments.length === 0 && (
        <EmptyState
          title="No departments set up yet"
          body={canManage ? "Add your hospital's wards and departments, then record the first daily census to see occupancy, trends and NMC norm status." : "The hospital's wards haven't been set up yet."}
          action={canManage ? <Button variant="primary" onClick={() => openDeptModal()}>Add Department</Button> : undefined}
        />
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* Top KPI Cards (Clean, simple layout) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() => setActiveTab("departments")}
              className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
            >
              <div className="flex items-center gap-3">
                <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", isOccupancyCompliant ? "bg-teal/10 text-teal" : "bg-rose/10 text-rose")}>
                  <Fi name="bed" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-ink-2">Bed Occupancy Rate</div>
                  <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">
                    {kpis.occupancyRate}%
                  </div>
                </div>
              </div>
              <p className="mt-2.5 truncate text-xs text-ink-3">
                {kpis.occupiedBeds} / {kpis.totalBeds} beds · NMC Min 80%
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("census-log")}
              className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
            >
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky/10 text-sky">
                  <Fi name="users-alt" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-ink-2">Daily OPD Footfall</div>
                  <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">
                    {kpis.dailyOpd.toLocaleString()}
                  </div>
                </div>
              </div>
              <p className="mt-2.5 truncate text-xs text-ink-3">
                IPD Admissions: {kpis.dailyIpdAdmissions} · Discharges: {kpis.dailyDischarges}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("departments")}
              className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
            >
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber/10 text-amber">
                  <Fi name="heart-rate" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-ink-2">Critical Care (ICU / ICCU)</div>
                  <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">
                    {kpis.icuOccupiedBeds} / {kpis.totalIcuBeds}
                  </div>
                </div>
              </div>
              <p className="mt-2.5 truncate text-xs text-ink-3">
                {kpis.totalIcuBeds > 0 ? Math.round((kpis.icuOccupiedBeds / kpis.totalIcuBeds) * 100) : 0}% load · Emergency: {kpis.emergencyFootfall} pts
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("nmc-compliance")}
              className="flex flex-col justify-between rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-colors hover:border-brand/40"
            >
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                  <Fi name="shield-check" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-ink-2">NMC / Council Compliance</div>
                  <div className="mt-0.5 text-xl font-bold leading-tight text-ink tabular-nums">
                    {kpis.nmcComplianceScore}%
                  </div>
                </div>
              </div>
              <p className="mt-2.5 truncate text-xs text-ink-3">
                {kpis.monthlySurgeries} surgeries · {kpis.clinicalMaterialAvg} cases/wk
              </p>
            </button>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Monthly Trend Chart */}
            <Card className="min-w-0 overflow-hidden border-[var(--line)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[var(--ink)]">6-Month Clinical Material Trend</h3>
                  <p className="text-xs text-[var(--ink-2)]">OPD Footfall (÷10), IPD Admissions &amp; Bed Occupancy %</p>
                </div>
                <Badge tone="neutral">Live HIS Sync</Badge>
              </div>
              <ChartView
                spec={{
                  type: "line",
                  title: "6-Month Trend",
                  data: monthlyTrends.map((m) => ({
                    name: m.name,
                    "OPD (÷10)": m.opdDivided10,
                    IPD: m.ipd,
                    "Occupancy %": m.occupancy,
                  })),
                  xKey: "name",
                  series: ["OPD (÷10)", "IPD", "Occupancy %"],
                }}
                height={260}
              />
            </Card>

            {/* Department Bed Occupancy Bar Chart */}
            <Card className="min-w-0 overflow-hidden border-[var(--line)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[var(--ink)]">Teaching Bed Distribution by Specialty</h3>
                  <p className="text-xs text-[var(--ink-2)]">Occupied vs Available Teaching Beds</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setActiveTab("departments")} className="text-xs">
                  View All &rarr;
                </Button>
              </div>
              <ChartView
                spec={{
                  type: "bar",
                  title: "Bed Distribution",
                  data: deptBedChartData,
                  xKey: "dept",
                  series: ["Occupied", "Available"],
                }}
                height={260}
              />
            </Card>
          </div>

          {/* Quick Department Snapshot */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[var(--ink)]">Clinical Department Census Snapshot</h3>
              <Button variant="secondary" size="sm" onClick={() => setActiveTab("departments")}>
                Manage All {departments.length} Wards
              </Button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {departments.slice(0, 3).map((dept) => (
                <Card key={dept.id} className="border-[var(--line)]">
                  <CardBody className="p-4 space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <h4 className="font-semibold text-sm text-[var(--ink)]">{dept.name}</h4>
                        <p className="text-xs text-[var(--ink-2)]">{dept.hod}</p>
                      </div>
                      <Badge
                        tone={
                          dept.status === "Optimal"
                            ? "teal"
                            : dept.status === "Surplus"
                            ? "sky"
                            : "amber"
                        }
                      >
                        {dept.status}
                      </Badge>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-[var(--ink-2)]">Bed Occupancy:</span>
                        <span className="font-semibold text-[var(--ink)]">
                          {dept.occupiedBeds} / {dept.teachingBeds} ({dept.occupancyPercent}%)
                        </span>
                      </div>
                      <Progress
                        value={dept.occupancyPercent}
                        tone={dept.occupancyPercent >= 80 ? "teal" : "amber"}
                        className="h-1.5"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-[var(--line)]">
                      <div>
                        <span className="text-[var(--ink-3)] block">Daily OPD</span>
                        <span className="font-semibold text-[var(--ink)]">{dept.opdDaily} pts</span>
                      </div>
                      <div>
                        <span className="text-[var(--ink-3)] block">Active Students</span>
                        <span className="font-semibold text-teal-600 dark:text-teal-400">{dept.activeStudents} MBBS</span>
                      </div>
                    </div>
                  </CardBody>
                </Card>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WARDS & DEPARTMENTS */}
      {activeTab === "departments" && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              {["All Categories", "Medicine & Allied", "Surgery & Allied", "OBG & Paediatrics", "Emergency & Critical Care"].map(
                (cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={cn(
                      "px-3 py-1.5 text-xs rounded-full font-medium transition-colors border",
                      selectedCategory === cat
                        ? "border-[var(--brand)] bg-[var(--brand)] text-white"
                        : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--line-2)] hover:text-[var(--ink)]"
                    )}
                  >
                    {cat}
                  </button>
                )
              )}
            </div>
            <div className="w-full sm:w-64">
              <input
                type="text"
                placeholder="Search department or HOD..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={cn(inputClass, "text-xs py-1.5")}
              />
            </div>
          </div>

          {/* Department Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredDepartments.map((dept) => (
              <Card key={dept.id} className="border-[var(--line)] flex flex-col justify-between">
                <CardBody className="p-4 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                        {dept.category}
                      </span>
                      <h4 className="font-bold text-sm text-[var(--ink)]">{dept.name}</h4>
                      <p className="text-xs text-[var(--ink-2)] mt-0.5">HOD: {dept.hod}</p>
                    </div>
                    <Badge
                      tone={
                        dept.status === "Optimal"
                          ? "teal"
                          : dept.status === "Surplus"
                          ? "sky"
                          : "amber"
                      }
                    >
                      {dept.status}
                    </Badge>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-[var(--ink-2)]">Bed Occupancy</span>
                      <span className="font-semibold text-[var(--ink)]">
                        {dept.occupiedBeds} / {dept.teachingBeds} ({dept.occupancyPercent}%)
                      </span>
                    </div>
                    <Progress
                      value={dept.occupancyPercent}
                      tone={dept.occupancyPercent >= 80 ? "teal" : "amber"}
                      className="h-2"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-[var(--line)]">
                    <div>
                      <span className="text-[11px] text-[var(--ink-3)] block">Daily Outpatients</span>
                      <span className="font-semibold text-[var(--ink)]">{dept.opdDaily} pts/day</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-[var(--ink-3)] block">Daily Admissions</span>
                      <span className="font-semibold text-[var(--ink)]">{dept.ipdAdmissionsDaily} pts/day</span>
                    </div>
                    {dept.surgeriesMonthly !== undefined && (
                      <div>
                        <span className="text-[11px] text-[var(--ink-3)] block">Surgeries (Monthly)</span>
                        <span className="font-semibold text-[var(--ink)]">{dept.surgeriesMonthly} cases</span>
                      </div>
                    )}
                    {dept.deliveriesMonthly !== undefined && (
                      <div>
                        <span className="text-[11px] text-[var(--ink-3)] block">Deliveries (Monthly)</span>
                        <span className="font-semibold text-[var(--ink)]">{dept.deliveriesMonthly} cases</span>
                      </div>
                    )}
                    <div>
                      <span className="text-[11px] text-[var(--ink-3)] block">Student Cases / Wk</span>
                      <span className="font-semibold text-[var(--ink)]">
                        {dept.studentCasesWeekly} / {dept.cbmeTargetCases} target
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-[var(--ink-3)] block">Active Students</span>
                      <span className="font-semibold text-teal-600 dark:text-teal-400">
                        {dept.activeStudents} Posting
                      </span>
                    </div>
                  </div>

                  {dept.statusNotes && (
                    <div className="p-2 rounded bg-[var(--surface-2)] text-[11px] text-[var(--ink-2)] border border-[var(--line)]">
                      {dept.statusNotes}
                    </div>
                  )}

                  <div className="pt-2 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[var(--ink-3)]">
                      {dept.units.length} Unit{dept.units.length > 1 ? "s" : ""}: {dept.units.join(", ")}
                    </span>
                    {canManage && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button variant="secondary" size="sm" onClick={() => openDeptModal(dept)} className="text-xs h-7 px-2.5">
                          Edit
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setRemovingDept({ id: dept.id, name: dept.name });
                          }}
                          className="text-xs h-7 px-2.5"
                        >
                          Remove
                        </Button>
                        <Button variant="secondary" size="sm" onClick={() => openCensusModalFor(dept)} className="text-xs h-7 px-2.5">
                          Record Census
                        </Button>
                      </div>
                    )}
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: CBME ROTATIONS */}
      {activeTab === "rotations" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[var(--ink)]">Active Clinical Postings & CBME Sign-Offs</h3>
              <p className="text-xs text-[var(--ink-2)]">
                MBBS Phase II, Phase III & Internship (CRMI) clinical ward postings synchronized from academic rotations.
              </p>
            </div>
            <Badge tone="teal">
              NMC CBME Logbook Norms
            </Badge>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--surface)]">
            <table className="w-full text-left text-xs text-[var(--ink-2)]">
              <thead className="bg-[var(--surface-2)] text-[var(--ink)] font-semibold border-b border-[var(--line)]">
                <tr>
                  <th className="p-3">Student & Reg No</th>
                  <th className="p-3">Phase</th>
                  <th className="p-3">Department & Unit</th>
                  <th className="p-3">Posting Period</th>
                  <th className="p-3">Clinical Supervisor</th>
                  <th className="p-3">Attendance</th>
                  <th className="p-3">Competencies Signed</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {activeRotations.map((rot) => (
                  <tr key={rot.id} className="hover:bg-[var(--surface-2)]/50 transition-colors">
                    <td className="p-3 font-medium text-[var(--ink)]">
                      <div>{rot.student}</div>
                      <div className="text-[11px] text-[var(--ink-3)] font-mono">{rot.regNo}</div>
                    </td>
                    <td className="p-3">
                      <Badge tone="neutral">
                        {rot.phase}
                      </Badge>
                    </td>
                    <td className="p-3">
                      <div className="font-medium text-[var(--ink)]">{rot.department}</div>
                      <div className="text-[11px] text-[var(--ink-3)]">{rot.unit}</div>
                    </td>
                    <td className="p-3 text-[11px]">
                      {rot.startDate} &rarr; {rot.endDate}
                    </td>
                    <td className="p-3 text-[var(--ink)]">{rot.supervisor}</td>
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        <span className={cn("font-semibold", rot.attendance < 75 ? "text-rose-600" : "text-emerald-600")}>
                          {rot.attendance}%
                        </span>
                        <div className="w-12 bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                          <div
                            className={cn("h-full", rot.attendance < 75 ? "bg-rose-500" : "bg-emerald-500")}
                            style={{ width: `${rot.attendance}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="p-3">
                      <span className="font-semibold text-[var(--ink)]">{rot.competenciesSigned}</span>
                      <span className="text-[var(--ink-3)]"> / 8 certified</span>
                    </td>
                    <td className="p-3">
                      <Badge
                        tone={rot.status === "Active" ? "teal" : "sky"}
                      >
                        {rot.status}
                      </Badge>
                    </td>
                    <td className="p-3 text-right">
                      {canCertify && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openCertifyModalFor(rot)}
                          className="text-xs h-7 px-2.5"
                        >
                          Certify Sign-Off
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: NMC / COUNCIL AUDIT */}
      {activeTab === "nmc-compliance" && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[var(--ink)]">
                NMC Minimum Standard Requirements (MSR) Compliance Audit
              </h3>
              <p className="text-xs text-[var(--ink-2)]">
                Assessed against NMC Undergraduate Medical Education Board (UGMEB) Regulations 2023.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={exportNmcCsv} className="flex items-center gap-1.5">
                <Fi name="document" className="text-xs" />
                Download NMC Dossier CSV
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {nmcNorms.map((norm) => (
              <Card key={norm.id} className="border-[var(--line)]">
                <CardBody className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-semibold text-sm text-[var(--ink)]">{norm.title}</h4>
                    <Badge
                      tone={
                        norm.status === "Pass"
                          ? "teal"
                          : norm.status === "Warning"
                          ? "amber"
                          : "rose"
                      }
                    >
                      {norm.status}
                    </Badge>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-3)]">Current Observed:</span>
                      <span className="font-bold text-[var(--ink)]">{norm.currentValue}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-3)]">NMC Requirement:</span>
                      <span className="font-medium text-[var(--ink-2)]">{norm.normRequirement}</span>
                    </div>
                  </div>

                  {norm.remediation && (
                    <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-900 dark:text-amber-200">
                      <strong>Remediation Note:</strong> {norm.remediation}
                    </div>
                  )}
                </CardBody>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: AUDIT TRAIL */}
      {activeTab === "census-log" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[var(--ink)]">Daily Ward Census & Certification Audit Log</h3>
              <p className="text-xs text-[var(--ink-2)]">
                Immutable record of clinical bed adjustments, attendance updates, and CBME competency sign-offs.
              </p>
            </div>
            <Badge tone="neutral">
              Live Audit Trail
            </Badge>
          </div>

          <div className="space-y-3">
            {recentLogs.map((log) => (
              <Card key={log.id} className="border-[var(--line)]">
                <CardBody className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge tone="neutral" className="font-mono">
                        {log.department}
                      </Badge>
                      <span className="text-xs font-semibold text-[var(--ink)]">{log.summary}</span>
                    </div>
                    {log.notes && <p className="text-xs text-[var(--ink-2)] italic">&quot;{log.notes}&quot;</p>}
                    <div className="text-[11px] text-[var(--ink-3)]">
                      Recorded by: <span className="font-medium text-[var(--ink-2)]">{log.actor}</span>
                    </div>
                  </div>
                  <div className="text-right text-[11px] text-[var(--ink-3)] whitespace-nowrap self-start sm:self-center">
                    {new Date(log.timestamp).toLocaleString()}
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* MODAL 0: DEPARTMENT SET-UP */}
      {deptModal && (
        <DialogLayer onClose={() => setDeptModal(null)} label={deptModal.id ? "Edit department" : "Add department"}>
          <div className="w-full max-w-lg rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--line)] p-4">
              <h3 className="font-semibold text-base text-[var(--ink)]">{deptModal.id ? "Edit Department" : "Add Department"}</h3>
              <button type="button" onClick={() => setDeptModal(null)} className="p-icon-action shrink-0" aria-label="Close">
<Fi name="cross-small" />
</button>
            </div>
            <form
              className="p-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                deptMutation.mutate({
                  id: deptModal.id,
                  input: {
                    name: dName,
                    category: dCategory,
                    hod: dHod,
                    teachingBeds: Number(dBeds),
                    icuBeds: Number(dIcu),
                    cbmeTargetCases: Number(dTarget),
                    units: dUnits.split(",").map((u) => u.trim()).filter(Boolean),
                  },
                });
              }}
            >
              {deptError && <div className="p-3 text-xs rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600">{deptError}</div>}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Department / Ward</label>
                  <input value={dName} onChange={(e) => setDName(e.target.value)} className={cn(inputClass, "w-full text-xs")} placeholder="e.g. General Medicine" required />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Category</label>
                  <select value={dCategory} onChange={(e) => setDCategory(e.target.value as HospitalDepartment["category"])} className={cn(inputClass, "w-full text-xs")}>
                    <option>Medicine & Allied</option>
                    <option>Surgery & Allied</option>
                    <option>OBG & Paediatrics</option>
                    <option>Emergency & Critical Care</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Head of Department</label>
                <input value={dHod} onChange={(e) => setDHod(e.target.value)} className={cn(inputClass, "w-full text-xs")} />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Teaching Beds</label>
                  <input type="number" min="0" max="2000" value={dBeds} onChange={(e) => setDBeds(Number(e.target.value))} className={cn(inputClass, "w-full text-xs")} required />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">ICU Beds</label>
                  <input type="number" min="0" max="500" value={dIcu} onChange={(e) => setDIcu(Number(e.target.value))} className={cn(inputClass, "w-full text-xs")} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Target Cases / Student / Wk</label>
                  <input type="number" min="0" max="100" step="0.5" value={dTarget} onChange={(e) => setDTarget(Number(e.target.value))} className={cn(inputClass, "w-full text-xs")} />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Units (comma separated)</label>
                <input value={dUnits} onChange={(e) => setDUnits(e.target.value)} className={cn(inputClass, "w-full text-xs")} placeholder="Unit I (Ward 11), Unit II (Ward 12)" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
                <Button type="button" variant="secondary" size="sm" onClick={() => setDeptModal(null)}>Cancel</Button>
                <Button type="submit" variant="primary" size="sm" disabled={deptMutation.isPending}>{deptMutation.isPending ? "Saving..." : "Save Department"}</Button>
              </div>
            </form>
          </div>
        </DialogLayer>
      )}

      {/* MODAL: HOSPITAL FACILITIES */}
      {showFacilities && (
        <DialogLayer onClose={() => setShowFacilities(false)} label="Hospital facilities">
          <div className="w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--line)] p-4">
              <div>
                <h3 className="font-semibold text-base text-[var(--ink)]">Hospital Facilities</h3>
                <p className="text-xs text-[var(--ink-2)]">Lab and blood-bank figures used for the NMC norm checks.</p>
              </div>
              <button type="button" onClick={() => setShowFacilities(false)} className="p-icon-action shrink-0" aria-label="Close">
<Fi name="cross-small" />
</button>
            </div>
            <form
              className="p-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                const num = (v: string) => (v.trim() === "" ? null : Number(v));
                facilitiesMutation.mutate({
                  hospitalName: fName,
                  labTestsDaily: num(fLab),
                  bloodWholeUnits: num(fWhole),
                  bloodComponentUnits: num(fComponent),
                  bloodBankLicensed: fLicensed,
                });
              }}
            >
              {facilitiesError && <div className="p-3 text-xs rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600">{facilitiesError}</div>}
              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Hospital name</label>
                <input value={fName} onChange={(e) => setFName(e.target.value)} className={cn(inputClass, "w-full text-xs")} placeholder={data.hospitalName} />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Central lab tests per day</label>
                <input type="number" min="0" value={fLab} onChange={(e) => setFLab(e.target.value)} className={cn(inputClass, "w-full text-xs")} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Whole blood units</label>
                  <input type="number" min="0" value={fWhole} onChange={(e) => setFWhole(e.target.value)} className={cn(inputClass, "w-full text-xs")} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Component units (PRBC/FFP)</label>
                  <input type="number" min="0" value={fComponent} onChange={(e) => setFComponent(e.target.value)} className={cn(inputClass, "w-full text-xs")} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--ink)]">
                <input type="checkbox" checked={fLicensed} onChange={(e) => setFLicensed(e.target.checked)} />
                Blood centre holds a valid licence (24/7 component separation)
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
                <Button type="button" variant="secondary" size="sm" onClick={() => setShowFacilities(false)}>Cancel</Button>
                <Button type="submit" variant="primary" size="sm" disabled={facilitiesMutation.isPending}>{facilitiesMutation.isPending ? "Saving..." : "Save Facilities"}</Button>
              </div>
            </form>
          </div>
        </DialogLayer>
      )}

      {/* MODAL 1: UPDATE WARD CENSUS */}
      {showCensusModal && (
        <DialogLayer onClose={() => setShowCensusModal(false)} label="Record daily ward census">
          <div className="w-full max-w-lg rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] p-4">
              <div>
                <h3 className="font-semibold text-base text-[var(--ink)]">Record Daily Ward Census</h3>
                <p className="text-xs text-[var(--ink-2)]">Update daily bed occupancy, OPD footfall and surgical counts.</p>
              </div>
              <button type="button" onClick={() => setShowCensusModal(false)} className="p-icon-action shrink-0" aria-label="Close">
<Fi name="cross-small" />
</button>
            </div>

            <form onSubmit={handleCensusSubmit} className="p-4 space-y-4">
              {censusError && (
                <div className="p-3 text-xs rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600">
                  {censusError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Clinical Department</label>
                <select
                  value={selectedDeptForCensus}
                  onChange={(e) => {
                    setSelectedDeptForCensus(e.target.value);
                    const found = departments.find((d) => d.name === e.target.value);
                    if (found) {
                      setCensusOpd(found.opdDaily);
                      setCensusIpd(found.ipdAdmissionsDaily);
                      setCensusOccupiedBeds(found.occupiedBeds);
                      setCensusIcu(found.icuOccupied);
                      setCensusCases(found.studentCasesWeekly > 0 ? String(found.studentCasesWeekly) : "");
                    }
                  }}
                  className={cn(inputClass, "w-full text-xs")}
                  required
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name} ({d.teachingBeds} Beds)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Occupied Teaching Beds</label>
                  <input
                    type="number"
                    min="0"
                    max="1000"
                    value={censusOccupiedBeds}
                    onChange={(e) => setCensusOccupiedBeds(Number(e.target.value))}
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Today&apos;s OPD Footfall</label>
                  <input
                    type="number"
                    min="0"
                    max="5000"
                    value={censusOpd}
                    onChange={(e) => setCensusOpd(Number(e.target.value))}
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">IPD Admissions</label>
                  <input
                    type="number"
                    min="0"
                    max="500"
                    value={censusIpd}
                    onChange={(e) => setCensusIpd(Number(e.target.value))}
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Surgeries Today</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={censusSurgeries}
                    onChange={(e) => setCensusSurgeries(Number(e.target.value))}
                    className={cn(inputClass, "w-full text-xs")}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Deliveries Today</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={censusDeliveries}
                    onChange={(e) => setCensusDeliveries(Number(e.target.value))}
                    className={cn(inputClass, "w-full text-xs")}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">ICU Beds Occupied</label>
                  <input type="number" min="0" max="500" value={censusIcu} onChange={(e) => setCensusIcu(Number(e.target.value))} className={cn(inputClass, "w-full text-xs")} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Discharges Today</label>
                  <input type="number" min="0" max="500" value={censusDischarges} onChange={(e) => setCensusDischarges(Number(e.target.value))} className={cn(inputClass, "w-full text-xs")} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Cases / Student / Wk</label>
                  <input type="number" min="0" max="100" step="0.1" value={censusCases} onChange={(e) => setCensusCases(e.target.value)} className={cn(inputClass, "w-full text-xs")} />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Clinical Remarks / Nurse Notes</label>
                <textarea
                  rows={2}
                  value={censusNotes}
                  onChange={(e) => setCensusNotes(e.target.value)}
                  placeholder="e.g. Ward 4B renovated; 12 emergency admissions during night shift."
                  className={cn(inputClass, "w-full text-xs")}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowCensusModal(false)}
                  disabled={censusMutation.isPending}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={censusMutation.isPending}
                  className="flex items-center gap-1.5"
                >
                  {censusMutation.isPending && <Spinner className="size-3.5" />}
                  Save Ward Census
                </Button>
              </div>
            </form>
          </div>
        </DialogLayer>
      )}

      {/* MODAL 2: CERTIFY ROTATION & SIGN-OFF */}
      {showCertifyModal && certifyingRotation && (
        <DialogLayer onClose={() => setShowCertifyModal(false)} label="Certify clinical rotation">
          <div className="w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] p-4">
              <div>
                <h3 className="font-semibold text-base text-[var(--ink)]">Certify CBME Clinical Rotation</h3>
                <p className="text-xs text-[var(--ink-2)]">Sign off competencies and update student attendance record.</p>
              </div>
              <button type="button" onClick={() => setShowCertifyModal(false)} className="p-icon-action shrink-0" aria-label="Close">
<Fi name="cross-small" />
</button>
            </div>

            <form onSubmit={handleCertifySubmit} className="p-4 space-y-4">
              {certifyError && (
                <div className="p-3 text-xs rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600">
                  {certifyError}
                </div>
              )}

              <div className="p-3 rounded-lg bg-[var(--surface-2)] space-y-1 text-xs">
                <div className="font-bold text-[var(--ink)]">{certifyingRotation.student}</div>
                <div className="text-[var(--ink-2)]">
                  {certifyingRotation.regNo} &bull; {certifyingRotation.phase}
                </div>
                <div className="text-[var(--ink-3)]">
                  {certifyingRotation.department} ({certifyingRotation.unit})
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">
                    Certified Competencies (Total: 8)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="8"
                    value={certifyCompetencies}
                    onChange={(e) => setCertifyCompetencies(Number(e.target.value))}
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Attendance Percentage (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={certifyAttendance}
                    onChange={(e) => setCertifyAttendance(Number(e.target.value))}
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Faculty Sign-Off Remarks</label>
                <textarea
                  rows={2}
                  value={certifyRemarks}
                  onChange={(e) => setCertifyRemarks(e.target.value)}
                  placeholder="e.g. Demonstrated satisfactory bedside clinical examination skills; logbook verified."
                  className={cn(inputClass, "w-full text-xs")}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowCertifyModal(false)}
                  disabled={certifyMutation.isPending}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={certifyMutation.isPending}
                  className="flex items-center gap-1.5"
                >
                  {certifyMutation.isPending && <Spinner className="size-3.5" />}
                  Sign Off & Certify
                </Button>
              </div>
            </form>
          </div>
        </DialogLayer>
      )}
    </div>
  );
}
