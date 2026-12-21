"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch, ApiError } from "@/lib/api/client";
import {
  PlacementAnalyticsOverview,
  InstitutionalPlacementTargets,
} from "@/lib/api/placement-analytics-schemas";
import type { Role } from "@/lib/auth/roles";
import { findModule } from "@/config/modules";
import { TemplateSkeleton } from "@/components/modules/shared";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Progress,
  inputClass,
} from "@/components/ui/primitives";
import { dialogBodyClass, dialogFooterClass, FormDialog, FormError } from "./portal-kit";
import { Fi } from "@/components/ui/icon";
import { toCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";

type TabKey = "overview" | "departments" | "drives" | "gaps" | "students";

export function PlacementAnalyticsModule({ role }: { role: Role }) {
  const qc = useQueryClient();
  const isHod = role === "hod";
  const isPlacement = role === "placement";
  const isInstitution = role === "institution";
  const isAdmin = role === "admin";
  // Links into other screens only when this role can open them (department skills is for HODs and principals).
  const hrefIfOpen = (slug: string) => (findModule(slug)?.roles.includes(role) ? `/${role}/${slug}` : null);
  const skillsDesk = hrefIfOpen("department-skills");
  const warningHref = hrefIfOpen("early-warning");
  const drivesHref = hrefIfOpen("drives");
  const boardHref = hrefIfOpen("placement-board");

  const [selectedDept, setSelectedDept] = useState("all");
  const [selectedTier, setSelectedTier] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [studentStatusFilter, setStudentStatusFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [showTargetModal, setShowTargetModal] = useState<boolean>(false);
  const [showRelatedPortals, setShowRelatedPortals] = useState<boolean>(true);

  // Target inputs
  const [targetPlacementPct, setTargetPlacementPct] = useState<number>(92);
  const [minAverageLpaTarget, setMinAverageLpaTarget] = useState<number>(10.5);
  const [mockInterviewTarget, setMockInterviewTarget] = useState<number>(95);
  const [targetCompaniesCount, setTargetCompaniesCount] = useState<number>(60);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const queryParams = new URLSearchParams();
  if (selectedDept !== "all") queryParams.set("department", selectedDept);
  if (selectedTier !== "all") queryParams.set("tier", selectedTier);
  const queryString = queryParams.toString() ? `?${queryParams.toString()}` : "";

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["placement-analytics", "drive-totals", selectedDept, selectedTier],
    queryFn: () => apiFetch(`/api/v1/placement-analytics${queryString}`, PlacementAnalyticsOverview),
  });

  const updateTargetsMutation = useMutation({
    mutationFn: (newTargets: {
      targetPlacementPct: number;
      minAverageLpaTarget: number;
      mockInterviewCompletionTarget: number;
      targetCompaniesCount: number;
    }) =>
      apiFetch("/api/v1/placement-analytics/targets", InstitutionalPlacementTargets, {
        method: "PATCH",
        body: newTargets,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["placement-analytics"] });
      setShowTargetModal(false);
      setToastMsg("Institutional placement targets updated successfully.");
      setTimeout(() => setToastMsg(null), 4000);
    },
  });

  const openTargetModal = () => {
    if (data?.institutionalTargets) {
      setTargetPlacementPct(data.institutionalTargets.targetPlacementPct);
      setMinAverageLpaTarget(data.institutionalTargets.minAverageLpaTarget);
      setMockInterviewTarget(data.institutionalTargets.mockInterviewCompletionTarget);
      setTargetCompaniesCount(data.institutionalTargets.targetCompaniesCount);
    }
    updateTargetsMutation.reset();
    setShowTargetModal(true);
  };

  const handleSaveTargets = () => {
    updateTargetsMutation.mutate({
      targetPlacementPct: Number(targetPlacementPct),
      minAverageLpaTarget: Number(minAverageLpaTarget),
      mockInterviewCompletionTarget: Number(mockInterviewTarget),
      targetCompaniesCount: Number(targetCompaniesCount),
    });
  };

  const exportReport = () => {
    if (!data) return;
    const { executiveSummary: summary, departmentBreakdown, recruiterDrives, students } = data;
    const rows: unknown[][] = [
      ["Placement analytics", data.collegeName],
      ["Drive scope", "All departments", selectedTier],
      ["Offers", summary.totalOffers],
      ["Unique placements", "Unavailable"],
      ["Accepted salaries", "Unavailable"],
      ["Highest advertised CTC (LPA)", summary.highestAdvertisedLpa ?? "Unavailable"],
      [],
      ["Company", "Role", "Drive type", "Tier", "Maximum advertised CTC (LPA)", "Registered", "Shortlisted", "Offers", "Status"],
      ...recruiterDrives.map((d) => [d.company, d.role, d.type, d.tier, d.ctcLpa || "Unavailable", d.registeredCount, d.shortlistedCount, d.offersCount, d.status]),
      [],
      ["Department", "Students", "Placement ready", "Average readiness", "Average interview"],
      ...departmentBreakdown.map((d) => [d.department, d.totalStudents, d.ready, d.readinessScore, d.mockInterviewAvg]),
      [],
      ["College", "Roll", "Student", "Department", "Readiness score", "Readiness status"],
      ...students.map((s) => [s.collegeId, s.roll, s.name, s.department, s.readinessScore, s.status]),
    ];

    const csvContent = toCsv(rows);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `Placement_Analytics_${data.collegeId}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const filteredStudents = useMemo(() => {
    if (!data?.students) return [];
    let list = data.students;
    if (studentStatusFilter !== "all") {
      list = list.filter((s) => s.status === studentStatusFilter);
    }
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.roll.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q)
    );
  }, [data?.students, searchQuery, studentStatusFilter]);

  const filteredDepts = useMemo(() => {
    if (!data?.departmentBreakdown) return [];
    if (!searchQuery.trim()) return data.departmentBreakdown;
    const q = searchQuery.toLowerCase().trim();
    return data.departmentBreakdown.filter(
      (d) => d.department.toLowerCase().includes(q) || d.code.toLowerCase().includes(q)
    );
  }, [data, searchQuery]);

  if (isLoading) return <TemplateSkeleton />;
  if (error || !data) {
    return (
      <EmptyState
        title="Failed to load placement analytics"
        body={error instanceof ApiError ? error.message : "Unable to retrieve institutional placement records."}
        action={<Button onClick={() => void refetch()}>Try Again</Button>}
      />
    );
  }

  const ex = data.executiveSummary;

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="flex items-center justify-between rounded-lg bg-teal-50 dark:bg-teal-950/40 p-3 text-sm text-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-800 animate-in fade-in">
          <div className="flex items-center gap-2">
            <Fi name="check" className="size-4 shrink-0 text-teal-600" />
            <span>{toastMsg}</span>
          </div>
          <button onClick={() => setToastMsg(null)} className="text-teal-600 hover:text-teal-800">
            <Fi name="x" className="size-4" />
          </button>
        </div>
      )}

      {/* Header Bar */}
      <div className="p-module-tools flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-surface-2 pb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="p-secondary-title text-2xl font-bold tracking-tight text-ink">Placement Analytics & Industry Outcomes</h1>
            <Badge tone="brand" className="font-mono text-xs">
              {data.academicYear}
            </Badge>
            {isHod && (
              <Badge tone="teal" className="text-xs font-semibold">
                HOD view
              </Badge>
            )}
            {isPlacement && (
              <Badge tone="gold" className="text-xs font-semibold">
                Placement Officer Desk
              </Badge>
            )}
            {isInstitution && (
              <Badge tone="brand" className="text-xs font-semibold">
                Institutional Leadership
              </Badge>
            )}
          </div>
          <p className="text-sm text-ink-3 mt-1">
            {data.collegeName} · Recorded drive activity and student readiness by department.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void refetch()} disabled={isFetching} className="gap-1.5 text-xs">
            <Fi name="refresh" className={cn("size-3.5", isFetching && "animate-spin")} /> Refresh
          </Button>

          <Button variant="secondary" onClick={exportReport} className="gap-1.5 text-xs">
            <Fi name="download" className="size-3.5" /> Export Report (CSV)
          </Button>

          {(isInstitution || isPlacement || isAdmin) && (
            <Button onClick={openTargetModal} className="gap-1.5 text-xs bg-brand text-white hover:bg-brand-hover">
              <Fi name="target" className="size-3.5" /> Set Targets
            </Button>
          )}

          <Button
            variant="secondary"
            onClick={() => setShowRelatedPortals(!showRelatedPortals)}
            className="gap-1.5 text-xs"
          >
            <Fi name="link" className="size-3.5 text-brand" />
            {showRelatedPortals ? "Hide Related Workflows" : "Related Portals"}
          </Button>
        </div>
      </div>

      {/* CROSS-PORTAL CONNECTIVITY & ACTION WORKFLOWS BAR */}
      {showRelatedPortals && (
        <div className="rounded-xl border border-brand/20 bg-brand/5 dark:bg-brand/10 p-4 space-y-3 transition-all animate-in fade-in">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex size-6 items-center justify-center rounded-full bg-brand text-white text-xs font-bold">
                ↗
              </span>
              <h2 className="text-sm font-semibold text-ink">Related Portals & Action Workflows Across Roles</h2>
            </div>
            <span className="text-xs text-ink-3">Deep linked to student preparation, drives, and recruiter shortlists</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            {/* 1. HOD & Department Skills */}
            {role !== "placement" && (
              <Link
                href={`/${role}/department-skills`}
                className="flex items-start gap-3 rounded-lg border border-surface-2 bg-surface p-3 hover:border-brand hover:shadow-xs transition-all group"
              >
                <div className="rounded-md bg-teal-50 dark:bg-teal-950/50 p-2 text-teal-600">
                  <Fi name="target" className="size-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-ink group-hover:text-brand flex items-center gap-1">
                    Department Skills
                    <span className="text-[10px] text-ink-3">↗</span>
                  </span>
                  <p className="text-[11px] text-ink-3 line-clamp-2 mt-0.5">
                    Review department skill gaps and plan bridge courses.
                  </p>
                </div>
              </Link>
            )}

            {/* 2. Placement Readiness Board */}
            <Link
              href={`/${role}/placement-board`}
              className="flex items-start gap-3 rounded-lg border border-surface-2 bg-surface p-3 hover:border-brand hover:shadow-xs transition-all group"
            >
              <div className="rounded-md bg-brand-soft/50 p-2 text-brand">
                <Fi name="users" className="size-4" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-semibold text-ink group-hover:text-brand flex items-center gap-1">
                  Placement Readiness Board
                  <span className="text-[10px] text-ink-3">↗</span>
                </span>
                <p className="text-[11px] text-ink-3 line-clamp-2 mt-0.5">
                  Filter students by verified readiness and shortlist for upcoming drives.
                </p>
              </div>
            </Link>

            {/* 3. Recruiter Talent Pool */}
            {(role === "admin" || role === "recruiter") && (
              <Link
                href={`/${role}/talent-search`}
                className="flex items-start gap-3 rounded-lg border border-surface-2 bg-surface p-3 hover:border-brand hover:shadow-xs transition-all group"
              >
                <div className="rounded-md bg-gold-soft/50 p-2 text-gold">
                  <Fi name="search" className="size-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-ink group-hover:text-brand flex items-center gap-1">
                    Recruiter Talent Search
                    <span className="text-[10px] text-ink-3">↗</span>
                  </span>
                  <p className="text-[11px] text-ink-3 line-clamp-2 mt-0.5">
                    View how external recruiters discover and shortlist candidate profiles.
                  </p>
                </div>
              </Link>
            )}

            {/* 4. Campus Recruitment Drives */}
            {(role === "placement" || role === "admin") && (
              <Link
                href={`/${role}/drives`}
                className="flex items-start gap-3 rounded-lg border border-surface-2 bg-surface p-3 hover:border-brand hover:shadow-xs transition-all group"
              >
                <div className="rounded-md bg-sky-50 dark:bg-sky-950/50 p-2 text-sky-600">
                  <Fi name="calendar" className="size-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-ink group-hover:text-brand flex items-center gap-1">
                    Placement Drives
                    <span className="text-[10px] text-ink-3">↗</span>
                  </span>
                  <p className="text-[11px] text-ink-3 line-clamp-2 mt-0.5">
                    Schedule campus drives, criteria rules, and registration windows.
                  </p>
                </div>
              </Link>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-ink-3">
            <span className="font-semibold text-ink">Additional Linked Pages:</span>
            {role !== "placement" && (
              <>
                <Link href={`/${role}/curriculum`} className="hover:text-brand underline decoration-dotted">
                  Curriculum Studio (Electives)
                </Link>
                <span>·</span>
                {warningHref ? (
<Link href={warningHref} className="hover:text-brand underline decoration-dotted">
                  Early Warning Alerts
                </Link>
) : null}
              </>
            )}
            {(role === "institution" || role === "admin") && (
              <>
                <span>·</span>
                <Link href={`/${role}/bi-analytics`} className="hover:text-brand underline decoration-dotted">
                  Institutional BI
                </Link>
                <span>·</span>
                <Link href={`/${role}/aicte-compliance`} className="hover:text-brand underline decoration-dotted">
                  AICTE Compliance
                </Link>
              </>
            )}
            {(role === "admin" || role === "recruiter") && (
              <>
                <span>·</span>
                <Link href={`/${role}/recruiter-interviews`} className="hover:text-brand underline decoration-dotted">
                  Recruiter Panels
                </Link>
              </>
            )}
          </div>
        </div>
      )}

      {/* HOD / Department Context Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-2 rounded-xl p-3.5 border border-surface-2">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
          <span className="text-xs font-semibold text-ink-3 uppercase tracking-wider shrink-0">Readiness department</span>
          <select aria-label="Readiness department" value={selectedDept} onChange={(e) => setSelectedDept(e.target.value)} className={cn(inputClass, "max-w-full sm:w-auto")}>
            <option value="all">All departments</option>
            {data.departments.map((name) => <option key={name}>{name}</option>)}
          </select>
        </div>

        {selectedDept !== "all" && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-ink-3">Filtered Scope:</span>
            <Badge tone="teal" className="font-semibold">
              {selectedDept}
            </Badge>
            <button onClick={() => setSelectedDept("all")} className="text-ink-3 hover:text-ink underline text-xs">
              Clear Filter
            </button>
          </div>
        )}
      </div>

      <section aria-label="Drive totals" className="space-y-3">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {[
            ["Recruiters", ex.totalParticipatingRecruiters],
            ["Registrations", ex.registered],
            ["Shortlisted", ex.shortlisted],
            ["Offers", ex.totalOffers],
            ["Highest advertised CTC", ex.highestAdvertisedLpa ? `₹${ex.highestAdvertisedLpa} LPA` : "—"],
            ["Placement ready", `${data.students.filter((s) => s.status === "Placement ready").length} / ${data.students.length}`],
          ].map(([label, value]) => (
            <Card key={label} className="p-4">
              <p className="text-xs font-medium text-ink-3">{label}</p>
              <p className="mt-2 text-xl font-semibold text-ink">{value}</p>
            </Card>
          ))}
        </div>
        <p className="text-xs leading-5 text-ink-2">
          {selectedTier !== "all" && <span className="font-medium">Drive tier · {selectedTier}. </span>}
          {data.recruiterDrives.length ? "Drive totals cover all departments." : "No matching published drives."}
          {" "}Unique placements, placement rates and accepted salaries are unavailable because offers are recorded per drive.
        </p>
        <p className="text-xs text-ink-3">
          {data.institutionalTargets.updatedAt ? "Saved targets" : "Default targets"} · Placement {data.institutionalTargets.targetPlacementPct}% ·
          Average CTC ₹{data.institutionalTargets.minAverageLpaTarget} LPA · Mock interviews {data.institutionalTargets.mockInterviewCompletionTarget}% ·
          Recruiters {data.institutionalTargets.targetCompaniesCount}
        </p>
      </section>

      {/* Navigation Tabs */}
      <div className="flex border-b border-surface-2 gap-2 overflow-x-auto text-sm font-medium">
        <button
          onClick={() => setActiveTab("overview")}
          className={cn(
            "pb-2.5 px-3 border-b-2 font-medium transition-colors shrink-0",
            activeTab === "overview"
              ? "border-brand text-brand font-semibold"
              : "border-transparent text-ink-3 hover:text-ink hover:border-surface-3"
          )}
        >
          Executive Overview
        </button>

        <button
          onClick={() => setActiveTab("departments")}
          className={cn(
            "pb-2.5 px-3 border-b-2 font-medium transition-colors shrink-0",
            activeTab === "departments"
              ? "border-brand text-brand font-semibold"
              : "border-transparent text-ink-3 hover:text-ink hover:border-surface-3"
          )}
        >
          Department League ({data.departmentBreakdown.length})
        </button>

        <button
          onClick={() => setActiveTab("drives")}
          className={cn(
            "pb-2.5 px-3 border-b-2 font-medium transition-colors shrink-0",
            activeTab === "drives"
              ? "border-brand text-brand font-semibold"
              : "border-transparent text-ink-3 hover:text-ink hover:border-surface-3"
          )}
        >
          Recruiter & Drive Analytics ({data.recruiterDrives.length})
        </button>

        <button
          onClick={() => setActiveTab("gaps")}
          className={cn(
            "pb-2.5 px-3 border-b-2 font-medium transition-colors shrink-0",
            activeTab === "gaps"
              ? "border-brand text-brand font-semibold"
              : "border-transparent text-ink-3 hover:text-ink hover:border-surface-3"
          )}
        >
          Readiness & Skill Gaps ({data.readinessGaps.length})
        </button>

        <button
          onClick={() => setActiveTab("students")}
          className={cn(
            "pb-2.5 px-3 border-b-2 font-medium transition-colors shrink-0",
            activeTab === "students"
              ? "border-brand text-brand font-semibold"
              : "border-transparent text-ink-3 hover:text-ink hover:border-surface-3"
          )}
        >
          Student Readiness ({filteredStudents.length})
        </button>
      </div>

      {/* TAB 1: EXECUTIVE OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* Salary Tiers Segmented Visual */}
          <Card>
            <CardHeader
              title="Offers by advertised CTC"
              subtitle="Grouped by the maximum package advertised for each drive"
              action={<div className="text-xs font-semibold text-ink-3">Total: {ex.totalOffers} Offers</div>}
            />
            <CardBody className="space-y-4">
              <div className="flex h-5 w-full overflow-hidden rounded-full bg-surface-2 p-0.5">
                {data.salaryTierDistribution.map((tier) => (
                  <div
                    key={tier.tier}
                    style={{ width: `${tier.percentage}%`, backgroundColor: tier.color }}
                    className="h-full transition-all duration-500 first:rounded-l-full last:rounded-r-full"
                    title={`${tier.tier}: ${tier.offersCount} offers (${tier.percentage}%)`}
                  />
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                {data.salaryTierDistribution.map((tier) => (
                  <div key={tier.tier} className="rounded-lg border border-surface-2 p-3 bg-surface">
                    <div className="flex items-center gap-2">
                      <span className="size-2.5 rounded-full" style={{ backgroundColor: tier.color }} />
                      <span className="text-xs font-semibold text-ink truncate">{tier.tier}</span>
                    </div>
                    <div className="mt-2 flex items-baseline justify-between">
                      <span className="text-xl font-bold text-ink">{tier.offersCount}</span>
                      <span className="text-xs font-semibold text-ink-3">{tier.percentage}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>

          {/* Hiring Funnel & Top Recruiters Grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Hiring Conversion Funnel */}
            <Card>
              <CardHeader
                title="Campus Recruitment Funnel"
                subtitle="Drive counts as a share of registrations"
                action={
                  drivesHref ? (
<Link href={drivesHref} className="text-xs text-brand hover:underline font-semibold">
                    Manage Drives ↗
                  </Link>
) : null
                }
              />
              <CardBody className="space-y-3">
                {data.hiringFunnel.map((step, idx) => (
                  <div key={step.stage} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink flex items-center gap-1.5">
                        <span className="flex size-4 items-center justify-center rounded-full bg-surface-2 text-[10px] text-ink-3">
                          {idx + 1}
                        </span>
                        {step.stage}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-ink">{step.count}</span>
                        <span className="text-ink-3">({step.conversionRate}%)</span>
                      </div>
                    </div>
                    <Progress value={step.conversionRate} className="h-2" />
                  </div>
                ))}
              </CardBody>
            </Card>

            {/* Top Hiring Partner Highlights */}
            <Card>
              <CardHeader
                title="Highest advertised packages"
                subtitle="Published drives ranked by maximum advertised CTC"
              />
              <CardBody className="space-y-3">
                {data.recruiterDrives.slice(0, 4).map((drv) => (
                  <div
                    key={drv.driveId}
                    className="flex items-center justify-between rounded-lg border border-surface-2 p-3 hover:bg-surface-2 transition-colors"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-ink">{drv.company}</span>
                        <Badge tone={drv.tier === "Super Dream" ? "teal" : "brand"}>{drv.tier}</Badge>
                      </div>
                      <p className="text-xs text-ink-3 mt-0.5">
                        {drv.role} · {drv.type}
                      </p>
                    </div>

                    <div className="text-right">
                      <span className="text-base font-bold text-ink">{drv.ctcLpa ? `₹${drv.ctcLpa} LPA` : "—"}</span>
                      <span className="text-xs text-teal-600 block">{drv.offersCount} offers</span>
                    </div>
                  </div>
                ))}
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: DEPARTMENT LEAGUE */}
      {activeTab === "departments" && (
        <Card>
          <CardHeader
            title="Department readiness"
            subtitle="Student readiness and mock interview scores by department"
            action={
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Search departments..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={cn(inputClass, "h-9 py-1.5 px-3 text-xs w-full sm:w-64")}
                />
                {skillsDesk ? (
<Link
                  href={skillsDesk}
                  className="hidden sm:inline-flex items-center gap-1 text-xs text-brand hover:underline font-medium"
                >
                  Bridge Courses ↗
                </Link>
) : null}
              </div>
            }
          />
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-2/60 text-ink-3 font-semibold border-b border-surface-2">
                  <tr>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-3">Students</th>
                    <th className="py-3 px-3">Placement ready</th>
                    <th className="py-3 px-3">Avg interview</th>
                    <th className="py-3 px-3">Readiness</th>
                    <th className="py-3 px-3 text-right">Quick Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-2">
                  {!filteredDepts.length && <tr><td colSpan={6} className="p-4 text-center text-ink-3">No matching departments with readiness data.</td></tr>}
                  {filteredDepts.map((d) => (
                    <tr key={d.department} className="hover:bg-surface-2 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-ink">
                        <div>{d.department}</div>
                        <span className="font-mono text-[10px] text-ink-3 uppercase">{d.code}</span>
                      </td>
                      <td className="py-3.5 px-3 text-ink">{d.totalStudents}</td>
                      <td className="py-3.5 px-3 font-semibold text-ink">{d.ready}</td>
                      <td className="py-3.5 px-3 text-ink">{d.mockInterviewAvg}/100</td>
                      <td className="py-3.5 px-3">
                        <Badge tone={d.readinessScore >= 90 ? "teal" : d.readinessScore >= 80 ? "brand" : "gold"}>
                          {d.readinessScore}/100
                        </Badge>
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <button
                          onClick={() => {
                            setSelectedDept(d.department);
                            setActiveTab("students");
                          }}
                          className="text-xs font-semibold text-brand hover:underline"
                        >
                          View Students ↗
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {/* TAB 3: RECRUITER & DRIVE ANALYTICS */}
      {activeTab === "drives" && (
        <Card>
          <CardHeader
            title="Campus Recruitment Drives"
            subtitle="Drive attendance, shortlisting ratio, and final offers"
            action={
              <div className="flex items-center gap-2">
                <select
                  value={selectedTier}
                  onChange={(e) => setSelectedTier(e.target.value)}
                  className={cn(inputClass, "h-9 py-1.5 px-3 text-xs w-full sm:w-36 cursor-pointer")}
                >
                  <option value="all">All Tiers</option>
                  <option value="Super Dream">Super Dream</option>
                  <option value="Dream">Dream</option>
                  <option value="Core">Core</option>
                  <option value="Mass">Mass</option>
                  <option value="Unspecified">Unspecified</option>
                </select>

                {drivesHref ? (
<Link href={drivesHref} className="text-xs font-semibold text-brand hover:underline ml-2">
                  Placement Drives Hub ↗
                </Link>
) : null}
              </div>
            }
          />
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-2/60 text-ink-3 font-semibold border-b border-surface-2">
                  <tr>
                    <th className="py-3 px-4">Company</th>
                    <th className="py-3 px-3">Role</th>
                    <th className="py-3 px-3">Tier & Type</th>
                    <th className="py-3 px-3">Max advertised CTC</th>
                    <th className="py-3 px-3">Registered</th>
                    <th className="py-3 px-3">Shortlisted</th>
                    <th className="py-3 px-3">Offers</th>
                    <th className="py-3 px-3">Conversion</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Linked Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-2">
                  {data.recruiterDrives.map((drv) => {
                    const convPct = drv.registeredCount > 0 ? ((drv.offersCount / drv.registeredCount) * 100).toFixed(1) : "0.0";
                    return (
                      <tr key={drv.driveId} className="hover:bg-surface-2 transition-colors">
                        <td className="py-3.5 px-4 font-semibold text-ink">{drv.company}</td>
                        <td className="py-3.5 px-3 text-ink-2">{drv.role}</td>
                        <td className="py-3.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <Badge tone={drv.tier === "Super Dream" ? "teal" : drv.tier === "Dream" ? "brand" : "gold"}>
                              {drv.tier}
                            </Badge>
                            <span className="text-[10px] text-ink-3">{drv.type}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 font-bold text-ink">{drv.ctcLpa ? `₹${drv.ctcLpa} LPA` : "—"}</td>
                        <td className="py-3.5 px-3 text-ink">{drv.registeredCount}</td>
                        <td className="py-3.5 px-3 text-ink">{drv.shortlistedCount}</td>
                        <td className="py-3.5 px-3 font-bold text-teal-600">{drv.offersCount}</td>
                        <td className="py-3.5 px-3 font-semibold text-ink-2">{convPct}%</td>
                        <td className="py-3.5 px-3">
                          <Badge tone={drv.status === "Completed" ? "teal" : drv.status === "Open" ? "brand" : "sky"}>
                            {drv.status}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {boardHref ? (
<Link href={boardHref} className="text-xs text-brand hover:underline font-medium">
                            Shortlist Students ↗
                          </Link>
) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {/* TAB 4: READINESS & SKILL GAPS */}
      {activeTab === "gaps" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-surface-2 p-3 rounded-lg border border-surface-2">
            <span className="text-xs text-ink-3">
              Scores of 70 or higher count as proficient. Review students below that threshold in the readiness board.
            </span>
            {skillsDesk ? (
<Link
              href={skillsDesk}
              className="text-xs font-semibold text-brand hover:underline flex items-center gap-1"
            >
              Open Department Skills Desk ↗
            </Link>
) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {!data.readinessGaps.length && <p className="text-sm text-ink-3">No readiness scores are available for this selection.</p>}
            {data.readinessGaps.map((gap) => (
              <Card key={gap.competency} className="p-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-sm text-ink">{gap.competency}</h4>
                    <Badge tone={gap.status === "Healthy" ? "teal" : gap.status === "Attention" ? "gold" : "rose"}>
                      {gap.status} ({gap.avgScore}%)
                    </Badge>
                  </div>
                  <div className="mt-3">
                    <Progress value={gap.avgScore} className="h-2" />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-ink-3">
                    <span>Proficient: {gap.proficientCount} students</span>
                    <span className="text-rose-600 font-medium">Below 70: {gap.criticalCount} students</span>
                  </div>
                </div>

                <div className="mt-4 rounded-md bg-surface-2/60 p-3 text-xs text-ink-2 space-y-2">
                  <div>
                    <span className="font-semibold text-ink block mb-0.5">Recommended Intervention:</span>
                    {gap.recommendation}
                  </div>
                  <div className="pt-2 border-t border-surface-2 flex items-center justify-between">
                    {skillsDesk ? (
<Link
                      href={skillsDesk}
                      className="text-brand font-semibold hover:underline flex items-center gap-1 text-[11px]"
                    >
                      <Fi name="target" className="size-3" /> Launch Bridge Course ↗
                    </Link>
) : null}
                    {warningHref ? (
<Link
                      href={warningHref}
                      className="text-ink-3 hover:text-ink text-[11px]"
                    >
                      Check Early Warning ↗
                    </Link>
) : null}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: PLACED STUDENT DIRECTORY */}
      {activeTab === "students" && (
        <Card>
          <CardHeader
            title="Student readiness directory"
            subtitle="Readiness scores do not indicate a job offer or acceptance."
            action={
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={studentStatusFilter}
                  onChange={(e) => setStudentStatusFilter(e.target.value)}
                  className={cn(inputClass, "h-9 py-1.5 px-3 text-xs w-full sm:w-40 cursor-pointer")}
                >
                  <option value="all">All Statuses</option>
                  <option>Placement ready</option>
                  <option>Almost ready</option>
                  <option>Needs work</option>
                </select>

                <input
                  type="text"
                  placeholder="Search students or departments"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={cn(inputClass, "h-9 py-1.5 px-3 text-xs w-full sm:w-56")}
                />

                {boardHref ? (
<Link
                  href={boardHref}
                  className="hidden sm:inline-flex items-center gap-1 text-xs text-brand hover:underline font-semibold"
                >
                  Placement Board ↗
                </Link>
) : null}
              </div>
            }
          />
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-2/60 text-ink-3 font-semibold border-b border-surface-2">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-3">Department</th>
                    <th className="py-3 px-3">Readiness</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Student Workflows</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-2">
                  {!filteredStudents.length && <tr><td colSpan={5} className="p-4 text-center text-ink-3">No matching students.</td></tr>}
                  {filteredStudents.map((st) => (
                    <tr key={`${st.collegeId}-${st.roll}`} className="hover:bg-surface-2 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-ink">
                        <div>{st.name}</div>
                        <span className="font-mono text-[10px] text-ink-3">{st.roll}</span>
                      </td>
                      <td className="py-3.5 px-3 text-ink-2">{st.department}</td>
                      <td className="py-3.5 px-3">
                        <Badge tone={st.readinessScore >= 90 ? "teal" : "brand"}>{st.readinessScore}%</Badge>
                      </td>
                      <td className="py-3.5 px-3"><Badge tone={st.status === "Placement ready" ? "teal" : "gold"}>{st.status}</Badge></td>
                      <td className="py-3.5 px-4 text-right">
                        {boardHref ? (
<Link
                          href={boardHref}
                          className="text-xs font-semibold text-brand hover:underline"
                        >
                          Readiness Board ↗
                        </Link>
) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Target Setting Modal */}
      <FormDialog
        open={showTargetModal}
        onClose={() => setShowTargetModal(false)}
        title="Set institutional placement targets"
        description="Set goals for this reporting scope."
        icon="bullseye"
        size="sm"
      >
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            handleSaveTargets();
          }}
        >
          <div className={dialogBodyClass}>
            <FormError error={updateTargetsMutation.error} fallback="The targets could not be saved. Try again." />
            <Field label="Target placement percentage" htmlFor="pt-pct">
              <div className="flex items-center gap-3">
                <input
                  id="pt-pct"
                  type="range"
                  min="60"
                  max="100"
                  value={targetPlacementPct}
                  onChange={(e) => setTargetPlacementPct(Number(e.target.value))}
                  className="flex-1 accent-brand"
                />
                <span className="w-12 rounded-md bg-brand-soft py-1 text-center text-sm font-semibold tabular-nums text-brand">{targetPlacementPct}%</span>
              </div>
            </Field>
            <Field label="Target average package (₹ LPA)" htmlFor="pt-lpa">
              <input id="pt-lpa" type="number" step="0.5" min="3" max="30" value={minAverageLpaTarget} onChange={(e) => setMinAverageLpaTarget(Number(e.target.value))} className={inputClass} />
            </Field>
            <Field label="Mock interview completion target (%)" htmlFor="pt-mock">
              <input id="pt-mock" type="number" min="50" max="100" value={mockInterviewTarget} onChange={(e) => setMockInterviewTarget(Number(e.target.value))} className={inputClass} />
            </Field>
            <Field label="Target recruiting partners" htmlFor="pt-partners">
              <input id="pt-partners" type="number" min="10" max="200" value={targetCompaniesCount} onChange={(e) => setTargetCompaniesCount(Number(e.target.value))} className={inputClass} />
            </Field>
          </div>
          <div className={dialogFooterClass}>
            <Button type="button" variant="secondary" onClick={() => setShowTargetModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateTargetsMutation.isPending}>
              <Fi name={updateTargetsMutation.isPending ? "spinner" : "check"} className={updateTargetsMutation.isPending ? "animate-spin" : undefined} />{" "}
              {updateTargetsMutation.isPending ? "Saving…" : "Save targets"}
            </Button>
          </div>
        </form>
      </FormDialog>
    </div>
  );
}
