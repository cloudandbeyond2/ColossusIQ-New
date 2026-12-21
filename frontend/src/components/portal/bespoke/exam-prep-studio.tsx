"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, ChevronLeft, ChevronRight, ClipboardList, FileText, Layers, LayoutGrid, List, NotebookPen, Bot, Pencil, Plus, Sparkles, Trash2, X } from "@/components/ui/fi-icons";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { ConfirmDelete } from "@/components/crud/confirm-delete";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, inputClass, Skeleton, Spinner } from "@/components/ui/primitives";
import { ApiError, apiFetch } from "@/lib/api/client";
import { GenerateResult, MAX_SET_QUESTIONS, StudioNote, StudioOverview, StudioSet, type NoteContent } from "@/lib/api/exam-prep-schemas";
import { cn } from "@/lib/utils";

const KEY = ["prep-content"] as const;
const LETTERS = ["A", "B", "C", "D"];
type Tab = "sets" | "notes";
interface Q {
  prompt: string;
  options: [string, string, string, string];
  answer: number;
  explanation: string;
}
const blankQ = (): Q => ({ prompt: "", options: ["", "", "", ""], answer: 0, explanation: "" });

/** Exam Prep Studio: staff add question sets and study notes that flow into students' Competitive Exam Prep Hub. */
export function ExamPrepStudioModule() {
  const q = useQuery({ queryKey: KEY, queryFn: () => apiFetch("/api/v1/prep-content", StudioOverview) });
  const [tab, setTab] = useState<Tab>("sets");
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(t);
  }, [message]);
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  return (
    <div className="@container space-y-4 [overflow-wrap:anywhere]">
      <div className="grid gap-3 @2xl:grid-cols-3">
        <Tile icon={ClipboardList} color="bg-teal-soft text-teal" label="Published sets" value={d.sets.filter((x) => x.status === "Published").length} hint={`Questions available to students · ${d.sets.reduce((n, x) => n + (x.status === "Published" ? x.questions.length : 0), 0)}`} />
        <Tile icon={BookOpen} color="bg-brand-soft text-brand" label="Faculty notes" hint="Study notes written by faculty" value={d.notes.filter((x) => x.source === "faculty").length} />
        <Tile icon={Sparkles} color="bg-amber-soft text-amber" label="AI notes to review" value={d.notes.filter((x) => x.source === "ai").length} hint={d.aiAvailable ? "AI drafting is on" : "AI is off. Built-in drafts are available."} />
      </div>
      {!d.canEdit ? <Card className="p-4 text-sm text-ink-2">Switch into a college (and confirm your sign-in code) to add or change content.</Card> : null}
      {message ? (
        <div role="status" className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-4 py-2 text-sm text-ink-2">
          <span>{message}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            aria-label="Dismiss message"
            className="rounded-md p-1 text-ink-3 hover:bg-surface hover:text-ink"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <div className="flex gap-2 border-b border-line @md:gap-5" role="tablist" aria-label="Studio sections">
        {(
          [
            ["sets", "Question sets"],
            ["notes", "Study notes"],
          ] as Array<[Tab, string]>
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn("flex items-center justify-center gap-1.5 border-b-2 px-1 py-3 text-xs font-semibold transition-colors @md:gap-2 @md:px-3 @md:text-sm", tab === id ? "border-brand text-brand" : "border-transparent text-ink-2 hover:text-brand")}>
            {id === "sets" ? <Layers size={16} aria-hidden /> : <BookOpen size={16} aria-hidden />}
            {label}
            <span className={cn("rounded-full px-2 py-0.5 text-xs tabular-nums", tab === id ? "bg-brand-soft" : "bg-surface-2")}>
              {id === "sets" ? d.sets.length : d.notes.length}
            </span>
          </button>
        ))}
      </div>
      {tab === "sets" ? <SetsPanel d={d} say={setMessage} /> : <NotesPanel d={d} say={setMessage} />}
    </div>
  );
}

function Tile({ icon: Icon, color, label, value, hint }: {
  icon: typeof BookOpen;
  color: string;
  label: string;
  value: number;
  hint: string;
}) {
  return (
    <Card className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 p-3 @2xl:grid-cols-[auto_1fr] @2xl:p-4">
      <span className={cn("row-span-2 grid size-10 place-items-center rounded-xl", color)}>
        <Icon size={20} aria-hidden />
      </span>
      <p className="text-sm font-medium text-ink-2">{label}</p>
      <p className="row-span-2 text-2xl font-semibold leading-tight tabular-nums text-ink @2xl:row-span-1">{value}</p>
      <p className="col-start-2 text-xs text-ink-3 @2xl:col-span-2 @2xl:col-start-1 @2xl:mt-1">{hint}</p>
    </Card>
  );
}

function useGenerate() {
  return useMutation({ mutationFn: (body: unknown) => apiFetch("/api/v1/prep-content/generate", GenerateResult, { method: "POST", body }) });
}
const errorText = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

function ViewToggle({ view, onChange }: { view: "list" | "grid"; onChange: (v: "list" | "grid") => void }) {
  return (
    <div className="inline-flex items-center rounded-lg border border-line bg-surface-2 p-0.5 shrink-0" role="group" aria-label="View format">
      <button
        type="button"
        onClick={() => onChange("list")}
        aria-pressed={view === "list"}
        title="List view"
        className={cn(
          "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
          view === "list" ? "bg-surface text-ink shadow-xs" : "text-ink-3 hover:text-ink"
        )}
      >
        <List className="size-3.5" />
        List
      </button>
      <button
        type="button"
        onClick={() => onChange("grid")}
        aria-pressed={view === "grid"}
        title="Grid view"
        className={cn(
          "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
          view === "grid" ? "bg-surface text-ink shadow-xs" : "text-ink-3 hover:text-ink"
        )}
      >
        <LayoutGrid className="size-3.5" />
        Grid
      </button>
    </div>
  );
}

function PaginationBar({
  total,
  page,
  pageSize,
  label,
  onPage,
  onPageSize,
}: {
  total: number;
  page: number;
  pageSize: number;
  label: string;
  onPage: (p: number) => void;
  onPageSize: (s: number) => void;
}) {
  if (total === 0) return null;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, totalPages);
  const start = (current - 1) * pageSize;
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-line p-4 text-xs text-ink-3 sm:flex-row">
      <div className="flex flex-wrap items-center gap-3">
        <span>
          Showing {start + 1}–{Math.min(start + pageSize, total)} of {total} {label}
        </span>
        <div className="flex items-center gap-1.5">
          <span>Per page:</span>
          <select
            aria-label={`${label} per page`}
            value={pageSize}
            onChange={(e) => {
              onPageSize(Number(e.target.value));
              onPage(1);
            }}
            className="rounded-lg border border-line bg-surface px-2 py-1 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-brand"
          >
            <option value={6}>6</option>
            <option value={12}>12</option>
            <option value={24}>24</option>
          </select>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className="mr-1 text-ink-3">
          Page {current} of {totalPages}
        </span>
        <Button variant="secondary" size="sm" disabled={current <= 1} onClick={() => onPage(Math.max(1, current - 1))} aria-label="Previous page">
          <ChevronLeft className="size-3.5" /> Prev
        </Button>
        <Button variant="secondary" size="sm" disabled={current >= totalPages} onClick={() => onPage(Math.min(totalPages, current + 1))} aria-label="Next page">
          Next <ChevronRight className="size-3.5" />
        </Button>
      </div>
    </div>
  );
}

/* ───────────────────────────── question sets ───────────────────────────── */
interface SetDraft {
  id: string | null;
  title: string;
  topicId: string;
  newTopic: string;
  examIds: string[];
  section: string;
  status: "Draft" | "Published";
  questions: Q[];
}
const NEW = "__new__";

function SetsPanel({ d, say }: { d: StudioOverview; say: (m: string | null) => void }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<SetDraft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [view, setView] = useState<"list" | "grid">("list");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);
  const save = useMutation({
    mutationFn: (x: SetDraft) =>
      apiFetch(x.id ? `/api/v1/prep-content/sets/${encodeURIComponent(x.id)}` : "/api/v1/prep-content/sets", StudioSet, {
        method: x.id ? "PUT" : "POST",
        body: { title: x.title, topicId: x.topicId === NEW ? null : x.topicId, newTopic: x.topicId === NEW ? x.newTopic : "", examIds: x.examIds, section: x.section, status: x.status, questions: x.questions },
      }),
    onSuccess: (r) => {
      setDraft(null);
      setErrors({});
      say(r.status === "Published" ? `Published “${r.title}”: ${r.questions.length} questions now reach students.` : `Saved “${r.title}” as a draft.`);
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.fields);
      say(errorText(e, "Could not save the set."));
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/prep-content/sets/${encodeURIComponent(id)}`, z.object({ ok: z.boolean() }), { method: "DELETE" }),
    onSuccess: () => {
      setDeleteTarget(null);
      say("Deleted.");
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => say(errorText(e, "Could not delete.")),
  });
  const examName = (id?: string) => (id ? d.exams.find((e) => e.id === id)?.name ?? id : "");

  const totalPages = Math.max(1, Math.ceil(d.sets.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const shownSets = d.sets.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  if (draft) return <SetEditor d={d} draft={draft} setDraft={setDraft} errors={errors} busy={save.isPending} onSave={() => save.mutate(draft)} onCancel={() => setDraft(null)} say={say} />;
  return (
    <>
    <Card>
      <CardHeader
        className="flex-wrap items-center border-b border-line p-4 @2xl:px-5"
        title="Question sets"
        subtitle="Choose a syllabus topic or add your own. Published sets appear in drills and mock exams."
        action={
          <div className="flex items-center gap-2">
            <ViewToggle view={view} onChange={setView} />
            {d.canEdit ? (
              <Button className="shrink-0" onClick={() => setDraft({ id: null, title: "", topicId: "", newTopic: "", examIds: [], section: "", status: "Published", questions: [blankQ()] })}>
                <Plus className="h-4 w-4" aria-hidden="true" /> New set
              </Button>
            ) : null}
          </div>
        }
      />
      <CardBody className="p-0!">
        {!d.sets.length ? (
          <div className="p-6">
            <EmptyState title="No question sets yet" body="Add previous-year-style questions for an exam, or a set for a topic your students find hard." />
          </div>
        ) : view === "grid" ? (
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {shownSets.map((x) => (
              <Card key={x.id} className="flex flex-col justify-between gap-4 p-4 transition-all hover:border-brand/40 hover:shadow-md">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                      <FileText size={18} aria-hidden />
                    </span>
                    <Badge tone={x.status === "Published" ? "teal" : "amber"}>{x.status}</Badge>
                  </div>
                  <p className="font-semibold text-ink line-clamp-2">{x.title}</p>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-2">
                    <span>{x.topicTitle}</span>
                    {x.section ? <span>· {x.section}</span> : null}
                    {x.examIds.map((e) => (
                      <Badge key={e} tone="brand" className="max-w-full whitespace-normal">{examName(e)}</Badge>
                    ))}
                  </div>
                  <p className="text-xs text-ink-3">{x.questions.length} {x.questions.length === 1 ? "question" : "questions"} · By {x.author}</p>
                </div>
                {d.canEdit ? (
                  <div className="flex justify-end gap-2 border-t border-line pt-3">
                    <Button size="sm" variant="secondary" aria-label={`Edit ${x.title}`} onClick={() => setDraft({ id: x.id, title: x.title, topicId: x.topicId, newTopic: x.topicId.startsWith("c-") ? x.topicTitle : "", examIds: x.examIds, section: x.section, status: x.status, questions: x.questions.map((q) => ({ prompt: q.prompt, options: [...q.options] as Q["options"], answer: q.answer, explanation: q.explanation })) })}>
                      <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
                    </Button>
                    <Button size="sm" variant="secondary" className="hover:bg-rose-soft" aria-label={`Delete ${x.title}`} onClick={() => setDeleteTarget({ id: x.id, title: x.title })}>
                      <Trash2 className="h-4 w-4 text-rose" aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {shownSets.map((x) => (
              <li key={x.id} className="grid items-center gap-3 p-4 transition-colors hover:bg-surface-2/40 @xl:grid-cols-[minmax(0,1fr)_auto] @xl:px-5">
                <div className="flex min-w-0 gap-3">
                  <span className="hidden size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand @md:grid">
                    <FileText size={19} aria-hidden />
                  </span>
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-ink">{x.title}</p>
                      <Badge tone={x.status === "Published" ? "teal" : "amber"}>{x.status}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-2">
                      <span>{x.topicTitle}</span>
                      {x.section ? <span>· {x.section}</span> : null}
                      {x.examIds.map((e) => (
                        <Badge key={e} tone="brand" className="max-w-full whitespace-normal">{examName(e)}</Badge>
                      ))}
                    </div>
                    <p className="text-xs text-ink-3">{x.questions.length} {x.questions.length === 1 ? "question" : "questions"} · By {x.author}</p>
                  </div>
                </div>
                {d.canEdit ? (
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="secondary" aria-label={`Edit ${x.title}`} onClick={() => setDraft({ id: x.id, title: x.title, topicId: x.topicId, newTopic: x.topicId.startsWith("c-") ? x.topicTitle : "", examIds: x.examIds, section: x.section, status: x.status, questions: x.questions.map((q) => ({ prompt: q.prompt, options: [...q.options] as Q["options"], answer: q.answer, explanation: q.explanation })) })}>
                      <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
                    </Button>
                    <Button size="sm" variant="secondary" className="hover:bg-rose-soft" aria-label={`Delete ${x.title}`} onClick={() => setDeleteTarget({ id: x.id, title: x.title })}>
                      <Trash2 className="h-4 w-4 text-rose" aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <PaginationBar total={d.sets.length} page={currentPage} pageSize={pageSize} label="question sets" onPage={setPage} onPageSize={setPageSize} />
      </CardBody>
    </Card>
    <ConfirmDelete
      open={Boolean(deleteTarget)}
      recordName={deleteTarget?.title ?? ""}
      singular="Question set"
      title="Delete this question set?"
      description="Are you sure? These questions will be removed from students' practice drills and mock tests."
      busy={remove.isPending}
      error={remove.error ? (remove.error instanceof ApiError ? remove.error.message : "Could not delete question set.") : null}
      onCancel={() => setDeleteTarget(null)}
      onConfirm={() => {
        if (deleteTarget) remove.mutate(deleteTarget.id);
      }}
    />
    </>
  );
}

function TopicSelect({ d, value, onChange, id, allowNew }: { d: StudioOverview; value: string; onChange: (v: string) => void; id: string; allowNew: boolean }) {
  const groups = useMemo(() => {
    const m = new Map<string, Array<{ id: string; title: string }>>();
    for (const t of d.topics) m.set(t.family, [...(m.get(t.family) ?? []), t]);
    return [...m.entries()];
  }, [d.topics]);
  return (
    <select id={id} className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose a topic…</option>
      {allowNew ? <option value={NEW}>+ A new topic for my college</option> : null}
      {groups.map(([family, topics]) => (
        <optgroup key={family} label={family}>
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function SetEditor({ d, draft, setDraft, errors, busy, onSave, onCancel, say }: { d: StudioOverview; draft: SetDraft; setDraft: (x: SetDraft) => void; errors: Record<string, string>; busy: boolean; onSave: () => void; onCancel: () => void; say: (m: string | null) => void }) {
  const gen = useGenerate();
  const [count, setCount] = useState(10);
  const [isTitleManual, setIsTitleManual] = useState(Boolean(draft.id && draft.title));
  const examName = (id?: string) => (id ? d.exams.find((e) => e.id === id)?.name ?? id : "");

  const sortedExams = useMemo(() => {
    const medIds = new Set(["neet-pg", "ini-cet", "fmge", "next-step1", "neet-ug"]);
    const engIds = new Set(["gate", "tnea", "jee-main"]);
    return [...d.exams].sort((a, b) => {
      if (d.stream === "medical") {
        const aM = medIds.has(a.id);
        const bM = medIds.has(b.id);
        if (aM && !bM) return -1;
        if (!aM && bM) return 1;
      } else if (d.stream === "engineering") {
        const aE = engIds.has(a.id);
        const bE = engIds.has(b.id);
        if (aE && !bE) return -1;
        if (!aE && bE) return 1;
      }
      return 0;
    });
  }, [d.exams, d.stream]);

  const currentTopicTitle = useMemo(() => {
    if (draft.topicId === NEW) return draft.newTopic.trim();
    return d.topics.find((t) => t.id === draft.topicId)?.title ?? "";
  }, [d.topics, draft.topicId, draft.newTopic]);

  const suggestedTitles = useMemo(() => {
    if (!currentTopicTitle) return [];
    const list = [
      `${currentTopicTitle} — Practice Set`,
      `${currentTopicTitle} — Mock Test & Solutions`,
      `${currentTopicTitle} — Previous Year Questions`,
    ];
    if (draft.examIds.length > 0) {
      const firstExam = d.exams.find((exam) => exam.id === draft.examIds[0])?.name ?? draft.examIds[0];
      list.unshift(`${firstExam} · ${currentTopicTitle} Practice`);
    }
    return list;
  }, [currentTopicTitle, draft.examIds, d.exams]);

  const handleTopicChange = (newTopicId: string) => {
    const topicObj = d.topics.find((t) => t.id === newTopicId);
    const topicTitle = topicObj?.title ?? (newTopicId === NEW ? draft.newTopic : "");

    if (topicTitle && (!draft.title || !isTitleManual)) {
      const defaultTitle = draft.examIds.length > 0
        ? `${examName(draft.examIds[0])} · ${topicTitle} Practice`
        : `${topicTitle} — Practice Set`;
      setDraft({
        ...draft,
        topicId: newTopicId,
        title: defaultTitle,
      });
    } else {
      set("topicId", newTopicId);
    }
  };

  const handleNewTopicChange = (val: string) => {
    if (!isTitleManual || !draft.title) {
      const clean = val.trim();
      const defaultTitle = clean
        ? (draft.examIds.length > 0
            ? `${examName(draft.examIds[0])} · ${clean} Practice`
            : `${clean} — Practice Set`)
        : draft.title;
      setDraft({
        ...draft,
        newTopic: val,
        title: defaultTitle,
      });
    } else {
      set("newTopic", val);
    }
  };
  const set = <K extends keyof SetDraft>(k: K, v: SetDraft[K]) => setDraft({ ...draft, [k]: v });
  const sections = [...new Set(d.exams.filter((e) => draft.examIds.includes(e.id)).flatMap((e) => e.sections))];
  const setQ = (i: number, q: Q) => set("questions", draft.questions.map((x, j) => (j === i ? q : x)));
  const isNew = draft.topicId === NEW;
  const isCustom = isNew || draft.topicId.startsWith("c-");
  const draftQuestions = () => {
    say(null);
    gen.mutate(
      { kind: "questions", topicId: isNew || !draft.topicId ? null : draft.topicId, topicTitle: isNew ? draft.newTopic : "", count },
      {
        onSuccess: (r) => {
          const add = (r.questions ?? []).map((q) => ({ prompt: q.prompt, options: [...q.options] as Q["options"], answer: q.answer, explanation: q.explanation }));
          const keep = draft.questions.filter((q) => q.prompt.trim());
          setDraft({ ...draft, questions: [...keep, ...add].slice(0, MAX_SET_QUESTIONS) });
          say(r.message);
        },
        onError: (e) => say(errorText(e, "Could not draft questions.")),
      }
    );
  };
  return (
    <Card>
      <CardHeader title={draft.id ? "Edit question set" : "New question set"} subtitle="Every question needs four different options and one correct answer. Check AI drafts before publishing." />
      <CardBody>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            onSave();
          }}
        >
          <div className="grid gap-4 @2xl:grid-cols-2">
            <Field label="Topic *" htmlFor="set-topic" error={errors.topicId} hint="Choose a syllabus topic or add a custom one">
              <TopicSelect d={d} id="set-topic" value={draft.topicId} onChange={handleTopicChange} allowNew />
            </Field>
            <Field label="Set title *" htmlFor="set-title" error={errors.title} hint="Title displayed to students in their Prep Hub">
              <input
                id="set-title"
                className={inputClass}
                maxLength={120}
                placeholder="e.g. Indian Polity & Constitution — Practice Set"
                value={draft.title}
                onChange={(e) => {
                  set("title", e.target.value);
                  setIsTitleManual(true);
                }}
                required
              />
              {suggestedTitles.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-ink-3">Title suggestions:</span>
                  {suggestedTitles.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        set("title", st);
                        setIsTitleManual(true);
                      }}
                      className={cn(
                        "rounded-md border px-2 py-0.5 text-xs transition-colors",
                        draft.title === st
                          ? "border-brand bg-brand/10 font-medium text-brand"
                          : "border-line bg-surface-2 text-ink-2 hover:border-brand/40 hover:text-ink"
                      )}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              )}
            </Field>
            {isNew ? (
              <Field label="New topic name" htmlFor="set-new" error={errors.newTopic} hint="It is added to the syllabus of the exam section you choose below.">
                <input id="set-new" className={inputClass} maxLength={80} placeholder="e.g. Government schemes 2026" value={draft.newTopic} onChange={(e) => handleNewTopicChange(e.target.value)} />
              </Field>
            ) : null}
            <Field label={isCustom ? "Exam section (required for new & custom topics)" : "Exam section (optional)"} htmlFor="set-section" error={errors.section}>
              <select id="set-section" className={inputClass} value={draft.section} onChange={(e) => set("section", e.target.value)} disabled={!sections.length}>
                <option value="">{sections.length ? "Choose a section…" : "Pick an exam first"}</option>
                {sections.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
          </div>
          <fieldset>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-sm font-medium text-ink">Exams (up to 10)</span>
              {d.stream === "medical" && (
                <span className="text-xs font-medium text-teal-600 bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200">
                  Medical Exams Prioritised (NEET-PG, INI-CET, FMGE, NExT)
                </span>
              )}
            </div>
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
              {sortedExams.map((e) => {
                const on = draft.examIds.includes(e.id);
                return (
                  <button type="button" key={e.id} aria-pressed={on} onClick={() => setDraft({ ...draft, examIds: on ? draft.examIds.filter((x) => x !== e.id) : [...draft.examIds, e.id].slice(0, 10), section: "" })} className={cn("rounded-full px-2.5 py-1 text-xs", on ? "bg-brand text-white" : "bg-surface-2 text-ink-2 hover:bg-line")}>
                    {e.name}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-brand/15 bg-brand-soft/40 p-4">
            <Field label="How many to draft" htmlFor="gen-count">
              <input id="gen-count" type="number" min={3} max={20} className={cn(inputClass, "w-24")} value={count} onChange={(e) => setCount(Math.max(3, Math.min(20, Number(e.target.value) || 10)))} />
            </Field>
            <Button type="button" variant="secondary" onClick={draftQuestions} disabled={gen.isPending || (!draft.topicId || (isNew && draft.newTopic.trim().length < 3))}>
              {gen.isPending ? <Spinner /> : d.aiAvailable ? <Sparkles className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />} {d.aiAvailable ? "Draft with AI" : "Add from question bank"}
            </Button>
            <p className="text-xs text-ink-3">{d.aiAvailable ? "The AI writes a draft for you to check and edit." : "AI drafting is off: built-in topics can start from their question bank."}</p>
          </div>

          {errors.questions ? <p className="text-sm text-rose">{errors.questions}</p> : null}
          <ol className="space-y-3">
            {draft.questions.map((q, i) => (
              <li key={i} className="rounded-xl border border-line bg-surface-2/40 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium text-ink">Question {i + 1}</span>
                  <Button type="button" size="sm" variant="ghost" aria-label={`Remove question ${i + 1}`} onClick={() => set("questions", draft.questions.filter((_, j) => j !== i))} disabled={draft.questions.length === 1}>
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
                <textarea aria-label={`Question ${i + 1}`} className={cn(inputClass, "min-h-16")} maxLength={600} value={q.prompt} onChange={(e) => setQ(i, { ...q, prompt: e.target.value })} placeholder="Question text" />
                <div className="mt-3 grid gap-3 @2xl:grid-cols-2">
                  {q.options.map((o, k) => (
                    <label key={k} className="flex min-w-0 items-center gap-2 rounded-lg has-checked:ring-2 has-checked:ring-teal/40">
                      <input type="radio" name={`ans-${i}`} checked={q.answer === k} onChange={() => setQ(i, { ...q, answer: k })} aria-label={`Option ${LETTERS[k]} is correct for question ${i + 1}`} />
                      <span className="w-4 text-xs font-semibold text-ink-3">{LETTERS[k]}</span>
                      <input
                        className={inputClass}
                        maxLength={300}
                        value={o}
                        aria-label={`Question ${i + 1} option ${LETTERS[k]}`}
                        onChange={(e) => {
                          const opts = [...q.options] as Q["options"];
                          opts[k] = e.target.value;
                          setQ(i, { ...q, options: opts });
                        }}
                      />
                    </label>
                  ))}
                </div>
                <input aria-label={`Explanation for question ${i + 1}`} className={cn(inputClass, "mt-2")} maxLength={600} value={q.explanation} onChange={(e) => setQ(i, { ...q, explanation: e.target.value })} placeholder="Explanation shown after the test (recommended)" />
              </li>
            ))}
          </ol>
          <Button type="button" variant="secondary" size="sm" onClick={() => set("questions", [...draft.questions, blankQ()].slice(0, MAX_SET_QUESTIONS))} disabled={draft.questions.length >= MAX_SET_QUESTIONS}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add a question
          </Button>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <label className="flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-2 text-sm font-medium text-brand">
              <input type="checkbox" className="size-4 accent-brand" checked={draft.status === "Published"} onChange={(e) => set("status", e.target.checked ? "Published" : "Draft")} /> Publish to students
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={onCancel}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? <Spinner /> : null} {draft.status === "Published" ? "Publish" : "Save draft"}
              </Button>
            </div>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

/* ───────────────────────────── study notes ───────────────────────────── */
interface NoteDraft {
  topicId: string;
  status: "Draft" | "Published";
  summary: string;
  keyPoints: string;
  formulas: string;
  problem: string;
  solution: string;
  mistakes: string;
  tips: string;
}
const lines = (s: string) =>
  s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
const toDraft = (topicId: string, n: NoteContent, status: "Draft" | "Published" = "Published"): NoteDraft => ({ topicId, status, summary: n.summary, keyPoints: n.keyPoints.join("\n"), formulas: n.formulas.join("\n"), problem: n.example?.problem ?? "", solution: n.example?.solution ?? "", mistakes: n.mistakes.join("\n"), tips: n.tips.join("\n") });

function NotesPanel({ d, say }: { d: StudioOverview; say: (m: string | null) => void }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [view, setView] = useState<"list" | "grid">("list");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);
  const gen = useGenerate();
  const save = useMutation({
    mutationFn: (x: NoteDraft) =>
      apiFetch("/api/v1/prep-content/notes", StudioNote, {
        method: "POST",
        body: { topicId: x.topicId, status: x.status, summary: x.summary, keyPoints: lines(x.keyPoints), formulas: lines(x.formulas), example: x.problem.trim() && x.solution.trim() ? { problem: x.problem, solution: x.solution } : null, mistakes: lines(x.mistakes), tips: lines(x.tips) },
      }),
    onSuccess: (r) => {
      setDraft(null);
      setErrors({});
      say(r.status === "Published" ? `Published notes for ${r.topicTitle}. Students now see them as faculty notes.` : `Saved notes for ${r.topicTitle} as a draft.`);
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.fields);
      say(errorText(e, "Could not save the notes."));
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/prep-content/notes/${encodeURIComponent(id)}`, z.object({ ok: z.boolean() }), { method: "DELETE" }),
    onSuccess: () => {
      setDeleteTarget(null);
      say("Deleted. Students see the built-in notes again.");
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => say(errorText(e, "Could not delete notes.")),
  });
  const startFrom = (topicId: string) =>
    gen.mutate(
      { kind: "notes", topicId },
      {
        onSuccess: (r) => {
          if (r.notes) setDraft(toDraft(topicId, r.notes));
          say(r.message);
        },
        onError: (e) => say(errorText(e, "Could not draft notes.")),
      }
    );

  if (draft) {
    const f = <K extends keyof NoteDraft>(k: K, v: NoteDraft[K]) => setDraft({ ...draft, [k]: v });
    const area = (k: "keyPoints" | "formulas" | "mistakes" | "tips", label: string, hint: string) => (
      <Field label={label} htmlFor={`n-${k}`} error={errors[k]} hint={hint}>
        <textarea id={`n-${k}`} className={cn(inputClass, "min-h-24")} value={draft[k]} onChange={(e) => f(k, e.target.value)} />
      </Field>
    );
    return (
      <Card>
        <CardHeader title={`Study notes: ${d.topics.find((t) => t.id === draft.topicId)?.title ?? draft.topicId}`} subtitle="Plain text. One item per line in the lists. Saving replaces any earlier notes for this topic." />
        <CardBody>
          <form
            className="grid gap-4 @2xl:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate(draft);
            }}
          >
            <div className="@2xl:col-span-2">
              <Field label={`Overview (${draft.summary.length}/1200)`} htmlFor="n-summary" error={errors.summary}>
                <textarea id="n-summary" className={cn(inputClass, "min-h-20")} maxLength={1200} value={draft.summary} onChange={(e) => f("summary", e.target.value)} required />
              </Field>
            </div>
            {area("keyPoints", "Key points", "One per line, up to 15")}
            {area("formulas", "Formulas & rules", "One per line (leave empty for fact topics)")}
            <Field label="Worked example: problem" htmlFor="n-problem">
              <textarea id="n-problem" className={cn(inputClass, "min-h-20")} maxLength={600} value={draft.problem} onChange={(e) => f("problem", e.target.value)} />
            </Field>
            <Field label="Worked example: solution" htmlFor="n-solution">
              <textarea id="n-solution" className={cn(inputClass, "min-h-20")} maxLength={1200} value={draft.solution} onChange={(e) => f("solution", e.target.value)} />
            </Field>
            {area("mistakes", "Common mistakes", "One per line")}
            {area("tips", "Exam tips", "One per line")}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 @2xl:col-span-2">
              <label className="flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-2 text-sm font-medium text-brand">
                <input type="checkbox" className="size-4 accent-brand" checked={draft.status === "Published"} onChange={(e) => f("status", e.target.checked ? "Published" : "Draft")} /> Publish to students
              </label>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={save.isPending}>
                  {save.isPending ? <Spinner /> : null} {draft.status === "Published" ? "Publish notes" : "Save draft"}
                </Button>
              </div>
            </div>
          </form>
        </CardBody>
      </Card>
    );
  }

  const notesTotalPages = Math.max(1, Math.ceil(d.notes.length / pageSize));
  const notesCurrentPage = Math.min(page, notesTotalPages);
  const shownNotes = d.notes.slice((notesCurrentPage - 1) * pageSize, notesCurrentPage * pageSize);

  return (
    <div className="space-y-4">
      {d.canEdit ? <NewNote d={d} busy={gen.isPending} onStart={startFrom} /> : null}
      <Card>
        <CardHeader
          className="flex-wrap items-center border-b border-line p-4 @2xl:px-5"
          title="College study notes"
          subtitle="Faculty notes replace built-in or AI notes for the same topic. Review AI notes before approving them."
          action={<ViewToggle view={view} onChange={setView} />}
        />
        <CardBody className="p-0!">
          {!d.notes.length ? (
            <div className="p-6">
              <EmptyState title="No notes yet" body="Students see built-in notes until you or the AI add notes for a topic." />
            </div>
          ) : view === "grid" ? (
            <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {shownNotes.map((n) => (
                <Card key={n.id} className="flex flex-col justify-between gap-4 p-4 transition-all hover:border-brand/40 hover:shadow-md">
                  <div className="space-y-2">
                    <p className="flex items-start gap-2 font-semibold text-ink">
                      <NotebookPen size={18} aria-hidden className="mt-0.5 shrink-0 text-brand" />
                      <span className="line-clamp-2">{n.topicTitle}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
                      {n.source === "ai" ? (
                        <Badge tone="amber">
                          <Bot className="h-3.5 w-3.5" aria-hidden="true" /> AI draft for review
                        </Badge>
                      ) : (
                        <Badge tone="teal">Faculty</Badge>
                      )}
                      <Badge tone={n.status === "Published" ? "teal" : "neutral"}>{n.status}</Badge>
                      <span>{n.keyPoints.length} {n.keyPoints.length === 1 ? "key point" : "key points"}</span>
                    </div>
                    {n.source === "faculty" ? <p className="text-xs text-ink-3">By {n.author}</p> : null}
                    <p className="line-clamp-3 text-sm text-ink-2">{n.summary}</p>
                  </div>
                  {d.canEdit ? (
                    <div className="flex justify-end gap-2 border-t border-line pt-3">
                      <Button size="sm" variant={n.source === "ai" ? "primary" : "secondary"} onClick={() => setDraft(toDraft(n.topicId, n, n.status))}>
                        {n.source === "ai" ? "Review" : <Pencil className="h-4 w-4" aria-label={`Edit notes for ${n.topicTitle}`} />}
                      </Button>
                      <Button size="sm" variant="secondary" className="hover:bg-rose-soft" aria-label={`Delete notes for ${n.topicTitle}`} onClick={() => setDeleteTarget({ id: n.id, title: n.topicTitle })}>
                        <Trash2 className="h-4 w-4 text-rose" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : null}
                </Card>
              ))}
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {shownNotes.map((n) => (
                <li key={n.id} className="grid items-center gap-3 p-4 transition-colors hover:bg-surface-2/40 @xl:grid-cols-[minmax(0,1fr)_auto] @xl:px-5">
                  <div className="min-w-0">
                    <p className="flex items-start gap-2 font-semibold text-ink"><NotebookPen size={18} aria-hidden className="mt-0.5 shrink-0 text-brand" />{n.topicTitle}</p>
                    <div className="my-2 flex flex-wrap items-center gap-2 text-xs text-ink-3">
                      {n.source === "ai" ? (
                        <Badge tone="amber">
                          <Bot className="h-3.5 w-3.5" aria-hidden="true" /> AI draft for review
                        </Badge>
                      ) : (
                        <Badge tone="teal">Faculty</Badge>
                      )}
                      <Badge tone={n.status === "Published" ? "teal" : "neutral"}>{n.status}</Badge>
                      <span>{n.keyPoints.length} {n.keyPoints.length === 1 ? "key point" : "key points"}</span>
                      {n.source === "faculty" ? <span>By {n.author}</span> : null}
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm text-ink-2">{n.summary}</p>
                  </div>
                  {d.canEdit ? (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant={n.source === "ai" ? "primary" : "secondary"} onClick={() => setDraft(toDraft(n.topicId, n, n.status))}>
                        {n.source === "ai" ? "Review" : <Pencil className="h-4 w-4" aria-label={`Edit notes for ${n.topicTitle}`} />}
                      </Button>
                      <Button size="sm" variant="secondary" className="hover:bg-rose-soft" aria-label={`Delete notes for ${n.topicTitle}`} onClick={() => setDeleteTarget({ id: n.id, title: n.topicTitle })}>
                        <Trash2 className="h-4 w-4 text-rose" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <PaginationBar total={d.notes.length} page={notesCurrentPage} pageSize={pageSize} label="study notes" onPage={setPage} onPageSize={setPageSize} />
        </CardBody>
      </Card>
      <ConfirmDelete
        open={Boolean(deleteTarget)}
        recordName={deleteTarget?.title ? `Study notes: ${deleteTarget.title}` : ""}
        singular="Study note"
        title="Delete study notes?"
        description="Are you sure you want to delete these notes? Students will see the default study material instead."
        busy={remove.isPending}
        error={remove.error ? (remove.error instanceof ApiError ? remove.error.message : "Could not delete study notes.") : null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) remove.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}

function NewNote({ d, busy, onStart }: { d: StudioOverview; busy: boolean; onStart: (topicId: string) => void }) {
  const [topic, setTopic] = useState("");
  const selectedTopic = d.topics.find((t) => t.id === topic);
  return (
    <Card className="flex flex-col gap-3 border-brand/20 bg-brand-soft/30 p-4 @2xl:flex-row @2xl:items-end">
      <div className="min-w-0 flex-1">
        <Field label="Write notes for a topic" htmlFor="note-topic">
          <TopicSelect d={d} id="note-topic" value={topic} onChange={setTopic} allowNew={false} />
        </Field>
        {selectedTopic ? (
          <p className="mt-1.5 text-xs text-ink-3">
            Note title will be: <span className="font-semibold text-brand">Study notes: {selectedTopic.title}</span> ({selectedTopic.family})
          </p>
        ) : null}
      </div>
      <Button onClick={() => onStart(topic)} disabled={!topic || busy}>
        {busy ? <Spinner /> : d.aiAvailable ? <Sparkles className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />} {d.aiAvailable ? "Start from an AI draft" : "Start from the built-in notes"}
      </Button>
    </Card>
  );
}
