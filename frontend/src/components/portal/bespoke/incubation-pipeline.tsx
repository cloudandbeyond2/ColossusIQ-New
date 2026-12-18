"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type DragEvent } from "react";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import {
  INCUBATION_DOMAINS,
  INCUBATION_STAGES,
  IncubationPipelineOverview,
  PipelineVenture,
  type CreateVentureInput,
  type IncubationStage,
  type ReviewVentureInput,
} from "@/lib/api/incubation-schemas";
import { MentorNetworkOverview } from "@/lib/api/mentor-network-schemas";
import type { Role } from "@/lib/auth/roles";
import { downloadCsv } from "@/lib/csv";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Badge, Button, Card, EmptyState, Field, inputClass, toneBar, toneClasses } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { domainTone, isReviewed, REVIEW_VERDICTS, VENTURE_STAGE_META, verdictTone } from "./incubation-kit";
import {
  ConfirmDialog,
  DetailList,
  dialogBodyClass,
  dialogFooterClass,
  drawerBodyClass,
  drawerFooterClass,
  errorText,
  FilterChip,
  FilterSelect,
  FormDialog,
  FormError,
  FormSection,
  Glance,
  LinkChip,
  PersonAvatar,
  ScoreMeter,
  SearchField,
  shortDate,
  StageStepper,
  StatTile,
  Toast,
  useToast,
  ViewToggle,
} from "./portal-kit";

type View = "table" | "board";
type StageFilter = "All" | IncubationStage;

const VIEWS = [
  { id: "table", label: "Table view", icon: "list" },
  { id: "board", label: "Board view", icon: "square-kanban" },
] as const;

export function IncubationPipelineModule({ role: _role }: { role?: Role }) {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [pickedCohort, setPickedCohort] = useState("");
  const [search, setSearch] = useState("");
  const [domain, setDomain] = useState("All");
  const [stage, setStage] = useState<StageFilter>("All");
  const [view, setView] = useState<View>("table");
  const [dropTarget, setDropTarget] = useState<IncubationStage | null>(null);

  const [adding, setAdding] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["incubation-pipeline", pickedCohort],
    queryFn: () => apiFetch(`/api/v1/incubation-pipeline?cohort=${encodeURIComponent(pickedCohort)}`, IncubationPipelineOverview),
  });
  // Mentor names for the "Assigned mentor" suggestions in the forms.
  const mentors = useQuery({
    queryKey: ["incubation-mentors"],
    queryFn: () => apiFetch("/api/v1/incubation/mentors", MentorNetworkOverview),
    staleTime: 60_000,
  });
  // The server picks the cohort when none is chosen yet (the newest one with ventures).
  const cohort = query.data?.cohort ?? pickedCohort;

  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: ["incubation-pipeline"] });
    void qc.invalidateQueries({ queryKey: ["home", "incubation"] });
  };

  const createMutation = useMutation({
    mutationFn: (body: CreateVentureInput) => apiFetch("/api/v1/incubation-pipeline/ventures", PipelineVenture, { method: "POST", body }),
    onSuccess: (v) => {
      refreshAll();
      setAdding(false);
      show(`${v.name} was added to the pipeline at ${v.stage}.`);
    },
  });

  const stageMutation = useMutation({
    mutationFn: ({ id, stage: next }: { id: string; stage: IncubationStage }) =>
      apiFetch(`/api/v1/incubation-pipeline/ventures/${encodeURIComponent(id)}/stage`, PipelineVenture, { method: "PATCH", body: { stage: next } }),
    onSuccess: (v) => {
      refreshAll();
      show(`${v.name} moved to ${v.stage}.`);
    },
    onError: (err) => show(errorText(err, "The stage could not be changed."), "error"),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, review }: { id: string; review: ReviewVentureInput }) =>
      apiFetch(`/api/v1/incubation-pipeline/ventures/${encodeURIComponent(id)}/review`, PipelineVenture, { method: "POST", body: review }),
    onSuccess: (v) => {
      refreshAll();
      void qc.invalidateQueries({ queryKey: ["incubation-mentors"] });
      setReviewId(null);
      show(`Panel review saved for ${v.name}: ${v.reviewVerdict ?? "recorded"}.`);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/incubation-pipeline/ventures/${encodeURIComponent(id)}`, z.object({ ok: z.boolean() }), { method: "DELETE" }),
    onSuccess: () => {
      refreshAll();
      setRemoveId(null);
      setPreviewId(null);
      show("The venture was removed from the pipeline.");
    },
    onError: (err) => show(errorText(err, "The venture could not be removed."), "error"),
  });

  const all = useMemo(() => query.data?.ventures ?? [], [query.data?.ventures]);

  // Search and domain narrow every view; the stage filter applies to the table (the board always shows every stage).
  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((v) => {
      if (domain !== "All" && v.domain !== domain) return false;
      if (!q) return true;
      return [v.name, v.tagline, v.leadFounder, v.department, v.mentorName, ...v.founders].some((s) => s.toLowerCase().includes(q));
    });
  }, [all, search, domain]);
  const rows = stage === "All" ? searched : searched.filter((v) => v.stage === stage);
  const stageCount = (st: IncubationStage) => searched.filter((v) => v.stage === st).length;

  const preview = all.find((v) => v.id === previewId) ?? null;
  const reviewing = all.find((v) => v.id === reviewId) ?? null;
  const removing = all.find((v) => v.id === removeId) ?? null;
  const mentorNames = (mentors.data?.mentors ?? []).map((m) => m.name);

  const resetFilters = () => {
    setSearch("");
    setDomain("All");
    setStage("All");
  };

  const moveTo = (v: PipelineVenture, next: IncubationStage) => {
    if (v.stage === next) return;
    stageMutation.mutate({ id: v.id, stage: next });
  };

  const onDrop = (e: DragEvent, next: IncubationStage) => {
    e.preventDefault();
    setDropTarget(null);
    const v = all.find((x) => x.id === e.dataTransfer.getData("text/plain"));
    if (v) moveTo(v, next);
  };

  const exportCsv = () => {
    if (!rows.length) return;
    downloadCsv(`incubation-pipeline-${cohort.replace(/\s+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Venture Name", "Tagline", "Domain", "Stage", "Readiness Score", "Lead Founder", "Lead Email", "Department", "Assigned Mentor", "Seed Grant", "Review Verdict"],
      ...rows.map((v) => [v.name, v.tagline, v.domain, v.stage, v.readinessScore, v.leadFounder, v.leadEmail, v.department, v.mentorName, v.grantAmount, v.reviewVerdict || "Pending"]),
    ]);
    show(`Downloaded ${rows.length} venture${rows.length === 1 ? "" : "s"} as CSV.`);
  };

  if (query.isPending) return <TemplateSkeleton />;
  if (query.isError) return <LoadError error={query.error} onRetry={() => void query.refetch()} />;

  const { totalVentures, inReviewCount, incubatedCount, seedGrantsTotal, totalMentors, availableCohorts } = query.data;
  const filtered = Boolean(search || domain !== "All" || stage !== "All");

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />
      <datalist id="pipeline-mentor-names">
        {mentorNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      {/* Overview */}
      <section aria-label="Pipeline overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-5">
        <StatTile label="Ventures in cohort" value={totalVentures} note={cohort || "All cohorts"} tone="brand" icon="rocket" onClick={resetFilters} active={!filtered} />
        <StatTile
          label="Awaiting panel review"
          value={inReviewCount}
          note={inReviewCount ? "Waiting for a decision" : "Nothing waiting"}
          tone="rose"
          icon="gavel"
          onClick={() => setStage(stage === "Incubation Review" ? "All" : "Incubation Review")}
          active={stage === "Incubation Review"}
        />
        <StatTile
          label="Incubated"
          value={incubatedCount}
          note="Admitted to the cell"
          tone="teal"
          icon="rocket-lunch"
          onClick={() => setStage(stage === "Incubated" ? "All" : "Incubated")}
          active={stage === "Incubated"}
        />
        <StatTile label="Seed grants" value={seedGrantsTotal} note="Approved across ventures" tone="gold" icon="hand-holding-usd" />
        <StatTile label="Mentors" value={totalMentors} note="Faculty and industry network" tone="sky" icon="handshake" href="/incubation/mentors" />
      </section>

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <label htmlFor="pl-cohort" className="sr-only">
                Cohort
              </label>
              <span className="relative">
                <Fi name="calendar" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-ink-3" />
                <select id="pl-cohort" value={cohort} onChange={(e) => setPickedCohort(e.target.value)} className={cn(inputClass, "h-10 w-auto! py-0 pl-8! text-sm font-medium")}>
                  {availableCohorts.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </span>
              <SearchField id="pl-search" label="Search ventures" value={search} onChange={setSearch} placeholder="Search venture, founder, mentor or department…" className="flex-[1_1_16rem] @4xl:w-80 @4xl:flex-none" />
              <FilterSelect id="pl-domain" label="Domain" value={domain} onChange={setDomain} allLabel="All domains" options={INCUBATION_DOMAINS} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ViewToggle value={view} onChange={setView} options={VIEWS} />
              <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!rows.length}>
                <Fi name="download" /> Export CSV
              </Button>
              <Button size="sm" onClick={() => setAdding(true)}>
                <Fi name="plus" /> Add venture
              </Button>
            </div>
          </div>

          {view === "table" ? (
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Filter by stage">
                <button type="button" role="tab" aria-selected={stage === "All"} onClick={() => setStage("All")}>
                  All stages <span className="p-count">{searched.length}</span>
                </button>
                {INCUBATION_STAGES.map((st) => (
                  <button key={st} type="button" role="tab" aria-selected={stage === st} onClick={() => setStage(st)}>
                    {VENTURE_STAGE_META[st].short} <span className="p-count">{stageCount(st)}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-ink-3">
              <Fi name="info" /> Drag a card to another column to move the venture, or use the stage menu on the card.
            </p>
          )}

          {search || domain !== "All" ? (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
              {search ? <FilterChip label={`“${search}”`} onRemove={() => setSearch("")} /> : null}
              {domain !== "All" ? <FilterChip label={domain} onRemove={() => setDomain("All")} /> : null}
              <button type="button" onClick={resetFilters} className="ml-1 text-xs font-medium text-brand hover:underline">
                Clear all
              </button>
            </div>
          ) : null}
        </div>

        {/* Content */}
        {all.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={`No ventures in ${cohort || "this cohort"} yet`}
              body="Register a student venture to start tracking it from idea through validation, MVP, mentorship and the incubation review."
              action={
                <Button onClick={() => setAdding(true)}>
                  <Fi name="plus" /> Add venture
                </Button>
              }
            />
          </div>
        ) : view === "board" ? (
          <div className="overflow-x-auto p-3 sm:p-4">
            <div className="grid auto-cols-[minmax(16rem,1fr)] grid-flow-col gap-3">
              {INCUBATION_STAGES.map((st) => {
                const items = searched.filter((v) => v.stage === st);
                const meta = VENTURE_STAGE_META[st];
                return (
                  <section
                    key={st}
                    aria-label={`${st}: ${items.length}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dropTarget !== st) setDropTarget(st);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTarget(null);
                    }}
                    onDrop={(e) => onDrop(e, st)}
                    className={cn("flex min-h-72 flex-col rounded-xl border bg-surface-2/40 transition-colors", dropTarget === st ? "border-brand bg-brand-soft/40" : "border-line")}
                  >
                    <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-2.5">
                      <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
                        <span className={cn("grid size-6 shrink-0 place-items-center rounded-md text-xs", toneClasses[meta.tone])}>
                          <Fi name={meta.icon} />
                        </span>
                        <span className="truncate">{st}</span>
                      </span>
                      <Badge tone="neutral">{items.length}</Badge>
                    </header>
                    <ul className="flex-1 space-y-2 p-2">
                      {items.length === 0 ? (
                        <li className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-xs text-ink-3">Drop a venture here</li>
                      ) : (
                        items.map((v) => (
                          <li
                            key={v.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData("text/plain", v.id);
                              e.dataTransfer.effectAllowed = "move";
                            }}
                            onDragEnd={() => setDropTarget(null)}
                            className="group cursor-grab rounded-lg border border-line bg-surface p-3 shadow-xs transition-shadow hover:shadow-md active:cursor-grabbing"
                          >
                            <div className="flex items-start gap-2.5">
                              <PersonAvatar name={v.name} size="sm" />
                              <div className="min-w-0 flex-1">
                                <button type="button" onClick={() => setPreviewId(v.id)} className="block max-w-full truncate text-left text-sm font-medium text-ink hover:text-brand">
                                  {v.name}
                                </button>
                                <p className="truncate text-xs text-ink-3">{v.leadFounder}</p>
                              </div>
                              <Fi name="grip-dots-vertical" className="mt-1 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
                            </div>
                            <p className="mt-2 line-clamp-2 text-xs leading-5 text-ink-2">{v.tagline}</p>
                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                              <Badge tone={domainTone(v.domain)}>{v.domain}</Badge>
                              {isReviewed(v.reviewVerdict) ? <Badge tone={verdictTone(v.reviewVerdict)}>{v.reviewVerdict}</Badge> : null}
                            </div>
                            <ScoreMeter value={v.readinessScore} className="mt-2.5" label={`${v.name} readiness`} />
                            <label htmlFor={`mv-${v.id}`} className="sr-only">
                              Move {v.name} to stage
                            </label>
                            <select id={`mv-${v.id}`} value={v.stage} onChange={(e) => moveTo(v, e.target.value as IncubationStage)} className={cn(inputClass, "mt-2.5 h-8 py-0 text-xs")}>
                              {INCUBATION_STAGES.map((x) => (
                                <option key={x} value={x}>
                                  {x}
                                </option>
                              ))}
                            </select>
                          </li>
                        ))
                      )}
                    </ul>
                  </section>
                );
              })}
            </div>
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No ventures match"
              body="Try another stage, domain or search term."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  <Fi name="rotate-left" /> Reset filters
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto @3xl:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3">Venture</th>
                    <th scope="col" className="px-4 py-3">Stage</th>
                    <th scope="col" className="px-4 py-3">Readiness</th>
                    <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Lead founder</th>
                    <th scope="col" className="hidden px-4 py-3 @6xl:table-cell">Mentor</th>
                    <th scope="col" className="px-4 py-3">Panel review</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-3">
                        <div className="flex min-w-56 max-w-80 items-center gap-3">
                          <PersonAvatar name={v.name} size="sm" />
                          <div className="min-w-0">
                            <button type="button" onClick={() => setPreviewId(v.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                              {v.name}
                            </button>
                            <p className="truncate text-xs text-ink-3" title={v.tagline}>
                              <span className={cn("mr-1 inline-block size-1.5 rounded-full align-middle", toneBar[domainTone(v.domain)])} aria-hidden />
                              {v.domain} · {v.tagline}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StagePill value={v.stage} onChange={(next) => moveTo(v, next)} label={`Stage for ${v.name}`} />
                      </td>
                      <td className="px-4 py-3">
                        <ScoreMeter value={v.readinessScore} label={`${v.name} readiness`} />
                      </td>
                      <td className="hidden px-4 py-3 @5xl:table-cell">
                        <p className="max-w-44 truncate text-ink">
                          {v.leadFounder}
                          {v.founders.length > 1 ? <span className="text-ink-3"> +{v.founders.length - 1}</span> : null}
                        </p>
                        <p className="max-w-44 truncate text-xs text-ink-3">{v.department}</p>
                      </td>
                      <td className="hidden px-4 py-3 @6xl:table-cell">
                        {v.mentorName && v.mentorName !== "Unassigned" ? <span className="block max-w-40 truncate text-ink-2">{v.mentorName}</span> : <Badge tone="amber">Unassigned</Badge>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {isReviewed(v.reviewVerdict) ? (
                          <span className="flex flex-col items-start gap-1">
                            <Badge tone={verdictTone(v.reviewVerdict)}>{v.reviewVerdict}</Badge>
                            {v.reviewScore !== undefined ? <span className="text-xs tabular-nums text-ink-3">Score {v.reviewScore}/100</span> : null}
                          </span>
                        ) : (
                          <span className="text-xs text-ink-3">Not reviewed</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" className="p-icon-action" onClick={() => setPreviewId(v.id)} aria-label={`Preview ${v.name}`} title="Preview">
                            <Fi name="eye" />
                          </button>
                          <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setRemoveId(v.id)} aria-label={`Remove ${v.name}`} title="Remove">
                            <Fi name="trash" />
                          </button>
                          <Button variant="secondary" size="sm" onClick={() => setReviewId(v.id)} className="ml-1">
                            <Fi name="gavel" /> {isReviewed(v.reviewVerdict) ? "Edit review" : "Review"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line @3xl:hidden">
              {rows.map((v) => (
                <li key={v.id} className="px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <PersonAvatar name={v.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => setPreviewId(v.id)} className="block max-w-full truncate text-left font-medium text-ink">
                        {v.name}
                      </button>
                      <p className="truncate text-xs text-ink-3">
                        {v.leadFounder} · {v.domain}
                      </p>
                    </div>
                    <Badge tone={VENTURE_STAGE_META[v.stage].tone}>{VENTURE_STAGE_META[v.stage].short}</Badge>
                  </div>
                  <ScoreMeter value={v.readinessScore} className="mt-2.5" label={`${v.name} readiness`} />
                  <div className="mt-2.5 flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setPreviewId(v.id)} className="flex-1">
                      <Fi name="eye" /> View
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setReviewId(v.id)} className="flex-1">
                      <Fi name="gavel" /> Review
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <p className="border-t border-line px-4 py-3 text-xs text-ink-3">
              Showing <span className="font-semibold text-ink">{rows.length}</span> of <span className="font-semibold text-ink">{all.length}</span> ventures in {cohort}
            </p>
          </>
        )}
      </Card>

      {/* Preview */}
      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewId(null)} label="Venture preview" icon="rocket" labelledBy="vp-title">
        {preview ? (
          <VenturePreview
            v={preview}
            moving={stageMutation.isPending}
            onMove={(next) => moveTo(preview, next)}
            onReview={() => setReviewId(preview.id)}
            onRemove={() => setRemoveId(preview.id)}
          />
        ) : null}
      </SideDrawer>

      {/* Add venture */}
      <FormDialog open={adding} onClose={() => setAdding(false)} title="Add a venture" description={`Registers the venture in the ${cohort || "current"} cohort.`} icon="rocket" size="lg">
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const founders = String(fd.get("founders") || "")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
            createMutation.mutate({
              name: String(fd.get("name")),
              tagline: String(fd.get("tagline")),
              domain: String(fd.get("domain")),
              cohort,
              stage: (fd.get("stage") as IncubationStage) || "Idea",
              leadFounder: String(fd.get("leadFounder")),
              leadEmail: String(fd.get("leadEmail")),
              founders,
              department: String(fd.get("department")),
              mentorName: String(fd.get("mentorName") || "Unassigned"),
              pitchDeckUrl: String(fd.get("pitchDeckUrl") || ""),
              demoUrl: String(fd.get("demoUrl") || ""),
            });
          }}
        >
          <div className={dialogBodyClass}>
            <FormError error={createMutation.error} fallback="The venture could not be added." />
            <FormSection title="Venture">
              <Field label="Venture name" htmlFor="nv-name">
                <input id="nv-name" name="name" required minLength={3} placeholder="e.g. TerraScan Drone Mapping" className={inputClass} />
              </Field>
              <Field label="One-line value proposition" htmlFor="nv-tagline" hint="What it does and for whom, in a sentence.">
                <input id="nv-tagline" name="tagline" required minLength={5} placeholder="Autonomous thermal surveys for solar plant degradation" className={inputClass} />
              </Field>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="Domain" htmlFor="nv-domain">
                  <select id="nv-domain" name="domain" className={inputClass}>
                    {INCUBATION_DOMAINS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Starting stage" htmlFor="nv-stage">
                  <select id="nv-stage" name="stage" defaultValue="Idea" className={inputClass}>
                    {INCUBATION_STAGES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </FormSection>
            <FormSection title="Team">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="Lead founder" htmlFor="nv-lead">
                  <input id="nv-lead" name="leadFounder" required minLength={2} placeholder="Student founder name" className={inputClass} />
                </Field>
                <Field label="Lead founder email" htmlFor="nv-email">
                  <input id="nv-email" name="leadEmail" type="email" required placeholder="name@college.edu.in" className={inputClass} />
                </Field>
                <Field label="Department" htmlFor="nv-dept">
                  <input id="nv-dept" name="department" required minLength={2} placeholder="e.g. Computer Science & Engineering" className={inputClass} />
                </Field>
                <Field label="Co-founders" htmlFor="nv-founders" hint="Separate names with commas.">
                  <input id="nv-founders" name="founders" placeholder="Karthik R., Divya M." className={inputClass} />
                </Field>
              </div>
            </FormSection>
            <FormSection title="Support and links">
              <Field label="Assigned mentor" htmlFor="nv-mentor" hint="Optional. Pick from the mentor network or type a name.">
                <input id="nv-mentor" name="mentorName" list="pipeline-mentor-names" placeholder="Unassigned" className={inputClass} />
              </Field>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="Pitch deck link" htmlFor="nv-deck">
                  <input id="nv-deck" name="pitchDeckUrl" placeholder="https://drive.google.com/…" className={inputClass} />
                </Field>
                <Field label="Demo or prototype link" htmlFor="nv-demo">
                  <input id="nv-demo" name="demoUrl" placeholder="https://…" className={inputClass} />
                </Field>
              </div>
            </FormSection>
          </div>
          <div className={dialogFooterClass}>
            <Button type="button" variant="secondary" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              <Fi name={createMutation.isPending ? "spinner" : "plus"} className={createMutation.isPending ? "animate-spin" : undefined} /> Add to pipeline
            </Button>
          </div>
        </form>
      </FormDialog>

      {/* Panel review */}
      <FormDialog
        open={Boolean(reviewing)}
        onClose={() => setReviewId(null)}
        title="Panel review"
        description={reviewing ? `${reviewing.name} · ${reviewing.stage}` : undefined}
        icon="gavel"
        size="lg"
      >
        {reviewing ? <ReviewForm v={reviewing} busy={reviewMutation.isPending} error={reviewMutation.error} onCancel={() => setReviewId(null)} onSubmit={(review) => reviewMutation.mutate({ id: reviewing.id, review })} /> : null}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoveId(null)}
        onConfirm={() => removing && deleteMutation.mutate(removing.id)}
        busy={deleteMutation.isPending}
        title="Remove this venture?"
        body={
          <>
            <strong className="font-semibold text-ink">{removing?.name}</strong> and its panel review will be removed from the {cohort} pipeline. This can’t be undone.
          </>
        }
        confirmLabel="Remove venture"
      />
    </div>
  );
}

function StagePill({ value, onChange, label }: { value: IncubationStage; onChange: (v: IncubationStage) => void; label: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as IncubationStage)}
      className={cn("h-8 max-w-48 cursor-pointer truncate rounded-full border border-transparent px-3 pr-7 text-xs font-medium outline-none transition focus-visible:ring-4 focus-visible:ring-brand/15", toneClasses[VENTURE_STAGE_META[value].tone])}
    >
      {INCUBATION_STAGES.map((st) => (
        <option key={st} value={st}>
          {st}
        </option>
      ))}
    </select>
  );
}

function VenturePreview({
  v,
  moving,
  onMove,
  onReview,
  onRemove,
}: {
  v: PipelineVenture;
  moving: boolean;
  onMove: (next: IncubationStage) => void;
  onReview: () => void;
  onRemove: () => void;
}) {
  const current = INCUBATION_STAGES.indexOf(v.stage);
  const next = current < INCUBATION_STAGES.length - 1 ? INCUBATION_STAGES[current + 1] : null;
  const team = Array.from(new Set([v.leadFounder, ...v.founders].filter(Boolean)));
  const reviewed = isReviewed(v.reviewVerdict);

  return (
    <>
      <div className="border-b border-line px-5 py-5">
        <div className="flex items-start gap-3.5">
          <PersonAvatar name={v.name} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 id="vp-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              {v.name}
            </h2>
            <p className="mt-0.5 text-sm leading-6 text-ink-2">{v.tagline}</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Badge tone={VENTURE_STAGE_META[v.stage].tone}>
                <Fi name={VENTURE_STAGE_META[v.stage].icon} /> {v.stage}
              </Badge>
              <Badge tone={domainTone(v.domain)}>{v.domain}</Badge>
              <Badge tone="neutral">
                <Fi name="calendar" /> {v.cohort}
              </Badge>
            </div>
          </div>
        </div>
      </div>

      <div className={drawerBodyClass}>
        <section>
          <h3 className="eyebrow mb-2.5">At a glance</h3>
          <Glance
            items={[
              ["Readiness", `${v.readinessScore}%`],
              ["Panel score", reviewed && v.reviewScore !== undefined ? `${v.reviewScore}/100` : "—"],
              ["Founders", String(team.length)],
              ["Seed grant", v.grantAmount && v.grantAmount !== "—" ? v.grantAmount : "None yet"],
            ]}
          />
        </section>

        <section>
          <h3 className="eyebrow mb-2.5 flex items-center justify-between">
            Pipeline stage
            {next ? (
              <button type="button" onClick={() => onMove(next)} disabled={moving} className="inline-flex items-center gap-1 text-xs font-medium normal-case tracking-normal text-brand hover:underline disabled:opacity-50">
                Move to {VENTURE_STAGE_META[next].short} <Fi name="arrow-right" className="text-[10px]" />
              </button>
            ) : null}
          </h3>
          <StageStepper steps={INCUBATION_STAGES} current={current} />
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Panel review</h3>
          {reviewed ? (
            <div className="rounded-xl border border-line px-3.5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge tone={verdictTone(v.reviewVerdict)}>{v.reviewVerdict}</Badge>
                {v.reviewScore !== undefined ? <span className="text-sm font-semibold tabular-nums text-ink">{v.reviewScore}/100</span> : null}
              </div>
              {v.reviewNotes ? <p className="mt-2 text-sm leading-6 text-ink-2">{v.reviewNotes}</p> : null}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-line px-3.5 py-3 text-sm text-ink-3">Not reviewed by the panel yet.</p>
          )}
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Team</h3>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
            {team.map((name) => (
              <li key={name} className="flex items-center gap-3 px-3.5 py-2.5">
                <PersonAvatar name={name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{name}</p>
                  <p className="truncate text-xs text-ink-3">{name === v.leadFounder ? "Lead founder" : "Co-founder"}</p>
                </div>
                {name === v.leadFounder && v.leadEmail ? (
                  <a href={`mailto:${v.leadEmail}`} className="p-icon-action" aria-label={`Email ${name}`} title={v.leadEmail}>
                    <Fi name="envelope" />
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Details</h3>
          <DetailList
            rows={[
              ["Department", v.department],
              ["Mentor", v.mentorName && v.mentorName !== "Unassigned" ? v.mentorName : "Unassigned"],
              ["Submitted", shortDate(v.submittedAt)],
              ["Last updated", shortDate(v.updatedAt)],
            ]}
          />
          {v.pitchDeckUrl || v.demoUrl ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <LinkChip href={v.pitchDeckUrl} icon="presentation">
                Pitch deck
              </LinkChip>
              <LinkChip href={v.demoUrl} icon="play-alt">
                Demo
              </LinkChip>
            </div>
          ) : null}
        </section>
      </div>

      <div className={drawerFooterClass}>
        <Button onClick={onReview}>
          <Fi name="gavel" /> {reviewed ? "Edit panel review" : "Panel review"}
        </Button>
        <Button variant="secondary" onClick={onRemove} className="ui-btn-danger-outline ml-auto">
          <Fi name="trash" /> Remove
        </Button>
      </div>
    </>
  );
}

function ReviewForm({
  v,
  busy,
  error,
  onCancel,
  onSubmit,
}: {
  v: PipelineVenture;
  busy: boolean;
  error: unknown;
  onCancel: () => void;
  onSubmit: (review: ReviewVentureInput) => void;
}) {
  const [score, setScore] = useState(v.reviewScore || 85);
  const [verdict, setVerdict] = useState(isReviewed(v.reviewVerdict) ? v.reviewVerdict : "Approved for Incubation");

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        onSubmit({
          verdict,
          score,
          grantAmount: String(fd.get("grantAmount") || v.grantAmount),
          mentorName: String(fd.get("mentorName") || v.mentorName),
          notes: String(fd.get("notes")),
        });
      }}
    >
      <div className={dialogBodyClass}>
        <FormError error={error} fallback="The review could not be saved." />
        <div className="rounded-xl border border-line bg-surface-2/50 px-3.5 py-3 text-sm">
          <p className="font-medium text-ink">{v.tagline}</p>
          <p className="mt-1 text-xs text-ink-3">
            {v.leadFounder} · {v.department} · readiness {v.readinessScore}%
          </p>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ink">Panel verdict</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {REVIEW_VERDICTS.map((o) => (
              <label
                key={o.value}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-brand/15",
                  verdict === o.value ? "border-brand bg-brand-soft/50" : "border-line hover:bg-surface-2/60",
                )}
              >
                <input type="radio" name="verdict" value={o.value} checked={verdict === o.value} onChange={() => setVerdict(o.value)} className="sr-only" />
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-sm", toneClasses[o.tone])}>
                  <Fi name={o.icon} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink">{o.label}</span>
                  <span className="block text-xs text-ink-3">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="rv-score" className="text-sm font-medium text-ink">
              Evaluation score
            </label>
            <span className="text-sm font-semibold tabular-nums text-brand">{score}/100</span>
          </div>
          <input id="rv-score" type="range" min={30} max={100} value={score} onChange={(e) => setScore(Number(e.target.value))} className="w-full accent-brand" />
          <div className="mt-1 flex justify-between text-[11px] text-ink-3">
            <span>30</span>
            <span>100</span>
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Seed grant allocation" htmlFor="rv-grant" hint="Leave blank to keep the current amount.">
            <input id="rv-grant" name="grantAmount" defaultValue={v.grantAmount === "—" ? "" : v.grantAmount} placeholder="e.g. ₹2,00,000" className={inputClass} />
          </Field>
          <Field label="Assigned mentor" htmlFor="rv-mentor">
            <input id="rv-mentor" name="mentorName" list="pipeline-mentor-names" defaultValue={v.mentorName === "Unassigned" ? "" : v.mentorName} placeholder="Unassigned" className={inputClass} />
          </Field>
        </div>

        <Field label="Remarks and next steps" htmlFor="rv-notes">
          <textarea id="rv-notes" name="notes" rows={4} required defaultValue={v.reviewNotes || ""} placeholder="Strengths, milestones before grant release, customer validation still needed…" className={inputClass} />
        </Field>
      </div>
      <div className={dialogFooterClass}>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          <Fi name={busy ? "spinner" : "check"} className={busy ? "animate-spin" : undefined} /> Save review
        </Button>
      </div>
    </form>
  );
}
