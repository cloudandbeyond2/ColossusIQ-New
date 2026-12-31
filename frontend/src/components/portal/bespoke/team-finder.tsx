"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Users,
  Search,
  Plus,
  CheckCircle2,
  AlertCircle,
  Briefcase,
  Layers,
  Filter,
  X,
  UserPlus,
  Send,
  Award,
  ArrowUpRight,
} from "lucide-react";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import {
  TeamCandidate,
  TeamFinderOverviewSchema,
} from "@/lib/api/team-finder-schemas";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Badge, Button, Card, CardBody, EmptyState } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export function TeamFinderModule() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<"classmates" | "interdept" | "requests">("classmates");
  const [search, setSearch] = useState("");
  const [interDeptFilter, setInterDeptFilter] = useState<string>("All Other Departments");
  const [isPostOpen, setIsPostOpen] = useState(false);
  const [inviteModalCandidate, setInviteModalCandidate] = useState<TeamCandidate | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["team-finder"],
    queryFn: () => apiFetch("/api/v1/team-finder", TeamFinderOverviewSchema),
  });

  const myDept = data?.myDepartment || "Anatomy";
  const isMedical =
    Boolean(data?.isMedical) ||
    data?.stream === "medical" ||
    myDept.toLowerCase().includes("anatomy") ||
    myDept.toLowerCase().includes("surgery") ||
    myDept.toLowerCase().includes("pathology");
  const isFaculty =
    data?.role === "faculty" ||
    data?.role === "hod" ||
    data?.role === "institution" ||
    data?.role === "admin";

  const showToast = (message: string, tone: "success" | "error" = "success") => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  };

  // Post Team Request mutation
  const postRequestMutation = useMutation({
    mutationFn: (body: {
      projectId: string;
      projectTitle: string;
      roleNeeded: string;
      skillsRequired: string[];
      slots: number;
      department: string;
      description: string;
    }) => apiFetch("/api/v1/team-finder/requests", z.unknown(), { method: "POST", body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["team-finder"] });
      setIsPostOpen(false);
      showToast("Team request successfully posted to campus board!");
    },
    onError: (err: Error) => {
      showToast(err.message || "Failed to post team request", "error");
    },
  });

  // Invite candidate to project mutation
  const inviteMutation = useMutation({
    mutationFn: (body: { projectId: string; studentName: string }) =>
      apiFetch("/api/v1/team-finder/invite", z.unknown(), { method: "POST", body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["team-finder"] });
      qc.invalidateQueries({ queryKey: ["projects"] });
      setInviteModalCandidate(null);
      showToast(`Teammate successfully added to your project team!`);
    },
    onError: (err: Error) => {
      showToast(err.message || "Failed to add teammate", "error");
    },
  });

  // Apply to request mutation
  const applyMutation = useMutation({
    mutationFn: (requestId: string) =>
      apiFetch("/api/v1/team-finder/apply", z.unknown(), { method: "POST", body: { requestId } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["team-finder"] });
      showToast("Application sent! Team lead has been notified.");
    },
  });

  const candidates = data?.candidates;
  const requests = data?.requests;

  // Available other departments for filter
  const otherDepartments = useMemo(() => {
    if (!candidates) return [];
    const depts = new Set<string>();
    candidates.forEach((c) => {
      if (c.dept.toLowerCase() !== myDept.toLowerCase()) {
        depts.add(c.dept);
      }
    });
    return ["All Other Departments", ...Array.from(depts)];
  }, [candidates, myDept]);

  // Classmates (Same Department)
  const classmates = useMemo(() => {
    if (!candidates) return [];
    return candidates.filter((c) => {
      const matchDept = c.dept.toLowerCase() === myDept.toLowerCase();
      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.looking.toLowerCase().includes(q) ||
        c.skills.some((s) => s.toLowerCase().includes(q));
      return matchDept && matchSearch;
    });
  }, [candidates, myDept, search]);

  // Inter-department candidates (Cross-branch)
  const interDeptCandidates = useMemo(() => {
    if (!candidates) return [];
    return candidates.filter((c) => {
      const notMyDept = c.dept.toLowerCase() !== myDept.toLowerCase();
      const matchDept =
        interDeptFilter === "All Other Departments" || c.dept === interDeptFilter;
      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.dept.toLowerCase().includes(q) ||
        c.looking.toLowerCase().includes(q) ||
        c.skills.some((s) => s.toLowerCase().includes(q));
      return notMyDept && matchDept && matchSearch;
    });
  }, [candidates, myDept, interDeptFilter, search]);

  const filteredRequests = useMemo(() => {
    if (!requests) return [];
    return requests.filter((r) => {
      const q = search.toLowerCase();
      return (
        !q ||
        r.projectTitle.toLowerCase().includes(q) ||
        r.roleNeeded.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.skillsRequired.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [requests, search]);

  if (isLoading || !data) return <TemplateSkeleton />;

  const displayedCandidates = activeTab === "classmates" ? classmates : interDeptCandidates;

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toast && (
        <div
          className={cn(
            "fixed bottom-6 right-6 z-[100] flex max-w-md items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-2xl animate-in fade-in slide-in-from-bottom-3",
            toast.tone === "error" ? "bg-rose border border-rose/30" : "bg-teal border border-teal/30"
          )}
        >
          {toast.tone === "error" ? <AlertCircle className="size-5 shrink-0" /> : <CheckCircle2 className="size-5 shrink-0" />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Toolbar: Tabs & Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap rounded-xl border border-line bg-surface-2 p-1 text-xs font-semibold">
          <button
            onClick={() => setActiveTab("classmates")}
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all",
              activeTab === "classmates" ? "bg-surface text-ink shadow-xs" : "text-ink-3 hover:text-ink"
            )}
          >
            <Users className="size-3.5 text-teal" />
            <span>{isFaculty ? "Department Students" : "Classmates"} ({data.candidates.filter((c) => c.dept.toLowerCase() === myDept.toLowerCase()).length})</span>
          </button>
          <button
            onClick={() => setActiveTab("interdept")}
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all",
              activeTab === "interdept" ? "bg-surface text-ink shadow-xs" : "text-ink-3 hover:text-ink"
            )}
          >
            <Layers className="size-3.5 text-sky" />
            <span>{isFaculty ? "Other Departments" : "Cross-Department"} ({data.candidates.filter((c) => c.dept.toLowerCase() !== myDept.toLowerCase()).length})</span>
          </button>
          <button
            onClick={() => setActiveTab("requests")}
            className={cn(
              "flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-all",
              activeTab === "requests" ? "bg-surface text-ink shadow-xs" : "text-ink-3 hover:text-ink"
            )}
          >
            <Briefcase className="size-3.5 text-amber" />
            <span>Campus Requests ({data.requests.length})</span>
          </button>
        </div>

        <Button onClick={() => setIsPostOpen(true)} className="gap-2">
          <Plus className="size-4" /> Post Team Request
        </Button>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              activeTab === "classmates"
                ? isMedical
                  ? "Search classmates by name, clinical skill, or interest..."
                  : "Search classmates by name, skill, or interest..."
                : activeTab === "interdept"
                ? isMedical
                  ? "Search peers by name, department, or clinical specialty..."
                  : "Search peers by name, department, or skill..."
                : "Search requests by role, project, or skill..."
            }
            className="w-full rounded-xl border border-line bg-surface py-2.5 pl-9 pr-4 text-sm text-ink placeholder:text-ink-3 focus:border-teal focus:outline-none"
          />
        </div>

        {activeTab === "interdept" && (
          <div className="flex items-center gap-2">
            <Filter className="size-4 text-ink-3" />
            <select
              value={interDeptFilter}
              onChange={(e) => setInterDeptFilter(e.target.value)}
              className="rounded-xl border border-line bg-surface px-3 py-2.5 text-xs font-medium text-ink focus:border-teal focus:outline-none"
            >
              {otherDepartments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* TAB 1 & 2: TALENT DIRECTORY (CLASSMATES OR INTER-DEPARTMENT) */}
      {(activeTab === "classmates" || activeTab === "interdept") &&
        (displayedCandidates.length === 0 ? (
          <Card className="p-8 text-center border-dashed">
            <EmptyState
              title={
                activeTab === "classmates"
                  ? `No ${isFaculty ? "students" : "classmates"} found in ${myDept}`
                  : "No cross-department peers match the filter"
              }
              body="Try clearing your search query or selecting a different department."
            />
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {displayedCandidates.map((cand) => (
              <Card key={cand.id} className="flex flex-col transition-all hover:shadow-md">
                <CardBody className="flex flex-1 flex-col gap-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal/10 font-sans text-sm font-bold uppercase text-teal">
                        {cand.name
                          .trim()
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((n) => n[0])
                          .join("")}
                      </div>
                      <div className="min-w-0">
                        <h4 className="truncate font-semibold text-ink">{cand.name}</h4>
                        {activeTab === "interdept" ? (
                          <p className="truncate text-xs text-ink-3">{cand.dept}</p>
                        ) : cand.cgpa ? (
                          <p className="text-xs text-ink-3">CGPA {cand.cgpa}</p>
                        ) : null}
                      </div>
                    </div>
                    {typeof cand.match === "number" && (
                      <Badge tone="teal" className="shrink-0 text-[11px]">
                        {cand.match}% Match
                      </Badge>
                    )}
                  </div>

                  {cand.bio && <p className="line-clamp-2 text-xs leading-relaxed text-ink-2">{cand.bio}</p>}

                  {cand.skills.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {cand.skills.map((skill) => (
                        <span
                          key={skill}
                          title={skill}
                          className="max-w-full truncate rounded-lg border border-line bg-surface-2 px-2.5 py-0.5 text-xs text-ink-2"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs italic text-ink-3">No skills or resume profile added yet.</p>
                  )}

                  {(cand.certificatesCount ?? 0) > 0 && (
                    <Link
                      href={isFaculty ? `/${data.role || "faculty"}/issued-certificates` : "/student/my-certificates"}
                      className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-teal/25 bg-teal/5 px-2.5 py-1 text-xs font-medium text-teal transition-colors hover:bg-teal/10"
                    >
                      <Award className="size-3.5 shrink-0" />
                      <span>
                        {cand.certificatesCount} Certificate{cand.certificatesCount === 1 ? "" : "s"}
                      </span>
                      <ArrowUpRight className="size-3 shrink-0" />
                    </Link>
                  )}

                  <div className="mt-auto space-y-3 pt-1">
                    {cand.looking && (
                      <p className="text-xs text-ink-3">
                        Focus: <span className="font-medium text-ink">{cand.looking}</span>
                      </p>
                    )}

                    <Button
                      variant="secondary"
                      className="w-full gap-2 text-xs"
                      onClick={() => {
                        setInviteModalCandidate(cand);
                        if (data.myProjects.length > 0) {
                          setSelectedProjectId(data.myProjects[0]!.id);
                        }
                      }}
                    >
                      <UserPlus className="size-3.5 text-teal" />
                      <span>{isFaculty ? "Allocate to Project" : "Invite to Project"}</span>
                    </Button>
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        ))}

      {/* TAB 2: ACTIVE CAMPUS REQUESTS */}
      {activeTab === "requests" &&
        (filteredRequests.length === 0 ? (
          <Card className="p-8 text-center border-dashed">
            <EmptyState
              title="No active campus team requests"
              body="Post a team request to find teammates for your project."
            />
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
          {filteredRequests.map((req) => (
            <Card key={req.id} className="transition-all hover:shadow-md">
              <CardBody className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Badge tone="sky" className="mb-1 text-[11px]">
                      {req.department}
                    </Badge>
                    <h4 className="font-bold text-ink text-base">{req.roleNeeded}</h4>
                    <p className="text-xs font-medium text-teal mt-0.5">Project: {req.projectTitle}</p>
                  </div>
                  <Badge tone="amber">{req.slots} Open Slot{req.slots > 1 ? "s" : ""}</Badge>
                </div>

                <p className="text-xs text-ink-2 leading-relaxed">{req.description}</p>

                <div>
                  <p className="text-[11px] font-semibold text-ink-3 uppercase tracking-wider mb-1.5">
                    Required Skills
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {req.skillsRequired.map((s) => (
                      <span
                        key={s}
                        className="rounded-lg border border-teal/20 bg-teal/5 px-2 py-0.5 text-xs font-medium text-teal"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-line pt-3 text-xs text-ink-3">
                  <span>Posted by {req.createdBy}</span>
                  <div className="flex items-center gap-2">
                    <span>{req.applicantsCount} Applied</span>
                    <Button
                      size="sm"
                      className="gap-1.5 text-xs"
                      onClick={() => applyMutation.mutate(req.id)}
                      disabled={applyMutation.isPending}
                    >
                      <Send className="size-3" /> Apply
                    </Button>
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
          </div>
        ))}

      {/* INVITE TO PROJECT MODAL */}
      {inviteModalCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-line pb-4 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 items-center justify-center rounded-xl bg-teal/10 text-teal">
                  <UserPlus className="size-5" />
                </div>
                <div>
                  <h3 className="font-semibold text-ink">Add Teammate</h3>
                  <p className="text-xs text-ink-3">
                    {isFaculty ? `Allocate ${inviteModalCandidate.name} to a project` : `Invite ${inviteModalCandidate.name} to your project`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setInviteModalCandidate(null)}
                className="rounded-lg p-1 text-ink-3 hover:bg-surface-2"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ink-2 mb-1.5">
                  Select Project to Link
                </label>
                {data.myProjects.length === 0 ? (
                  <p className="text-xs text-rose">You have no active projects yet. Start one in Project Hub first.</p>
                ) : (
                  <select
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    className="w-full rounded-xl border border-line bg-surface p-2.5 text-sm text-ink focus:border-teal focus:outline-none"
                  >
                    {data.myProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.domain})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="rounded-xl border border-line bg-surface-2 p-3 text-xs space-y-1 text-ink-2">
                <p>
                  <span className="font-semibold text-ink">Candidate Skills: </span>
                  {inviteModalCandidate.skills.join(", ")}
                </p>
                <p>
                  <span className="font-semibold text-ink">Action: </span>
                  Adds <span className="font-semibold text-teal">{inviteModalCandidate.name}</span> to the selected project team.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setInviteModalCandidate(null)}>
                  Cancel
                </Button>
                <Button
                  onClick={() =>
                    inviteMutation.mutate({
                      projectId: selectedProjectId,
                      studentName: inviteModalCandidate.name,
                    })
                  }
                  disabled={!selectedProjectId || inviteMutation.isPending}
                >
                  {inviteMutation.isPending ? "Adding..." : "Confirm & Add Teammate"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* POST TEAM REQUEST MODAL */}
      {isPostOpen && (
        <PostTeamRequestModal
          projects={data.myProjects}
          defaultDepartment={myDept}
          departmentOptions={[
            "Any",
            ...Array.from(new Set([myDept, ...(data.departments ?? []), ...otherDepartments.filter((d) => d !== "All Other Departments")])),
          ]}
          onClose={() => setIsPostOpen(false)}
          onSubmit={(req) => postRequestMutation.mutate(req)}
          isSubmitting={postRequestMutation.isPending}
        />
      )}
    </div>
  );
}

function PostTeamRequestModal({
  projects,
  defaultDepartment,
  departmentOptions,
  onClose,
  onSubmit,
  isSubmitting,
}: {
  projects: { id: string; title: string; domain: string }[];
  defaultDepartment: string;
  departmentOptions: string[];
  onClose: () => void;
  onSubmit: (data: {
    projectId: string;
    projectTitle: string;
    roleNeeded: string;
    skillsRequired: string[];
    slots: number;
    department: string;
    description: string;
  }) => void;
  isSubmitting: boolean;
}) {
  const [projectId, setProjectId] = useState(projects[0]?.id || "PRJ-1001");
  const [projectTitle, setProjectTitle] = useState(projects[0]?.title || "My Project");
  const [roleNeeded, setRoleNeeded] = useState("Full Stack Developer");
  const [skillsInput, setSkillsInput] = useState("React, Python, FastAPI");
  const [department, setDepartment] = useState(defaultDepartment || "Any");
  const [slots, setSlots] = useState(1);
  const [description, setDescription] = useState(
    "Looking for a motivated teammate to collaborate on API integration and frontend UI/UX."
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const skills = skillsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const matchP = projects.find((p) => p.id === projectId);

    onSubmit({
      projectId,
      projectTitle: matchP ? matchP.title : projectTitle,
      roleNeeded: roleNeeded.trim(),
      skillsRequired: skills.length ? skills : ["General Engineering"],
      slots,
      department,
      description: description.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-2xl animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-line pb-4 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-teal/10 text-teal">
              <Plus className="size-5" />
            </div>
            <div>
              <h3 className="font-semibold text-ink">Post a Team Opening</h3>
              <p className="text-xs text-ink-3">Broadcast open slots for your project to campus peers</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-ink-3 hover:bg-surface-2">
            <X className="size-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-ink-2 mb-1.5">Project</label>
            {projects.length > 0 ? (
              <select
                value={projectId}
                onChange={(e) => {
                  setProjectId(e.target.value);
                  const found = projects.find((p) => p.id === e.target.value);
                  if (found) setProjectTitle(found.title);
                }}
                className="w-full rounded-xl border border-line bg-surface p-2.5 text-sm text-ink focus:border-teal focus:outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                placeholder="Project title..."
                className="w-full rounded-xl border border-line bg-surface p-2.5 text-sm text-ink focus:border-teal focus:outline-none"
                required
              />
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-2 mb-1.5">Role Needed</label>
            <input
              type="text"
              value={roleNeeded}
              onChange={(e) => setRoleNeeded(e.target.value)}
              placeholder="e.g. Drone Telemetry Lead, UI Designer, Backend Engineer"
              className="w-full rounded-xl border border-line bg-surface p-2.5 text-sm text-ink focus:border-teal focus:outline-none"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-2 mb-1.5">Preferred Department</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface p-2.5 text-xs text-ink focus:border-teal focus:outline-none"
              >
                {departmentOptions.map((d) => (
                  <option key={d} value={d}>
                    {d === "Any" ? "Any Department" : d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-2 mb-1.5">Slots Open</label>
              <input
                type="number"
                min={1}
                max={5}
                value={slots}
                onChange={(e) => setSlots(Number(e.target.value))}
                className="w-full rounded-xl border border-line bg-surface p-2.5 text-xs text-ink focus:border-teal focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-2 mb-1.5">
              Skills Required (comma-separated)
            </label>
            <input
              type="text"
              value={skillsInput}
              onChange={(e) => setSkillsInput(e.target.value)}
              placeholder="e.g. React, Python, Embedded C"
              className="w-full rounded-xl border border-line bg-surface p-2.5 text-sm text-ink focus:border-teal focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-2 mb-1.5">Description & Goals</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What will this teammate be building? What are the key deliverables?"
              className="w-full rounded-xl border border-line bg-surface p-2.5 text-sm text-ink focus:border-teal focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Posting..." : "Publish Team Request"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
