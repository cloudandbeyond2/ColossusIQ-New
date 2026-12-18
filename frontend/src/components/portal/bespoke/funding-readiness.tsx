"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import {
  FundingReadinessOverview,
  type DiligenceCheckItem,
  type UpdateReadinessInput,
  type VentureFundingReadiness,
} from "@/lib/api/funding-readiness-schemas";
import type { Role } from "@/lib/auth/roles";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, EmptyState, inputClass, LinkButton, toneBar, toneClasses, toneForScore } from "@/components/ui/primitives";
import type { Tone } from "@/lib/api/schemas";
import { cn } from "@/lib/utils";
import { domainTone, TIER_META, tierFor } from "./incubation-kit";
import { ConfirmDialog, errorText, PersonAvatar, SearchField, StatTile, Toast, useToast } from "./portal-kit";

type Tab = "scorecard" | "diligence" | "notes";
const DILIGENCE_CATEGORIES = ["Legal & Corporate", "Financials", "Product & IP", "Commercial Traction"] as const;

export function FundingReadinessModule({ role: _role }: { role?: Role }) {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [selected, setSelected] = useState("");
  const [railSearch, setRailSearch] = useState("");
  const [dirty, setDirty] = useState(false);
  const [pendingSwitch, setPendingSwitch] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["funding-readiness", selected],
    queryFn: () =>
      apiFetch(selected ? `/api/v1/incubation/funding-readiness?ventureId=${encodeURIComponent(selected)}` : "/api/v1/incubation/funding-readiness", FundingReadinessOverview),
    placeholderData: keepPreviousData,
  });

  const data = query.data;
  const evaluation = data?.currentEvaluation ?? null;
  const activeId = evaluation?.ventureId ?? data?.selectedVentureId ?? selected;

  const saveMutation = useMutation({
    mutationFn: (input: UpdateReadinessInput) => apiFetch(`/api/v1/incubation/funding-readiness/${encodeURIComponent(activeId)}`, z.any(), { method: "PATCH", body: input }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["funding-readiness"] });
      void qc.invalidateQueries({ queryKey: ["home", "incubation"] });
      show("Evaluation saved. The readiness score and tier are updated.");
    },
    onError: (err) => show(errorText(err, "The evaluation could not be saved."), "error"),
  });

  const ventures = useMemo(() => {
    const q = railSearch.trim().toLowerCase();
    const list = [...(data?.allVentures ?? [])].sort((a, b) => b.readinessScore - a.readinessScore);
    return q ? list.filter((v) => [v.ventureName, v.domain, v.stage].some((s) => s.toLowerCase().includes(q))) : list;
  }, [data?.allVentures, railSearch]);

  const choose = (id: string) => {
    if (id === activeId) return;
    if (dirty) setPendingSwitch(id);
    else setSelected(id);
  };

  if (query.isPending) return <TemplateSkeleton />;
  if (query.isError || !data) return <LoadError error={query.error} onRetry={() => void query.refetch()} />;

  if (!evaluation) {
    return (
      <Card className="p-6">
        <EmptyState
          title="No startups to evaluate yet"
          body="Funding readiness is scored per startup. Register a startup in the portfolio and it appears here, ready to score."
          action={
            <LinkButton href="/incubation/startups">
              <Fi name="bulb" /> Go to startups
            </LinkButton>
          }
        />
      </Card>
    );
  }

  const switching = query.isFetching && query.isPlaceholderData;

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      {/* Overview */}
      <section aria-label="Portfolio readiness" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-4">
        <StatTile label="Average readiness" value={`${data.averageReadinessScore}%`} note="Across scored startups" tone="brand" icon="chart-histogram" />
        <StatTile label="Angel or VC ready" value={data.angelReadyCount} note={`of ${data.allVentures.length} startups (75% and above)`} tone="teal" icon="badge-check" />
        <StatTile label="Funding target" value={data.totalFundingTarget} note="Combined rounds being raised" tone="gold" icon="coins" />
        <StatTile label="Investor gaps flagged" value={data.criticalGapsCount} note="To work on with mentors" tone="rose" icon="exclamation" />
      </section>

      <div className="grid gap-6 @5xl:grid-cols-[300px_minmax(0,1fr)]">
        {/* Startup rail */}
        <aside aria-label="Startups" className="min-w-0">
          <label htmlFor="fr-pick" className="mb-1.5 block text-sm font-medium text-ink @5xl:hidden">
            Startup to evaluate
          </label>
          <select id="fr-pick" value={activeId} onChange={(e) => choose(e.target.value)} className={cn(inputClass, "@5xl:hidden")}>
            {(data.allVentures ?? []).map((v) => (
              <option key={v.ventureId} value={v.ventureId}>
                {v.ventureName} · {v.readinessScore}%
              </option>
            ))}
          </select>

          <Card className="hidden overflow-hidden @5xl:block">
            <div className="border-b border-line p-3">
              <SearchField id="fr-search" label="Search startups" value={railSearch} onChange={setRailSearch} placeholder="Search startups…" />
            </div>
            <ul className="max-h-[42rem] divide-y divide-line overflow-y-auto">
              {ventures.length === 0 ? (
                <li className="px-4 py-6 text-center text-sm text-ink-3">No startups match.</li>
              ) : (
                ventures.map((v) => {
                  const on = v.ventureId === activeId;
                  return (
                    <li key={v.ventureId}>
                      <button
                        type="button"
                        onClick={() => choose(v.ventureId)}
                        aria-current={on ? "true" : undefined}
                        className={cn("relative flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors", on ? "bg-brand-soft/60" : "hover:bg-surface-2/60")}
                      >
                        {on ? <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-brand" aria-hidden /> : null}
                        <PersonAvatar name={v.ventureName} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className={cn("block truncate text-sm font-medium", on ? "text-brand" : "text-ink")}>{v.ventureName}</span>
                          <span className="mt-0.5 block truncate text-xs text-ink-3">
                            {v.readinessScore > 0 ? TIER_META[v.readinessTier].short : "Not scored"} · {v.stage}
                          </span>
                        </span>
                        <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums", toneClasses[v.readinessScore > 0 ? toneForScore(v.readinessScore) : "neutral"])}>{v.readinessScore}%</span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </Card>
        </aside>

        {/* Workspace */}
        <div className={cn("min-w-0 transition-opacity", switching && "pointer-events-none opacity-60")} aria-busy={switching}>
          <EvaluationWorkspace
            key={`${evaluation.ventureId}:${evaluation.lastEvaluatedAt}`}
            evaluation={evaluation}
            saving={saveMutation.isPending}
            onSave={(input) => saveMutation.mutate(input)}
            onDirtyChange={setDirty}
            onExported={() => show("Downloaded the investor readiness brief.")}
          />
        </div>
      </div>

      <ConfirmDialog
        open={pendingSwitch !== null}
        onClose={() => setPendingSwitch(null)}
        onConfirm={() => {
          if (pendingSwitch) setSelected(pendingSwitch);
          setPendingSwitch(null);
          setDirty(false);
        }}
        title="Discard unsaved changes?"
        body={`Your changes to ${evaluation.ventureName}’s evaluation haven’t been saved. Switching startups will discard them.`}
        confirmLabel="Discard and switch"
        cancelLabel="Keep editing"
        icon="rotate-left"
      />
    </div>
  );
}

function statusFor(score: number, benchmark: number): { label: string; tone: Tone } {
  if (score > benchmark + 5) return { label: "Above benchmark", tone: "teal" };
  if (score < benchmark - 5) return { label: "Below benchmark", tone: "rose" };
  return { label: "On target", tone: "brand" };
}

function EvaluationWorkspace({
  evaluation,
  saving,
  onSave,
  onDirtyChange,
  onExported,
}: {
  evaluation: VentureFundingReadiness;
  saving: boolean;
  onSave: (input: UpdateReadinessInput) => void;
  onDirtyChange: (dirty: boolean) => void;
  onExported: () => void;
}) {
  const initialScores = useMemo(() => Object.fromEntries(evaluation.dimensions.map((d) => [d.id, d.score])), [evaluation.dimensions]);
  const [tab, setTab] = useState<Tab>("scorecard");
  const [scores, setScores] = useState<Record<string, number>>(initialScores);
  const [target, setTarget] = useState(evaluation.fundingTarget);
  const [strengths, setStrengths] = useState<string[]>(evaluation.strengths);
  const [gaps, setGaps] = useState<string[]>(evaluation.investorGaps);
  const [plan, setPlan] = useState<string[]>(evaluation.actionPlan);
  const [diligence, setDiligence] = useState<DiligenceCheckItem[]>(evaluation.diligenceChecklist);
  const [notes, setNotes] = useState(evaluation.evaluatorNotes);

  const values = Object.values(scores);
  const live = values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : evaluation.readinessScore;
  const tier = tierFor(live);
  const verified = diligence.filter((d) => d.verified).length;

  const dirty =
    JSON.stringify(scores) !== JSON.stringify(initialScores) ||
    target !== evaluation.fundingTarget ||
    notes !== evaluation.evaluatorNotes ||
    JSON.stringify(strengths) !== JSON.stringify(evaluation.strengths) ||
    JSON.stringify(gaps) !== JSON.stringify(evaluation.investorGaps) ||
    JSON.stringify(plan) !== JSON.stringify(evaluation.actionPlan) ||
    JSON.stringify(diligence.map((d) => d.verified)) !== JSON.stringify(evaluation.diligenceChecklist.map((d) => d.verified));

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const reset = () => {
    setScores(initialScores);
    setTarget(evaluation.fundingTarget);
    setStrengths(evaluation.strengths);
    setGaps(evaluation.investorGaps);
    setPlan(evaluation.actionPlan);
    setDiligence(evaluation.diligenceChecklist);
    setNotes(evaluation.evaluatorNotes);
  };

  const save = () =>
    onSave({
      dimensions: Object.entries(scores).map(([id, score]) => ({ id, score })),
      fundingTarget: target,
      strengths,
      investorGaps: gaps,
      actionPlan: plan,
      diligenceChecklist: diligence.map((d) => ({ id: d.id, verified: d.verified, notes: d.notes })),
      evaluatorNotes: notes,
    });

  const exportBrief = () => {
    const e = evaluation;
    const text = [
      `INVESTMENT READINESS BRIEF: ${e.ventureName.toUpperCase()}`,
      `Domain: ${e.domain}`,
      `Stage: ${e.stage}`,
      `Lead Founder: ${e.leadFounder} (${e.department})`,
      `Target Round: ${target || e.fundingTarget}`,
      `Current Funding: ${e.currentFunding}`,
      `Overall Readiness Score: ${live}% (${tier})`,
      `Last Evaluated: ${new Date().toISOString()}`,
      "",
      "--- DIMENSIONAL EVALUATION ---",
      ...e.dimensions.map((d) => `${d.name}: ${scores[d.id] ?? d.score}/100 (Benchmark: ${d.benchmark}%)`),
      "",
      "--- KEY INVESTOR STRENGTHS ---",
      ...strengths.map((s, i) => `${i + 1}. ${s}`),
      "",
      "--- DILIGENCE GAPS & RISKS ---",
      ...gaps.map((g, i) => `${i + 1}. ${g}`),
      "",
      "--- INCUBATION ACTION PLAN ---",
      ...plan.map((a, i) => `${i + 1}. ${a}`),
      "",
      "--- DILIGENCE VERIFICATION STATUS ---",
      ...diligence.map((d) => `[${d.verified ? "VERIFIED" : "PENDING"}] ${d.title}: ${d.notes}`),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${e.ventureName.toLowerCase().replace(/\s+/g, "-")}-funding-readiness-brief.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onExported();
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 p-5 @3xl:flex-row @3xl:items-center @3xl:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <PersonAvatar name={evaluation.ventureName} size="lg" />
            <div className="min-w-0">
              <h2 className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{evaluation.ventureName}</h2>
              <p className="mt-0.5 text-xs text-ink-3">
                {evaluation.leadFounder} · {evaluation.department} · raised {evaluation.currentFunding}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge tone={domainTone(evaluation.domain)}>{evaluation.domain}</Badge>
                <Badge tone="neutral">{evaluation.stage}</Badge>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3 rounded-xl border border-line bg-surface-2/50 px-4 py-3">
            <ScoreRing value={live} />
            <div>
              <p className="text-xs text-ink-3">Readiness index</p>
              <Badge tone={TIER_META[tier].tone} className="mt-1">
                {tier}
              </Badge>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-2/40 px-5 py-3">
          {dirty ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber">
              <span className="size-1.5 rounded-full bg-amber" aria-hidden /> Unsaved changes
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-ink-3">
              <Fi name="check-circle" className="text-teal" /> Saved · last evaluated {new Date(evaluation.lastEvaluatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
            </span>
          )}
          <span className="ml-auto flex flex-wrap items-center gap-2">
            {dirty ? (
              <Button variant="ghost" size="sm" onClick={reset} disabled={saving}>
                <Fi name="rotate-left" /> Discard
              </Button>
            ) : null}
            <Button variant="secondary" size="sm" onClick={exportBrief}>
              <Fi name="download" /> Export brief
            </Button>
            <Button size="sm" onClick={save} disabled={saving || !dirty}>
              <Fi name={saving ? "spinner" : "disk"} className={saving ? "animate-spin" : undefined} /> Save evaluation
            </Button>
          </span>
        </div>
      </Card>

      <div className="overflow-x-auto">
        <div className="p-segment" role="tablist" aria-label="Evaluation sections">
          <button type="button" role="tab" aria-selected={tab === "scorecard"} onClick={() => setTab("scorecard")}>
            <Fi name="chart-histogram" /> Scorecard <span className="p-count">{evaluation.dimensions.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === "diligence"} onClick={() => setTab("diligence")}>
            <Fi name="shield-check" /> Diligence{" "}
            <span className="p-count">
              {verified}/{diligence.length}
            </span>
          </button>
          <button type="button" role="tab" aria-selected={tab === "notes"} onClick={() => setTab("notes")}>
            <Fi name="memo" /> Investor notes <span className="p-count">{strengths.length + gaps.length + plan.length}</span>
          </button>
        </div>
      </div>

      {tab === "scorecard" ? (
        <Card className="overflow-hidden">
          <div className="border-b border-line px-5 py-4">
            <h3 className="text-sm font-semibold text-ink">Investor readiness rubric</h3>
            <p className="mt-0.5 text-xs text-ink-3">Score each dimension out of 100. The marker shows the benchmark angel networks and seed funds look for.</p>
          </div>
          <ul className="divide-y divide-line">
            {evaluation.dimensions.map((d) => {
              const value = scores[d.id] ?? d.score;
              const st = statusFor(value, d.benchmark);
              return (
                <li key={d.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                        <label htmlFor={`dim-${d.id}`}>{d.name}</label>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </p>
                      <p className="mt-0.5 text-xs leading-5 text-ink-3">{d.description}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        aria-label={`${d.name} score`}
                        type="number"
                        min={0}
                        max={100}
                        value={value}
                        onChange={(e) => setScores((p) => ({ ...p, [d.id]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))}
                        className={cn(inputClass, "h-9 w-18! px-2! py-0 text-right text-sm font-semibold tabular-nums")}
                      />
                      <span className="text-xs text-ink-3">/ 100</span>
                    </div>
                  </div>
                  <div className="relative mt-3">
                    <input id={`dim-${d.id}`} type="range" min={0} max={100} value={value} onChange={(e) => setScores((p) => ({ ...p, [d.id]: Number(e.target.value) }))} className="w-full accent-brand" />
                    <span className="pointer-events-none absolute -top-1 h-5 w-0.5 rounded-full bg-ink/40" style={{ left: `calc(${d.benchmark}% - 1px)` }} aria-hidden title={`Benchmark ${d.benchmark}`} />
                  </div>
                  <p className="mt-1 text-[11px] text-ink-3">Benchmark {d.benchmark}</p>
                </li>
              );
            })}
          </ul>
          <div className="grid gap-4 border-t border-line px-5 py-4 @3xl:grid-cols-2">
            <div>
              <label htmlFor="fr-target" className="mb-1.5 block text-sm font-medium text-ink">
                Target round and amount
              </label>
              <input id="fr-target" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="e.g. ₹25,00,000 seed round" className={inputClass} />
            </div>
            <div>
              <label htmlFor="fr-notes" className="mb-1.5 block text-sm font-medium text-ink">
                Evaluation committee notes
              </label>
              <textarea id="fr-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Feedback, investor fit, directions for the funding panel…" className={inputClass} />
              <p className="mt-1 text-xs text-ink-3">Visible to the college’s incubation leadership.</p>
            </div>
          </div>
        </Card>
      ) : tab === "diligence" ? (
        <Card className="overflow-hidden">
          <div className="border-b border-line px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-ink">Investor diligence checklist</h3>
                <p className="mt-0.5 text-xs text-ink-3">Tick each document once you have verified it.</p>
              </div>
              <span className="text-sm font-semibold tabular-nums text-ink">
                {verified} of {diligence.length} verified
              </span>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <span className={cn("block h-full rounded-full", toneBar.teal)} style={{ width: `${diligence.length ? (verified / diligence.length) * 100 : 0}%` }} />
            </div>
          </div>
          {DILIGENCE_CATEGORIES.map((cat) => {
            const items = diligence.filter((d) => d.category === cat);
            if (!items.length) return null;
            return (
              <section key={cat} className="border-b border-line last:border-b-0">
                <h4 className="eyebrow bg-surface-2/40 px-5 py-2">{cat}</h4>
                <ul className="divide-y divide-line">
                  {items.map((item) => (
                    <li key={item.id}>
                      <label className="flex cursor-pointer items-start gap-3 px-5 py-3 transition-colors hover:bg-surface-2/50">
                        <input
                          type="checkbox"
                          checked={item.verified}
                          onChange={() => setDiligence((p) => p.map((x) => (x.id === item.id ? { ...x, verified: !x.verified } : x)))}
                          className="mt-0.5 size-4 shrink-0 cursor-pointer accent-teal"
                        />
                        <span className="min-w-0 flex-1">
                          <span className={cn("block text-sm font-medium", item.verified ? "text-ink" : "text-ink-2")}>{item.title}</span>
                          {item.notes ? <span className="mt-0.5 block text-xs leading-5 text-ink-3">{item.notes}</span> : null}
                        </span>
                        <Badge tone={item.verified ? "teal" : "neutral"}>{item.verified ? "Verified" : "Pending"}</Badge>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </Card>
      ) : (
        <div className="grid gap-4 @4xl:grid-cols-3">
          <ListEditor title="Strengths" icon="thumbtack" tone="teal" items={strengths} onChange={setStrengths} placeholder="Add a strength investors will value" empty="No strengths noted yet." />
          <ListEditor title="Investor gaps" icon="exclamation" tone="rose" items={gaps} onChange={setGaps} placeholder="Flag a gap or risk" empty="No gaps flagged." />
          <ListEditor title="Action plan" icon="list-check" tone="brand" items={plan} onChange={setPlan} placeholder="Add a milestone to reach" empty="No actions planned yet." numbered />
        </div>
      )}
    </div>
  );
}

/** Circular readiness score. */
function ScoreRing({ value }: { value: number }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  const tone = toneForScore(value);
  const stroke = tone === "teal" ? "var(--teal)" : tone === "brand" ? "var(--brand)" : tone === "amber" ? "var(--amber)" : "var(--rose)";
  return (
    <span className="relative grid size-14 place-items-center" role="img" aria-label={`Readiness ${value} percent`}>
      <svg viewBox="0 0 52 52" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="26" cy="26" r={r} fill="none" stroke="var(--line)" strokeWidth="5" />
        <circle cx="26" cy="26" r={r} fill="none" stroke={stroke} strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} className="transition-[stroke-dashoffset] duration-500" />
      </svg>
      <span className="text-sm font-semibold tabular-nums text-ink">{value}%</span>
    </span>
  );
}

function ListEditor({
  title,
  icon,
  tone,
  items,
  onChange,
  placeholder,
  empty,
  numbered,
}: {
  title: string;
  icon: string;
  tone: Tone;
  items: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  empty: string;
  numbered?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    onChange([...items, v]);
    setDraft("");
  };
  const id = `le-${title.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <Card className="flex flex-col overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span className={cn("grid size-7 place-items-center rounded-lg text-xs", toneClasses[tone])}>
            <Fi name={icon} />
          </span>
          {title}
        </h3>
        <Badge tone="neutral">{items.length}</Badge>
      </div>
      <ul className="flex-1 divide-y divide-line">
        {items.length === 0 ? (
          <li className="px-4 py-5 text-center text-xs text-ink-3">{empty}</li>
        ) : (
          items.map((text, i) => (
            <li key={`${i}-${text}`} className="group flex items-start gap-2.5 px-4 py-2.5 text-sm leading-6 text-ink">
              {numbered ? <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-md bg-brand-soft text-[11px] font-semibold text-brand">{i + 1}</span> : <span className={cn("mt-2.5 size-1.5 shrink-0 rounded-full", toneBar[tone])} aria-hidden />}
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{text}</span>
              <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className="p-icon-action -my-1 opacity-60 group-hover:opacity-100" data-tone="danger" aria-label={`Remove “${text}”`}>
                <Fi name="cross-small" />
              </button>
            </li>
          ))
        )}
      </ul>
      <form
        className="flex items-center gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label htmlFor={id} className="sr-only">
          {placeholder}
        </label>
        <input id={id} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} className={cn(inputClass, "h-9 py-0 text-sm")} />
        <button type="submit" className="p-icon-action shrink-0" disabled={!draft.trim()} aria-label={`Add to ${title}`}>
          <Fi name="plus" />
        </button>
      </form>
    </Card>
  );
}
