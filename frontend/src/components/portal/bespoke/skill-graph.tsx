"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Search,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ChartView } from "@/components/charts/chart-card";
import { TemplateSkeleton } from "@/components/modules/shared";
import { LoadError } from "@/components/ui/load-error";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Progress,
  inputClass,
  toneForScore,
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api/client";
import { ModuleData, type ScorecardData } from "@/lib/api/schemas";
import { cn } from "@/lib/utils";
import { Modal } from "./assignments-shared";

type Dimension = ScorecardData["dimensions"][number];
type SkillBucket = "all" | "ready" | "progress" | "weak" | "unstarted";

const DEFAULT_VISIBLE = 6;

function bucketOf(d: Dimension): Exclude<SkillBucket, "all"> {
  if (d.score >= d.target) return "ready";
  if (d.score >= 50) return "progress";
  if (d.score > 0) return "weak";
  return "unstarted";
}

function statusMeta(d: Dimension): { label: string; tone: "teal" | "sky" | "amber" | "neutral" } {
  const b = bucketOf(d);
  if (b === "ready") return { label: "Job-Ready", tone: "teal" };
  if (b === "progress") return { label: "In Progress", tone: "sky" };
  if (b === "weak") return { label: "Needs Focus", tone: "amber" };
  return { label: "Not Started", tone: "neutral" };
}

export function SkillGraphModule() {
  const q = useQuery({
    queryKey: ["module", "skill-graph"],
    queryFn: async () => {
      const raw = await apiFetch("/api/v1/modules/skill-graph", ModuleData);
      if (raw.template !== "scorecard") throw new Error("Unexpected skill-graph payload");
      return raw;
    },
    staleTime: 0,
    refetchOnMount: "always",
  });

  const [bucket, setBucket] = useState<SkillBucket>("all");
  const [search, setSearch] = useState("");
  const [showAllSkills, setShowAllSkills] = useState(false);
  const [showAllInsights, setShowAllInsights] = useState(false);
  const [selectedSkill, setSelectedSkill] = useState<Dimension | null>(null);

  const data = q.data;

  const counts = useMemo(() => {
    const dims = data?.dimensions ?? [];
    return {
      all: dims.length,
      ready: dims.filter((d) => bucketOf(d) === "ready").length,
      progress: dims.filter((d) => bucketOf(d) === "progress").length,
      weak: dims.filter((d) => bucketOf(d) === "weak").length,
      unstarted: dims.filter((d) => bucketOf(d) === "unstarted").length,
    };
  }, [data?.dimensions]);

  const filtered = useMemo(() => {
    const dims = [...(data?.dimensions ?? [])].sort((a, b) => b.score - a.score);
    const s = search.trim().toLowerCase();
    return dims.filter((d) => {
      if (bucket !== "all" && bucketOf(d) !== bucket) return false;
      if (s && !d.name.toLowerCase().includes(s)) return false;
      return true;
    });
  }, [data?.dimensions, bucket, search]);

  if (q.isPending) return <TemplateSkeleton />;
  if (q.isError || !data) {
    return <LoadError error={q.error} onRetry={() => void q.refetch()} />;
  }

  const visibleSkills = showAllSkills ? filtered : filtered.slice(0, DEFAULT_VISIBLE);
  const hasMoreSkills = filtered.length > DEFAULT_VISIBLE;

  const radarDimensions = (filtered.length >= 3 ? filtered : data.dimensions).slice(0, 12);
  const radarSpec = {
    type: "radar" as const,
    title: data.headline,
    xKey: "name",
    series: ["Current", "Target"],
    data: radarDimensions.map((d) => ({
      name: d.name,
      Current: d.score,
      Target: d.target,
    })),
  };

  const insightLimit = showAllInsights ? 20 : 3;
  const hasMoreInsights =
    data.strengths.length > 3 || data.gaps.length > 3 || data.plan.length > 3;

  return (
    <div className="space-y-4">
      {/* ── Filter & Overall Summary Strip ── */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-3.5 shadow-card lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "All Skills", count: counts.all },
              { id: "ready", label: "Job-Ready", count: counts.ready },
              { id: "progress", label: "In Progress", count: counts.progress },
              { id: "weak", label: "Needs Focus", count: counts.weak },
              { id: "unstarted", label: "Not Started", count: counts.unstarted },
            ] as const
          ).map((tab) => {
            const active = bucket === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setBucket(tab.id);
                  setShowAllSkills(false);
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "bg-brand text-white shadow-xs"
                    : "bg-surface-2/70 text-ink-2 hover:bg-surface-2 hover:text-ink"
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 text-[10px] tabular-nums",
                    active ? "bg-white/20 text-white" : "bg-surface text-ink-3"
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter skills…"
              className={cn(inputClass, "h-9 py-0 pl-8 pr-7 text-xs")}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink"
                aria-label="Clear search"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <div className="hidden items-center gap-2 border-l border-line pl-3 sm:flex">
            <span className="text-xs text-ink-3">Overall</span>
            <Badge tone={toneForScore(data.overall)}>{data.overall}%</Badge>
          </div>
        </div>
      </div>

      {/* ── Main Interactive Radar + Dimensions Grid ── */}
      <div className="grid gap-4 lg:grid-cols-[1.05fr_1fr]">
        <Card className="p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">{data.headline}</h2>
              <p className="mt-0.5 text-xs text-ink-3">
                Current mastery vs target benchmark ({radarDimensions[0]?.target ?? 85}%)
              </p>
            </div>
            <Badge tone="neutral">Live Profile</Badge>
          </div>

          <div className="mt-2">
            <ChartView spec={radarSpec} height={310} />
          </div>
        </Card>

        <Card className="p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink">Skill Dimensions</h2>
                <p className="mt-0.5 text-xs text-ink-3">
                  Click any skill to inspect gaps and practice links
                </p>
              </div>
              <span className="text-xs text-ink-3 tabular-nums">
                {visibleSkills.length} of {filtered.length}
              </span>
            </div>

            {filtered.length === 0 ? (
              <div className="py-10">
                <EmptyState
                  title="No skills in this filter"
                  body="Try switching back to All Skills or clearing your search."
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setBucket("all");
                        setSearch("");
                      }}
                    >
                      Show All Skills
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="mt-4 space-y-2">
                {visibleSkills.map((d) => {
                  const meta = statusMeta(d);
                  return (
                    <button
                      key={d.name}
                      type="button"
                      onClick={() => setSelectedSkill(d)}
                      className="group w-full rounded-xl border border-line/80 bg-surface px-3.5 py-2.5 text-left transition-all hover:border-brand/40 hover:bg-surface-2/40"
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-sm font-medium text-ink group-hover:text-brand">
                            {d.name}
                          </span>
                          <Badge tone={meta.tone} className="text-[10px]">
                            {meta.label}
                          </Badge>
                        </div>
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-ink">
                          {d.score}%{" "}
                          <span className="font-normal text-ink-3">/ {d.target}%</span>
                        </span>
                      </div>

                      <div className="relative">
                        <Progress
                          value={d.score}
                          tone={d.score >= d.target ? "teal" : toneForScore(d.score)}
                          className="h-1.5"
                          label={d.name}
                        />
                        <span
                          className="absolute -top-0.5 h-2.5 w-0.5 bg-ink/70"
                          style={{ left: `${d.target}%` }}
                          aria-hidden
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {hasMoreSkills && (
            <div className="mt-4 border-t border-line pt-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowAllSkills((v) => !v)}
                className="w-full gap-1.5 text-xs"
              >
                {showAllSkills ? (
                  <>
                    <ChevronUp className="size-3.5" />
                    Show less
                  </>
                ) : (
                  <>
                    <ChevronDown className="size-3.5" />
                    Show all {filtered.length} skills
                  </>
                )}
              </Button>
            </div>
          )}
        </Card>
      </div>

      {/* ── Strengths, Gaps & Action Plan ── */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="size-4 text-brand" />
            <h3 className="text-sm font-semibold text-ink">Strengths, Gaps &amp; Next Steps</h3>
          </div>

          {hasMoreInsights && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowAllInsights((v) => !v)}
              className="gap-1 text-xs"
            >
              {showAllInsights ? (
                <>
                  <ChevronUp className="size-3.5" />
                  Show less
                </>
              ) : (
                <>
                  <ChevronDown className="size-3.5" />
                  Show more
                </>
              )}
            </Button>
          )}
        </div>

        <div className="mt-4 grid gap-5 md:grid-cols-3">
          <InsightColumn title="Strengths" items={data.strengths.slice(0, insightLimit)} tone="teal" />
          <InsightColumn title="Gaps" items={data.gaps.slice(0, insightLimit)} tone="amber" />
          <InsightColumn
            title="Action Plan"
            items={data.plan.slice(0, insightLimit)}
            tone="brand"
            numbered
          />
        </div>
      </Card>

      {/* ── Interactive Skill Detail Modal ── */}
      {selectedSkill && (
        <SkillDetailModal
          skill={selectedSkill}
          data={data}
          onClose={() => setSelectedSkill(null)}
        />
      )}
    </div>
  );
}

function InsightColumn({
  title,
  items,
  tone,
  numbered,
}: {
  title: string;
  items: string[];
  tone: "teal" | "amber" | "brand";
  numbered?: boolean;
}) {
  const pillClass =
    tone === "teal"
      ? "bg-teal-soft text-teal"
      : tone === "amber"
      ? "bg-amber-soft text-amber"
      : "bg-brand-soft text-brand";

  return (
    <div className="space-y-2.5">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-3">{title}</h4>
      <ul className="space-y-2">
        {items.map((item, idx) => (
          <li key={`${item}-${idx}`} className="flex items-start gap-2 text-xs leading-relaxed text-ink-2">
            <span
              className={cn(
                "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                pillClass
              )}
            >
              {numbered ? idx + 1 : "•"}
            </span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SkillDetailModal({
  skill,
  data,
  onClose,
}: {
  skill: Dimension;
  data: ScorecardData;
  onClose: () => void;
}) {
  const meta = statusMeta(skill);
  const gap = Math.max(0, skill.target - skill.score);
  const nameLower = skill.name.toLowerCase();

  const relatedStrengths = data.strengths.filter((s) => s.toLowerCase().includes(nameLower));
  const relatedGaps = data.gaps.filter((g) => g.toLowerCase().includes(nameLower));
  const relatedPlan = data.plan.filter((p) => p.toLowerCase().includes(nameLower));

  return (
    <Modal title={`${skill.name} — Skill Breakdown`} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl border border-line bg-surface-2/50 p-4">
          <div>
            <div className="flex items-center gap-2">
              <Badge tone={meta.tone}>{meta.label}</Badge>
              <span className="text-xs text-ink-3">Benchmark target: {skill.target}%</span>
            </div>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
              {skill.score}%{" "}
              <span className="text-xs font-normal text-ink-3">
                {gap > 0 ? `(${gap}% below target)` : "(Target achieved)"}
              </span>
            </p>
          </div>
          <Target className="size-8 text-brand/70" />
        </div>

        <Progress
          value={skill.score}
          tone={skill.score >= skill.target ? "teal" : toneForScore(skill.score)}
          label={skill.name}
        />

        {relatedStrengths.length > 0 && (
          <div className="space-y-1.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-teal">Strengths</h4>
            <ul className="space-y-1 text-xs text-ink-2">
              {relatedStrengths.map((s) => (
                <li key={s} className="flex items-center gap-1.5">
                  <CheckCircle2 className="size-3.5 text-teal shrink-0" />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-1.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-3">
            Recommended Next Steps
          </h4>
          {relatedGaps.length > 0 || relatedPlan.length > 0 ? (
            <ul className="space-y-1.5 text-xs text-ink-2">
              {relatedGaps.map((g) => (
                <li key={g} className="rounded-lg bg-amber-soft/50 px-3 py-2 text-ink">
                  Gap: {g}
                </li>
              ))}
              {relatedPlan.map((p) => (
                <li key={p} className="rounded-lg bg-surface-2 px-3 py-2">
                  {p}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-ink-2">
              {skill.score === 0
                ? `No quiz, certificate, or practical lab attempts recorded for ${skill.name} yet. Attempt a quiz or complete a department lab to raise this score.`
                : `Keep practicing ${skill.name} quizzes and practical exercises to stay above ${skill.target}%.`}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/student/my-quizzes"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-brand-soft px-3 text-xs font-medium text-brand hover:brightness-95"
            >
              <Sparkles className="size-3.5" />
              My Quizzes
              <ArrowUpRight className="size-3" />
            </Link>
            <Link
              href="/student/department-labs"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink-2 hover:bg-surface-2 hover:text-ink"
            >
              <Code2 className="size-3.5 text-teal" />
              Labs
            </Link>
            <Link
              href="/student/courses"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink-2 hover:bg-surface-2 hover:text-ink"
            >
              <BookOpen className="size-3.5 text-sky" />
              Courses
            </Link>
          </div>

          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
