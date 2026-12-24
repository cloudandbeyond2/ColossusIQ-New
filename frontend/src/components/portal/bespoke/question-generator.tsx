"use client";

import { useKeyedState } from "@/components/ui/client-state";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { z } from "zod";
import { apiFetch, ApiError } from "@/lib/api/client";
import { RecordList } from "@/lib/api/schemas";
import { cleanText } from "@/lib/security/sanitize";
import { cn } from "@/lib/utils";
import { SafeMarkdown } from "@/components/ui/safe-markdown";
import { AiLabel } from "@/components/ui/notices";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  inputClass,
  Skeleton,
  Spinner,
} from "@/components/ui/primitives";
import { Fi } from "@/components/ui/icon";
import type { QuestionPaperRecord } from "@/lib/api/mock/question-papers";
import {
  ConfirmDialog,
  DialogShell,
  FilterChip,
  FilterSelect,
  Pager,
  SearchField,
  Toast,
  ViewToggle,
  dialogFooterClass,
  errorText,
  shortDate,
  useToast,
} from "./portal-kit";

const PAPERS_KEY = ["faculty", "question-papers"] as const;
const COURSES_KEY = ["faculty", "courses-for-generator"] as const;

const FALLBACK_COURSES = [
  "CS2354 python",
  "CSE101 Database Management Systems",
  "AID102 AI Ethics, Bias, and Governance",
  "CSE105 Data base System Applications",
  "CSE106 Web Technologies",
  "EC101 Signals and Systems",
  "CSE104 DBMS",
  "CSE102 Operating Systems",
];

const UNITS_OPTIONS = ["Units 1–2", "Units 3–4", "Units 1–5"];
const PATTERN_OPTIONS = [
  "Part A (2 marks) + Part B (13 marks)",
  "MCQ only",
  "Descriptive only",
];

const EXAM_TYPES = ["Internal Assessment I", "Internal Assessment II", "Model Examination", "Semester End Examination", "Class Test"];
const VIEWS = [
  { id: "table", label: "Table view", icon: "list" },
  { id: "cards", label: "Card view", icon: "apps" },
] as const;

/** Text going into the print window is plain text, never markup. */
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function QuestionGeneratorModule({}: { role?: string }) {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [activeTab, setActiveTab] = useState<"generate" | "history">("generate");
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("table");

  // ── 1. Fetch Dynamic Course List from Course Management ──
  const coursesQuery = useQuery({
    queryKey: COURSES_KEY,
    queryFn: async () => {
      try {
        const res = await apiFetch("/api/v1/records/courses?pageSize=50", RecordList);
        if (res.items && res.items.length > 0) {
          return res.items.map((item) => `${String(item.code || item.id)} ${String(item.title || "")}`.trim());
        }
      } catch (err) {
        console.warn("[question-generator] Failed to load courses from records API, using fallback:", err);
      }
      return FALLBACK_COURSES;
    },
  });

  const courseList = useMemo(() => {
    if (coursesQuery.data && coursesQuery.data.length > 0) return coursesQuery.data;
    return FALLBACK_COURSES;
  }, [coursesQuery.data]);

  // ── History Filter & Pagination State ──
  const [courseFilter, setCourseFilter] = useState<string>("ALL");
  const [examTypeFilter, setExamTypeFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useKeyedState(JSON.stringify([courseFilter, examTypeFilter, statusFilter, searchQuery, pageSize]), 1);

  // ── 2. Fetch Question Paper History (with Server-side Pagination & Filtering) ──
  const papersQuery = useQuery({
    queryKey: [...PAPERS_KEY, page, pageSize, courseFilter, examTypeFilter, statusFilter, searchQuery],
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      if (courseFilter !== "ALL") params.set("courseCode", courseFilter);
      if (examTypeFilter !== "ALL") params.set("examType", examTypeFilter);
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());

      const res = await apiFetch(`/api/v1/faculty/question-papers?${params.toString()}`, z.object({
        papers: z.array(z.any()),
        total: z.number().optional(),
        page: z.number().optional(),
        pageSize: z.number().optional(),
        totalPages: z.number().optional(),
      }));
      return res;
    },
  });

  const papersData = papersQuery.data;
  const papers: QuestionPaperRecord[] = (papersData?.papers as QuestionPaperRecord[]) ?? [];
  const totalPapers: number = papersData?.total ?? papers.length;

  // ── Form State (matches original GeneratorTemplate) ──
  const [selectedCourse, setCourse] = useState("");
  const isManualTopic = selectedCourse === "__manual__";
  const [manualTopic, setManualTopic] = useState("");
  const course = isManualTopic ? manualTopic : selectedCourse || courseList[0] || FALLBACK_COURSES[0]!;
  const [examType, setExamType] = useState<string>("Internal Assessment I");
  const [units, setUnits] = useState<string>(UNITS_OPTIONS[0]!);
  const [marks, setMarks] = useState<string>("50");
  const [pattern, setPattern] = useState<string>(PATTERN_OPTIONS[0]!);

  // Output State
  const [currentMarkdown, setCurrentMarkdown] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [viewingPaper, setViewingPaper] = useState<QuestionPaperRecord | null>(null);
  const [removing, setRemoving] = useState<QuestionPaperRecord | null>(null);

  // ── Generation Mutation (calls AI generate and auto-saves to history) ──
  const generateMutation = useMutation({
    mutationFn: async () => {
      const cleanedCourse = cleanText(course, 200) || FALLBACK_COURSES[0]!;
      const cleanedUnits = cleanText(units, 50) || "Units 1–2";
      const cleanedMarks = cleanText(marks, 10) || "50";
      const cleanedPattern = cleanText(pattern, 100) || PATTERN_OPTIONS[0]!;
      const cleanedExamType = examType || "Internal Assessment I";

      // 1. Generate with real Gemini AI
      const genRes = await apiFetch("/api/v1/faculty/question-papers/generate", z.object({
        agent: z.string().optional(),
        markdown: z.string(),
      }), {
        method: "POST",
        body: {
          course: cleanedCourse,
          examType: cleanedExamType,
          units: cleanedUnits,
          marks: cleanedMarks,
          pattern: cleanedPattern,
        },
      });

      // Split code and title if present (e.g. "CS2354 python" -> code: "CS2354", title: "python")
      const parts = cleanedCourse.split(" ");
      const courseCode = parts[0] || "COURSE";
      const courseTitle = parts.slice(1).join(" ") || cleanedCourse;

      // 2. Persist to history repository
      let saved = true;
      try {
        await apiFetch("/api/v1/faculty/question-papers", z.object({ ok: z.boolean(), paper: z.any() }), {
          method: "POST",
          body: {
            courseCode,
            courseTitle,
            examType: cleanedExamType,
            units: cleanedUnits,
            marks: parseInt(cleanedMarks, 10) || 50,
            pattern: cleanedPattern,
            markdown: genRes.markdown,
            status: "Finalized",
          },
        });
      } catch (saveErr) {
        saved = false;
        console.warn("[question-generator] Failed to save paper to repository:", saveErr);
      }

      return { markdown: genRes.markdown, saved };
    },
    onSuccess: ({ markdown, saved }) => {
      setCurrentMarkdown(markdown);
      if (saved) show("Paper generated and saved.");
      else show("The paper was generated but could not be saved. Copy or print it to keep it.", "error");
      void qc.invalidateQueries({ queryKey: PAPERS_KEY });
    },
  });

  // ── Delete Mutation ──
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiFetch(`/api/v1/faculty/question-papers/${id}`, z.object({ ok: z.boolean() }), {
        method: "DELETE",
      });
    },
    onSuccess: () => {
      setRemoving(null);
      setViewingPaper(null);
      void qc.invalidateQueries({ queryKey: PAPERS_KEY });
      show("Question paper deleted.");
    },
    onError: (err) => show(errorText(err, "Could not delete the paper. Please try again."), "error"),
  });

  // Copy helper
  const copyToClipboard = (text: string, id: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    });
  };

  // Print helper
  const printPaper = (p: { courseCode: string; courseTitle: string; markdown: string; marks: number | string; units: string }) => {
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(p.courseCode)} ${escapeHtml(p.courseTitle)} - Question Paper</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; line-height: 1.5; color: #111; margin: 2cm; }
            h1, h2, h3, h4 { margin-top: 1.2em; margin-bottom: 0.4em; }
            .header { text-align: center; border-bottom: 2px solid #222; padding-bottom: 12px; margin-bottom: 18px; }
            .meta { display: flex; justify-content: space-between; font-size: 13px; font-weight: 600; margin-bottom: 12px; }
            hr { border: none; border-top: 1px solid #ccc; margin: 16px 0; }
            table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px; }
            th, td { border: 1px solid #bbb; padding: 6px 10px; text-align: left; }
            th { background: #f0f0f0; }
            @media print { body { margin: 1cm; } }
          </style>
        </head>
        <body>
          <div class="header">
            <h2 style="margin:0; letter-spacing:1px; text-transform:uppercase;">COLOSSUS UNIVERSITY OF TECHNOLOGY</h2>
            <p style="margin:4px 0 0; font-weight:bold;">DEPARTMENT OF COMPUTER SCIENCE & ENGINEERING</p>
            <h3 style="margin:8px 0 0;">${escapeHtml(p.courseCode)} ${escapeHtml(p.courseTitle)}</h3>
          </div>
          <div class="meta">
            <div><strong>Coverage:</strong> ${escapeHtml(p.units)}</div>
            <div><strong>Maximum Marks:</strong> ${escapeHtml(String(p.marks))} Marks</div>
          </div>
          <div style="white-space: pre-wrap; font-size: 14px;">
            ${escapeHtml(p.markdown).replace(/### /g, "\n").replace(/\*\*/g, "")}
          </div>
          <script>window.onload = function() { window.print(); };</script>
        </body>
      </html>
    `);
    w.document.close();
  };

  const filtered = courseFilter !== "ALL" || examTypeFilter !== "ALL" || statusFilter !== "ALL" || Boolean(searchQuery);
  const resetFilters = () => {
    setCourseFilter("ALL");
    setExamTypeFilter("ALL");
    setStatusFilter("ALL");
    setSearchQuery("");
  };
  const copyButton = (text: string, id: string, size: "sm" | "md" = "sm") => (
    <Button variant="secondary" size={size} onClick={() => copyToClipboard(text, id)}>
      <Fi name={copiedId === id ? "check" : "copy-alt"} className={copiedId === id ? "text-teal" : undefined} /> {copiedId === id ? "Copied" : "Copy"}
    </Button>
  );
  const rowActions = (paper: QuestionPaperRecord) => (
    <div className="flex items-center justify-end gap-1">
      <button type="button" className="p-icon-action" onClick={() => setViewingPaper(paper)} aria-label={`Preview ${paper.courseCode} paper`} title="Preview">
        <Fi name="eye" />
      </button>
      <button type="button" className="p-icon-action" onClick={() => copyToClipboard(paper.markdown, paper.id)} aria-label={`Copy ${paper.courseCode} paper`} title={copiedId === paper.id ? "Copied" : "Copy"}>
        <Fi name={copiedId === paper.id ? "check" : "copy-alt"} />
      </button>
      <button type="button" className="p-icon-action" onClick={() => printPaper(paper)} aria-label={`Print ${paper.courseCode} paper`} title="Print">
        <Fi name="print" />
      </button>
      <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setRemoving(paper)} aria-label={`Delete ${paper.courseCode} paper`} title="Delete">
        <Fi name="trash" />
      </button>
    </div>
  );

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      <div className="overflow-x-auto">
        <div className="p-segment" role="tablist" aria-label="Question generator">
          <button type="button" role="tab" aria-selected={activeTab === "generate"} onClick={() => setActiveTab("generate")}>
            <Fi name="sparkles" /> Generate
          </button>
          <button type="button" role="tab" aria-selected={activeTab === "history"} onClick={() => setActiveTab("history")}>
            <Fi name="document" /> Saved papers <span className="p-count">{totalPapers}</span>
          </button>
        </div>
      </div>

      {activeTab === "generate" ? (
        <div className="grid items-start gap-6 @4xl:grid-cols-[22rem_1fr]">
          <Card>
            <CardHeader title="Paper details" subtitle="Choose what the paper covers" />
            <CardBody>
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  generateMutation.mutate();
                }}
              >
                <Field label="Course" htmlFor="gen-course">
                  <select id="gen-course" className={inputClass} value={isManualTopic ? "__manual__" : course} onChange={(e) => setCourse(e.target.value)}>
                    {courseList.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value="__manual__">Manual topic…</option>
                  </select>
                </Field>
                {isManualTopic ? (
                  <Field label="Manual topic" htmlFor="gen-manual-topic" hint="Start with a course code if you have one.">
                    <input
                      id="gen-manual-topic"
                      type="text"
                      required
                      maxLength={200}
                      className={inputClass}
                      value={manualTopic}
                      onChange={(e) => setManualTopic(e.target.value)}
                      placeholder="e.g. CS401 Deep Learning & Transformers"
                      autoFocus
                    />
                  </Field>
                ) : null}
                <Field label="Exam type" htmlFor="gen-exam-type">
                  <select id="gen-exam-type" className={inputClass} value={examType} onChange={(e) => setExamType(e.target.value)}>
                    {EXAM_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-4">
                  <Field label="Units" htmlFor="gen-units">
                    <select id="gen-units" className={inputClass} value={units} onChange={(e) => setUnits(e.target.value)}>
                      {UNITS_OPTIONS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Total marks" htmlFor="gen-marks">
                    <input id="gen-marks" type="number" placeholder="e.g. 50" className={inputClass} value={marks} onChange={(e) => setMarks(e.target.value)} />
                  </Field>
                </div>
                <Field label="Question pattern" htmlFor="gen-pattern">
                  <select id="gen-pattern" className={inputClass} value={pattern} onChange={(e) => setPattern(e.target.value)}>
                    {PATTERN_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </Field>
                <Button type="submit" className="w-full" disabled={generateMutation.isPending || (isManualTopic && manualTopic.trim().length < 2)}>
                  {generateMutation.isPending ? <Spinner /> : <Fi name="sparkles" />} Generate question paper
                </Button>
              </form>
            </CardBody>
          </Card>

          <Card className="min-h-80">
            <CardHeader
              title="Generated paper"
              subtitle="A draft for you to check before the exam"
              action={
                currentMarkdown ? (
                  <div className="flex items-center gap-2">
                    {copyButton(currentMarkdown, "active-out")}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        const parts = course.split(" ");
                        printPaper({ courseCode: parts[0] || "COURSE", courseTitle: parts.slice(1).join(" ") || course, markdown: currentMarkdown, marks, units });
                      }}
                    >
                      <Fi name="print" /> Print
                    </Button>
                  </div>
                ) : null
              }
            />
            <CardBody>
              {generateMutation.isError ? (
                <p className="flex items-start gap-2 rounded-xl border border-rose/25 bg-rose-soft/70 px-3.5 py-2.5 text-sm text-ink" role="alert">
                  <Fi name="exclamation" className="mt-0.5 text-rose" />
                  {generateMutation.error instanceof ApiError ? generateMutation.error.message : "Generation failed. Please try again."}
                </p>
              ) : generateMutation.isPending ? (
                <div className="flex items-center gap-2 text-sm text-ink-3" role="status">
                  <Spinner /> Generating question paper…
                </div>
              ) : currentMarkdown ? (
                <div className="space-y-4">
                  <SafeMarkdown>{currentMarkdown}</SafeMarkdown>
                  <AiLabel />
                </div>
              ) : (
                <EmptyState title="No paper yet" body="Choose the course, units, marks and pattern, then generate. The draft appears here and is saved for later." />
              )}
            </CardBody>
          </Card>
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="space-y-3 border-b border-line p-3 sm:p-4">
            <div className="flex flex-wrap items-center gap-2">
              <SearchField id="history-search" label="Search saved papers" value={searchQuery} onChange={setSearchQuery} placeholder="Search code, title or units…" className="flex-[1_1_16rem] @4xl:max-w-80" />
              <FilterSelect id="history-filter-course" label="Course" value={courseFilter} onChange={setCourseFilter} allLabel="All courses" allValue="ALL" options={courseList} />
              <FilterSelect id="history-filter-exam" label="Exam type" value={examTypeFilter} onChange={setExamTypeFilter} allLabel="All exam types" allValue="ALL" options={EXAM_TYPES} />
              <FilterSelect id="history-filter-status" label="Status" value={statusFilter} onChange={setStatusFilter} allLabel="All statuses" allValue="ALL" options={["Draft", "Approved", "Finalized"]} />
              <span className="ml-auto">
                <ViewToggle value={view} onChange={setView} options={VIEWS} />
              </span>
            </div>
            {filtered ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {searchQuery ? <FilterChip label={`“${searchQuery}”`} onRemove={() => setSearchQuery("")} /> : null}
                {courseFilter !== "ALL" ? <FilterChip label={courseFilter} onRemove={() => setCourseFilter("ALL")} /> : null}
                {examTypeFilter !== "ALL" ? <FilterChip label={examTypeFilter} onRemove={() => setExamTypeFilter("ALL")} /> : null}
                {statusFilter !== "ALL" ? <FilterChip label={statusFilter} onRemove={() => setStatusFilter("ALL")} /> : null}
              </div>
            ) : null}
          </div>

          {papersQuery.isLoading ? (
            <div className="p-4">
              <Skeleton className="h-64" />
            </div>
          ) : papersQuery.isError ? (
            <div className="p-6">
              <EmptyState
                title="Couldn’t load saved papers"
                body={errorText(papersQuery.error, "Please try again.")}
                action={
                  <Button variant="secondary" onClick={() => void papersQuery.refetch()}>
                    <Fi name="refresh" /> Try again
                  </Button>
                }
              />
            </div>
          ) : papers.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={filtered ? "No matching papers" : "No saved papers yet"}
                body={filtered ? "Try another course, exam type, status or search term." : "Every paper you generate is saved here."}
                action={
                  filtered ? (
                    <Button variant="secondary" onClick={resetFilters}>
                      <Fi name="rotate-left" /> Reset filters
                    </Button>
                  ) : (
                    <Button onClick={() => setActiveTab("generate")}>
                      <Fi name="sparkles" /> Generate a paper
                    </Button>
                  )
                }
              />
            </div>
          ) : view === "cards" ? (
            <div className="grid gap-3 p-3 sm:p-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
              {papers.map((paper) => (
                <article key={paper.id} className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs transition-shadow hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-brand">{paper.courseCode}</p>
                      <button type="button" onClick={() => setViewingPaper(paper)} className="mt-0.5 block text-left font-semibold leading-snug text-ink [overflow-wrap:anywhere] hover:text-brand">
                        {paper.courseTitle}
                      </button>
                    </div>
                    <PaperStatus status={paper.status} />
                  </div>
                  <dl className="mt-3 flex-1 space-y-2 border-t border-line pt-3 text-xs">
                    {[
                      ["Exam", paper.examType || "IA-1"],
                      ["Units", paper.units],
                      ["Marks", paper.marks],
                      ["Pattern", paper.pattern],
                      ["Created", shortDate(paper.createdAt)],
                    ].map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-3">
                        <dt className="shrink-0 text-ink-3">{label}</dt>
                        <dd className="text-right font-medium text-ink">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-3 border-t border-line pt-2">{rowActions(paper)}</div>
                </article>
              ))}
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto @3xl:block">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface-2/60 text-xs font-medium text-ink-2">
                    <tr>
                      <th scope="col" className="px-4 py-3">Course</th>
                      <th scope="col" className="px-4 py-3">Exam</th>
                      <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Units</th>
                      <th scope="col" className="px-4 py-3 text-right">Marks</th>
                      <th scope="col" className="px-4 py-3">Status</th>
                      <th scope="col" className="px-4 py-3">Created</th>
                      <th scope="col" className="px-4 py-3 text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {papers.map((paper) => (
                      <tr key={paper.id}>
                        <td className="max-w-72 px-4 py-3">
                          <button type="button" onClick={() => setViewingPaper(paper)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                            {paper.courseTitle}
                          </button>
                          <p className="truncate text-xs text-ink-3">{paper.courseCode}</p>
                        </td>
                        <td className="px-4 py-3 text-ink-2">{paper.examType || "IA-1"}</td>
                        <td className="hidden px-4 py-3 text-ink-2 @5xl:table-cell">{paper.units}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-ink">{paper.marks}</td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <PaperStatus status={paper.status} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-ink-2">{shortDate(paper.createdAt)}</td>
                        <td className="px-4 py-3">{rowActions(paper)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="divide-y divide-line @3xl:hidden">
                {papers.map((paper) => (
                  <li key={paper.id}>
                    <button type="button" onClick={() => setViewingPaper(paper)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-ink">{paper.courseTitle}</span>
                        <span className="block truncate text-xs text-ink-3">
                          {paper.courseCode} · {paper.marks} marks · {shortDate(paper.createdAt)}
                        </span>
                      </span>
                      <PaperStatus status={paper.status} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {papers.length ? (
            <>
              <Pager page={page} pageSize={pageSize} total={totalPapers} noun="papers" onPage={(p) => setPage(p)} />
              <div className="flex items-center gap-2 border-t border-line px-4 py-3 text-xs text-ink-3">
                <label htmlFor="history-page-size">Papers per page</label>
                <select id="history-page-size" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} className={cn(inputClass, "h-8 w-auto! py-0! text-xs!")}>
                  {[10, 20, 50].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : null}
        </Card>
      )}

      {viewingPaper ? (
        <DialogShell onClose={() => setViewingPaper(null)} label={`${viewingPaper.courseCode} question paper`} width="max-w-4xl" className="flex flex-col overflow-hidden! p-0!">
          <div className="flex flex-wrap items-start gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-brand">{viewingPaper.courseCode}</p>
              <h2 className="text-base font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{viewingPaper.courseTitle}</h2>
              <p className="mt-1 text-xs text-ink-3">
                {viewingPaper.units} · {viewingPaper.marks} marks · {viewingPaper.pattern} · saved {shortDate(viewingPaper.createdAt)}
              </p>
            </div>
            <PaperStatus status={viewingPaper.status} />
            <button type="button" onClick={() => setViewingPaper(null)} className="p-icon-action shrink-0" aria-label="Close">
              <Fi name="cross-small" className="text-base" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-5 py-5 text-sm sm:px-7">
            <SafeMarkdown>{viewingPaper.markdown}</SafeMarkdown>
          </div>
          <div className={dialogFooterClass}>
            <Button
              variant="secondary"
              className="ui-btn-danger-outline mr-auto"
              onClick={() => {
                setRemoving(viewingPaper);
              }}
            >
              <Fi name="trash" /> Delete
            </Button>
            {copyButton(viewingPaper.markdown, viewingPaper.id, "md")}
            <Button onClick={() => printPaper(viewingPaper)}>
              <Fi name="print" /> Print
            </Button>
          </div>
        </DialogShell>
      ) : null}

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && deleteMutation.mutate(removing.id)}
        busy={deleteMutation.isPending}
        title="Delete this question paper?"
        body={
          <>
            The saved <strong className="font-semibold text-ink">{removing?.courseTitle}</strong> paper ({removing?.examType || "IA-1"}, {removing?.marks} marks) will be deleted. This can’t be undone.
          </>
        }
        confirmLabel="Delete paper"
      />
    </div>
  );
}

function PaperStatus({ status }: { status?: string }) {
  return <Badge tone={status === "Approved" ? "brand" : !status || status === "Finalized" ? "teal" : "amber"}>{status || "Finalized"}</Badge>;
}
