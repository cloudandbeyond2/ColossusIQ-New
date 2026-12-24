"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import { Project } from "@/lib/api/schemas";
import type { Role } from "@/lib/auth/roles";
import { ChartView } from "@/components/charts/chart-card";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, EmptyState, LinkButton, Progress } from "@/components/ui/primitives";
import { SideDrawer } from "@/components/ui/side-drawer";
import { DetailList, FilterChip, FilterSelect, Glance, LinkChip, Pager, ScoreMeter, SearchField, StatTile, ViewToggle, drawerBodyClass, drawerFooterClass } from "./portal-kit";

const PAGE_SIZE = 12;
const VIEWS = [
  { id: "table", label: "Table view", icon: "list" },
  { id: "cards", label: "Card view", icon: "apps" },
] as const;
const DIMENSIONS = [
  { key: "architecture", name: "Architecture", target: 75 },
  { key: "documentation", name: "Documentation", target: 75 },
  { key: "codeQuality", name: "Code quality", target: 75 },
  { key: "testing", name: "Testing", target: 70 },
  { key: "innovation", name: "Innovation", target: 70 },
] as const;

type Tab = "all" | "waiting" | "reviewed" | "approved";

/** A score of 0 means nobody has scored that part yet, so it is left out instead of guessed. */
const scoresOf = (p: Project) => DIMENSIONS.map((d) => ({ ...d, score: p.review[d.key] })).filter((d) => d.score > 0);
const overallOf = (p: Project) => {
  const s = scoresOf(p);
  return s.length ? Math.round(s.reduce((a, d) => a + d.score, 0) / s.length) : null;
};
const stateOf = (p: Project): Exclude<Tab, "all"> => (p.review.facultyApproved ? "approved" : scoresOf(p).length ? "reviewed" : "waiting");
const STATE = {
  waiting: { text: "Not reviewed", tone: "amber" },
  reviewed: { text: "Scored", tone: "sky" },
  approved: { text: "Approved", tone: "teal" },
} as const;

/** Project Review (faculty, HOD): review scores for each student project against its targets. */
export function ProjectReviewModule({ role = "faculty" }: { role?: Role }) {
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("All");
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("table");
  const [page, setPage] = useState(1);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const q = useQuery({ queryKey: ["projects"], queryFn: () => apiFetch("/api/v1/projects", z.array(Project)) });
  const projects = useMemo(() => q.data ?? [], [q.data]);
  const stages = useMemo(() => [...new Set(projects.map((p) => p.stage))].sort((a, b) => a.localeCompare(b)), [projects]);
  const narrowed = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return projects.filter((p) => (stage === "All" || p.stage === stage) && (!needle || [p.title, p.domain, p.mentor, ...p.team].join(" ").toLowerCase().includes(needle)));
  }, [projects, search, stage]);

  if (q.isPending) return <TemplateSkeleton />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;

  const items = tab === "all" ? narrowed : narrowed.filter((p) => stateOf(p) === tab);
  const current = Math.min(page, Math.max(1, Math.ceil(items.length / PAGE_SIZE)));
  const paged = items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const preview = projects.find((p) => p.id === previewId) ?? null;
  const overalls = projects.map(overallOf).filter((n): n is number => n !== null);
  const count = (s: Exclude<Tab, "all">) => projects.filter((p) => stateOf(p) === s).length;

  const go = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const toggle = (t: Tab) => go(() => setTab(tab === t ? "all" : t));
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "all", label: "All" },
    { id: "waiting", label: "Not reviewed" },
    { id: "reviewed", label: "Scored" },
    { id: "approved", label: "Approved" },
  ];

  return (
    <div className="@container space-y-6">
      <section aria-label="Review overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-4">
        <StatTile label="Projects" value={projects.length} note="Submitted by students" tone="brand" icon="layers" />
        <StatTile label="Not reviewed" value={count("waiting")} note="No scores yet" tone="amber" icon="hourglass-end" onClick={() => toggle("waiting")} active={tab === "waiting"} />
        <StatTile label="Approved" value={count("approved")} note="Signed off by faculty" tone="teal" icon="badge-check" onClick={() => toggle("approved")} active={tab === "approved"} />
        <StatTile label="Average score" value={overalls.length ? `${Math.round(overalls.reduce((a, b) => a + b, 0) / overalls.length)}%` : "—"} note={overalls.length ? `From ${overalls.length} scored project${overalls.length === 1 ? "" : "s"}` : "No scores yet"} tone="sky" icon="chart-line-up" />
      </section>

      <Card className="overflow-hidden">
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Filter by review status">
                {tabs.map((t) => (
                  <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => go(() => setTab(t.id))}>
                    {t.label} <span className="p-count">{t.id === "all" ? narrowed.length : narrowed.filter((p) => stateOf(p) === t.id).length}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SearchField id="review-search" label="Search projects" value={search} onChange={(v) => go(() => setSearch(v))} placeholder="Search project, student or mentor…" className="flex-[1_1_16rem] @4xl:w-72 @4xl:flex-none" />
              <ViewToggle value={view} onChange={setView} options={VIEWS} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect id="review-stage" label="Stage" value={stage} onChange={(v) => go(() => setStage(v))} allLabel="All stages" options={stages} />
            {search ? <FilterChip label={`“${search}”`} onRemove={() => go(() => setSearch(""))} /> : null}
            {stage !== "All" ? <FilterChip label={`Stage: ${stage}`} onRemove={() => go(() => setStage("All"))} /> : null}
            <span className="ml-auto">
              <LinkButton href={`/${role}/projects`} size="sm">
                <Fi name="clipboard-list" /> Grade in Project Hub
              </LinkButton>
            </span>
          </div>
        </div>

        {projects.length === 0 ? (
          <div className="p-6">
            <EmptyState title="No student projects yet" body="Projects that students create appear here for review." />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching projects"
              body="Try another review status, stage or search term."
              action={
                <Button
                  variant="secondary"
                  onClick={() =>
                    go(() => {
                      setTab("all");
                      setSearch("");
                      setStage("All");
                    })
                  }
                >
                  <Fi name="rotate-left" /> Reset filters
                </Button>
              }
            />
          </div>
        ) : view === "cards" ? (
          <ul className="grid gap-3 p-3 sm:p-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
            {paged.map((p) => {
              const overall = overallOf(p);
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => setPreviewId(p.id)} className="group flex h-full w-full flex-col rounded-xl border border-line bg-surface p-4 text-left shadow-xs transition-shadow hover:shadow-md">
                    <span className="flex w-full items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block font-semibold leading-snug text-ink [overflow-wrap:anywhere] group-hover:text-brand">{p.title}</span>
                        <span className="mt-0.5 block text-xs text-ink-3">{p.domain}</span>
                      </span>
                      <Badge tone={STATE[stateOf(p)].tone}>{STATE[stateOf(p)].text}</Badge>
                    </span>
                    <span className="mt-3 block flex-1 text-xs text-ink-2">{p.team.join(", ")}</span>
                    <span className="mt-3 flex w-full items-center justify-between gap-3 border-t border-line pt-3 text-xs text-ink-3">
                      Overall score
                      {overall === null ? <span>Not scored</span> : <ScoreMeter value={overall} label={`${p.title} overall score`} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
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
                    <th scope="col" className="px-4 py-3">Overall score</th>
                    <th scope="col" className="px-4 py-3">Review</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {paged.map((p) => {
                    const overall = overallOf(p);
                    return (
                      <tr key={p.id}>
                        <td className="max-w-80 px-4 py-3">
                          <button type="button" onClick={() => setPreviewId(p.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                            {p.title}
                          </button>
                          <p className="truncate text-xs text-ink-3">{p.domain}</p>
                        </td>
                        <td className="hidden max-w-52 truncate px-4 py-3 text-ink-2 @5xl:table-cell">{p.team.join(", ")}</td>
                        <td className="max-w-48 truncate px-4 py-3 text-ink-2">{p.mentor}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-ink-2">{p.stage}</td>
                        <td className="px-4 py-3">{overall === null ? <span className="text-ink-3">—</span> : <ScoreMeter value={overall} label={`${p.title} overall score`} />}</td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge tone={STATE[stateOf(p)].tone}>{STATE[stateOf(p)].text}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button type="button" className="p-icon-action" onClick={() => setPreviewId(p.id)} aria-label={`Preview the review of ${p.title}`} title="Preview">
                            <Fi name="eye" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line @3xl:hidden">
              {paged.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setPreviewId(p.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{p.title}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {p.stage} · {p.team.join(", ")}
                      </span>
                    </span>
                    <Badge tone={STATE[stateOf(p)].tone}>{overallOf(p) === null ? "Not reviewed" : `${overallOf(p)}%`}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Pager page={current} pageSize={PAGE_SIZE} total={items.length} noun="projects" onPage={setPage} />
      </Card>

      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewId(null)} label="Review report" icon="clipboard-list" labelledBy="rv-title">
        {preview ? <ReviewReport p={preview} role={role} /> : null}
      </SideDrawer>
    </div>
  );
}

function ReviewReport({ p, role }: { p: Project; role: Role }) {
  const scores = scoresOf(p);
  const overall = overallOf(p);
  const strengths = scores.filter((d) => d.score >= d.target);
  const gaps = scores.filter((d) => d.score < d.target);
  const state = STATE[stateOf(p)];
  return (
    <>
      <div className={drawerBodyClass}>
        <div>
          <Badge tone={state.tone}>{state.text}</Badge>
          <h2 id="rv-title" className="mt-2 text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
            {p.title}
          </h2>
          <p className="text-sm text-ink-3">{p.domain}</p>
        </div>
        <Glance
          items={[
            ["Overall", overall === null ? "—" : `${overall}%`],
            ["On target", scores.length ? `${strengths.length} of ${scores.length}` : "—"],
            ["Progress", `${p.progress}%`],
          ]}
        />
        {scores.length ? (
          <>
            {scores.length >= 3 ? (
              <ChartView
                height={250}
                spec={{
                  type: "radar",
                  title: `${p.title} review scores`,
                  xKey: "name",
                  series: ["Score", "Target"],
                  data: scores.map((d) => ({ name: d.name, Score: d.score, Target: d.target })),
                }}
              />
            ) : null}
            <section>
              <h3 className="eyebrow mb-3">Scores against target</h3>
              <ul className="space-y-3.5">
                {scores.map((d) => (
                  <li key={d.key}>
                    <div className="mb-1.5 flex justify-between gap-3 text-sm">
                      <span className="text-ink">{d.name}</span>
                      <span className="tabular-nums text-ink-3">
                        <strong className="font-semibold text-ink">{d.score}</strong> / target {d.target}
                      </span>
                    </div>
                    <div className="relative">
                      <Progress value={d.score} tone={d.score >= d.target ? "teal" : "amber"} label={`${d.name} score`} />
                      <span className="absolute -top-0.5 h-3 w-0.5 bg-ink" style={{ left: `${d.target}%` }} aria-hidden />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
            <section className="space-y-2.5">
              {strengths.length ? (
                <p className="flex items-start gap-2.5 text-sm text-ink-2">
                  <Fi name="check-circle" className="mt-0.5 text-teal" />
                  <span>
                    <strong className="font-semibold text-ink">On target:</strong> {strengths.map((d) => d.name).join(", ")}
                  </span>
                </p>
              ) : null}
              {gaps.length ? (
                <p className="flex items-start gap-2.5 text-sm text-ink-2">
                  <Fi name="triangle-warning" className="mt-0.5 text-amber" />
                  <span>
                    <strong className="font-semibold text-ink">Below target:</strong> {gaps.map((d) => `${d.name} (${d.target - d.score} points short)`).join(", ")}
                  </span>
                </p>
              ) : null}
            </section>
          </>
        ) : (
          <p className="rounded-xl border border-dashed border-line px-3.5 py-3 text-sm text-ink-3">Not reviewed yet. Score it, or run an AI review, in Project Hub.</p>
        )}
        {p.review.facultyFeedback ? (
          <section>
            <h3 className="eyebrow mb-2">Faculty remarks</h3>
            <p className="rounded-xl border border-line bg-surface-2/50 px-3.5 py-3 text-sm leading-relaxed text-ink-2">{p.review.facultyFeedback}</p>
          </section>
        ) : null}
        <DetailList
          rows={[
            ["Team", p.team.join(", ")],
            ["Mentor", p.mentor],
            ["Stage", p.stage],
          ]}
        />
        {p.repoUrl || p.docUrl || p.demoUrl ? (
          <div className="flex flex-wrap gap-2">
            {p.repoUrl ? <LinkChip href={p.repoUrl} icon="link-alt">Project files</LinkChip> : null}
            {p.docUrl ? <LinkChip href={p.docUrl} icon="document">Documentation</LinkChip> : null}
            {p.demoUrl ? <LinkChip href={p.demoUrl} icon="globe">Live demo</LinkChip> : null}
          </div>
        ) : null}
      </div>
      <div className={drawerFooterClass}>
        <LinkButton href={`/${role}/projects`}>
          <Fi name="clipboard-list" /> Grade in Project Hub
        </LinkButton>
      </div>
    </>
  );
}
