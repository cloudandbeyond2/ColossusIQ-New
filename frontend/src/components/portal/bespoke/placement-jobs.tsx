"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { z } from "zod";
import { apiFetch, ApiError } from "@/lib/api/client";
import { type CreateJobBody, type PlacementJobItem, PlacementJobsOverview } from "@/lib/api/jobs-schemas";
import type { Tone } from "@/lib/api/schemas";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Badge, Button, Card, EmptyState, Field, inputClass, toneClasses, toneForScore } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/auth/roles";
import { downloadCsv } from "@/lib/csv";
import { PLACEMENT_KEYS } from "@/lib/placement-cache";
import { dayText, JOB_CATEGORY_META, READINESS_STATUS_TONE } from "./placement-kit";
import {
  ConfirmDialog,
  dialogBodyClass,
  dialogFooterClass,
  drawerBodyClass,
  drawerFooterClass,
  errorText,
  FilterChip,
  FilterSelect,
  FormDialog,
  FormSection,
  Glance,
  Pager,
  PersonAvatar,
  SearchField,
  StatTile,
  Toast,
  useToast,
  ViewToggle,
} from "./portal-kit";

const JOBS_KEY = PLACEMENT_KEYS.jobs;
const Ok = z.object({ ok: z.boolean(), message: z.string().optional() });
const PAGE_SIZE = 12;

type Category = PlacementJobItem["category"];
const CATEGORIES: Category[] = ["industry-job", "campus-drive", "internship"];

const JOB_STATUS_TONE: Record<PlacementJobItem["status"], Tone> = {
  Open: "teal",
  Upcoming: "sky",
  "Closing Soon": "amber",
  Closed: "neutral",
};

const DEPARTMENTS = [
  "Computer Science & Engineering",
  "Information Technology",
  "Electronics & Communication Engineering",
  "Electrical & Electronics Engineering",
  "Mechanical Engineering",
  "Civil Engineering",
  "Biomedical Engineering",
];

const PACKAGE_FLOORS = [
  { value: "6", label: "₹6 LPA and above" },
  { value: "8", label: "₹8 LPA and above" },
  { value: "12", label: "₹12 LPA and above" },
  { value: "18", label: "₹18 LPA and above" },
];

type View = "table" | "cards";
const VIEWS = [
  { id: "table", label: "Table view", icon: "list" },
  { id: "cards", label: "Card view", icon: "apps" },
] as const;

/** Only openings posted from this screen can be removed here; drives and seeded roles are managed elsewhere. */
const canRemove = (job: PlacementJobItem) => job.id.startsWith("custom-job-");

function downloadCandidates(job: PlacementJobItem) {
  downloadCsv(`${job.company.replace(/\s+/g, "_")}_${job.role.replace(/\s+/g, "_")}_matched_candidates.csv`, [
    ["Name", "Roll No", "Department", "Readiness Total", "CGPA", "Resume ATS Score", "Interview Score", "Status", "College"],
    ...job.candidates.map((c) => [c.name, c.rollNo, c.department, c.readinessTotal, c.cgpa.toFixed(1), c.resumeScore, c.interviewScore, c.status, c.collegeName ?? ""]),
  ]);
}

export function PlacementJobsModule({}: { role: Role }) {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const q = useQuery({ queryKey: JOBS_KEY, queryFn: () => apiFetch("/api/v1/jobs", PlacementJobsOverview), refetchInterval: 30_000 });

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<"all" | Category>("all");
  const [dept, setDept] = useState("all");
  const [minPackage, setMinPackage] = useState("0");
  const [view, setView] = useState<View>("table");
  const [page, setPage] = useState(1);
  const [posting, setPosting] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);

  const deleteMutation = useMutation({
    mutationFn: (jobId: string) => apiFetch(`/api/v1/jobs/${jobId}`, Ok, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: JOBS_KEY });
      void qc.invalidateQueries({ queryKey: PLACEMENT_KEYS.home });
      setRemoveId(null);
      setPreviewId(null);
      show("The opening was removed.");
    },
    onError: (err) => show(errorText(err, "The opening could not be removed."), "error"),
  });

  const jobs = useMemo(() => q.data?.jobs ?? [], [q.data?.jobs]);
  const narrowed = useMemo(() => {
    const s = search.trim().toLowerCase();
    const floor = Number(minPackage);
    return jobs.filter(
      (j) =>
        (!s || j.company.toLowerCase().includes(s) || j.role.toLowerCase().includes(s) || j.location.toLowerCase().includes(s) || j.skills.some((sk) => sk.toLowerCase().includes(s))) &&
        (dept === "all" || j.departments.length === 0 || j.departments.includes(dept)) &&
        (floor <= 0 || j.packageMax >= floor),
    );
  }, [jobs, search, dept, minPackage]);
  const items = category === "all" ? narrowed : narrowed.filter((j) => j.category === category);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const paged = items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const maxEligible = Math.max(1, ...jobs.map((j) => j.eligibleCount));

  if (q.isLoading) return <TemplateSkeleton />;
  if (q.isError || !q.data) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;

  const { summary } = q.data;
  const preview = jobs.find((j) => j.id === previewId) ?? null;
  const removing = jobs.find((j) => j.id === removeId) ?? null;
  const filtered = Boolean(search) || dept !== "all" || minPackage !== "0";

  const go = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const resetFilters = () =>
    go(() => {
      setSearch("");
      setCategory("all");
      setDept("all");
      setMinPackage("0");
    });

  const exportJob = (job: PlacementJobItem) => {
    if (!job.candidates.length) return;
    downloadCandidates(job);
    show(`Downloaded ${job.candidates.length} matched candidate${job.candidates.length === 1 ? "" : "s"} for ${job.company}.`);
  };

  const actions = (job: PlacementJobItem) => (
    <div className="flex items-center justify-end gap-1">
      <button type="button" className="p-icon-action" onClick={() => setPreviewId(job.id)} aria-label={`Preview ${job.role} at ${job.company}`} title="Preview and matched candidates">
        <Fi name="eye" />
      </button>
      <button type="button" className="p-icon-action" onClick={() => exportJob(job)} disabled={!job.candidates.length} aria-label={`Download matched candidates for ${job.company}`} title="Download matched candidates">
        <Fi name="download" />
      </button>
      {canRemove(job) ? (
        <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setRemoveId(job.id)} aria-label={`Remove ${job.role} at ${job.company}`} title="Remove">
          <Fi name="trash" />
        </button>
      ) : null}
    </div>
  );

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      {/* Overview */}
      <section aria-label="Job matching overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-5">
        <StatTile label="Active openings" value={summary.totalJobs} note={`${summary.corporateOpenings} corporate · ${summary.campusDrives} drives`} tone="brand" icon="briefcase" onClick={resetFilters} active={!filtered && category === "all"} />
        <StatTile label="Eligible matches" value={summary.totalMatches} note="Student–opening matches" tone="teal" icon="user-check" />
        <StatTile label="Partner employers" value={summary.partnerCompanies} note="Registered hiring partners" tone="sky" icon="building" />
        <StatTile label="Highest CTC" value={`₹${summary.highestPackageLpa} LPA`} note="Best package on offer" tone="gold" icon="trophy" />
        <StatTile label="Average CTC" value={`₹${summary.averagePackageLpa} LPA`} note="Across open roles" tone="amber" icon="coins" />
      </section>

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Filter by opening type">
                <button type="button" role="tab" aria-selected={category === "all"} onClick={() => go(() => setCategory("all"))}>
                  All <span className="p-count">{narrowed.length}</span>
                </button>
                {CATEGORIES.map((c) => (
                  <button key={c} type="button" role="tab" aria-selected={category === c} onClick={() => go(() => setCategory(c))}>
                    <Fi name={JOB_CATEGORY_META[c].icon} /> {JOB_CATEGORY_META[c].label} <span className="p-count">{narrowed.filter((j) => j.category === c).length}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SearchField id="job-search" label="Search openings" value={search} onChange={(v) => go(() => setSearch(v))} placeholder="Search company, role, skill or location…" className="flex-[1_1_16rem] @4xl:w-72 @4xl:flex-none" />
              <ViewToggle value={view} onChange={setView} options={VIEWS} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect id="job-dept" label="Department" value={dept} onChange={(v) => go(() => setDept(v))} allLabel="All departments" allValue="all" options={DEPARTMENTS} />
            <FilterSelect id="job-package" label="Minimum package" value={minPackage} onChange={(v) => go(() => setMinPackage(v))} allLabel="Any package" allValue="0" options={PACKAGE_FLOORS} />
            {filtered ? (
              <span className="flex flex-wrap items-center gap-1.5">
                {search ? <FilterChip label={`“${search}”`} onRemove={() => go(() => setSearch(""))} /> : null}
                {dept !== "all" ? <FilterChip label={dept} onRemove={() => go(() => setDept("all"))} /> : null}
                {minPackage !== "0" ? <FilterChip label={`₹${minPackage}+ LPA`} onRemove={() => go(() => setMinPackage("0"))} /> : null}
              </span>
            ) : null}
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-soft px-2.5 py-1 text-xs font-medium text-teal">
                <span className={cn("size-1.5 rounded-full bg-teal", q.isFetching && "animate-pulse")} aria-hidden />
                {q.isFetching ? "Matching…" : "Live matching"}
              </span>
              <Button variant="secondary" size="sm" onClick={() => void q.refetch()} disabled={q.isFetching}>
                <Fi name="refresh" className={cn(q.isFetching && "animate-spin")} /> Refresh
              </Button>
              <Button size="sm" onClick={() => setPosting(true)}>
                <Fi name="plus" /> Post opening
              </Button>
            </span>
          </div>
        </div>

        {/* Content */}
        {jobs.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No openings yet"
              body="Post a corporate opening or internship and students who meet its rules are matched to it straight away."
              action={
                <Button onClick={() => setPosting(true)}>
                  <Fi name="plus" /> Post opening
                </Button>
              }
            />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching openings"
              body="Try another type, department, package or search term."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  <Fi name="rotate-left" /> Reset filters
                </Button>
              }
            />
          </div>
        ) : view === "cards" ? (
          <div className="grid gap-3 p-3 sm:p-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
            {paged.map((job) => (
              <JobCard key={job.id} job={job} maxEligible={maxEligible} onOpen={() => setPreviewId(job.id)} actions={actions(job)} />
            ))}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto @3xl:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3">Opening</th>
                    <th scope="col" className="px-4 py-3">Type</th>
                    <th scope="col" className="px-4 py-3">Package</th>
                    <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Rules</th>
                    <th scope="col" className="px-4 py-3">Matched</th>
                    <th scope="col" className="hidden px-4 py-3 @6xl:table-cell">Apply by</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {paged.map((job) => {
                    const cat = JOB_CATEGORY_META[job.category];
                    return (
                      <tr key={job.id}>
                        <td className="px-4 py-3">
                          <div className="flex min-w-56 max-w-80 items-center gap-3">
                            <PersonAvatar name={job.company} size="sm" />
                            <div className="min-w-0">
                              <button type="button" onClick={() => setPreviewId(job.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                                {job.role}
                              </button>
                              <p className="truncate text-xs text-ink-3">
                                {job.company} · {job.location}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge tone={cat.tone}>
                            <Fi name={cat.icon} /> {cat.label}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="font-medium text-ink">{job.packageText}</span>
                          <span className="block text-xs text-ink-3">
                            {job.openings} opening{job.openings === 1 ? "" : "s"}
                          </span>
                        </td>
                        <td className="hidden whitespace-nowrap px-4 py-3 text-xs text-ink-2 @5xl:table-cell">
                          Readiness {job.minReadiness}+
                          {job.minCgpa > 0 ? <span className="block">CGPA {job.minCgpa.toFixed(1)}+</span> : null}
                        </td>
                        <td className="px-4 py-3">
                          <MatchMeter n={job.eligibleCount} max={maxEligible} />
                        </td>
                        <td className="hidden whitespace-nowrap px-4 py-3 @6xl:table-cell">
                          <span className="block text-ink">{dayText(job.deadline || job.date)}</span>
                          <Badge tone={JOB_STATUS_TONE[job.status]} className="mt-1">
                            {job.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">{actions(job)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line @3xl:hidden">
              {paged.map((job) => (
                <li key={job.id}>
                  <button type="button" onClick={() => setPreviewId(job.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                    <PersonAvatar name={job.company} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{job.role}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {job.company} · {job.packageText}
                      </span>
                    </span>
                    <span className="text-right text-xs text-ink-3">
                      <span className="block text-sm font-semibold tabular-nums text-teal">{job.eligibleCount}</span>
                      matched
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Pager page={current} pageSize={PAGE_SIZE} total={items.length} noun="openings" onPage={setPage} />
      </Card>

      {/* Preview */}
      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewId(null)} label="Opening preview" icon="briefcase" labelledBy="jp-title">
        {preview ? <JobPreview job={preview} onExport={() => exportJob(preview)} onRemove={canRemove(preview) ? () => setRemoveId(preview.id) : undefined} /> : null}
      </SideDrawer>

      <FormDialog open={posting} onClose={() => setPosting(false)} title="Post an opening" description="Students who meet the department, readiness and CGPA rules are matched as soon as it’s published." icon="briefcase" size="lg">
        {posting ? (
          <PostOpeningForm
            onClose={() => setPosting(false)}
            onPosted={(company, role) => {
              void qc.invalidateQueries({ queryKey: JOBS_KEY });
              void qc.invalidateQueries({ queryKey: PLACEMENT_KEYS.home });
              setPosting(false);
              show(`${role} at ${company} is published.`);
            }}
          />
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoveId(null)}
        onConfirm={() => removing && deleteMutation.mutate(removing.id)}
        busy={deleteMutation.isPending}
        title="Remove this opening?"
        body={
          <>
            <strong className="font-semibold text-ink">
              {removing?.role} at {removing?.company}
            </strong>{" "}
            will no longer be shown to students or matched with candidates. This can’t be undone.
          </>
        }
        confirmLabel="Remove opening"
      />
    </div>
  );
}

function MatchMeter({ n, max }: { n: number; max: number }) {
  return (
    <div className="w-28">
      <p className="text-xs text-ink-3">
        <span className="text-sm font-semibold tabular-nums text-ink">{n}</span> eligible
      </p>
      <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-2">
        <span className="block h-full rounded-full bg-teal" style={{ width: `${Math.round((n / max) * 100)}%` }} />
      </span>
    </div>
  );
}

function JobCard({ job, maxEligible, onOpen, actions }: { job: PlacementJobItem; maxEligible: number; onOpen: () => void; actions: ReactNode }) {
  const cat = JOB_CATEGORY_META[job.category];
  return (
    <article className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs transition-shadow hover:shadow-md">
      <div className="flex items-start gap-3">
        <PersonAvatar name={job.company} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-ink-3">{job.company}</p>
          <button type="button" onClick={onOpen} className="block max-w-full truncate text-left font-semibold text-ink hover:text-brand">
            {job.role}
          </button>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone={cat.tone}>
              <Fi name={cat.icon} /> {cat.label}
            </Badge>
            <Badge tone={JOB_STATUS_TONE[job.status]}>{job.status}</Badge>
          </div>
        </div>
        <span className="shrink-0 text-right">
          <span className="block text-sm font-semibold text-ink">{job.packageText}</span>
          <span className="text-[11px] text-ink-3">{job.openings} openings</span>
        </span>
      </div>
      {job.description ? <p className="mt-3 line-clamp-2 text-xs leading-5 text-ink-2">{job.description}</p> : null}
      <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1 rounded-md bg-surface-2/70 px-2 py-0.5 text-ink-2">
          <Fi name="marker" className="text-ink-3" /> {job.location}
        </span>
        <span className="inline-flex items-center gap-1 rounded-md bg-surface-2/70 px-2 py-0.5 text-ink-2">
          <Fi name="hourglass-end" className="text-ink-3" /> By {dayText(job.deadline || job.date)}
        </span>
        <span className="inline-flex items-center rounded-md bg-brand-soft/60 px-2 py-0.5 text-brand">Readiness {job.minReadiness}+</span>
        {job.minCgpa > 0 ? <span className="inline-flex items-center rounded-md bg-teal-soft/60 px-2 py-0.5 text-teal">CGPA {job.minCgpa.toFixed(1)}+</span> : null}
      </div>
      <div className="mt-3 rounded-lg bg-surface-2/60 px-3 py-2.5">
        <MatchMeter n={job.eligibleCount} max={maxEligible} />
        <p className="mt-1.5 truncate text-[11px] text-ink-3">{job.departments.length ? job.departments.join(", ") : "All departments"}</p>
      </div>
      <div className="mt-auto pt-3">
        <div className="flex items-center justify-end gap-2 border-t border-line pt-3">{actions}</div>
      </div>
    </article>
  );
}

function JobPreview({ job, onExport, onRemove }: { job: PlacementJobItem; onExport: () => void; onRemove?: () => void }) {
  const [find, setFind] = useState("");
  const cat = JOB_CATEGORY_META[job.category];
  const needle = find.trim().toLowerCase();
  const shown = needle ? job.candidates.filter((c) => `${c.name} ${c.rollNo} ${c.department}`.toLowerCase().includes(needle)) : job.candidates;

  return (
    <>
      <div className="border-b border-line px-5 py-5">
        <div className="flex items-start gap-3.5">
          <PersonAvatar name={job.company} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-ink-2">{job.company}</p>
            <h2 id="jp-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              {job.role}
            </h2>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Badge tone={cat.tone}>
                <Fi name={cat.icon} /> {cat.label}
              </Badge>
              <Badge tone={JOB_STATUS_TONE[job.status]}>{job.status}</Badge>
              <Badge tone="neutral">{job.type}</Badge>
            </div>
          </div>
        </div>
      </div>

      <div className={drawerBodyClass}>
        <section>
          <h3 className="eyebrow mb-2.5">At a glance</h3>
          <Glance
            items={[
              ["Package", job.packageText],
              ["Openings", String(job.openings)],
              ["Location", job.location],
              ["Apply by", dayText(job.deadline || job.date)],
            ]}
          />
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Who can apply</h3>
          <div className="space-y-2.5 rounded-xl border border-line px-3.5 py-3 text-sm">
            <p className="flex items-center justify-between gap-2">
              <span className="text-ink-3">Minimum readiness</span>
              <span className="font-medium text-ink">{job.minReadiness} / 100</span>
            </p>
            <p className="flex items-center justify-between gap-2">
              <span className="text-ink-3">Minimum CGPA</span>
              <span className="font-medium text-ink">{job.minCgpa > 0 ? job.minCgpa.toFixed(1) : "No minimum"}</span>
            </p>
            <div>
              <p className="mb-1.5 text-ink-3">Departments</p>
              {job.departments.length ? (
                <ul className="flex flex-wrap gap-1.5">
                  {job.departments.map((x) => (
                    <li key={x} className="rounded-md border border-line bg-surface-2/60 px-2 py-0.5 text-xs text-ink-2">
                      {x}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-ink">All departments</p>
              )}
            </div>
          </div>
        </section>

        {job.skills.length ? (
          <section>
            <h3 className="eyebrow mb-2.5">Key skills</h3>
            <ul className="flex flex-wrap gap-1.5">
              {job.skills.map((s) => (
                <li key={s} className="rounded-full border border-brand/20 bg-brand-soft/50 px-2.5 py-0.5 text-xs font-medium text-brand">
                  {s}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {job.description || job.responsibilities.length ? (
          <section>
            <h3 className="eyebrow mb-2.5">About the role</h3>
            {job.description ? <p className="whitespace-pre-wrap text-sm leading-6 text-ink-2">{job.description}</p> : null}
            {job.responsibilities.length ? (
              <ul className="mt-2 space-y-1.5">
                {job.responsibilities.map((r) => (
                  <li key={r} className="flex items-start gap-2 text-sm text-ink-2">
                    <Fi name="check" className="mt-1 text-[10px] text-teal" /> {r}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        <section>
          <h3 className="eyebrow mb-2.5">Matched candidates · {job.eligibleCount}</h3>
          {job.candidates.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line px-3.5 py-3 text-sm text-ink-3">No students meet these rules yet. Lower the readiness or CGPA minimum, or include more departments.</p>
          ) : (
            <>
              {job.candidates.length > 6 ? <SearchField id="jp-find" label="Find a matched candidate" value={find} onChange={setFind} placeholder="Find by name, roll no. or department…" className="mb-2" /> : null}
              <ul className="max-h-96 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {shown.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-3.5 py-2.5">
                    <PersonAvatar name={c.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{c.name}</p>
                      <p className="truncate text-xs text-ink-3">
                        <span className="font-mono">{c.rollNo}</span> · {c.department}
                      </p>
                      <p className="mt-0.5 text-[11px] text-ink-3">
                        CGPA {c.cgpa.toFixed(1)} · ATS {c.resumeScore}%{c.collegeName ? ` · ${c.collegeName}` : ""}
                      </p>
                    </div>
                    <span className="text-right">
                      <span className={cn("inline-block rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums", toneClasses[toneForScore(c.readinessTotal)])}>{c.readinessTotal}</span>
                      <span className={cn("mt-0.5 block text-[10px]", READINESS_STATUS_TONE[c.status] === "teal" ? "text-teal" : "text-amber")}>{c.status}</span>
                    </span>
                  </li>
                ))}
                {shown.length === 0 ? <li className="px-3.5 py-4 text-center text-sm text-ink-3">No candidate matches “{find}”.</li> : null}
              </ul>
            </>
          )}
        </section>
      </div>

      <div className={drawerFooterClass}>
        <Button onClick={onExport} disabled={!job.candidates.length}>
          <Fi name="download" /> Download candidates
        </Button>
        {onRemove ? (
          <Button variant="secondary" onClick={onRemove} className="ui-btn-danger-outline ml-auto">
            <Fi name="trash" /> Remove
          </Button>
        ) : null}
      </div>
    </>
  );
}

function defaultDeadline() {
  const d = new Date();
  d.setDate(d.getDate() + 21);
  return d.toISOString().slice(0, 10);
}

function PostOpeningForm({ onClose, onPosted }: { onClose: () => void; onPosted: (company: string, role: string) => void }) {
  const [company, setCompany] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [category, setCategory] = useState<Category>("industry-job");
  const [location, setLocation] = useState("Bengaluru / Hybrid");
  const [packageMin, setPackageMin] = useState(7);
  const [packageMax, setPackageMax] = useState(12);
  const [openings, setOpenings] = useState(20);
  const [departments, setDepartments] = useState<string[]>(["Computer Science & Engineering", "Information Technology"]);
  const [minReadiness, setMinReadiness] = useState(65);
  const [minCgpa, setMinCgpa] = useState(6.5);
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [skillsText, setSkillsText] = useState("Data Structures, SQL, Python, Problem Solving");
  const [description, setDescription] = useState(
    "Work on high-throughput microservices, scalable distributed databases, and customer-facing cloud APIs. Competitive compensation with fast-track performance appraisals.",
  );
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (body: CreateJobBody) => apiFetch("/api/v1/jobs", Ok, { method: "POST", body }),
    onSuccess: (_d, body) => onPosted(body.company, body.role),
    onError: (err) => setError(err instanceof ApiError ? err.message : "Failed to post job opening."),
  });

  const toggleDept = (d: string) => setDepartments((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim()) return setError("Company name is required.");
    if (!roleTitle.trim()) return setError("Role title is required.");
    if (departments.length === 0) return setError("Select at least one eligible department.");
    setError(null);
    create.mutate({
      company: company.trim(),
      role: roleTitle.trim(),
      category,
      type: category === "campus-drive" ? "On-campus" : "Full Time",
      location: location.trim(),
      packageMin: Number(packageMin),
      packageMax: Number(packageMax),
      openings: Number(openings),
      departments,
      minReadiness: Number(minReadiness),
      minCgpa: Number(minCgpa),
      deadline,
      description: description.trim(),
      skills: skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    });
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className={dialogBodyClass}>
        {error ? (
          <p className="rounded-xl border border-rose/20 bg-rose-soft px-3.5 py-2.5 text-sm text-rose" role="alert">
            {error}
          </p>
        ) : null}

        <FormSection title="Opening">
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-ink">Type</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {CATEGORIES.map((c) => {
                const meta = JOB_CATEGORY_META[c];
                return (
                  <label key={c} className="cursor-pointer">
                    <input type="radio" name="job-category" value={c} checked={category === c} onChange={() => setCategory(c)} className="peer sr-only" />
                    <span className="flex items-center gap-2.5 rounded-xl border border-line px-3 py-2.5 text-sm text-ink-2 transition-colors peer-checked:border-brand peer-checked:bg-brand-soft/60 peer-checked:text-ink peer-focus-visible:ring-4 peer-focus-visible:ring-brand/15 hover:bg-surface-2">
                      <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-sm", toneClasses[meta.tone])}>
                        <Fi name={meta.icon} />
                      </span>
                      <span className="font-medium">{meta.label}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Company" htmlFor="form-company">
              <input id="form-company" type="text" required value={company} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. Zoho, Infosys, Freshworks" className={inputClass} />
            </Field>
            <Field label="Role title" htmlFor="form-role">
              <input id="form-role" type="text" required value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder="e.g. Software Development Engineer" className={inputClass} />
            </Field>
            <Field label="Location" htmlFor="form-loc">
              <input id="form-loc" type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Chennai / Hybrid" className={inputClass} />
            </Field>
            <Field label="Apply by" htmlFor="form-deadline">
              <input id="form-deadline" type="date" required value={deadline} onChange={(e) => setDeadline(e.target.value)} className={inputClass} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Package and openings">
          <div className="grid gap-3.5 sm:grid-cols-3">
            <Field label="Lowest package (LPA)" htmlFor="form-pkg-min">
              <input id="form-pkg-min" type="number" min="0" step="0.5" value={packageMin} onChange={(e) => setPackageMin(Number(e.target.value))} className={inputClass} />
            </Field>
            <Field label="Highest package (LPA)" htmlFor="form-pkg-max">
              <input id="form-pkg-max" type="number" min="0" step="0.5" value={packageMax} onChange={(e) => setPackageMax(Number(e.target.value))} className={inputClass} />
            </Field>
            <Field label="Openings" htmlFor="form-openings">
              <input id="form-openings" type="number" min="1" value={openings} onChange={(e) => setOpenings(Number(e.target.value))} className={inputClass} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Who can apply">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Minimum readiness (0–100)" htmlFor="form-readiness">
              <input id="form-readiness" type="number" min="0" max="100" value={minReadiness} onChange={(e) => setMinReadiness(Number(e.target.value))} className={inputClass} />
            </Field>
            <Field label="Minimum CGPA (0–10)" htmlFor="form-cgpa">
              <input id="form-cgpa" type="number" min="0" max="10" step="0.1" value={minCgpa} onChange={(e) => setMinCgpa(Number(e.target.value))} className={inputClass} />
            </Field>
          </div>
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-ink">Eligible departments</legend>
            <p className="mb-2 text-xs text-ink-3">{departments.length} selected. Pick at least one.</p>
            <div className="flex flex-wrap gap-1.5">
              {DEPARTMENTS.map((d) => {
                const on = departments.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDept(d)}
                    className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors", on ? "border-brand/30 bg-brand-soft text-brand" : "border-line text-ink-2 hover:bg-surface-2")}
                  >
                    <Fi name={on ? "check" : "plus"} className="text-[10px]" /> {d}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </FormSection>

        <FormSection title="About the role">
          <Field label="Key skills" htmlFor="form-skills" hint="Separate with commas.">
            <input id="form-skills" type="text" value={skillsText} onChange={(e) => setSkillsText(e.target.value)} placeholder="e.g. Data structures, SQL, Python, React" className={inputClass} />
          </Field>
          <Field label="Description and responsibilities" htmlFor="form-desc">
            <textarea id="form-desc" rows={4} required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What the team works on, what the role involves, perks and growth path…" className={inputClass} />
          </Field>
        </FormSection>
      </div>
      <div className={dialogFooterClass}>
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={create.isPending}>
          <Fi name={create.isPending ? "spinner" : "check"} className={create.isPending ? "animate-spin" : undefined} /> Publish opening
        </Button>
      </div>
    </form>
  );
}
