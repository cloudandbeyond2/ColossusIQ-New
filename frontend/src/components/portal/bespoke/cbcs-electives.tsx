"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api/client";
import { z } from "zod";
import {
  CbcsOverviewSchema,
  CbcsCourse,
  CbcsCategory,
  CreateCbcsCourseInput,
  UpdateCbcsSeatsInput,
  EnrollStudentElectiveInput,
  UpdateCbcsWindowInput,
} from "@/lib/api/cbcs-schemas";
import { toCsv } from "@/lib/csv";
import { TemplateSkeleton } from "@/components/modules/shared";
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

type TabKey = "baskets" | "categories" | "enrolments" | "window-settings";

/** "2026-10-24 17:00 IST" -> the value a datetime-local input takes ("2026-10-24T17:00"). */
function deadlineToInput(deadline: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(deadline.trim());
  return m ? `${m[1]}T${m[2]}` : "";
}
/** The reverse: what the API stores (IST wall-clock time), or "" for no deadline. */
function inputToDeadline(value: string): string {
  return value ? `${value.replace("T", " ")} IST` : "";
}

export function CbcsElectivesModule({ role }: { role: Role }) {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<TabKey>("baskets");
  const [categoryFilter, setCategoryFilter] = useState<string>("All Categories");
  const [semesterFilter, setSemesterFilter] = useState<string>("All Semesters");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [flashMessage, setFlashMessage] = useState<string | null>(null);

  // View Course Details Modal State
  const [viewingCourse, setViewingCourse] = useState<CbcsCourse | null>(null);

  // Add Course Modal State
  const [showAddCourseModal, setShowAddCourseModal] = useState<boolean>(false);
  const [newCode, setNewCode] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDept, setNewDept] = useState("");
  const [newSemester, setNewSemester] = useState(4);
  const [newCategory, setNewCategory] = useState<CbcsCategory>("Discipline-Specific Elective (DSE)");
  const [newCredits, setNewCredits] = useState(3);
  const [newSeats, setNewSeats] = useState(60);
  const [newInstructor, setNewInstructor] = useState("");
  const [newSchedule, setNewSchedule] = useState("");
  const [newSyllabus, setNewSyllabus] = useState("");
  const [courseFormError, setCourseFormError] = useState<string | null>(null);

  // Adjust Capacity Modal State
  const [adjustingCourse, setAdjustingCourse] = useState<CbcsCourse | null>(null);
  const [adjustedSeats, setAdjustedSeats] = useState<number>(60);
  const [adjustFormError, setAdjustFormError] = useState<string | null>(null);

  // Enroll Student Modal State
  const [enrollingCourse, setEnrollingCourse] = useState<CbcsCourse | null>(null);
  const [studentName, setStudentName] = useState("");
  const [studentRegNo, setStudentRegNo] = useState("");
  const [studentDept, setStudentDept] = useState("");
  const [studentSem, setStudentSem] = useState(4);
  const [enrollFormError, setEnrollFormError] = useState<string | null>(null);

  // Registration Window Modal State
  const [showWindowModal, setShowWindowModal] = useState<boolean>(false);
  const [windowOpen, setWindowOpen] = useState(true);
  const [windowDeadline, setWindowDeadline] = useState("");
  const [windowPolicies, setWindowPolicies] = useState("");
  const [windowFormError, setWindowFormError] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["cbcs-electives"],
    queryFn: () => apiFetch("/api/v1/cbcs-electives", CbcsOverviewSchema),
    refetchInterval: 60_000,
  });

  const flash = (message: string) => {
    setFlashMessage(message);
    setTimeout(() => setFlashMessage(null), 4000);
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refetch();
    setIsRefreshing(false);
  };

  // Mutations
  const createCourseMutation = useMutation({
    mutationFn: (input: CreateCbcsCourseInput) =>
      apiFetch("/api/v1/cbcs-electives/courses", z.any(), { method: "POST", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cbcs-electives"] });
      setShowAddCourseModal(false);
      setNewCode("");
      setNewTitle("");
      setNewInstructor("");
      setNewSchedule("");
      setNewSyllabus("");
      setCourseFormError(null);
      flash("New elective course published to CBCS catalogue.");
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        setCourseFormError(err.message);
      } else {
        setCourseFormError("Failed to add elective course. Check input fields.");
      }
    },
  });

  const updateSeatsMutation = useMutation({
    mutationFn: (input: UpdateCbcsSeatsInput) =>
      apiFetch(`/api/v1/cbcs-electives/courses/${input.courseId}/seats`, z.any(), { method: "PATCH", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cbcs-electives"] });
      setAdjustingCourse(null);
      flash("Seat capacity updated successfully.");
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        setAdjustFormError(err.message);
      } else {
        setAdjustFormError("Failed to update seat capacity.");
      }
    },
  });

  const enrollMutation = useMutation({
    mutationFn: (input: EnrollStudentElectiveInput) =>
      apiFetch("/api/v1/cbcs-electives/enroll", z.any(), { method: "POST", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cbcs-electives"] });
      setEnrollingCourse(null);
      setStudentName("");
      setStudentRegNo("");
      setEnrollFormError(null);
      flash("Student successfully enrolled in elective course.");
    },
    onError: (err: unknown) => {
      const message = err instanceof ApiError ? err.message : "Failed to enroll student.";
      setEnrollFormError(message);
      flash(message);
    },
  });

  const dropMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/cbcs-electives/enrollments/${id}`, z.any(), { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cbcs-electives"] });
      flash("Elective registration dropped.");
    },
    onError: (err: unknown) => flash(err instanceof ApiError ? err.message : "Could not drop the registration."),
  });

  const updateWindowMutation = useMutation({
    mutationFn: (input: UpdateCbcsWindowInput) =>
      apiFetch("/api/v1/cbcs-electives/window", z.any(), { method: "PUT", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cbcs-electives"] });
      setShowWindowModal(false);
      flash("CBCS enrollment window settings updated.");
    },
    onError: (err: unknown) => setWindowFormError(err instanceof ApiError ? err.message : "Could not save the window settings."),
  });

  const openAdjustModal = (course: CbcsCourse) => {
    setAdjustingCourse(course);
    setAdjustedSeats(course.seatsTotal);
    setAdjustFormError(null);
  };

  const openEnrollModal = (course: CbcsCourse) => {
    setEnrollingCourse(course);
    setStudentName("");
    setStudentRegNo("");
    setStudentDept(course.offeringDepartment);
    setStudentSem(course.semester);
    setEnrollFormError(null);
  };

  const openWindowModal = () => {
    if (!data) return;
    setWindowOpen(data.kpis.registrationWindowOpen);
    setWindowDeadline(deadlineToInput(data.kpis.registrationDeadline));
    setWindowPolicies(data.policies.join("\n"));
    setWindowFormError(null);
    setShowWindowModal(true);
  };

  const handleCourseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim() || !newTitle.trim() || !newInstructor.trim()) {
      setCourseFormError("Please fill in code, title, and instructor.");
      return;
    }
    createCourseMutation.mutate({
      code: newCode.trim(),
      title: newTitle.trim(),
      offeringDepartment: newDept.trim(),
      semester: Number(newSemester),
      category: newCategory,
      credits: Number(newCredits),
      seatsTotal: Number(newSeats),
      instructor: newInstructor.trim(),
      schedule: newSchedule.trim() || "TBA",
      syllabusSummary: newSyllabus.trim() || "Elective syllabus as per UGC-CBCS regulations.",
    });
  };

  const handleAdjustSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingCourse) return;
    if (adjustedSeats < adjustingCourse.seatsFilled) {
      setAdjustFormError(`Cannot set capacity below currently enrolled students (${adjustingCourse.seatsFilled}).`);
      return;
    }
    updateSeatsMutation.mutate({
      courseId: adjustingCourse.id,
      seatsTotal: Number(adjustedSeats),
    });
  };

  const handleEnrollSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollingCourse) return;
    enrollMutation.mutate({
      courseId: enrollingCourse.id,
      studentName: studentName.trim() || undefined,
      regNo: studentRegNo.trim() || undefined,
      department: studentDept.trim() || undefined,
      semester: Number(studentSem),
    });
  };

  const handleWindowSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateWindowMutation.mutate({
      registrationWindowOpen: windowOpen,
      registrationDeadline: inputToDeadline(windowDeadline),
      policies: windowPolicies.split("\n").map((l) => l.trim()).filter(Boolean),
    });
  };

  const filteredCourses = useMemo(() => {
    if (!data) return [];
    return data.courses.filter((c) => {
      const matchCat = categoryFilter === "All Categories" || c.category === categoryFilter;
      const matchSem = semesterFilter === "All Semesters" || `Semester ${c.semester}` === semesterFilter;
      const matchSearch =
        c.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.instructor.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.offeringDepartment.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchSem && matchSearch;
    });
  }, [data, categoryFilter, semesterFilter, searchQuery]);

  const exportCsv = () => {
    if (!data) return;
    const header = ["Course Code", "Course Title", "Category", "Department", "Semester", "Credits", "Capacity", "Filled", "Utilization %", "Status", "Instructor"];
    const rows = data.courses.map((c) => [
      c.code,
      c.title,
      c.category,
      c.offeringDepartment,
      `Sem ${c.semester}`,
      c.credits,
      c.seatsTotal,
      c.seatsFilled,
      `${Math.round((c.seatsFilled / c.seatsTotal) * 100)}%`,
      c.status,
      c.instructor,
    ]);
    const csvContent = toCsv([header, ...rows]);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `cbcs-electives-basket-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (isLoading) return <TemplateSkeleton />;
  if (error || !data) {
    return (
      <EmptyState
        title="Failed to load CBCS Electives"
        body="Could not connect to academic credit services or elective course repository."
        action={<Button variant="primary" onClick={() => refetch()}>Try Again</Button>}
      />
    );
  }

  const { kpis, courses, studentRegistrations, categorySummaries, categoryRules, policies, permissions, departments, myCourseIds, allocationRule } = data;
  const deadlineLabel = kpis.registrationDeadline || "No deadline set";
  const semesterOptions = Array.from(new Set(courses.map((c) => c.semester))).sort((a, b) => a - b);
  const categoryOptions = categoryRules.map((r) => r.category);
  const canDrop = (permissions.enrollOthers) || (permissions.selfEnroll && data.registrationOpenNow);

  return (
    <div className="space-y-6" data-role={role}>
      {/* Flash Banner */}
      {flashMessage && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-900 dark:text-emerald-100 flex items-center justify-between shadow-sm animate-in fade-in duration-200"
        >
          <div className="flex items-center gap-2">
            <Fi name="check-circle" className="text-emerald-600 dark:text-emerald-400 text-base" />
            <span>{flashMessage}</span>
          </div>
          <button
            onClick={() => setFlashMessage(null)}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Header */}
      <div className="p-module-tools flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
          <h1 className="p-secondary-title text-2xl font-bold tracking-tight text-[var(--ink)]">CBCS & Electives Architecture</h1>
          <Badge tone="teal">
            {data.stream === "management" ? "Management Stream" : "Arts & Science Stream"}
          </Badge>
          <Badge tone={kpis.registrationWindowOpen ? "brand" : "rose"}>
            {kpis.registrationWindowOpen ? "Registration Open" : "Registration Closed"}
          </Badge>
        </div>
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 whitespace-nowrap"
          >
            {isRefreshing ? <Spinner className="size-3.5" /> : <Fi name="refresh" className="text-xs" />}
            Refresh
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={exportCsv}
            className="flex items-center gap-1.5 whitespace-nowrap"
          >
            <Fi name="document" className="text-xs" />
            Export CSV
          </Button>
          {permissions.manageWindow && (
            <Button
              variant="secondary"
              size="sm"
              onClick={openWindowModal}
              className="flex items-center gap-1.5 whitespace-nowrap"
            >
              <Fi name="calendar" className="text-xs" />
              Window Settings
            </Button>
          )}
          {permissions.manageCourses && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                if (!newDept && departments[0]) setNewDept(departments[0]);
                setCourseFormError(null);
                setShowAddCourseModal(true);
              }}
              className="flex items-center gap-1.5 whitespace-nowrap shadow-sm"
            >
              <Fi name="plus" className="text-xs" />
              Add Elective Course
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-[var(--line)] flex gap-1 sm:gap-2 overflow-x-auto pb-px">
        {[
          { key: "baskets", label: `Electives Basket (${courses.length})`, icon: "layers" },
          { key: "categories", label: "NEP Credit Distribution", icon: "chart-histogram" },
          { key: "enrolments", label: `${permissions.selfEnroll ? "My Registrations" : "Student Allocations"} (${studentRegistrations.length})`, icon: "users" },
          { key: "window-settings", label: "CBCS Guidelines & Window", icon: "settings" },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as TabKey)}
            className={cn(
              "px-3.5 py-2.5 text-sm font-medium border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors",
              activeTab === tab.key
                ? "border-[var(--brand)] text-[var(--brand)]"
                : "border-transparent text-[var(--ink-2)] hover:text-[var(--ink)] hover:border-[var(--line-2)]"
            )}
          >
            <Fi name={tab.icon} className="text-xs" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: ELECTIVES BASKET */}
      {activeTab === "baskets" && (
        <div className="space-y-5">
          {/* Top KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-[var(--line)] h-full shadow-xs">
              <CardBody className="p-4 flex flex-col justify-between h-full gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-2)]">
                    <span>Total Electives Offered</span>
                    <Badge tone="teal">{kpis.totalCreditsOffered} Credits</Badge>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold tracking-tight tabular-nums text-[var(--ink)]">{kpis.totalCourses}</span>
                    <span className="text-xs text-[var(--ink-2)]">Baskets Active</span>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--ink-3)] pt-2 border-t border-[var(--line)]/60">
                  Spanning DSE, GE, SEC, AECC &amp; VAC tracks.
                </p>
              </CardBody>
            </Card>

            <Card className="border-[var(--line)] h-full shadow-xs">
              <CardBody className="p-4 flex flex-col justify-between h-full gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-2)]">
                    <span>Enrolled Students</span>
                    <Badge tone="brand">
                      {kpis.totalEnrolled} / {kpis.totalCapacity}
                    </Badge>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold tracking-tight tabular-nums text-[var(--ink)]">{kpis.seatUtilizationPercent}%</span>
                    <span className="text-xs text-[var(--ink-2)]">Seat Utilization</span>
                  </div>
                  <Progress value={kpis.seatUtilizationPercent} tone="brand" className="h-1.5" />
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--ink-3)] pt-2 border-t border-[var(--line)]/60">
                  {kpis.totalCapacity - kpis.totalEnrolled} unallocated seats available.
                </p>
              </CardBody>
            </Card>

            <Card className="border-[var(--line)] h-full shadow-xs">
              <CardBody className="p-4 flex flex-col justify-between h-full gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-2)]">
                    <span>Full Capacity Baskets</span>
                    <Badge tone="rose">{kpis.fullCoursesCount} Capped</Badge>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold tracking-tight tabular-nums text-rose-600 dark:text-rose-400">{kpis.fullCoursesCount}</span>
                    <span className="text-xs text-[var(--ink-2)]">of {kpis.totalCourses} Courses</span>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--ink-3)] pt-2 border-t border-[var(--line)]/60">
                  Additional batches or seat expansion can be scheduled.
                </p>
              </CardBody>
            </Card>

            <Card className="border-[var(--line)] h-full shadow-xs">
              <CardBody className="p-4 flex flex-col justify-between h-full gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-2)]">
                    <span>Registration Window</span>
                    <Badge tone={kpis.registrationWindowOpen ? "teal" : "rose"}>
                      {kpis.registrationWindowOpen ? "Active" : "Closed"}
                    </Badge>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-lg font-bold tracking-tight text-[var(--ink)] truncate">{deadlineLabel}</span>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--ink-3)] pt-2 border-t border-[var(--line)]/60">
                  {data.registrationOpenNow ? "Students self-select via portal before locking." : data.registrationClosedReason}
                </p>
              </CardBody>
            </Card>
          </div>

          {/* Filters & Search */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              {["All Categories", ...categoryOptions].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={cn(
                    "px-3 py-1.5 text-xs rounded-lg font-medium transition-colors border",
                    categoryFilter === cat
                      ? "border-[var(--brand)] bg-[var(--brand)] text-white shadow-xs"
                      : "border-transparent bg-transparent text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
                  )}
                >
                  {cat.includes("(") ? cat.split("(")[1]?.replace(")", "") : cat}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <select
                value={semesterFilter}
                onChange={(e) => setSemesterFilter(e.target.value)}
                className={cn(inputClass, "text-xs py-1.5 w-full sm:w-36")}
              >
                <option value="All Semesters">All Semesters</option>
                {semesterOptions.map((s) => (
                  <option key={s} value={`Semester ${s}`}>
                    Semester {s}
                  </option>
                ))}
              </select>
              <div className="relative w-full sm:w-64 lg:w-72">
                <Fi
                  name="search"
                  className="text-xs text-[var(--ink-3)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  placeholder="Search course, code, or instructor..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={cn(inputClass, "text-xs py-1.5 pl-8 w-full")}
                />
              </div>
            </div>
          </div>

          {/* Courses Cards Grid */}
          {filteredCourses.length === 0 && (
            <EmptyState
              title={courses.length === 0 ? "No elective courses yet" : "No courses match these filters"}
              body={
                courses.length === 0
                  ? permissions.manageCourses
                    ? "Publish the first elective course to open the CBCS basket for students."
                    : "Your college has not published any elective courses yet."
                  : "Try a different category, semester or search."
              }
            />
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredCourses.map((c) => {
              const utilPercent = Math.round((c.seatsFilled / c.seatsTotal) * 100);
              const isFull = c.seatsFilled >= c.seatsTotal || c.status === "Full";

              return (
                <Card
                  key={c.id}
                  className="border-[var(--line)] flex flex-col justify-between hover:border-[var(--brand)]/50 transition-all shadow-sm rounded-xl overflow-hidden bg-[var(--surface)]"
                >
                  <CardBody className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div>
                      {/* Course Header */}
                      <div className="flex items-start justify-between gap-2 pb-2 border-b border-[var(--line)]">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[var(--brand)]/10 text-[var(--brand)] border border-[var(--brand)]/20">
                              {c.code}
                            </span>
                            <span className="text-[11px] font-semibold text-[var(--ink-2)]">Semester {c.semester}</span>
                          </div>
                          <h4 className="font-bold text-sm text-[var(--ink)] mt-1.5 line-clamp-1">{c.title}</h4>
                          <p className="text-xs text-[var(--ink-2)]">Dept. of {c.offeringDepartment}</p>
                        </div>
                        <Badge tone={isFull ? "rose" : "teal"}>{isFull ? "Full" : "Open"}</Badge>
                      </div>

                      {/* Category & Credits */}
                      <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
                        <Badge tone="neutral" className="text-[10px]">
                          {c.category}
                        </Badge>
                        <Badge tone="brand" className="text-[10px]">
                          {c.credits} Credits
                        </Badge>
                      </div>

                      {/* Readable Syllabus Synopsis */}
                      <div className="mt-2.5 rounded-lg bg-[var(--surface-2)] p-2.5 border border-[var(--line)]">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--ink-2)] mb-1">
                          <span>Syllabus Summary</span>
                          <button
                            type="button"
                            onClick={() => setViewingCourse(c)}
                            className="text-[var(--brand)] hover:underline text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            Full details &rarr;
                          </button>
                        </div>
                        <p className="text-xs text-[var(--ink)] leading-relaxed">
                          {c.syllabusSummary}
                        </p>
                      </div>

                      {/* Seat Capacity Bar */}
                      <div className="space-y-1.5 text-xs mt-3">
                        <div className="flex justify-between">
                          <span className="text-[var(--ink-3)] font-medium">Seats Filled:</span>
                          <span className="font-semibold text-[var(--ink)]">
                            {c.seatsFilled} / {c.seatsTotal} ({utilPercent}%)
                          </span>
                        </div>
                        <Progress
                          value={utilPercent}
                          tone={utilPercent >= 100 ? "rose" : utilPercent >= 80 ? "amber" : "teal"}
                          className="h-1.5"
                        />
                      </div>

                      {/* Instructor & Schedule Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-3 mt-3 border-t border-[var(--line)]">
                        <div className="space-y-0.5">
                          <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--ink-3)] block">
                            Instructor / Faculty
                          </span>
                          <span className="font-semibold text-[var(--ink)] block">
                            {c.instructor}
                          </span>
                        </div>
                        <div className="space-y-0.5">
                          <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--ink-3)] block">
                            Schedule & Venue
                          </span>
                          <span className="font-semibold text-[var(--ink)] block break-words">
                            {c.schedule}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Action Footer */}
                    <div className="pt-3 mt-3 border-t border-[var(--line)] flex items-center justify-between gap-2 flex-wrap">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setViewingCourse(c)}
                        className="text-xs h-7 px-2.5"
                      >
                        <Fi name="eye" className="text-xs mr-1" />
                        Details
                      </Button>

                      <div className="flex items-center gap-1.5 ml-auto">
                        {permissions.manageCourses && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => openAdjustModal(c)}
                            className="text-xs h-7 px-2.5"
                          >
                            Seats
                          </Button>
                        )}
                        {permissions.selfEnroll && (
                          <Button
                            variant={myCourseIds.includes(c.id) || isFull || !data.registrationOpenNow ? "secondary" : "primary"}
                            size="sm"
                            disabled={myCourseIds.includes(c.id) || isFull || !data.registrationOpenNow || enrollMutation.isPending}
                            onClick={() => enrollMutation.mutate({ courseId: c.id })}
                            className="text-xs h-7 px-2.5"
                          >
                            {myCourseIds.includes(c.id) ? "Registered" : isFull ? "Capped" : !data.registrationOpenNow ? "Closed" : "Register"}
                          </Button>
                        )}
                        {permissions.enrollOthers && (
                          <Button
                            variant={isFull ? "secondary" : "primary"}
                            size="sm"
                            disabled={isFull}
                            onClick={() => openEnrollModal(c)}
                            className="text-xs h-7 px-2.5"
                          >
                            {isFull ? "Capped" : "Enroll Student"}
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: NEP CREDIT DISTRIBUTION */}
      {activeTab === "categories" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[var(--ink)]">NEP 2020 Multi-Disciplinary Credit Structure</h3>
              <p className="text-xs text-[var(--ink-2)]">
                Allocation across Discipline Electives, Generic Electives, Skill Courses, Ability Enhancement and Value-Added baskets.
              </p>
            </div>
            <Badge tone="teal">UGC CBCS Guidelines</Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {categorySummaries.map((cat) => (
              <Card key={cat.category} className="border-[var(--line)]">
                <CardBody className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-bold text-sm text-[var(--ink)]">{cat.category}</h4>
                    <Badge tone="brand">{cat.count} Courses</Badge>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-3)]">Enrolled / Total Seats:</span>
                      <span className="font-semibold text-[var(--ink)]">
                        {cat.enrolled} / {cat.capacity}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-3)]">Utilization Rate:</span>
                      <span className="font-bold text-[var(--ink)]">{cat.utilization}%</span>
                    </div>
                    <Progress value={cat.utilization} tone={cat.utilization >= 90 ? "teal" : "brand"} className="h-1.5" />
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>

          <Card className="border-[var(--line)]">
            <CardBody className="p-4 space-y-3">
              <h4 className="font-semibold text-sm text-[var(--ink)]">Mandatory CBCS Minimum Credit Requirements per Semester</h4>
              <div className="overflow-x-auto text-xs">
                <table className="w-full text-left text-[var(--ink-2)]">
                  <thead className="bg-[var(--surface-2)] text-[var(--ink)] font-semibold border-b border-[var(--line)]">
                    <tr>
                      <th className="p-2.5">Course Category</th>
                      <th className="p-2.5">Credit Weightage</th>
                      <th className="p-2.5">Objective & Delivery Mode</th>
                      <th className="p-2.5">UGC Requirement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {categoryRules.map((r) => (
                      <tr key={r.category}>
                        <td className="p-2.5 font-semibold text-[var(--ink)]">{r.category}</td>
                        <td className="p-2.5">{r.credits}</td>
                        <td className="p-2.5">{r.objective}</td>
                        <td className="p-2.5"><Badge tone={r.mandatory ? "teal" : "brand"}>{r.requirement}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {/* TAB 3: STUDENT ENROLMENTS */}
      {activeTab === "enrolments" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[var(--ink)]">Student Elective Registrations & Audit Log</h3>
              <p className="text-xs text-[var(--ink-2)]">
                Verified student elective choices across academic semesters with credit validation.
              </p>
            </div>
            <Badge tone="teal">{studentRegistrations.length} Active Allocations</Badge>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--line)] bg-[var(--surface)]">
            <table className="w-full text-left text-xs text-[var(--ink-2)]">
              <thead className="bg-[var(--surface-2)] text-[var(--ink)] font-semibold border-b border-[var(--line)]">
                <tr>
                  <th className="p-3">Student & Reg No</th>
                  <th className="p-3">Department & Sem</th>
                  <th className="p-3">Elective Course</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Credits</th>
                  <th className="p-3">Registered At</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {studentRegistrations.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-[var(--ink-3)]">
                      {permissions.selfEnroll ? "You have not registered for any elective yet." : "No student has registered for an elective yet."}
                    </td>
                  </tr>
                )}
                {studentRegistrations.map((reg) => (
                  <tr key={reg.id} className="hover:bg-[var(--surface-2)]/50 transition-colors">
                    <td className="p-3 font-medium text-[var(--ink)]">
                      <div>{reg.studentName}</div>
                      <div className="text-[11px] font-mono text-[var(--ink-3)]">{reg.regNo}</div>
                    </td>
                    <td className="p-3">
                      <div>{reg.department}</div>
                      <div className="text-[11px] text-[var(--ink-3)]">Semester {reg.semester}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-[var(--brand)]">{reg.courseCode}</div>
                      <div className="text-[11px] text-[var(--ink)]">{reg.courseTitle}</div>
                    </td>
                    <td className="p-3">
                      <Badge tone="neutral" className="text-[10px]">
                        {reg.category.includes("(") ? reg.category.split("(")[1]?.replace(")", "") : reg.category}
                      </Badge>
                    </td>
                    <td className="p-3 font-semibold text-[var(--ink)]">{reg.credits} Credits</td>
                    <td className="p-3 text-[11px]">{reg.registeredAt}</td>
                    <td className="p-3">
                      <Badge tone="teal">{reg.status}</Badge>
                    </td>
                    <td className="p-3 text-right">
                      {canDrop && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => dropMutation.mutate(reg.id)}
                          className="text-xs h-7 px-2 text-rose-600 hover:text-rose-700"
                        >
                          Drop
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

      {/* TAB 4: WINDOW SETTINGS */}
      {activeTab === "window-settings" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[var(--ink)]">Elective Selection Window & Policy Guidelines</h3>
              <p className="text-xs text-[var(--ink-2)]">
                Manage registration window opening, deadlines, and automated allocation rules.
              </p>
            </div>
            {permissions.manageWindow && (
              <Button variant="secondary" size="sm" onClick={openWindowModal}>
                Edit Window Settings
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="border-[var(--line)]">
              <CardBody className="p-4 space-y-3">
                <h4 className="font-semibold text-sm text-[var(--ink)]">Current Selection Window</h4>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-[var(--line)]">
                    <span className="text-[var(--ink-3)]">Registration Window State</span>
                    <Badge tone={kpis.registrationWindowOpen ? "teal" : "rose"}>
                      {kpis.registrationWindowOpen ? "OPEN FOR SELECTION" : "LOCKED / CLOSED"}
                    </Badge>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--line)]">
                    <span className="text-[var(--ink-3)]">Official Closing Deadline</span>
                    <span className="font-bold text-[var(--ink)]">{deadlineLabel}</span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-[var(--ink-3)]">Allocation Algorithm</span>
                    <span className="font-medium text-emerald-600">{allocationRule}</span>
                  </div>
                </div>
              </CardBody>
            </Card>

            <Card className="border-[var(--line)]">
              <CardBody className="p-4 space-y-3">
                <h4 className="font-semibold text-sm text-[var(--ink)]">Institutional Enrollment Policy</h4>
                <ul className="text-xs text-[var(--ink-2)] space-y-2 list-disc pl-5">
                  {policies.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      {/* MODAL 1: ADD ELECTIVE COURSE */}
      {showAddCourseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] p-4">
              <div>
                <h3 className="font-semibold text-base text-[var(--ink)]">Publish New Elective Course</h3>
                <p className="text-xs text-[var(--ink-2)]">Create and offer an elective course in the CBCS basket.</p>
              </div>
              <button
                onClick={() => setShowAddCourseModal(false)}
                className="text-[var(--ink-3)] hover:text-[var(--ink)] text-sm p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCourseSubmit} className="p-4 space-y-4">
              {courseFormError && (
                <div className="p-3 text-xs rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600">
                  {courseFormError}
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Course Code</label>
                  <input
                    type="text"
                    placeholder="Course code"
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value)}
                    className={cn(inputClass, "w-full text-xs font-mono uppercase")}
                    required
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Course Title</label>
                  <input
                    type="text"
                    placeholder="Course title"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Offering Department</label>
                  <input
                    type="text"
                    list="cbcs-departments"
                    placeholder="Choose or type a department"
                    value={newDept}
                    onChange={(e) => setNewDept(e.target.value)}
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                  <datalist id="cbcs-departments">
                    {departments.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Semester</label>
                  <select
                    value={newSemester}
                    onChange={(e) => setNewSemester(Number(e.target.value))}
                    className={cn(inputClass, "w-full text-xs")}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={s}>
                        Semester {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">CBCS Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as CbcsCategory)}
                    className={cn(inputClass, "w-full text-xs")}
                  >
                    {categoryOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Credits</label>
                  <input
                    type="number"
                    min="1"
                    max="6"
                    value={newCredits}
                    onChange={(e) => setNewCredits(Number(e.target.value))}
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Seat Intake Capacity</label>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    value={newSeats}
                    onChange={(e) => setNewSeats(Number(e.target.value))}
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Assigned Instructor</label>
                  <input
                    type="text"
                    placeholder="Faculty member's name"
                    value={newInstructor}
                    onChange={(e) => setNewInstructor(e.target.value)}
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Weekly Schedule & Venue</label>
                <input
                  type="text"
                  placeholder="e.g., Tue, Thu 10:00 AM - 11:30 AM (Room 302, Science Block)"
                  value={newSchedule}
                  onChange={(e) => setNewSchedule(e.target.value)}
                  className={cn(inputClass, "w-full text-xs")}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Syllabus / Learning Outcomes Summary</label>
                <textarea
                  rows={3}
                  placeholder="Detailed synopsis of core topics, course objectives, and outcomes..."
                  value={newSyllabus}
                  onChange={(e) => setNewSyllabus(e.target.value)}
                  className={cn(inputClass, "w-full text-xs leading-relaxed")}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowAddCourseModal(false)}
                  disabled={createCourseMutation.isPending}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={createCourseMutation.isPending}
                  className="flex items-center gap-1.5"
                >
                  {createCourseMutation.isPending && <Spinner className="size-3.5" />}
                  Publish Elective
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADJUST SEATS CAPACITY */}
      {adjustingCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] p-4">
              <div>
                <h3 className="font-semibold text-base text-[var(--ink)]">Adjust Seat Capacity</h3>
                <p className="text-xs text-[var(--ink-2)]">{adjustingCourse.code} &bull; {adjustingCourse.title}</p>
              </div>
              <button
                onClick={() => setAdjustingCourse(null)}
                className="text-[var(--ink-3)] hover:text-[var(--ink)] text-sm p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAdjustSubmit} className="p-4 space-y-4">
              {adjustFormError && (
                <div className="p-3 text-xs rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600">
                  {adjustFormError}
                </div>
              )}

              <div className="p-3 rounded-lg bg-[var(--surface-2)] text-xs space-y-1">
                <div>Currently Enrolled: <strong>{adjustingCourse.seatsFilled} students</strong></div>
                <div>Current Intake: <strong>{adjustingCourse.seatsTotal} seats</strong></div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">New Total Seat Capacity</label>
                <input
                  type="number"
                  min={Math.max(1, adjustingCourse.seatsFilled)}
                  max="1000"
                  value={adjustedSeats}
                  onChange={(e) => setAdjustedSeats(Number(e.target.value))}
                  className={cn(inputClass, "w-full text-xs")}
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setAdjustingCourse(null)}
                  disabled={updateSeatsMutation.isPending}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={updateSeatsMutation.isPending}
                  className="flex items-center gap-1.5"
                >
                  {updateSeatsMutation.isPending && <Spinner className="size-3.5" />}
                  Save Capacity
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ENROLL STUDENT */}
      {enrollingCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] p-4">
              <div>
                <h3 className="font-semibold text-base text-[var(--ink)]">Enroll Student in Elective</h3>
                <p className="text-xs text-[var(--ink-2)]">{enrollingCourse.code} &bull; {enrollingCourse.title}</p>
              </div>
              <button
                onClick={() => setEnrollingCourse(null)}
                className="text-[var(--ink-3)] hover:text-[var(--ink)] text-sm p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEnrollSubmit} className="p-4 space-y-4">
              {enrollFormError && (
                <div className="p-3 text-xs rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600">
                  {enrollFormError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Student Full Name</label>
                <input
                  type="text"
                  placeholder="Student's full name"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className={cn(inputClass, "w-full text-xs")}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Registration / Roll No</label>
                  <input
                    type="text"
                    placeholder="Register number"
                    value={studentRegNo}
                    onChange={(e) => setStudentRegNo(e.target.value)}
                    className={cn(inputClass, "w-full text-xs uppercase font-mono")}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--ink)] mb-1">Parent Department</label>
                  <input
                    type="text"
                    list="cbcs-departments"
                    placeholder="Choose or type a department"
                    value={studentDept}
                    onChange={(e) => setStudentDept(e.target.value)}
                    className={cn(inputClass, "w-full text-xs")}
                    required
                  />
                  <datalist id="cbcs-departments">
                    {departments.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Current Semester</label>
                <select
                  value={studentSem}
                  onChange={(e) => setStudentSem(Number(e.target.value))}
                  className={cn(inputClass, "w-full text-xs")}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                    <option key={s} value={s}>
                      Semester {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setEnrollingCourse(null)}
                  disabled={enrollMutation.isPending}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={enrollMutation.isPending}
                  className="flex items-center gap-1.5"
                >
                  {enrollMutation.isPending && <Spinner className="size-3.5" />}
                  Confirm Enrollment
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: WINDOW SETTINGS */}
      {showWindowModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] p-4">
              <div>
                <h3 className="font-semibold text-base text-[var(--ink)]">Elective Window Settings</h3>
                <p className="text-xs text-[var(--ink-2)]">Control student self-registration and closing dates.</p>
              </div>
              <button
                onClick={() => setShowWindowModal(false)}
                className="text-[var(--ink-3)] hover:text-[var(--ink)] text-sm p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleWindowSubmit} className="p-4 space-y-4">
              {windowFormError && (
                <div className="p-3 text-xs rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600">
                  {windowFormError}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="windowToggle"
                  checked={windowOpen}
                  onChange={(e) => setWindowOpen(e.target.checked)}
                  className="size-4 rounded border-[var(--line)]"
                />
                <label htmlFor="windowToggle" className="text-xs font-semibold text-[var(--ink)] cursor-pointer">
                  Registration Window is Open
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Registration deadline (IST)</label>
                <input
                  type="datetime-local"
                  value={windowDeadline}
                  onChange={(e) => setWindowDeadline(e.target.value)}
                  className={cn(inputClass, "w-full text-xs")}
                />
                <p className="mt-1 text-[11px] text-[var(--ink-3)]">Leave empty for no deadline. Students can&apos;t register after it passes.</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--ink)] mb-1">Enrolment policy (one point per line)</label>
                <textarea
                  rows={4}
                  value={windowPolicies}
                  onChange={(e) => setWindowPolicies(e.target.value)}
                  className={cn(inputClass, "w-full text-xs")}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowWindowModal(false)}
                  disabled={updateWindowMutation.isPending}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={updateWindowMutation.isPending}
                  className="flex items-center gap-1.5"
                >
                  {updateWindowMutation.isPending && <Spinner className="size-3.5" />}
                  Save Settings
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: FULL COURSE DETAILS & SYLLABUS */}
      {viewingCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between border-b border-[var(--line)] p-5">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[var(--brand)]/10 text-[var(--brand)] border border-[var(--brand)]/20">
                    {viewingCourse.code}
                  </span>
                  <Badge tone={viewingCourse.seatsFilled >= viewingCourse.seatsTotal ? "rose" : "teal"}>
                    {viewingCourse.seatsFilled >= viewingCourse.seatsTotal ? "Full / Capped" : "Open for Registration"}
                  </Badge>
                  <span className="text-xs text-[var(--ink-3)]">Semester {viewingCourse.semester}</span>
                </div>
                <h3 className="font-bold text-lg text-[var(--ink)] mt-2">{viewingCourse.title}</h3>
                <p className="text-xs text-[var(--ink-2)] mt-0.5">Department of {viewingCourse.offeringDepartment}</p>
              </div>
              <button
                onClick={() => setViewingCourse(null)}
                className="text-[var(--ink-3)] hover:text-[var(--ink)] text-base p-1.5 rounded-lg hover:bg-[var(--surface-2)]"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[72vh] overflow-y-auto">
              {/* Badges */}
              <div className="flex items-center gap-2 flex-wrap">
                <Badge tone="neutral" className="text-xs">
                  {viewingCourse.category}
                </Badge>
                <Badge tone="brand" className="text-xs">
                  {viewingCourse.credits} Credits (NEP 2020)
                </Badge>
              </div>

              {/* Syllabus & Learning Outcomes */}
              <div className="space-y-1.5 rounded-xl bg-[var(--surface-2)] p-4 border border-[var(--line)]">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--brand)]">
                  Complete Syllabus & Learning Outcomes
                </h4>
                <p className="text-sm text-[var(--ink)] leading-relaxed whitespace-pre-wrap">
                  {viewingCourse.syllabusSummary}
                </p>
              </div>

              {/* Faculty & Schedule Details Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)]">
                  <span className="text-[11px] font-semibold uppercase text-[var(--ink-3)] block">
                    Assigned Faculty / Instructor
                  </span>
                  <div className="mt-2 flex items-center gap-2.5">
                    <div className="size-8 rounded-full bg-[var(--brand)]/15 text-[var(--brand)] flex items-center justify-center font-bold text-xs shrink-0">
                      {viewingCourse.instructor.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[var(--ink)]">{viewingCourse.instructor}</p>
                      <p className="text-[11px] text-[var(--ink-2)]">Dept. of {viewingCourse.offeringDepartment}</p>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)]">
                  <span className="text-[11px] font-semibold uppercase text-[var(--ink-3)] block">
                    Weekly Schedule & Room
                  </span>
                  <p className="text-sm font-semibold text-[var(--ink)] mt-2">{viewingCourse.schedule}</p>
                  <p className="text-[11px] text-[var(--ink-2)] mt-0.5">Weekly Contact: {viewingCourse.credits} hrs/week</p>
                </div>
              </div>

              {/* Capacity Progress */}
              <div className="p-3.5 rounded-xl border border-[var(--line)] space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--ink-3)]">Enrolment Seat Allocation:</span>
                  <span className="font-bold text-[var(--ink)]">
                    {viewingCourse.seatsFilled} filled of {viewingCourse.seatsTotal} total seats (
                    {Math.round((viewingCourse.seatsFilled / viewingCourse.seatsTotal) * 100)}%)
                  </span>
                </div>
                <Progress
                  value={Math.round((viewingCourse.seatsFilled / viewingCourse.seatsTotal) * 100)}
                  tone={
                    viewingCourse.seatsFilled >= viewingCourse.seatsTotal
                      ? "rose"
                      : viewingCourse.seatsFilled >= viewingCourse.seatsTotal * 0.8
                      ? "amber"
                      : "teal"
                  }
                  className="h-2"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 p-4 border-t border-[var(--line)] bg-[var(--surface-2)]/50">
              <Button variant="secondary" size="sm" onClick={() => setViewingCourse(null)}>
                Close
              </Button>
              <div className="flex items-center gap-2">
                {permissions.manageCourses && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const c = viewingCourse;
                      setViewingCourse(null);
                      openAdjustModal(c);
                    }}
                  >
                    Adjust Capacity
                  </Button>
                )}
                {permissions.enrollOthers && (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={viewingCourse.seatsFilled >= viewingCourse.seatsTotal}
                    onClick={() => {
                      const c = viewingCourse;
                      setViewingCourse(null);
                      openEnrollModal(c);
                    }}
                  >
                    Enroll Student
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
