"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { apiFetch, ApiError } from "@/lib/api/client";
import { CandidateProfile, RECRUITER_ROLES, TalentSearchOverview, type CreateShortlistInput } from "@/lib/api/recruiter-schemas";
import type { Role } from "@/lib/auth/roles";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Badge, Button, Card, EmptyState, Field, inputClass } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import {
  CandidateAvatar,
  dialogBodyClass,
  dialogFooterClass,
  FilterChip,
  FormDialog,
  Pager,
  ScoreMeter,
  StatTile,
  Toast,
  useToast,
} from "./recruiter-kit";

const DEPT_OPTIONS = [
  "Computer Science & Engineering",
  "Information Technology",
  "Artificial Intelligence & Data Science",
  "Electronics & Communication",
  "Electrical & Electronics",
  "Mechanical Engineering",
  "Biomedical Engineering",
  "Civil & Environmental",
];

const SKILL_OPTIONS = ["Python", "TypeScript", "Next.js", "Node.js", "PyTorch", "TensorFlow", "React", "Go (Golang)", "C++", "PostgreSQL", "Docker", "Solidity", "MATLAB"];

const READINESS_OPTIONS = [
  { value: "90", label: "90%+ top tier" },
  { value: "85", label: "85%+ high readiness" },
  { value: "80", label: "80%+ industry ready" },
];

const CGPA_OPTIONS = [
  { value: "9.0", label: "9.0+ CGPA" },
  { value: "8.5", label: "8.5+ CGPA" },
  { value: "8.0", label: "8.0+ CGPA" },
];

type Availability = "all" | "Available" | "Shortlisted";
type SortKey = "readiness" | "cgpa" | "name";

const PAGE_SIZE = 8;

const shortDept = (d: string) => d.replace(/\s*Engineering$/i, "").replace(/^Department of\s+/i, "");

export function TalentSearchModule({ role: _role }: { role?: Role }) {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("All");
  const [skill, setSkill] = useState("All");
  const [readiness, setReadiness] = useState("0");
  const [cgpa, setCgpa] = useState("0");
  const [availability, setAvailability] = useState<Availability>("all");
  const [sort, setSort] = useState<SortKey>("readiness");
  const [view, setView] = useState<"table" | "grid">("table");
  const [page, setPage] = useState(1);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [shortlisting, setShortlisting] = useState<CandidateProfile | null>(null);

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim().slice(0, 80));
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (dept !== "All") params.set("department", dept);
    if (skill !== "All") params.set("skill", skill);
    if (Number(readiness) > 0) params.set("minReadiness", readiness);
    if (Number(cgpa) > 0) params.set("minCgpa", cgpa);
    return params.toString();
  }, [q, dept, skill, readiness, cgpa]);

  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["recruiter-candidates", queryString],
    queryFn: () => apiFetch(`/api/v1/recruiter/candidates${queryString ? `?${queryString}` : ""}`, TalentSearchOverview),
    placeholderData: keepPreviousData,
  });

  const shortlist = useMutation({
    mutationFn: (input: CreateShortlistInput) => apiFetch("/api/v1/recruiter/shortlists", z.any(), { method: "POST", body: input }),
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: ["recruiter-candidates"] });
      void qc.invalidateQueries({ queryKey: ["recruiter-shortlists"] });
      void qc.invalidateQueries({ queryKey: ["home"] });
      show(`${shortlisting?.name ?? "Candidate"} shortlisted for ${vars.roleRequisition}.`);
      setShortlisting(null);
    },
    onError: (err) => show(err instanceof ApiError ? err.message : "Could not shortlist this candidate. Try again.", "error"),
  });

  const all = useMemo(() => data?.candidates ?? [], [data?.candidates]);
  const counts = useMemo(
    () => ({ all: all.length, Available: all.filter((c) => c.status === "Available").length, Shortlisted: all.filter((c) => c.status === "Shortlisted").length }),
    [all],
  );
  const rows = useMemo(() => {
    const list = availability === "all" ? [...all] : all.filter((c) => c.status === availability);
    list.sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : sort === "cgpa" ? b.cgpa - a.cgpa : b.readiness - a.readiness));
    return list;
  }, [all, availability, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pages);
  const visible = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const preview = previewId ? (all.find((c) => c.id === previewId) ?? null) : null;

  const chips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (q) chips.push({ key: "q", label: `“${q}”`, clear: () => setSearch("") });
  if (dept !== "All") chips.push({ key: "dept", label: shortDept(dept), clear: () => setDept("All") });
  if (skill !== "All") chips.push({ key: "skill", label: skill, clear: () => setSkill("All") });
  if (readiness !== "0") chips.push({ key: "ready", label: `Readiness ${readiness}%+`, clear: () => setReadiness("0") });
  if (cgpa !== "0") chips.push({ key: "cgpa", label: `CGPA ${cgpa}+`, clear: () => setCgpa("0") });

  const resetAll = () => {
    setSearch("");
    setQ("");
    setDept("All");
    setSkill("All");
    setReadiness("0");
    setCgpa("0");
    setAvailability("all");
    setPage(1);
  };
  const pick = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };
  const openShortlist = (c: CandidateProfile) => {
    setPreviewId(null);
    setShortlisting(c);
  };

  if (isPending) return <TemplateSkeleton />;
  if (isError) return <LoadError error={error} onRetry={() => void refetch()} />;

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      <section aria-label="Talent overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[60rem]:grid-cols-4">
        <StatTile label="Matching talent" value={data.totalCandidates} note={chips.length ? "With the filters applied" : "Verified profiles you can search"} tone="brand" icon="users-alt" onClick={resetAll} active={!chips.length && availability === "all"} />
        <StatTile
          label="Top tier (90%+ readiness)"
          value={data.highReadinessCount}
          note="Strong projects and assessments"
          tone="teal"
          icon="trophy"
          onClick={() => pick(setReadiness)(readiness === "90" ? "0" : "90")}
          active={readiness === "90"}
        />
        <StatTile
          label="Available to hire"
          value={data.availableForHireCount}
          note="Not yet in any of your shortlists"
          tone="sky"
          icon="user-check"
          onClick={() => pick(setAvailability)(availability === "Available" ? "all" : "Available")}
          active={availability === "Available"}
        />
        <StatTile
          label="Already in your pipeline"
          value={data.shortlistedCount}
          note="Shortlisted for at least one role"
          tone="amber"
          icon="square-kanban"
          onClick={() => pick(setAvailability)(availability === "Shortlisted" ? "all" : "Shortlisted")}
          active={availability === "Shortlisted"}
        />
      </section>

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="p-segment" role="tablist" aria-label="Filter by availability">
              {(
                [
                  ["all", "All candidates"],
                  ["Available", "Available"],
                  ["Shortlisted", "In pipeline"],
                ] as const
              ).map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={availability === key} onClick={() => pick(setAvailability)(key)}>
                  {label} <span className="p-count">{counts[key]}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-[1_1_16rem] @4xl:w-80 @4xl:flex-none">
                <Fi name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-3" />
                <label htmlFor="talent-search" className="sr-only">
                  Search candidates
                </label>
                <input
                  id="talent-search"
                  type="search"
                  value={search}
                  maxLength={80}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, roll number, skill or project…"
                  className={cn(inputClass, "h-10 py-0 pl-9!")}
                />
              </div>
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
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-ink-3">
              <Fi name="filter" /> Filters
            </span>
            <FilterSelect id="f-dept" label="Department" value={dept} onChange={pick(setDept)} allLabel="All departments" options={DEPT_OPTIONS.map((d) => ({ value: d, label: d }))} />
            <FilterSelect id="f-skill" label="Skill" value={skill} onChange={pick(setSkill)} allLabel="All skills" options={SKILL_OPTIONS.map((s) => ({ value: s, label: s }))} />
            <FilterSelect id="f-ready" label="Readiness" value={readiness} onChange={pick(setReadiness)} allValue="0" allLabel="Any readiness" options={READINESS_OPTIONS} />
            <FilterSelect id="f-cgpa" label="CGPA" value={cgpa} onChange={pick(setCgpa)} allValue="0" allLabel="Any CGPA" options={CGPA_OPTIONS} />
            <span className="ml-auto inline-flex items-center gap-2">
              <label htmlFor="f-sort" className="text-xs text-ink-3">
                Sort by
              </label>
              <select id="f-sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className={cn(inputClass, "h-9 w-auto! py-0 text-xs")}>
                <option value="readiness">Readiness (high to low)</option>
                <option value="cgpa">CGPA (high to low)</option>
                <option value="name">Name (A–Z)</option>
              </select>
            </span>
          </div>
          {chips.length ? (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
              {chips.map((c) => (
                <FilterChip key={c.key} label={c.label} onRemove={() => { c.clear(); setPage(1); }} />
              ))}
              <button type="button" onClick={resetAll} className="ml-1 text-xs font-medium text-brand hover:underline">
                Clear all
              </button>
            </div>
          ) : null}
        </div>

        {/* Results */}
        <div className={cn("transition-opacity", isFetching && "opacity-60")} aria-busy={isFetching}>
          {rows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No candidates match these filters"
                body="Lower the readiness or CGPA threshold, pick another skill, or clear the filters to see everyone."
                action={
                  <Button variant="secondary" onClick={resetAll}>
                    <Fi name="rotate-left" /> Clear filters
                  </Button>
                }
              />
            </div>
          ) : view === "grid" ? (
            <ul className="grid gap-4 p-4 @2xl:grid-cols-2 @6xl:grid-cols-3">
              {visible.map((c) => (
                <li key={c.id}>
                  <CandidateCard candidate={c} onPreview={() => setPreviewId(c.id)} onShortlist={() => openShortlist(c)} />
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
                      <th scope="col" className="px-4 py-3 text-right">CGPA</th>
                      <th scope="col" className="px-4 py-3">Readiness</th>
                      <th scope="col" className="px-4 py-3">Skills</th>
                      <th scope="col" className="hidden px-4 py-3 @6xl:table-cell">Verified project</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="px-4 py-3 text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {visible.map((c) => (
                      <tr key={c.id}>
                        <td className="px-4 py-3">
                          <div className="flex min-w-56 items-center gap-3">
                            <CandidateAvatar name={c.name} />
                            <div className="min-w-0">
                              <button type="button" onClick={() => setPreviewId(c.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                                {c.name}
                              </button>
                              <p className="truncate text-xs text-ink-3">
                                <span className="font-mono">{c.roll}</span> · {shortDept(c.department)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-ink">{c.cgpa.toFixed(2)}</td>
                        <td className="px-4 py-3">
                          <ScoreMeter value={c.readiness} label={`Placement readiness ${c.readiness}%`} className="w-36" />
                        </td>
                        <td className="px-4 py-3">
                          <SkillPills skills={c.skills} max={3} />
                        </td>
                        <td className="hidden max-w-60 px-4 py-3 @6xl:table-cell">
                          <p className="truncate text-ink" title={c.projectTitle}>
                            {c.projectTitle}
                          </p>
                          <p className="truncate text-xs text-ink-3">{c.projectDomain}</p>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge candidate={c} />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button type="button" className="p-icon-action" onClick={() => setPreviewId(c.id)} aria-label={`Preview ${c.name}`} title="Preview profile">
                              <Fi name="eye" />
                            </button>
                            <Button size="sm" variant={c.status === "Shortlisted" ? "secondary" : "primary"} onClick={() => openShortlist(c)}>
                              <Fi name="user-add" /> Shortlist
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-line @4xl:hidden">
                {visible.map((c) => (
                  <li key={c.id} className="flex items-start gap-3 px-4 py-3.5">
                    <CandidateAvatar name={c.name} />
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => setPreviewId(c.id)} className="block max-w-full truncate text-left font-medium text-ink">
                        {c.name}
                      </button>
                      <p className="truncate text-xs text-ink-3">
                        {c.roll} · {shortDept(c.department)} · CGPA {c.cgpa.toFixed(2)}
                      </p>
                      <ScoreMeter value={c.readiness} className="mt-2 max-w-56" />
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <StatusBadge candidate={c} />
                      <Button size="sm" variant="secondary" onClick={() => openShortlist(c)}>
                        <Fi name="user-add" /> Shortlist
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          <Pager page={safePage} pageSize={PAGE_SIZE} total={rows.length} noun={rows.length === 1 ? "candidate" : "candidates"} onPage={setPage} />
        </div>
      </Card>

      <SideDrawer open={!!preview} onClose={() => setPreviewId(null)} label="Candidate profile" icon="user" labelledBy="candidate-preview-title">
        {preview ? <CandidatePreview candidate={preview} onShortlist={() => openShortlist(preview)} onClose={() => setPreviewId(null)} /> : null}
      </SideDrawer>

      <FormDialog
        open={!!shortlisting}
        onClose={() => setShortlisting(null)}
        title="Shortlist candidate"
        description="Add this candidate to a role’s hiring pipeline. You can move them between stages later."
        icon="user-add"
      >
        {shortlisting ? (
          <form
            className="contents"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              shortlist.mutate({ candidateId: shortlisting.id, roleRequisition: String(fd.get("roleRequisition")), notes: String(fd.get("notes") ?? "").trim() });
            }}
          >
            <div className={dialogBodyClass}>
              <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 p-3">
                <CandidateAvatar name={shortlisting.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink">{shortlisting.name}</p>
                  <p className="truncate text-xs text-ink-3">
                    {shortlisting.roll} · {shortDept(shortlisting.department)} · CGPA {shortlisting.cgpa.toFixed(2)}
                  </p>
                </div>
                <ScoreMeter value={shortlisting.readiness} className="w-28 shrink-0" />
              </div>
              {shortlisting.status === "Shortlisted" ? (
                <p className="flex items-start gap-2 rounded-lg bg-amber-soft px-3 py-2 text-xs leading-5 text-ink">
                  <Fi name="info" className="mt-0.5 shrink-0 text-amber" /> Already in {shortlisting.activeShortlistCount} of your shortlist{shortlisting.activeShortlistCount === 1 ? "" : "s"}. Pick a different role to add them again.
                </p>
              ) : null}
              <Field label="Role" htmlFor="sl-role" hint="The requisition this candidate is being considered for.">
                <select id="sl-role" name="roleRequisition" required className={inputClass} defaultValue={RECRUITER_ROLES[0]}>
                  {RECRUITER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Notes (optional)" htmlFor="sl-notes" hint="Visible to your hiring team only.">
                <textarea id="sl-notes" name="notes" rows={3} maxLength={500} placeholder="e.g. Strong PyTorch background; fast-track to Technical Round 1." className={cn(inputClass, "resize-none")} />
              </Field>
            </div>
            <div className={dialogFooterClass}>
              <Button type="button" variant="secondary" onClick={() => setShortlisting(null)} disabled={shortlist.isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={shortlist.isPending}>
                <Fi name={shortlist.isPending ? "spinner" : "check"} className={shortlist.isPending ? "animate-spin" : undefined} />
                {shortlist.isPending ? "Adding…" : "Add to shortlist"}
              </Button>
            </div>
          </form>
        ) : null}
      </FormDialog>
    </div>
  );
}

function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
  allLabel,
  allValue = "All",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
  allLabel: string;
  allValue?: string;
}) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, "h-9 w-auto! max-w-56 py-0 text-xs", value !== allValue && "border-brand/40! bg-brand-soft/40!")}>
        <option value={allValue}>{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </>
  );
}

function SkillPills({ skills, max }: { skills: string[]; max?: number }) {
  const shown = max ? skills.slice(0, max) : skills;
  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((s) => (
        <span key={s} className="rounded-md border border-line bg-surface-2/70 px-1.5 py-0.5 text-[11px] font-medium text-ink-2">
          {s}
        </span>
      ))}
      {max && skills.length > max ? (
        <span className="px-1 py-0.5 text-[11px] font-medium text-ink-3" title={skills.slice(max).join(", ")}>
          +{skills.length - max}
        </span>
      ) : null}
    </div>
  );
}

function StatusBadge({ candidate: c }: { candidate: CandidateProfile }) {
  return c.status === "Shortlisted" ? (
    <Badge tone="amber">
      <Fi name="bookmark" /> In {c.activeShortlistCount} shortlist{c.activeShortlistCount === 1 ? "" : "s"}
    </Badge>
  ) : (
    <Badge tone="teal">
      <Fi name="user-check" /> Available
    </Badge>
  );
}

function CandidateCard({ candidate: c, onPreview, onShortlist }: { candidate: CandidateProfile; onPreview: () => void; onShortlist: () => void }) {
  return (
    <article className="card-hover flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex-1 space-y-3.5 p-4">
        <div className="flex items-start gap-3">
          <CandidateAvatar name={c.name} />
          <div className="min-w-0 flex-1">
            <button type="button" onClick={onPreview} className="block max-w-full truncate text-left font-semibold text-ink hover:text-brand">
              {c.name}
            </button>
            <p className="truncate text-xs text-ink-3">
              {c.roll} · {shortDept(c.department)}
            </p>
          </div>
          <span className="shrink-0 rounded-lg bg-surface-2 px-2 py-1 text-xs font-semibold tabular-nums text-ink">{c.cgpa.toFixed(2)}</span>
        </div>
        <div>
          <p className="mb-1 flex items-center justify-between text-xs text-ink-3">
            Placement readiness <span className="text-[11px]">Batch {c.graduationYear}</span>
          </p>
          <ScoreMeter value={c.readiness} />
        </div>
        <div className="rounded-xl border border-line bg-surface-2/40 px-3 py-2.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-ink-3">Verified project</p>
          <p className="mt-0.5 truncate text-sm font-medium text-ink" title={c.projectTitle}>
            {c.projectTitle}
          </p>
          <p className="truncate text-xs text-brand">{c.projectDomain}</p>
        </div>
        <SkillPills skills={c.skills} max={5} />
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-line bg-surface-2/40 px-4 py-3">
        <StatusBadge candidate={c} />
        <div className="flex items-center gap-1.5">
          <button type="button" className="p-icon-action" onClick={onPreview} aria-label={`Preview ${c.name}`} title="Preview profile">
            <Fi name="eye" />
          </button>
          <Button size="sm" onClick={onShortlist}>
            <Fi name="user-add" /> Shortlist
          </Button>
        </div>
      </div>
    </article>
  );
}

function CandidatePreview({ candidate: c, onShortlist, onClose }: { candidate: CandidateProfile; onShortlist: () => void; onClose: () => void }) {
  const glance: Array<[string, string]> = [
    ["CGPA", c.cgpa.toFixed(2)],
    ["Readiness", `${c.readiness}%`],
    ["Batch", String(c.graduationYear)],
  ];
  const links: Array<{ label: string; href: string; icon: string; text: string }> = [
    { label: "Email", href: `mailto:${c.email}`, icon: "envelope", text: c.email },
    ...(c.githubUrl ? [{ label: "GitHub", href: c.githubUrl, icon: "code-branch", text: c.githubUrl.replace(/^https?:\/\//, "") }] : []),
    ...(c.linkedinUrl ? [{ label: "LinkedIn", href: c.linkedinUrl, icon: "link-alt", text: c.linkedinUrl.replace(/^https?:\/\//, "") }] : []),
  ];
  return (
    <>
      <div className="border-b border-line px-5 py-5">
        <div className="flex items-start gap-3.5">
          <CandidateAvatar name={c.name} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 id="candidate-preview-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              {c.name}
            </h2>
            <p className="mt-0.5 text-xs text-ink-3">
              <span className="font-mono">{c.roll}</span> · {c.department}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3">
              <Fi name="building" /> {c.college}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <StatusBadge candidate={c} />
              {c.readiness >= 90 ? (
                <Badge tone="teal">
                  <Fi name="trophy" /> Top tier
                </Badge>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
        <section>
          <h3 className="eyebrow mb-2.5">At a glance</h3>
          <div className="grid grid-cols-3 gap-2.5">
            {glance.map(([label, value]) => (
              <div key={label} className="rounded-xl border border-line bg-surface-2/50 px-3 py-2.5">
                <p className="text-xs text-ink-3">{label}</p>
                <p className="mt-1 text-base font-semibold tabular-nums text-ink">{value}</p>
              </div>
            ))}
          </div>
          <div className="mt-3">
            <p className="mb-1 text-xs text-ink-3">Placement readiness</p>
            <ScoreMeter value={c.readiness} />
          </div>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Verified project</h3>
          <div className="rounded-xl border border-line p-3.5">
            <p className="font-medium text-ink">{c.projectTitle}</p>
            <p className="mt-0.5 text-xs text-brand">{c.projectDomain}</p>
          </div>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Verified skills</h3>
          <SkillPills skills={c.skills} />
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Contact & profiles</h3>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
            {links.map((l) => (
              <li key={l.label}>
                <a
                  href={l.href}
                  target={l.href.startsWith("mailto:") ? undefined : "_blank"}
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 px-3.5 py-2.5 text-sm transition-colors hover:bg-surface-2/60"
                >
                  <Fi name={l.icon} className="text-ink-3" />
                  <span className="w-16 shrink-0 text-ink-3">{l.label}</span>
                  <span className="min-w-0 flex-1 truncate text-ink">{l.text}</span>
                  <Fi name="arrow-up-right" className="text-ink-3" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2/40 px-5 py-4">
        <Button onClick={onShortlist} className="flex-1">
          <Fi name="user-add" /> Shortlist for a role
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </>
  );
}
