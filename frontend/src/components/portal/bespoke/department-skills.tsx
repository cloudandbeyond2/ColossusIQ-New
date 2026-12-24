"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FC } from "react";
import { apiFetch, ApiError } from "@/lib/api/client";
import {
  CreateInterventionInput,
  DepartmentSkillsData,
  type SkillGapItem,
  type SkillIntervention,
  type SkillStudent,
  type Tone,
} from "@/lib/api/schemas";
import { downloadCsv } from "@/lib/csv";
import { TemplateSkeleton } from "@/components/modules/shared";
import { ChartCard } from "@/components/charts/chart-card";
import { Fi } from "@/components/ui/icon";
import { Badge, Button, Card, CardHeader, EmptyState, Field, IconChip, Spinner, inputClass, toneBar } from "@/components/ui/primitives";
import { SideDrawer } from "@/components/ui/side-drawer";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/auth/roles";
import {
  DetailList,
  FilterChip,
  FilterSelect,
  FormDialog,
  FormSection,
  Glance,
  Pager,
  PersonAvatar,
  ScoreMeter,
  SearchField,
  SectionTitle,
  StatTile,
  Toast,
  dialogBodyClass,
  dialogFooterClass,
  drawerBodyClass,
  drawerFooterClass,
  useToast,
} from "./portal-kit";

type TabKey = "gaps" | "students" | "benchmarks" | "interventions";

const ALL_DEPTS = "All Departments";
const ALL_BATCHES = "All Batches";
const ALL_DOMAINS = "All Domains";
const PAGE_SIZE = 12;

const TABS: ReadonlyArray<{ key: TabKey; label: string; icon: string }> = [
  { key: "gaps", label: "Skill gaps", icon: "chart-histogram" },
  { key: "students", label: "Student skills", icon: "graduation-cap" },
  { key: "benchmarks", label: "Benchmarks", icon: "target" },
  { key: "interventions", label: "Bridge courses", icon: "book-alt" },
];

/** KPI icons, matched on the label the server sends. */
const KPI_ICONS: Array<{ match: RegExp; icon: string }> = [
  { match: /student/i, icon: "users-alt" },
  { match: /placement/i, icon: "briefcase" },
  { match: /deficit|gap/i, icon: "triangle-warning" },
  { match: /certificate/i, icon: "diploma" },
];

const URGENCY: Record<SkillGapItem["urgency"], { tone: Tone; text: string }> = {
  Critical: { tone: "rose", text: "Critical gap" },
  High: { tone: "amber", text: "Large gap" },
  Moderate: { tone: "gold", text: "Moderate gap" },
  "On Track": { tone: "teal", text: "On track" },
};
const STATUS_TONE: Record<SkillStudent["status"], Tone> = { "Placement ready": "teal", "Almost ready": "amber", "Needs work": "rose" };
const COURSE_TONE: Record<SkillIntervention["status"], Tone> = { Active: "teal", Upcoming: "amber", Completed: "neutral" };

const DURATIONS = [
  ["2 Weeks", "2 weeks · sprint"],
  ["4 Weeks", "4 weeks · full course"],
  ["6 Weeks", "6 weeks · semester lab"],
  ["Weekend Bootcamp", "Weekend bootcamp"],
] as const;

const gapText = (gap: number) => (gap > 0 ? `+${gap}%` : `${gap}%`);
const gapTone = (gap: number) => (gap <= -25 ? "text-rose" : gap <= -15 ? "text-amber" : "text-teal");

/** Department → Skill Intelligence: skill gaps against targets, student skills, readiness benchmarks and bridge courses. */
export const DepartmentSkillsModule: FC<{ role: Role }> = () => {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [tab, setTab] = useState<TabKey>("gaps");
  const [dept, setDept] = useState(ALL_DEPTS);
  const [batch, setBatch] = useState(ALL_BATCHES);
  const [domain, setDomain] = useState(ALL_DOMAINS);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [skillId, setSkillId] = useState<string | null>(null);
  const [studentId, setStudentId] = useState<string | null>(null);
  const [planning, setPlanning] = useState<{ skill: SkillGapItem | null } | null>(null);

  const params = new URLSearchParams();
  if (dept !== ALL_DEPTS) params.set("department", dept);
  if (batch !== ALL_BATCHES) params.set("batch", batch);
  if (domain !== ALL_DOMAINS) params.set("domain", domain);
  const queryString = params.toString();

  const q = useQuery({
    queryKey: ["department-skills", dept, batch, domain],
    queryFn: () => apiFetch(`/api/v1/department-skills${queryString ? `?${queryString}` : ""}`, DepartmentSkillsData),
  });

  if (q.isLoading) return <TemplateSkeleton />;
  if (q.error || !q.data) {
    return (
      <EmptyState
        title="Skill Intelligence unavailable"
        body={q.error instanceof ApiError ? q.error.message : "Failed to load department skill metrics."}
        action={
          <Button onClick={() => void q.refetch()}>
            <Fi name="refresh" /> Try again
          </Button>
        }
      />
    );
  }

  const d = q.data;
  const needle = search.trim().toLowerCase();
  const skills = d.skillGaps.filter((s) => !needle || `${s.skill} ${s.category} ${s.topRolesRequiring.join(" ")}`.toLowerCase().includes(needle));
  const students = d.students.filter((s) => !needle || `${s.name} ${s.rollNo} ${s.topSkills.join(" ")}`.toLowerCase().includes(needle));
  const courses = d.interventions.filter((c) => !needle || `${c.title} ${c.targetSkill} ${c.facultyLead}`.toLowerCase().includes(needle));
  const counts: Partial<Record<TabKey, number>> = { gaps: skills.length, students: students.length, interventions: courses.length };
  const filtered = Boolean(search) || dept !== ALL_DEPTS || batch !== ALL_BATCHES || domain !== ALL_DOMAINS;

  const total = tab === "gaps" ? skills.length : students.length;
  const current = Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
  const slice = <T,>(list: T[]) => list.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const skill = d.skillGaps.find((s) => s.id === skillId) ?? null;
  const student = d.students.find((s) => s.id === studentId) ?? null;

  const go = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const resetFilters = () =>
    go(() => {
      setDept(ALL_DEPTS);
      setBatch(ALL_BATCHES);
      setDomain(ALL_DOMAINS);
      setSearch("");
    });

  const exportCsv = () => {
    downloadCsv(`Skill-Intelligence-${dept.replace(/\s+/g, "_")}-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Skill Intelligence Report", d.college.name],
      ["Scope Department", d.department],
      ["Scope Batch", d.batch],
      ["Generated", new Date().toLocaleString("en-IN")],
      [],
      ["Skill Name", "Domain Category", "Industry Demand (%)", "Student Readiness (%)", "Gap Delta (%)", "Urgency Status", "Students Assessed", "Recommended Intervention"],
      ...d.skillGaps.map((s) => [s.skill, s.category, s.demandScore, s.readinessScore, `${s.gap}%`, s.urgency, s.studentsAssessed, s.recommendedIntervention]),
    ]);
    show(`Downloaded ${d.skillGaps.length} skill${d.skillGaps.length === 1 ? "" : "s"} as CSV.`);
  };

  return (
    <div className="@container min-w-0 space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      <section aria-label="Skill overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[48rem]:grid-cols-3 @min-[72rem]:grid-cols-5">
        {d.kpis.map((k) => (
          <StatTile key={k.label} label={k.label} value={k.value} note={k.delta ?? k.hint} tone={k.tone} icon={KPI_ICONS.find((i) => i.match.test(k.label))?.icon ?? "chart-line-up"} />
        ))}
      </section>

      <Card className="overflow-hidden">
        <div className={cn("space-y-3 p-3 sm:p-4", (tab === "gaps" || tab === "students") && "border-b border-line")}>
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Skill reports">
                {TABS.map((t) => (
                  <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => go(() => setTab(t.key))}>
                    <Fi name={t.icon} /> {t.label} {counts[t.key] !== undefined ? <span className="p-count">{counts[t.key]}</span> : null}
                  </button>
                ))}
              </div>
            </div>
            {tab !== "benchmarks" ? <SearchField id="skill-search" label="Search skills, roles and students" value={search} onChange={(v) => go(() => setSearch(v))} placeholder="Search skill, role or student…" className="@4xl:w-72" /> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect id="dept-select" label="Department" value={dept} onChange={(v) => go(() => setDept(v))} allLabel="All departments" allValue={ALL_DEPTS} options={d.availableDepartments.filter((x) => x !== ALL_DEPTS)} />
            <FilterSelect id="batch-select" label="Batch" value={batch} onChange={(v) => go(() => setBatch(v))} allLabel="All batches" allValue={ALL_BATCHES} options={d.availableBatches.filter((x) => x !== ALL_BATCHES)} />
            <FilterSelect id="domain-select" label="Domain" value={domain} onChange={(v) => go(() => setDomain(v))} allLabel="All domains" allValue={ALL_DOMAINS} options={d.availableDomains.filter((x) => x !== ALL_DOMAINS)} />
            {filtered ? (
              <span className="flex flex-wrap items-center gap-1.5">
                {search ? <FilterChip label={`“${search}”`} onRemove={() => go(() => setSearch(""))} /> : null}
                {dept !== ALL_DEPTS ? <FilterChip label={dept} onRemove={() => go(() => setDept(ALL_DEPTS))} /> : null}
                {batch !== ALL_BATCHES ? <FilterChip label={batch} onRemove={() => go(() => setBatch(ALL_BATCHES))} /> : null}
                {domain !== ALL_DOMAINS ? <FilterChip label={domain} onRemove={() => go(() => setDomain(ALL_DOMAINS))} /> : null}
              </span>
            ) : null}
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => void q.refetch()} disabled={q.isFetching}>
                <Fi name="refresh" className={q.isFetching ? "animate-spin" : undefined} /> Refresh
              </Button>
              <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!d.skillGaps.length}>
                <Fi name="download" /> Export CSV
              </Button>
              <Button size="sm" onClick={() => setPlanning({ skill: null })}>
                <Fi name="plus" /> Bridge course
              </Button>
            </span>
          </div>
        </div>

        {tab === "gaps" ? (
          skills.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={filtered ? "No matching skills" : "No skills recorded yet"}
                body={filtered ? "Try another department, batch, domain or search term." : "Add courses and syllabus outcomes in Course Management to measure skills here."}
                action={filtered ? <ResetButton onClick={resetFilters} /> : undefined}
              />
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto @3xl:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className="px-4 py-3">Course or skill</th>
                      <th scope="col" className="px-4 py-3 text-right">Target</th>
                      <th scope="col" className="px-4 py-3">Student mastery</th>
                      <th scope="col" className="px-4 py-3 text-right">Gap</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="hidden px-4 py-3 text-right @5xl:table-cell">Assessed</th>
                      <th scope="col" className="px-4 py-3 text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {slice(skills).map((s) => (
                      <tr key={s.id}>
                        <td className="max-w-80 px-4 py-3">
                          <button type="button" onClick={() => setSkillId(s.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                            {s.skill}
                          </button>
                          <p className="truncate text-xs text-ink-3">{s.category}</p>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink-2">{s.demandScore}%</td>
                        <td className="px-4 py-3">
                          <ScoreMeter value={s.readinessScore} label={`${s.skill} mastery`} />
                        </td>
                        <td className={cn("px-4 py-3 text-right font-semibold tabular-nums", gapTone(s.gap))}>{gapText(s.gap)}</td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge tone={URGENCY[s.urgency].tone}>{URGENCY[s.urgency].text}</Badge>
                        </td>
                        <td className="hidden px-4 py-3 text-right tabular-nums text-ink-2 @5xl:table-cell">{s.studentsAssessed.toLocaleString()}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button type="button" className="p-icon-action" onClick={() => setSkillId(s.id)} aria-label={`Preview ${s.skill}`} title="Preview">
                              <Fi name="eye" />
                            </button>
                            <Button variant="secondary" size="sm" onClick={() => setPlanning({ skill: s })}>
                              Plan course
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-line @3xl:hidden">
                {slice(skills).map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => setSkillId(s.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-ink">{s.skill}</span>
                        <span className="block truncate text-xs text-ink-3">
                          Mastery {s.readinessScore}% · target {s.demandScore}%
                        </span>
                      </span>
                      <Badge tone={URGENCY[s.urgency].tone}>{gapText(s.gap)}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
              <Pager page={current} pageSize={PAGE_SIZE} total={skills.length} noun="skills" onPage={setPage} />
            </>
          )
        ) : null}

        {tab === "students" ? (
          students.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={filtered ? "No matching students" : "No student readiness records yet"}
                body={filtered ? "Try another department, batch, domain or search term." : "Students appear here once they have quiz, aptitude, interview or resume scores."}
                action={filtered ? <ResetButton onClick={resetFilters} /> : undefined}
              />
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto @3xl:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className="px-4 py-3">Student</th>
                      <th scope="col" className="px-4 py-3">Readiness</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Strengths</th>
                      <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Gaps to close</th>
                      <th scope="col" className="px-4 py-3 text-right">Certificates</th>
                      <th scope="col" className="px-4 py-3 text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {slice(students).map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-3">
                          <div className="flex min-w-48 max-w-72 items-center gap-3">
                            <PersonAvatar name={s.name} size="sm" />
                            <div className="min-w-0">
                              <button type="button" onClick={() => setStudentId(s.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                                {s.name}
                              </button>
                              <p className="truncate text-xs text-ink-3">
                                {s.rollNo} · {s.department}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <ScoreMeter value={s.overallScore} suffix="" label={`${s.name} readiness`} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge tone={STATUS_TONE[s.status]}>{s.status}</Badge>
                        </td>
                        <td className="hidden max-w-60 px-4 py-3 @5xl:table-cell">
                          <TagList items={s.topSkills} tone="teal" />
                        </td>
                        <td className="hidden max-w-60 px-4 py-3 @5xl:table-cell">
                          <TagList items={s.gapAreas} tone="rose" />
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-ink-2">{s.certifications}</td>
                        <td className="px-4 py-3 text-right">
                          <button type="button" className="p-icon-action" onClick={() => setStudentId(s.id)} aria-label={`Preview ${s.name}`} title="Preview">
                            <Fi name="eye" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-line @3xl:hidden">
                {slice(students).map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => setStudentId(s.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                      <PersonAvatar name={s.name} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-ink">{s.name}</span>
                        <span className="block truncate text-xs text-ink-3">
                          {s.rollNo} · {s.overallScore}/100
                        </span>
                      </span>
                      <Badge tone={STATUS_TONE[s.status]}>{s.status}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
              <Pager page={current} pageSize={PAGE_SIZE} total={students.length} noun="students" onPage={setPage} />
            </>
          )
        ) : null}
      </Card>

      {tab === "gaps" ? (
        <>
          <div className="grid gap-6 @min-[53rem]:grid-cols-[1.35fr_1fr]">
            <ChartCard spec={d.demandVsReadiness} />
            {/* A radar chart needs at least three categories to form a polygon. */}
            <ChartCard spec={d.domainRadar.type === "radar" && d.domainRadar.data.length < 3 ? { ...d.domainRadar, type: "bar" } : d.domainRadar} />
          </div>
          {d.insights.length ? (
            <section aria-labelledby="skill-actions">
              <SectionTitle id="skill-actions" title="Recommended actions" subtitle="Based on how these students performed" />
              <ul className="grid gap-3 @min-[48rem]:grid-cols-3">
                {d.insights.map((ins) => (
                  <li key={ins.title}>
                    <Card className="flex h-full gap-3.5 p-4">
                      <span className={cn("w-1 shrink-0 self-stretch rounded-full", toneBar[ins.tone])} aria-hidden />
                      <div className="flex min-w-0 flex-col">
                        <h3 className="text-sm font-semibold leading-snug text-ink">{ins.title}</h3>
                        <p className="mt-1 flex-1 text-sm leading-relaxed text-ink-2">{ins.body}</p>
                        <p className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-ink-3">
                          <Fi name="info" className="mt-0.5" /> {ins.evidence}
                        </p>
                      </div>
                    </Card>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}

      {tab === "students" ? <ChartCard spec={d.batchProgression} /> : null}

      {tab === "benchmarks" ? (
        <>
          <div className="grid gap-6 @min-[53rem]:grid-cols-2">
            <ChartCard spec={d.certDistribution} />
            <Card>
              <CardHeader title="Readiness of these students" subtitle={`${d.students.length} student${d.students.length === 1 ? "" : "s"} at ${d.college.name}`} />
              <ul className="divide-y divide-line border-t border-line">
                {(
                  [
                    ["Placement ready", "Total 70+, quiz average 60%+, 2+ certificates, interview 50+"],
                    ["Almost ready", "Total between 55 and 69"],
                    ["Needs work", "Total below 55, or several assessments missing"],
                  ] as const
                ).map(([status, rule]) => (
                  <li key={status} className="flex items-center gap-3 px-5 py-3.5">
                    <span className={cn("size-2.5 shrink-0 rounded-full", toneBar[STATUS_TONE[status]])} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink">{status}</span>
                      <span className="block text-xs text-ink-3">{rule}</span>
                    </span>
                    <span className="text-lg font-semibold tabular-nums text-ink">{d.students.filter((s) => s.status === status).length}</span>
                  </li>
                ))}
              </ul>
              <p className="border-t border-line px-5 py-3.5 text-xs leading-5 text-ink-3">Total = quizzes 35%, certificates 20%, aptitude 15%, mock interview 15% and resume 15%.</p>
            </Card>
          </div>
          <Card className="overflow-hidden">
            <CardHeader title="Placement requirements" subtitle="Each requirement, and how these students compare" />
            <div className="overflow-x-auto border-t border-line">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3">Requirement</th>
                    <th scope="col" className="px-4 py-3">Rule</th>
                    <th scope="col" className="px-4 py-3 text-right">Minimum score</th>
                    <th scope="col" className="px-4 py-3 text-right">Students assessed</th>
                    <th scope="col" className="px-4 py-3">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {d.topHiringPartners.map((p) => (
                    <tr key={p.name}>
                      <td className="px-4 py-3 font-medium text-ink">{p.name}</td>
                      <td className="px-4 py-3 text-ink-2">{p.hiringDomain}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink">{p.minReadiness}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink-2">{p.openRoles}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge tone="sky">{p.trend}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : null}

      {tab === "interventions" ? (
        courses.length === 0 ? (
          <EmptyState
            title={d.interventions.length ? "No matching bridge courses" : "No bridge courses yet"}
            body={d.interventions.length ? "Try another search term." : "Plan a short, faculty-led course to close a skill gap."}
            action={
              d.interventions.length ? (
                <ResetButton onClick={resetFilters} />
              ) : (
                <Button onClick={() => setPlanning({ skill: null })}>
                  <Fi name="plus" /> Plan a bridge course
                </Button>
              )
            }
          />
        ) : (
          <ul className="grid gap-4 @min-[42rem]:grid-cols-2 @6xl:grid-cols-3">
            {courses.map((c) => (
              <li key={c.id}>
                <Card className="flex h-full flex-col p-5">
                  <div className="flex items-start gap-3">
                    <IconChip tone="brand" className="size-10! rounded-xl!">
                      <Fi name="book-alt" />
                    </IconChip>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold leading-snug text-ink">{c.title}</h3>
                      <p className="mt-0.5 text-xs text-ink-3">For {c.targetSkill}</p>
                    </div>
                    <Badge tone={COURSE_TONE[c.status]}>{c.status}</Badge>
                  </div>
                  <dl className="mt-4 flex-1 space-y-2 border-t border-line pt-3.5 text-xs">
                    {[
                      ["Faculty lead", c.facultyLead],
                      ["Department", c.department],
                      ["Batch", c.batch],
                      ["Duration", c.duration],
                      ["Enrolled", `${c.enrolledCount} student${c.enrolledCount === 1 ? "" : "s"}`],
                    ].map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-3">
                        <dt className="shrink-0 text-ink-3">{label}</dt>
                        <dd className="text-right font-medium text-ink">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-3.5 flex items-center gap-1.5 border-t border-line pt-3 text-xs font-medium text-teal">
                    <Fi name="chart-line-up" /> {c.impact}
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        )
      ) : null}

      {/* Skill preview */}
      <SideDrawer open={Boolean(skill)} onClose={() => setSkillId(null)} label="Skill details" icon="target" labelledBy="sk-title">
        {skill ? (
          <>
            <div className={drawerBodyClass}>
              <div>
                <Badge tone={URGENCY[skill.urgency].tone}>{URGENCY[skill.urgency].text}</Badge>
                <h2 id="sk-title" className="mt-2 text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                  {skill.skill}
                </h2>
                <p className="text-sm text-ink-3">{skill.category}</p>
              </div>
              <Glance
                items={[
                  ["Target", `${skill.demandScore}%`],
                  ["Mastery", `${skill.readinessScore}%`],
                  ["Gap", gapText(skill.gap)],
                ]}
              />
              <DetailList
                rows={[
                  ["Students assessed", skill.studentsAssessed.toLocaleString()],
                  ["Roles that need it", skill.topRolesRequiring.join(", ")],
                  ["Suggested action", skill.recommendedIntervention],
                ]}
              />
            </div>
            <div className={drawerFooterClass}>
              <Button onClick={() => setPlanning({ skill })}>
                <Fi name="plus" /> Plan bridge course
              </Button>
            </div>
          </>
        ) : null}
      </SideDrawer>

      {/* Student preview */}
      <SideDrawer open={Boolean(student)} onClose={() => setStudentId(null)} label="Student skills" icon="graduation-cap" labelledBy="ss-title">
        {student ? (
          <div className={drawerBodyClass}>
            <div className="flex items-start gap-3">
              <PersonAvatar name={student.name} size="lg" />
              <div className="min-w-0">
                <h2 id="ss-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                  {student.name}
                </h2>
                <p className="text-sm text-ink-3">{student.rollNo}</p>
                <div className="mt-2">
                  <Badge tone={STATUS_TONE[student.status]}>{student.status}</Badge>
                </div>
              </div>
            </div>
            <Glance
              items={[
                ["Readiness", `${student.overallScore}/100`],
                ["Certificates", student.certifications],
                ["Gaps", student.gapAreas.length],
              ]}
            />
            <DetailList
              rows={[
                ["Department", student.department],
                ["Batch", student.batch],
              ]}
            />
            <section>
              <h3 className="eyebrow mb-2">Strengths</h3>
              <TagList items={student.topSkills} tone="teal" icon="check" empty="No strengths recorded yet" />
            </section>
            <section>
              <h3 className="eyebrow mb-2">Gaps to close</h3>
              <TagList items={student.gapAreas} tone="rose" icon="exclamation" empty="No gaps recorded" />
            </section>
            {student.gapAreas[0] ? (
              <p className="flex items-start gap-2 rounded-xl border border-line bg-surface-2/50 px-3.5 py-3 text-sm leading-relaxed text-ink-2">
                <Fi name="bulb" className="mt-0.5 text-gold" />
                <span>
                  Suggested next step: enrol in a bridge course for <strong className="font-semibold text-ink">{student.gapAreas[0]}</strong>.
                </span>
              </p>
            ) : null}
          </div>
        ) : null}
      </SideDrawer>

      <FormDialog open={planning !== null} onClose={() => setPlanning(null)} title="Plan a bridge course" description="Choose the skill to improve, who it is for and who will lead it." icon="book-alt" size="lg">
        {planning ? (
          <BridgeCourseForm
            data={d}
            skill={planning.skill}
            dept={dept}
            batch={batch}
            onClose={() => setPlanning(null)}
            onSaved={(title) => {
              void qc.invalidateQueries({ queryKey: ["department-skills"] });
              setPlanning(null);
              setSkillId(null);
              show(`“${title}” was scheduled.`);
            }}
          />
        ) : null}
      </FormDialog>
    </div>
  );
};

function ResetButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="secondary" onClick={onClick}>
      <Fi name="rotate-left" /> Reset filters
    </Button>
  );
}

function TagList({ items, tone, icon, empty }: { items: string[]; tone: "teal" | "rose"; icon?: string; empty?: string }) {
  if (!items.length) return <p className="text-sm text-ink-3">{empty ?? "—"}</p>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((x) => (
        <li key={x} className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium", tone === "teal" ? "bg-teal-soft text-teal" : "bg-rose-soft text-rose")}>
          {icon ? <Fi name={icon} className="text-[10px]" /> : null} {x}
        </li>
      ))}
    </ul>
  );
}

function BridgeCourseForm({
  data,
  skill,
  dept,
  batch,
  onClose,
  onSaved,
}: {
  data: DepartmentSkillsData;
  skill: SkillGapItem | null;
  dept: string;
  batch: string;
  onClose: () => void;
  onSaved: (title: string) => void;
}) {
  const departments = data.availableDepartments.filter((x) => x !== ALL_DEPTS);
  const batches = data.availableBatches.filter((x) => x !== ALL_BATCHES);
  const finalYear = "2023–2027 (Final Year)";
  const [title, setTitle] = useState(skill ? `${skill.skill.split("(")[0]?.trim()} Remedial Workshop` : "");
  const [targetSkill, setTargetSkill] = useState(skill?.skill ?? "");
  const [department, setDepartment] = useState(dept !== ALL_DEPTS ? dept : (departments[0] ?? "General"));
  const [targetBatch, setTargetBatch] = useState(batch !== ALL_BATCHES ? batch : batches.includes(finalYear) ? finalYear : (batches[0] ?? finalYear));
  const [facultyLead, setFacultyLead] = useState(skill ? (data.availableFaculty[0] ?? "") : "");
  const [duration, setDuration] = useState("4 Weeks");
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (input: CreateInterventionInput) => apiFetch("/api/v1/department-skills/interventions", CreateInterventionInput, { method: "POST", body: input }),
    onSuccess: (created) => onSaved(created.title),
    onError: (err) => setError(err instanceof ApiError ? err.message : "Failed to create intervention"),
  });

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        if (!title.trim()) return setError("Title is required");
        if (!targetSkill.trim()) return setError("Target skill is required");
        if (!facultyLead.trim()) return setError("Faculty lead is required");
        create.mutate({ title: title.trim(), department, batch: targetBatch, targetSkill: targetSkill.trim(), facultyLead: facultyLead.trim(), duration });
      }}
    >
      <div className={cn(dialogBodyClass, "space-y-6!")}>
        {error ? (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose/25 bg-rose-soft px-3.5 py-2.5 text-sm text-rose">
            <Fi name="exclamation" className="mt-0.5" /> {error}
          </p>
        ) : null}
        <FormSection title="Course">
          <Field label="Course title" htmlFor="bridge-Title">
            <input id="bridge-Title" className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. AWS Cloud Native Practitioner Sprint" maxLength={120} required />
          </Field>
          <Field label="Target skill" htmlFor="bridge-TargetSkill">
            <input id="bridge-TargetSkill" className={inputClass} value={targetSkill} onChange={(e) => setTargetSkill(e.target.value)} placeholder="e.g. Cloud Architecture (AWS / Azure / GCP)" required />
          </Field>
        </FormSection>
        <FormSection title="Who it is for">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Department" htmlFor="bridge-Dept">
              <select id="bridge-Dept" className={inputClass} value={department} onChange={(e) => setDepartment(e.target.value)}>
                {(departments.length ? departments : [department]).map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Batch" htmlFor="bridge-Batch">
              <select id="bridge-Batch" className={inputClass} value={targetBatch} onChange={(e) => setTargetBatch(e.target.value)}>
                {(batches.length ? batches : [targetBatch]).map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </FormSection>
        <FormSection title="Delivery">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Faculty lead" htmlFor="bridge-FacultyLead">
              {data.availableFaculty.length > 0 ? (
                <select id="bridge-FacultyLead" className={inputClass} value={facultyLead} onChange={(e) => setFacultyLead(e.target.value)} required>
                  <option value="">Select a faculty member…</option>
                  {data.availableFaculty.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              ) : (
                <input id="bridge-FacultyLead" className={inputClass} value={facultyLead} onChange={(e) => setFacultyLead(e.target.value)} placeholder="Faculty member’s name" required />
              )}
            </Field>
            <Field label="Duration" htmlFor="bridge-Duration">
              <select id="bridge-Duration" className={inputClass} value={duration} onChange={(e) => setDuration(e.target.value)}>
                {DURATIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </FormSection>
      </div>
      <div className={dialogFooterClass}>
        <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? <Spinner /> : <Fi name="calendar-plus" />} Schedule course
        </Button>
      </div>
    </form>
  );
}
