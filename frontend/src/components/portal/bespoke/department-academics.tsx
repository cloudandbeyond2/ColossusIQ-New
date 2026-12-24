"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import { StaffQuizRow } from "@/lib/api/learning-schemas";
import { DashboardData, RoleHome, type ChartSpec } from "@/lib/api/schemas";
import type { Role } from "@/lib/auth/roles";
import { downloadCsv } from "@/lib/csv";
import { ChartCard } from "@/components/charts/chart-card";
import { InsightList } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, EmptyState, LinkButton, Skeleton, toneForStatus } from "@/components/ui/primitives";
import { SideDrawer } from "@/components/ui/side-drawer";
import { FilterChip, FilterSelect, Glance, Pager, ScoreMeter, SearchField, SectionTitle, StatTile, Toast, ViewToggle, drawerBodyClass, drawerFooterClass, useToast } from "./portal-kit";

/** Below this pass rate a course is listed under "Needs attention". */
const PASS_TARGET = 70;
const PAGE_SIZE = 12;

const VIEWS = [
  { id: "table", label: "Table view", icon: "list" },
  { id: "cards", label: "Card view", icon: "apps" },
] as const;
const SORTS = [
  { value: "best", label: "Highest pass rate first" },
  { value: "average", label: "Lowest average first" },
  { value: "name", label: "Course A–Z" },
];

type View = (typeof VIEWS)[number]["id"];
type Tab = "all" | "attention" | "on-track";

interface CourseResult {
  key: string;
  course: string;
  quizzes: StaffQuizRow[];
  /** Student results counted once per quiz. */
  results: number;
  attempts: number;
  passed: number;
  passRate: number;
  average: number;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** One row per course, adding up its attempted quizzes. The API sends rounded rates, so passes are worked back per quiz. */
function byCourse(rows: StaffQuizRow[]): CourseResult[] {
  const groups = new Map<string, StaffQuizRow[]>();
  for (const r of rows) {
    if (!r.students) continue;
    const key = r.course.trim().toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()].map(([key, quizzes]) => {
    const results = quizzes.reduce((a, x) => a + x.students, 0);
    const attempts = quizzes.reduce((a, x) => a + x.attempts, 0);
    const passed = quizzes.reduce((a, x) => a + Math.round((x.passRate * x.students) / 100), 0);
    return {
      key,
      course: quizzes[0]!.course,
      quizzes,
      results,
      attempts,
      passed,
      passRate: Math.round((passed / results) * 100),
      average: attempts ? Math.round(quizzes.reduce((a, x) => a + x.average * x.attempts, 0) / attempts) : 0,
    };
  });
}

/** The API sends all-zero charts until marks are recorded; those say nothing, so they stay hidden. */
const hasValues = (c: ChartSpec) => c.data.some((d) => c.series.some((s) => Number(d[s]) > 0));

/** Department → Academic Performance: pass rates and averages per course, from the department's own quiz results. */
export function DepartmentAcademicsModule({ role }: { role: Role }) {
  const { toast, show, dismiss } = useToast();
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("worst");
  const [view, setView] = useState<View>("table");
  const [page, setPage] = useState(1);
  const [previewKey, setPreviewKey] = useState<string | null>(null);

  const summary = useQuery({
    queryKey: ["department-academics", role],
    queryFn: () => apiFetch("/api/v1/modules/department-academics", DashboardData),
    staleTime: 60_000,
  });
  // Same keys and URLs as the Quiz Builder and the HOD dashboard, so their data is shared.
  const quizzes = useQuery({ queryKey: ["quizzes"], queryFn: () => apiFetch("/api/v1/quizzes", z.array(StaffQuizRow)) });
  const home = useQuery({ queryKey: ["home", role], queryFn: () => apiFetch(`/api/v1/home/${role}`, RoleHome), staleTime: 60_000 });

  const department = home.data?.department;
  const courses = useMemo(() => byCourse((quizzes.data ?? []).filter((r) => !department || same(r.department, department))), [quizzes.data, department]);
  const narrowed = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return courses
      .filter((c) => !needle || c.course.toLowerCase().includes(needle) || c.quizzes.some((x) => x.title.toLowerCase().includes(needle)))
      .sort((a, b) => (sort === "best" ? b.passRate - a.passRate : sort === "average" ? a.average - b.average : sort === "name" ? 0 : a.passRate - b.passRate) || a.course.localeCompare(b.course));
  }, [courses, search, sort]);

  if (quizzes.isPending || home.isPending) {
    return (
      <div className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (quizzes.isError) return <LoadError error={quizzes.error} onRetry={() => void quizzes.refetch()} />;

  const needsAttention = (c: CourseResult) => c.passRate < PASS_TARGET;
  const items = tab === "all" ? narrowed : narrowed.filter((c) => needsAttention(c) === (tab === "attention"));
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const paged = items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const preview = courses.find((c) => c.key === previewKey) ?? null;

  const results = courses.reduce((a, c) => a + c.results, 0);
  const attempts = courses.reduce((a, c) => a + c.attempts, 0);
  const passRate = results ? Math.round((courses.reduce((a, c) => a + c.passed, 0) / results) * 100) : null;
  const average = attempts ? Math.round(courses.reduce((a, c) => a + c.average * c.attempts, 0) / attempts) : null;
  const attention = courses.filter(needsAttention).length;
  const activeCourses = summary.data?.kpis.find((k) => /active course/i.test(k.label));
  const charts = (summary.data?.charts ?? []).filter(hasValues);
  const insights = summary.data?.insights ?? [];
  const syncing = quizzes.isFetching || summary.isFetching || home.isFetching;

  const go = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const reset = () =>
    go(() => {
      setTab("all");
      setSearch("");
    });

  const exportCsv = () => {
    if (!items.length) return;
    downloadCsv("department-academic-performance.csv", [
      ["Course", "Quizzes", "Student results", "Attempts", "Average (%)", "Pass rate (%)"],
      ...items.map((c) => [c.course, c.quizzes.length, c.results, c.attempts, c.average, c.passRate]),
    ]);
    show(`Downloaded ${items.length} course${items.length === 1 ? "" : "s"} as CSV.`);
  };

  const tabs: Array<{ id: Tab; label: string; n: number }> = [
    { id: "all", label: "All courses", n: narrowed.length },
    { id: "attention", label: "Needs attention", n: narrowed.filter(needsAttention).length },
    { id: "on-track", label: "On track", n: narrowed.filter((c) => !needsAttention(c)).length },
  ];

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      <section aria-label="Academic overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-4">
        <StatTile label="Pass percentage" value={passRate === null ? "—" : `${passRate}%`} note={results ? `${results} student result${results === 1 ? "" : "s"}` : "No quiz results yet"} tone={passRate === null ? "neutral" : passRate >= 85 ? "teal" : passRate >= PASS_TARGET ? "sky" : "amber"} icon="badge-check" />
        <StatTile label="Average marks" value={average === null ? "—" : `${average}%`} note={attempts ? `Across ${attempts} attempt${attempts === 1 ? "" : "s"}` : "No quiz results yet"} tone="brand" icon="chart-line-up" />
        <StatTile label="Needs attention" value={attention} note={`Courses below ${PASS_TARGET}% pass rate`} tone={attention ? "rose" : "teal"} icon="triangle-warning" onClick={() => go(() => setTab(tab === "attention" ? "all" : "attention"))} active={tab === "attention"} />
        <StatTile label="Active courses" value={activeCourses?.value ?? "—"} note={`${courses.length} with quiz results`} tone="gold" icon="book-alt" href={`/${role}/course-management`} />
      </section>

      <Card className="overflow-hidden">
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Filter courses">
                {tabs.map((t) => (
                  <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => go(() => setTab(t.id))}>
                    {t.label} <span className="p-count">{t.n}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SearchField id="academics-search" label="Search courses" value={search} onChange={(v) => go(() => setSearch(v))} placeholder="Search course or quiz…" className="flex-[1_1_16rem] @4xl:w-72 @4xl:flex-none" />
              <ViewToggle value={view} onChange={setView} options={VIEWS} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect id="academics-sort" label="Sort by" value={sort} onChange={(v) => go(() => setSort(v))} allLabel="Lowest pass rate first" allValue="worst" options={SORTS} />
            {search ? <FilterChip label={`“${search}”`} onRemove={() => go(() => setSearch(""))} /> : null}
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={syncing}
                onClick={() => {
                  void quizzes.refetch();
                  void summary.refetch();
                  void home.refetch();
                }}
              >
                <Fi name="refresh" className={syncing ? "animate-spin" : undefined} /> Refresh
              </Button>
              <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!items.length}>
                <Fi name="download" /> Export CSV
              </Button>
            </span>
          </div>
        </div>

        {courses.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No results yet"
              body={`Pass rates appear here once students${department ? ` in ${department}` : ""} attempt a published quiz.`}
              action={
                <LinkButton href={`/${role}/quiz-builder`}>
                  <Fi name="clipboard-list" /> Open quiz builder
                </LinkButton>
              }
            />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={tab === "attention" && !search ? "Every course is on track" : "No matching courses"}
              body={tab === "attention" && !search ? `No course is below a ${PASS_TARGET}% pass rate.` : "Try another tab or search term."}
              action={
                <Button variant="secondary" onClick={reset}>
                  <Fi name="rotate-left" /> Show all courses
                </Button>
              }
            />
          </div>
        ) : view === "cards" ? (
          <div className="grid gap-3 p-3 sm:p-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
            {paged.map((c) => (
              <article key={c.key} className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <button type="button" onClick={() => setPreviewKey(c.key)} className="min-w-0 text-left font-semibold leading-snug text-ink [overflow-wrap:anywhere] hover:text-brand">
                    {c.course}
                  </button>
                  <StatusBadge attention={needsAttention(c)} />
                </div>
                <dl className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-ink-3">Pass rate</dt>
                    <dd>
                      <ScoreMeter value={c.passRate} label={`${c.course} pass rate`} />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-ink-3">Average marks</dt>
                    <dd className="font-semibold tabular-nums text-ink">{c.average}%</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-ink-3">Student results</dt>
                    <dd className="font-semibold tabular-nums text-ink">{c.results}</dd>
                  </div>
                </dl>
                <Button variant="secondary" size="sm" className="mt-4 self-start" onClick={() => setPreviewKey(c.key)}>
                  <Fi name="eye" /> View details
                </Button>
              </article>
            ))}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto @3xl:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3">Course</th>
                    <th scope="col" className="px-4 py-3 text-right">Quizzes</th>
                    <th scope="col" className="px-4 py-3 text-right">Student results</th>
                    <th scope="col" className="px-4 py-3 text-right">Average marks</th>
                    <th scope="col" className="px-4 py-3">Pass rate</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {paged.map((c) => (
                    <tr key={c.key}>
                      <td className="max-w-80 px-4 py-3">
                        <button type="button" onClick={() => setPreviewKey(c.key)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                          {c.course}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink-2">{c.quizzes.length}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink-2">{c.results}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink">{c.average}%</td>
                      <td className="px-4 py-3">
                        <ScoreMeter value={c.passRate} label={`${c.course} pass rate`} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge attention={needsAttention(c)} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button type="button" className="p-icon-action" onClick={() => setPreviewKey(c.key)} aria-label={`Preview ${c.course}`} title="Preview">
                          <Fi name="eye" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line @3xl:hidden">
              {paged.map((c) => (
                <li key={c.key}>
                  <button type="button" onClick={() => setPreviewKey(c.key)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{c.course}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {c.results} results · average {c.average}%
                      </span>
                    </span>
                    <span className="text-right text-sm font-semibold tabular-nums text-ink">
                      {c.passRate}%<span className="block text-[11px] font-normal text-ink-3">passed</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Pager page={current} pageSize={PAGE_SIZE} total={items.length} noun="courses" onPage={setPage} />
      </Card>

      {charts.length || insights.length ? (
        <section className="space-y-6" aria-labelledby="academics-trends">
          <SectionTitle id="academics-trends" title="Trends" subtitle="How results are moving across subjects and semesters" />
          {charts.length ? (
            <div className="grid gap-6 @5xl:grid-cols-2">
              {charts.map((c) => (
                <ChartCard key={c.title} spec={c} />
              ))}
            </div>
          ) : null}
          {insights.length ? <InsightList insights={insights} /> : null}
        </section>
      ) : null}

      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewKey(null)} label="Course results" icon="chart-histogram" labelledBy="ac-title">
        {preview ? (
          <>
            <div className={drawerBodyClass}>
              <div>
                <StatusBadge attention={needsAttention(preview)} />
                <h2 id="ac-title" className="mt-2 text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                  {preview.course}
                </h2>
                {department ? <p className="text-sm text-ink-3">{department}</p> : null}
              </div>
              <Glance
                items={[
                  ["Pass rate", `${preview.passRate}%`],
                  ["Average", `${preview.average}%`],
                  ["Results", preview.results],
                ]}
              />
              <section>
                <h3 className="eyebrow mb-2">Quizzes in this course</h3>
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {[...preview.quizzes]
                    .sort((a, b) => a.passRate - b.passRate)
                    .map((x) => (
                      <li key={x.id} className="space-y-2 px-4 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <p className="min-w-0 text-sm font-medium text-ink [overflow-wrap:anywhere]">{x.title}</p>
                          <Badge tone={toneForStatus(x.status)}>{x.status}</Badge>
                        </div>
                        <ScoreMeter value={x.passRate} label={`${x.title} pass rate`} />
                        <p className="text-xs text-ink-3">
                          {x.students} student{x.students === 1 ? "" : "s"} · average {x.average}% · pass mark {x.passMark}%
                        </p>
                      </li>
                    ))}
                </ul>
              </section>
            </div>
            <div className={drawerFooterClass}>
              <LinkButton href={`/${role}/quiz-builder`}>
                <Fi name="chart-histogram" /> Question-level results
              </LinkButton>
              <LinkButton href={`/${role}/early-warning`} variant="secondary">
                <Fi name="triangle-warning" /> At-risk students
              </LinkButton>
            </div>
          </>
        ) : null}
      </SideDrawer>
    </div>
  );
}

function StatusBadge({ attention }: { attention: boolean }) {
  return <Badge tone={attention ? "rose" : "teal"}>{attention ? "Needs attention" : "On track"}</Badge>;
}
