"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import { Project } from "@/lib/api/schemas";
import { LearningContext } from "@/lib/api/learning-schemas";
import type { Role } from "@/lib/auth/roles";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, EmptyState, Field, LinkButton, Progress, Spinner, inputClass } from "@/components/ui/primitives";
import { SideDrawer } from "@/components/ui/side-drawer";
import { cn } from "@/lib/utils";
import {
  ConfirmDialog,
  DetailList,
  FilterChip,
  FilterSelect,
  FormDialog,
  Glance,
  LinkChip,
  Pager,
  ScoreMeter,
  SearchField,
  StatTile,
  Toast,
  ViewToggle,
  dialogBodyClass,
  dialogFooterClass,
  drawerBodyClass,
  drawerFooterClass,
  useToast,
} from "./portal-kit";

const PAGE_SIZE = 10;
const VIEWS = [
  { id: "table", label: "Table view", icon: "list" },
  { id: "cards", label: "Card view", icon: "apps" },
] as const;

const STAGES_LIST = [
  "Idea",
  "Team Formation",
  "Architecture",
  "Milestones",
  "Implementation",
  "Testing",
  "AI Review",
  "Faculty Review",
  "Demo",
  "Portfolio",
] as const;

export const STAGE_FILTERS = [
  { id: "all", label: "All Stages", description: "All project stages" },
  { id: "Idea", label: "Idea", description: "Idea & Team Formation" },
  { id: "Blueprint", label: "Blueprint", description: "Architecture & Milestones" },
  { id: "Prototype", label: "Prototype", description: "Implementation & Testing" },
  { id: "Review", label: "Review", description: "AI & Faculty Review" },
  { id: "Completed", label: "Completed", description: "Demo & Portfolio" },
] as const;

export function matchesStage(projectStage: string, selectedFilter: string): boolean {
  if (selectedFilter === "all") return true;
  const s = projectStage.toLowerCase().trim();
  const f = selectedFilter.toLowerCase().trim();
  if (s === f) return true;

  if (f === "idea") {
    return s.includes("idea") || s.includes("team formation") || s.includes("concept");
  }
  if (f === "blueprint") {
    return s.includes("blueprint") || s.includes("architecture") || s.includes("milestone") || s.includes("design");
  }
  if (f === "prototype") {
    return s.includes("prototype") || s.includes("implementation") || s.includes("testing") || s.includes("build");
  }
  if (f === "review") {
    return s.includes("review");
  }
  if (f === "completed") {
    return s.includes("completed") || s.includes("portfolio") || s.includes("demo") || s.includes("published");
  }

  return false;
}

const MEDICAL_DOMAINS = [
  "ICMR-STS · Short Term Studentship Research",
  "Clinical Audit & Observational Study",
  "Epidemiology, Community Health & PSM",
  "HealthTech · Biomedical Devices & AI Diagnostics",
  "Anatomy & Cadaveric Morphometric Study",
  "Pathology & Histopathological Correlation",
  "Pharmacovigilance & Rational Drug Therapy",
  "Microbiology & Antimicrobial Resistance (AMR)",
  "Forensic Medicine & Medico-Legal Analysis",
  "Surgical Protocols & Clinical Case Series",
];

const ENGINEERING_DOMAINS = [
  "AI/ML · Computer Vision & NLP",
  "AI/ML · IoT & Edge Computing",
  "Full Stack · Next.js & Cloud",
  "Mechanical · Robotics, EV & Thermal",
  "Civil · Structural & Sustainable Infra",
  "Electrical · Power Systems & Smart Grid",
  "Electronics · Embedded Systems & VLSI",
  "AgriTech · Embedded & Sensor Systems",
  "HealthTech · Biomedical Devices",
  "Cybersecurity & Blockchain",
];

const MEDICAL_MENTORS = [
  "Dr. K. Senthil Kumar, MD (Anatomy)",
  "Dr. S. Meenakshi Sundaram, MBBS, MD",
  "Dr. Priya Ramanathan, MS (Surgery)",
  "Dr. R. Balaji, MD (Community Medicine)",
  "Dr. Meena Raghavan, MD (Pathology)",
];

const ENGINEERING_MENTORS = [
  "Dr. Meena Raghavan",
  "Prof. R. Balaji",
  "Dr. K. Saravanan",
  "Dr. P. Vasanthi",
  "Prof. A. Senthilkumar",
];

const StaffMemberSimple = z.object({
  name: z.string(),
  role: z.string().optional(),
  department: z.string().optional(),
  qualifications: z.string().optional(),
});

const StaffQuerySchema = z.union([
  z.object({ staff: z.array(StaffMemberSimple) }).passthrough().transform((r) => r.staff),
  z.object({ data: z.array(StaffMemberSimple) }).passthrough().transform((r) => r.data),
  z.array(StaffMemberSimple),
  z.unknown().transform(() => []),
]);

function matchesMentor(mentor: string, currentUserName?: string | null): boolean {
  if (!mentor || !currentUserName) return false;
  const normalize = (str: string) =>
    str
      .toLowerCase()
      .replace(/^(dr\.|prof\.|mr\.|ms\.|mrs\.)\s*/gi, "")
      .replace(/\b(mbbs|md|ms|phd|m\.sc|mtech|btech|be|me)\b/gi, "")
      .replace(/[^a-z0-9]/g, "");

  const m = normalize(mentor);
  const u = normalize(currentUserName);
  if (!m || !u) return false;
  return m.includes(u) || u.includes(m);
}

function matchesStudentTeam(team: string[], currentUserName?: string | null): boolean {
  if (!team || !team.length) return false;
  if (team.includes("Lead Student (You)") || team.includes("Lead Student")) return true;
  if (!currentUserName) return false;
  const normalize = (str: string) =>
    str
      .toLowerCase()
      .replace(/^(dr\.|prof\.|mr\.|ms\.|mrs\.)\s*/gi, "")
      .replace(/[^a-z0-9]/g, "");
  const u = normalize(currentUserName);
  return team.some((t) => {
    const member = normalize(t);
    return member.includes(u) || u.includes(member);
  });
}

export function ProjectsModule({ role }: { role: Role }) {
  const qc = useQueryClient();
  const contextQuery = useQuery({
    queryKey: ["learning-context"],
    queryFn: () => apiFetch("/api/v1/learning/context", LearningContext),
  });
  const staffQuery = useQuery({
    queryKey: ["staff", role],
    queryFn: () => apiFetch("/api/v1/modules/staff", StaffQuerySchema),
    // Only the student project creation form uses mentor choices.
    enabled: role === "student",
    staleTime: 60_000,
  });

  const dynamicMentors = useMemo(() => {
    if (!staffQuery.data || staffQuery.data.length === 0) return null;
    const list = staffQuery.data
      .filter((s) => !s.role || s.role === "Faculty" || s.role === "HOD")
      .map((s) => {
        const extra = s.qualifications ? `, ${s.qualifications}` : (s.department ? ` (${s.department})` : "");
        return `${s.name}${extra}`;
      })
      .filter(Boolean);
    return list.length > 0 ? list : null;
  }, [staffQuery.data]);

  const isMedical =
    contextQuery.data?.stream === "medical" ||
    Boolean(
      contextQuery.data?.departments?.some((d) =>
        [
          "Anatomy",
          "Physiology",
          "Biochemistry",
          "Pathology",
          "Microbiology",
          "Pharmacology",
          "Community Medicine",
          "General Medicine",
          "General Surgery",
        ].includes(d)
      )
    );

  const [search, setSearch] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [stageModalProject, setStageModalProject] = useState<Project | null>(null);
  const [reviewModalProject, setReviewModalProject] = useState<Project | null>(null);
  const [deleteTargetProject, setDeleteTargetProject] = useState<Project | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>(role === "student" ? "cards" : "table");
  const { toast, show, dismiss } = useToast();

  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: () => apiFetch("/api/v1/projects", z.array(Project)),
  });
  const { data, isLoading } = projectsQuery;

  // Create Project mutation
  const createMutation = useMutation({
    mutationFn: (body: {
      title: string;
      domain: string;
      mentor: string;
      team: string[];
      description?: string;
      repoUrl?: string;
      docUrl?: string;
      demoUrl?: string;
    }) => apiFetch("/api/v1/projects", z.unknown(), { method: "POST", body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      setIsCreateOpen(false);
      show("Project created.");
    },
    onError: (err: Error) => {
      show(err.message || "Failed to create project", "error");
    },
  });

  // Update Stage / Deliverables mutation
  const stageMutation = useMutation({
    mutationFn: ({
      projectId,
      stage,
      repoUrl,
      docUrl,
      demoUrl,
    }: {
      projectId: string;
      stage: string;
      repoUrl?: string;
      docUrl?: string;
      demoUrl?: string;
    }) =>
      apiFetch(`/api/v1/projects/${encodeURIComponent(projectId)}/stage`, z.unknown(), {
        method: "PATCH",
        body: { stage, repoUrl, docUrl, demoUrl },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      setStageModalProject(null);
      show("Project stage updated.");
    },
    onError: (err: Error) => {
      show(err.message || "Failed to update project stage", "error");
    },
  });

  // Faculty Review & Approval mutation
  const reviewMutation = useMutation({
    mutationFn: ({
      projectId,
      architecture,
      documentation,
      codeQuality,
      testing,
      innovation,
      facultyFeedback,
      approve,
    }: {
      projectId: string;
      architecture: number;
      documentation: number;
      codeQuality: number;
      testing: number;
      innovation: number;
      facultyFeedback: string;
      approve: boolean;
    }) =>
      apiFetch(`/api/v1/projects/${encodeURIComponent(projectId)}/review`, z.unknown(), {
        method: "POST",
        body: {
          architecture,
          documentation,
          codeQuality,
          testing,
          innovation,
          facultyFeedback,
          approve,
        },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      setReviewModalProject(null);
      show("Review submitted.");
    },
    onError: (err: Error) => {
      show(err.message || "Failed to submit review", "error");
    },
  });

  const aiReviewMutation = useMutation({
    mutationFn: (projectId: string) =>
      apiFetch(`/api/v1/projects/${encodeURIComponent(projectId)}/ai-review`, z.unknown(), {
        method: "POST",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      show("AI review finished.");
    },
    onError: (err: Error) => {
      show(err.message || "Could not run AI project review", "error");
    },
  });

  // Delete Project mutation
  const deleteMutation = useMutation({
    mutationFn: (projectId: string) =>
      apiFetch(`/api/v1/projects/${encodeURIComponent(projectId)}`, z.unknown(), {
        method: "DELETE",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      setDeleteTargetProject(null);
      setPreviewId(null);
      show("Project deleted.");
    },
    onError: (err: Error) => {
      show(err.message || "Failed to delete project", "error");
    },
  });

  const currentUserName = contextQuery.data?.userName;
  const [scopeFilter, setScopeFilter] = useState<"my" | "all">(
    role === "admin" || role === "institution" ? "all" : "my"
  );
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [page, setPage] = useState<number>(1);

  const myProjects = useMemo(() => {
    if (!data) return [];
    if (role === "student") {
      return data.filter((p) => matchesStudentTeam(p.team, currentUserName));
    }
    if (role === "faculty") {
      return data.filter((p) => matchesMentor(p.mentor, currentUserName));
    }
    return data;
  }, [data, currentUserName, role]);

  const allCount = data?.length || 0;
  const myCount = myProjects.length;

  const scopedList = useMemo(
    () => (scopeFilter === "my" ? myProjects : (data || [])),
    [scopeFilter, myProjects, data]
  );

  // Search query matches: title, student name, team members, domain, mentor, description, stage
  const searchMatches = useMemo(() => {
    if (!scopedList) return [];
    if (!search.trim()) return scopedList;
    const words = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return scopedList.filter((p) => {
      const hay = [
        p.title,
        p.domain,
        p.mentor,
        ...(p.team || []),
        p.stage,
        p.review?.facultyFeedback || "",
      ]
        .join(" ")
        .toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [scopedList, search]);

  // Stage counts dynamically reflect current search results
  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: searchMatches.length,
      Idea: 0,
      Blueprint: 0,
      Prototype: 0,
      Review: 0,
      Completed: 0,
    };
    for (const p of searchMatches) {
      if (matchesStage(p.stage, "Idea")) counts.Idea = (counts.Idea || 0) + 1;
      if (matchesStage(p.stage, "Blueprint")) counts.Blueprint = (counts.Blueprint || 0) + 1;
      if (matchesStage(p.stage, "Prototype")) counts.Prototype = (counts.Prototype || 0) + 1;
      if (matchesStage(p.stage, "Review")) counts.Review = (counts.Review || 0) + 1;
      if (matchesStage(p.stage, "Completed")) counts.Completed = (counts.Completed || 0) + 1;
    }
    return counts;
  }, [searchMatches]);

  const filteredProjects = useMemo(() => {
    if (stageFilter === "all") return searchMatches;
    return searchMatches.filter((p) => matchesStage(p.stage, stageFilter));
  }, [searchMatches, stageFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredProjects.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const paginatedProjects = filteredProjects.slice(start, start + PAGE_SIZE);

  if (projectsQuery.isError) return <LoadError error={projectsQuery.error} onRetry={() => void projectsQuery.refetch()} />;
  if (isLoading || !data) return <TemplateSkeleton />;

  const isStaff = role === "faculty" || role === "hod" || role === "admin";
  // Only faculty and students have a shorter "mine" list; everyone else would see the same projects twice.
  const hasOwnList = role === "faculty" || role === "student";
  const preview = data.find((p) => p.id === previewId) ?? null;
  const filtered = Boolean(search) || stageFilter !== "all";
  const waitingForMentor = scopeFilter === "my" && role === "faculty" && !filtered;

  const go = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const resetFilters = () =>
    go(() => {
      setSearch("");
      setStageFilter("all");
    });

  const rowActions = (p: Project) => (
    <div className="flex items-center justify-end gap-1.5">
      <button type="button" className="p-icon-action" onClick={() => setPreviewId(p.id)} aria-label={`Preview ${p.title}`} title="Preview">
        <Fi name="eye" />
      </button>
      {isStaff ? (
        <Button size="sm" variant="secondary" onClick={() => setReviewModalProject(p)}>
          Review
        </Button>
      ) : null}
      {role === "student" ? (
        <Button size="sm" variant="secondary" onClick={() => setStageModalProject(p)}>
          Update stage
        </Button>
      ) : null}
      <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setDeleteTargetProject(p)} aria-label={`Delete ${p.title}`} title="Delete">
        <Fi name="trash" />
      </button>
    </div>
  );

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      {role === "student" ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setIsCreateOpen(true)}>
            <Fi name="plus" /> Start new project
          </Button>
          <LinkButton href="/student/project-ideas" variant="secondary">
            <Fi name="bulb" /> Generate idea
          </LinkButton>
          <LinkButton href="/student/team-finder" variant="secondary">
            <Fi name="users" /> Find teammates
          </LinkButton>
          <LinkButton href="/student/viva" variant="secondary">
            <Fi name="microphone" /> Practise viva
          </LinkButton>
        </div>
      ) : (
        <section aria-label="Projects overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-4">
          <StatTile label="Projects" value={scopedList.length} note={hasOwnList && scopeFilter === "my" ? "You mentor these" : "Across the college"} tone="brand" icon="layers" />
          <StatTile label="In review" value={scopedList.filter((p) => matchesStage(p.stage, "Review")).length} note="AI or faculty review stage" tone="amber" icon="clipboard-list" onClick={() => go(() => setStageFilter(stageFilter === "Review" ? "all" : "Review"))} active={stageFilter === "Review"} />
          <StatTile label="Approved by faculty" value={scopedList.filter((p) => p.review.facultyApproved).length} note="Demo stage unlocked" tone="teal" icon="badge-check" />
          <StatTile label="Average progress" value={scopedList.length ? `${Math.round(scopedList.reduce((a, p) => a + p.progress, 0) / scopedList.length)}%` : "—"} note="Across the ten project stages" tone="sky" icon="chart-line-up" />
        </section>
      )}

      <Card className="overflow-hidden">
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Filter by stage">
                {STAGE_FILTERS.map((s) => (
                  <button key={s.id} type="button" role="tab" aria-selected={stageFilter === s.id} title={s.description} onClick={() => go(() => setStageFilter(s.id))}>
                    {s.label} <span className="p-count">{stageCounts[s.id] ?? 0}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SearchField id="project-search" label="Search projects" value={search} onChange={(v) => go(() => setSearch(v))} placeholder="Search title, student or domain…" className="flex-[1_1_16rem] @4xl:w-72 @4xl:flex-none" />
              <ViewToggle value={view} onChange={setView} options={VIEWS} />
            </div>
          </div>
          {hasOwnList || filtered ? (
            <div className="flex flex-wrap items-center gap-2">
              {hasOwnList ? (
                <FilterSelect
                  id="project-scope"
                  label="Whose projects"
                  value={scopeFilter}
                  onChange={(v) => go(() => setScopeFilter(v === "all" ? "all" : "my"))}
                  allLabel={`${role === "student" ? "My team projects" : "Projects I mentor"} (${myCount})`}
                  allValue="my"
                  options={[{ value: "all", label: `All college projects (${allCount})` }]}
                />
              ) : null}
              {search ? <FilterChip label={`“${search}”`} onRemove={() => go(() => setSearch(""))} /> : null}
              {stageFilter !== "all" ? <FilterChip label={`Stage: ${STAGE_FILTERS.find((s) => s.id === stageFilter)?.label ?? stageFilter}`} onRemove={() => go(() => setStageFilter("all"))} /> : null}
            </div>
          ) : null}
        </div>

        {filteredProjects.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={waitingForMentor ? "No projects assigned to you yet" : filtered ? "No matching projects" : "No projects yet"}
              body={waitingForMentor ? "Projects appear here when students choose you as their mentor." : filtered ? "Try another stage or search term." : "Projects created in your college appear here."}
              action={
                filtered ? (
                  <Button variant="secondary" onClick={resetFilters}>
                    <Fi name="rotate-left" /> Reset filters
                  </Button>
                ) : hasOwnList && scopeFilter === "my" && allCount > 0 ? (
                  <Button variant="secondary" onClick={() => go(() => setScopeFilter("all"))}>
                    <Fi name="building" /> View all college projects ({allCount})
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : view === "cards" ? (
          <div className="grid gap-3 p-3 sm:p-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
            {paginatedProjects.map((p) => (
              <article key={p.id} className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button type="button" onClick={() => setPreviewId(p.id)} className="block text-left font-semibold leading-snug text-ink [overflow-wrap:anywhere] hover:text-brand">
                      {p.title}
                    </button>
                    <p className="mt-0.5 text-xs text-ink-3">{p.domain}</p>
                  </div>
                  <Badge tone={stageTone(p.stage)}>{p.stage}</Badge>
                </div>
                <dl className="mt-3 flex-1 space-y-2 border-t border-line pt-3 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="shrink-0 text-ink-3">Team</dt>
                    <dd className="min-w-0 truncate text-right font-medium text-ink">{p.team.join(", ")}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="shrink-0 text-ink-3">Mentor</dt>
                    <dd className="min-w-0 truncate text-right font-medium text-ink">{p.mentor}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="shrink-0 text-ink-3">Progress</dt>
                    <dd className="flex items-center gap-2">
                      <Progress value={p.progress} tone="brand" className="h-1.5 w-24" label={`${p.title} progress`} />
                      <span className="font-semibold tabular-nums text-ink">{p.progress}%</span>
                    </dd>
                  </div>
                </dl>
                <div className="mt-3 border-t border-line pt-2.5">{rowActions(p)}</div>
              </article>
            ))}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto @3xl:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-2/60 text-xs font-medium text-ink-2">
                  <tr>
                    <th scope="col" className="px-4 py-3">Project</th>
                    <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Team</th>
                    <th scope="col" className="px-4 py-3">Mentor</th>
                    <th scope="col" className="px-4 py-3">Stage</th>
                    <th scope="col" className="px-4 py-3">Progress</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {paginatedProjects.map((p) => (
                    <tr key={p.id}>
                      <td className="max-w-80 px-4 py-3">
                        <button type="button" onClick={() => setPreviewId(p.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                          {p.title}
                        </button>
                        <p className="truncate text-xs text-ink-3">{p.domain}</p>
                      </td>
                      <td className="hidden max-w-52 truncate px-4 py-3 text-ink-2 @5xl:table-cell">{p.team.join(", ")}</td>
                      <td className="max-w-48 px-4 py-3 text-ink-2">
                        <span className="block truncate">{p.mentor}</span>
                        {role === "faculty" && matchesMentor(p.mentor, currentUserName) ? <span className="text-xs font-medium text-teal">You mentor this</span> : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge tone={stageTone(p.stage)}>{p.stage}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-2">
                          <Progress value={p.progress} tone="brand" className="h-1.5 w-20" label={`${p.title} progress`} />
                          <span className="text-xs font-semibold tabular-nums text-ink">{p.progress}%</span>
                        </span>
                      </td>
                      <td className="px-4 py-3">{rowActions(p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line @3xl:hidden">
              {paginatedProjects.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setPreviewId(p.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{p.title}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {p.progress}% · {p.team.join(", ")}
                      </span>
                    </span>
                    <Badge tone={stageTone(p.stage)}>{p.stage}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Pager page={currentPage} pageSize={PAGE_SIZE} total={filteredProjects.length} noun="projects" onPage={setPage} />
      </Card>

      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewId(null)} label="Project details" icon="layers" labelledBy="pj-title">
        {preview ? (
          <ProjectPreview
            p={preview}
            role={role}
            scoring={aiReviewMutation.isPending && aiReviewMutation.variables === preview.id}
            onAiReview={() => aiReviewMutation.mutate(preview.id)}
            onReview={() => setReviewModalProject(preview)}
            onStage={() => setStageModalProject(preview)}
            onDelete={() => setDeleteTargetProject(preview)}
            isStaff={isStaff}
          />
        ) : null}
      </SideDrawer>

      <FormDialog open={isCreateOpen} onClose={() => setIsCreateOpen(false)} title="Start a new project" description="You lead the project and can invite teammates later." icon="plus" size="lg">
        <CreateProjectForm onClose={() => setIsCreateOpen(false)} onSubmit={(d) => createMutation.mutate(d)} isSubmitting={createMutation.isPending} isMedical={isMedical} dynamicMentors={dynamicMentors ?? undefined} />
      </FormDialog>

      <FormDialog open={Boolean(stageModalProject)} onClose={() => setStageModalProject(null)} title="Update project stage" description={stageModalProject?.title} icon="chart-line-up">
        {stageModalProject ? <StageForm project={stageModalProject} onClose={() => setStageModalProject(null)} onSubmit={(d) => stageMutation.mutate(d)} isSubmitting={stageMutation.isPending} /> : null}
      </FormDialog>

      <FormDialog open={Boolean(reviewModalProject)} onClose={() => setReviewModalProject(null)} title="Review and sign off" description={reviewModalProject ? `${reviewModalProject.title} · ${reviewModalProject.team.join(", ")}` : undefined} icon="clipboard-list">
        {reviewModalProject ? <ReviewForm project={reviewModalProject} onClose={() => setReviewModalProject(null)} onSubmit={(d) => reviewMutation.mutate(d)} isSubmitting={reviewMutation.isPending} /> : null}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(deleteTargetProject)}
        onClose={() => setDeleteTargetProject(null)}
        onConfirm={() => deleteTargetProject && deleteMutation.mutate(deleteTargetProject.id)}
        busy={deleteMutation.isPending}
        title="Delete this project?"
        body={
          <>
            <strong className="font-semibold text-ink">{deleteTargetProject?.title}</strong> will be removed with its stages, links and review scores. This can’t be undone.
          </>
        }
        confirmLabel="Delete project"
      />
    </div>
  );
}

function stageTone(stage: string) {
  if (matchesStage(stage, "Completed")) return "teal" as const;
  if (matchesStage(stage, "Review")) return "amber" as const;
  if (matchesStage(stage, "Prototype")) return "sky" as const;
  return "neutral" as const;
}

function ProjectPreview({
  p,
  role,
  isStaff,
  scoring,
  onAiReview,
  onReview,
  onStage,
  onDelete,
}: {
  p: Project;
  role: Role;
  isStaff: boolean;
  scoring: boolean;
  onAiReview: () => void;
  onReview: () => void;
  onStage: () => void;
  onDelete: () => void;
}) {
  const scores: Array<[string, number]> = [
    ["Architecture", p.review.architecture],
    ["Documentation", p.review.documentation],
    ["Code and build quality", p.review.codeQuality],
    ["Testing", p.review.testing],
    ["Innovation", p.review.innovation],
  ];
  const scored = scores.some(([, v]) => v > 0);
  const done = p.stages.filter((s) => s.status === "done").length;
  return (
    <>
      <div className={drawerBodyClass}>
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={stageTone(p.stage)}>{p.stage}</Badge>
            {p.review.facultyApproved ? <Badge tone="teal">Approved by faculty</Badge> : null}
          </div>
          <h2 id="pj-title" className="mt-2 text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
            {p.title}
          </h2>
          <p className="text-sm text-ink-3">{p.domain}</p>
        </div>
        <Glance
          items={[
            ["Progress", `${p.progress}%`],
            ["Stages done", `${done} of ${p.stages.length}`],
            ["Team", `${p.team.length} member${p.team.length === 1 ? "" : "s"}`],
          ]}
        />
        <DetailList
          rows={[
            [
              "Team",
              <span key="team">
                {p.team.join(", ")}
                {role === "student" || role === "faculty" ? (
                  <Link href={`/${role}/team-finder`} className="mt-1 block text-xs font-medium text-brand hover:underline">
                    {role === "student" ? "Find teammates" : "View team pool"}
                  </Link>
                ) : null}
              </span>,
            ],
            ["Mentor", p.mentor],
          ]}
        />
        {p.repoUrl || p.docUrl || p.demoUrl ? (
          <div className="flex flex-wrap gap-2">
            {p.repoUrl ? <LinkChip href={p.repoUrl} icon="link-alt">Project files</LinkChip> : null}
            {p.docUrl ? <LinkChip href={p.docUrl} icon="document">Documentation</LinkChip> : null}
            {p.demoUrl ? <LinkChip href={p.demoUrl} icon="globe">Live demo</LinkChip> : null}
          </div>
        ) : null}
        <section>
          <h3 className="eyebrow mb-3">Review scores</h3>
          {scored ? (
            <ul className="space-y-2.5">
              {scores.map(([label, v]) => (
                <li key={label} className="flex items-center justify-between gap-4 text-sm">
                  <span className="text-ink-2">{label}</span>
                  {v > 0 ? <ScoreMeter value={v} suffix="" label={`${label} score`} className="w-40" /> : <span className="text-xs text-ink-3">Not scored</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-line px-3.5 py-3 text-sm text-ink-3">Not reviewed yet.</p>
          )}
          {p.review.facultyFeedback ? (
            <p className="mt-3 rounded-xl border border-line bg-surface-2/50 px-3.5 py-3 text-sm leading-relaxed text-ink-2">
              <span className="mb-1 block text-xs font-semibold text-ink">Faculty remarks</span>
              {p.review.facultyFeedback}
            </p>
          ) : null}
          <p className="mt-2 text-xs text-ink-3">AI scores are a guide. Faculty decide milestone approval.</p>
        </section>
        <section>
          <h3 className="eyebrow mb-3">Project stages</h3>
          <ol className="space-y-2">
            {p.stages.map((s) => (
              <li key={s.title} className={cn("flex items-center gap-2.5 text-sm", s.status === "todo" ? "text-ink-3" : "font-medium text-ink")}>
                <span className={cn("grid size-5 shrink-0 place-items-center rounded-full text-[10px]", s.status === "done" ? "bg-teal text-white" : s.status === "active" ? "bg-gold text-white" : "border border-line text-ink-3")}>
                  {s.status === "done" ? <Fi name="check" /> : s.status === "active" ? <Fi name="hourglass-end" /> : null}
                </span>
                {s.title}
                <span className="sr-only"> ({s.status})</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <div className={drawerFooterClass}>
        {isStaff ? (
          <>
            <Button onClick={onReview}>
              <Fi name="clipboard-list" /> Review
            </Button>
            <Button variant="secondary" onClick={onAiReview} disabled={scoring}>
              {scoring ? <Spinner /> : <Fi name="sparkles" />} {scoring ? "Scoring…" : "Run AI review"}
            </Button>
          </>
        ) : null}
        {role === "student" ? (
          <Button onClick={onStage}>
            <Fi name="chart-line-up" /> Update stage
          </Button>
        ) : null}
        <Button variant="secondary" className="ui-btn-danger-outline ml-auto" onClick={onDelete}>
          <Fi name="trash" /> Delete
        </Button>
      </div>
    </>
  );
}

function CreateProjectForm({
  onClose,
  onSubmit,
  isSubmitting,
  isMedical,
  dynamicMentors,
}: {
  onClose: () => void;
  onSubmit: (data: { title: string; domain: string; mentor: string; team: string[]; description?: string; repoUrl?: string; docUrl?: string; demoUrl?: string }) => void;
  isSubmitting: boolean;
  isMedical?: boolean;
  dynamicMentors?: string[];
}) {
  const domainsList = isMedical ? MEDICAL_DOMAINS : ENGINEERING_DOMAINS;
  const mentorsList = dynamicMentors && dynamicMentors.length > 0 ? dynamicMentors : isMedical ? MEDICAL_MENTORS : ENGINEERING_MENTORS;
  const [title, setTitle] = useState("");
  const [domain, setDomain] = useState(domainsList[0]!);
  const [customDomain, setCustomDomain] = useState("");
  const [mentor, setMentor] = useState(mentorsList[0]!);
  const [description, setDescription] = useState("");
  const [repoUrl, setRepoUrl] = useState("");

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onSubmit({
          title: title.trim(),
          domain: domain === "Other" && customDomain ? customDomain.trim() : domain,
          mentor,
          team: ["Lead Student"],
          description,
          repoUrl: repoUrl.trim() || undefined,
        });
      }}
    >
      <div className={dialogBodyClass}>
        <Field label="Project title" htmlFor="pj-new-title">
          <input id="pj-new-title" className={inputClass} required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isMedical ? "e.g. Study of Blood Pressure Monitoring in Rural Clinics" : "e.g. Autonomous Campus Delivery Rover"} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Domain" htmlFor="pj-new-domain">
            <select id="pj-new-domain" className={inputClass} value={domain} onChange={(e) => setDomain(e.target.value)}>
              {domainsList.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
              <option value="Other">Other (type your own)</option>
            </select>
          </Field>
          <Field label="Faculty mentor" htmlFor="pj-new-mentor">
            <select id="pj-new-mentor" className={inputClass} value={mentor} onChange={(e) => setMentor(e.target.value)}>
              {mentorsList.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {domain === "Other" ? (
          <Field label="Your domain" htmlFor="pj-new-custom">
            <input id="pj-new-custom" className={inputClass} value={customDomain} onChange={(e) => setCustomDomain(e.target.value)} placeholder={isMedical ? "e.g. Clinical Health Study" : "e.g. Quantum Algorithms"} />
          </Field>
        ) : null}
        <Field label="Problem statement (optional)" htmlFor="pj-new-desc">
          <textarea id="pj-new-desc" rows={3} className={inputClass} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What the project solves or investigates" />
        </Field>
        <Field label="Project files link (optional)" htmlFor="pj-new-repo">
          <input id="pj-new-repo" type="url" className={inputClass} value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} placeholder={isMedical ? "https://drive.google.com/…" : "https://github.com/…"} />
        </Field>
        <p className="flex items-start gap-2 rounded-xl border border-line bg-surface-2/50 px-3.5 py-3 text-xs leading-5 text-ink-2">
          <Fi name="info" className="mt-0.5 text-brand" /> The project starts with you as lead. Invite classmates any time from Team Finder.
        </p>
      </div>
      <DialogActions busy={isSubmitting} onClose={onClose} icon="plus" label="Create project" busyLabel="Creating…" />
    </form>
  );
}

function StageForm({
  project,
  onClose,
  onSubmit,
  isSubmitting,
}: {
  project: Project;
  onClose: () => void;
  onSubmit: (data: { projectId: string; stage: string; repoUrl?: string; docUrl?: string; demoUrl?: string }) => void;
  isSubmitting: boolean;
}) {
  const currIndex = STAGES_LIST.indexOf(project.stage as (typeof STAGES_LIST)[number]);
  const nextStage = currIndex >= 0 && currIndex < STAGES_LIST.length - 1 ? STAGES_LIST[currIndex + 1]! : project.stage;
  const [selectedStage, setSelectedStage] = useState<string>(nextStage);
  const [repoUrl, setRepoUrl] = useState(project.repoUrl || "");
  const [docUrl, setDocUrl] = useState(project.docUrl || "");
  const [demoUrl, setDemoUrl] = useState(project.demoUrl || "");
  const selectedIdx = STAGES_LIST.indexOf(selectedStage as (typeof STAGES_LIST)[number]);
  const targetProgress = Math.min(100, Math.round(((selectedIdx + 1) / STAGES_LIST.length) * 100));

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          projectId: project.id,
          stage: selectedStage,
          repoUrl: repoUrl.trim() || undefined,
          docUrl: docUrl.trim() || undefined,
          demoUrl: demoUrl.trim() || undefined,
        });
      }}
    >
      <div className={dialogBodyClass}>
        <Field label="Move to stage" htmlFor="pj-stage">
          <select id="pj-stage" className={inputClass} value={selectedStage} onChange={(e) => setSelectedStage(e.target.value)}>
            {STAGES_LIST.map((st, idx) => {
              const pct = Math.min(100, Math.round(((idx + 1) / STAGES_LIST.length) * 100));
              const locked = (st === "Demo" || st === "Portfolio") && !project.review.facultyApproved;
              return (
                <option key={st} value={st} disabled={locked}>
                  {st} ({pct}%){locked ? " · needs faculty approval" : ""}
                </option>
              );
            })}
          </select>
        </Field>
        <p className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2/50 px-3.5 py-3 text-xs text-ink-2">
          <span>
            {project.stage} ({project.progress}%)
          </span>
          <Fi name="arrow-right" className="text-brand" />
          <strong className="font-semibold text-ink">
            {selectedStage} ({targetProgress}%)
          </strong>
        </p>
        <Field label="Project files link" htmlFor="pj-repo">
          <input id="pj-repo" type="url" className={inputClass} value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} placeholder="https://github.com/… or https://drive.google.com/…" />
        </Field>
        <Field label="Documentation link" htmlFor="pj-doc">
          <input id="pj-doc" type="url" className={inputClass} value={docUrl} onChange={(e) => setDocUrl(e.target.value)} placeholder="https://docs.google.com/…" />
        </Field>
        <Field label="Demo or video link" htmlFor="pj-demo">
          <input id="pj-demo" type="url" className={inputClass} value={demoUrl} onChange={(e) => setDemoUrl(e.target.value)} placeholder="https://…" />
        </Field>
      </div>
      <DialogActions busy={isSubmitting} onClose={onClose} icon="check" label="Save stage" busyLabel="Saving…" />
    </form>
  );
}

function ReviewForm({
  project,
  onClose,
  onSubmit,
  isSubmitting,
}: {
  project: Project;
  onClose: () => void;
  onSubmit: (data: { projectId: string; architecture: number; documentation: number; codeQuality: number; testing: number; innovation: number; facultyFeedback: string; approve: boolean }) => void;
  isSubmitting: boolean;
}) {
  const r = project.review;
  const unscored = !(r.architecture || r.documentation || r.codeQuality || r.testing || r.innovation);
  const [arch, setArch] = useState(r.architecture || 75);
  const [doc, setDoc] = useState(r.documentation || 70);
  const [code, setCode] = useState(r.codeQuality || 75);
  const [test, setTest] = useState(r.testing || 65);
  const [innov, setInnov] = useState(r.innovation || 80);
  const [feedback, setFeedback] = useState(r.facultyFeedback || "");
  const [approve, setApprove] = useState(true);
  const fields = [
    { id: "arch", label: "Architecture and design", value: arch, set: setArch },
    { id: "doc", label: "Documentation", value: doc, set: setDoc },
    { id: "code", label: "Code and build quality", value: code, set: setCode },
    { id: "test", label: "Testing", value: test, set: setTest },
    { id: "innov", label: "Innovation", value: innov, set: setInnov },
  ];

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ projectId: project.id, architecture: arch, documentation: doc, codeQuality: code, testing: test, innovation: innov, facultyFeedback: feedback.trim(), approve });
      }}
    >
      <div className={dialogBodyClass}>
        <fieldset className="rounded-xl border border-line p-4">
          <legend className="px-1 text-sm font-medium text-ink">Scores out of 100</legend>
          {unscored ? <p className="mb-3 text-xs text-ink-3">This project has no scores yet. The sliders start at suggested values, so set each one before you submit.</p> : null}
          <div className="space-y-3">
            {fields.map((f) => (
              <div key={f.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 text-sm sm:grid-cols-[11rem_1fr_2.5rem]">
                <label htmlFor={`pj-score-${f.id}`} className="text-ink-2">
                  {f.label}
                </label>
                <output htmlFor={`pj-score-${f.id}`} className="text-right font-semibold tabular-nums text-ink sm:order-last">
                  {f.value}
                </output>
                <input id={`pj-score-${f.id}`} type="range" min={0} max={100} value={f.value} onChange={(e) => f.set(Number(e.target.value))} className="col-span-2 h-1.5 w-full cursor-pointer accent-brand sm:col-span-1" />
              </div>
            ))}
          </div>
        </fieldset>
        <Field label="Remarks for the team" htmlFor="pj-feedback">
          <textarea id="pj-feedback" rows={3} required className={inputClass} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="What is done well, and what to improve next" />
        </Field>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line px-3.5 py-3 text-sm text-ink">
          <input type="checkbox" checked={approve} onChange={(e) => setApprove(e.target.checked)} className="mt-0.5 size-4 rounded accent-brand" />
          <span>
            <span className="font-medium">Approve this milestone</span>
            <span className="block text-xs text-ink-3">Moves the project to the Demo stage.</span>
          </span>
        </label>
      </div>
      <DialogActions busy={isSubmitting} onClose={onClose} icon="check" label="Submit review" busyLabel="Submitting…" />
    </form>
  );
}

function DialogActions({ busy, onClose, icon, label, busyLabel }: { busy: boolean; onClose: () => void; icon: string; label: string; busyLabel: string }) {
  return (
    <div className={dialogFooterClass}>
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button type="submit" disabled={busy}>
        {busy ? <Spinner /> : <Fi name={icon} />} {busy ? busyLabel : label}
      </Button>
    </div>
  );
}
