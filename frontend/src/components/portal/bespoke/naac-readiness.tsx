"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  FileCheck,
  GraduationCap,
  Lightbulb,
  Plus,
  RefreshCw,
  Save,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Users,
  X,
} from "@/components/ui/fi-icons";
import { useMemo, useState } from "react";
import { z } from "zod";
import { apiFetch, ApiError } from "@/lib/api/client";
import { ScorecardData } from "@/lib/api/schemas";
import type { Role } from "@/lib/auth/roles";
import { TemplateSkeleton } from "@/components/modules/shared";
import { LoadError } from "@/components/ui/load-error";
import {
  Button,
  Card,
  inputClass,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

/* ─── helpers ─────────────────────────────────────────────── */

function gradeFromScore(score: number): { label: string; tone: "teal" | "sky" | "amber" | "neutral" } {
  if (score >= 85) return { label: "A++ (Outstanding)", tone: "teal" };
  if (score >= 75) return { label: "A+ (Excellent)", tone: "teal" };
  if (score >= 65) return { label: "A (Very Good)", tone: "sky" };
  if (score >= 55) return { label: "B++ (Good)", tone: "sky" };
  if (score >= 50) return { label: "B+ (Satisfactory)", tone: "amber" };
  if (score >= 45) return { label: "B (Adequate)", tone: "amber" };
  return { label: "C (Below Standard)", tone: "neutral" };
}

const CRITERION_ICONS: Record<string, React.ReactNode> = {
  C1: <BookOpen className="size-4" />,
  C2: <GraduationCap className="size-4" />,
  C3: <Lightbulb className="size-4" />,
  C4: <FileCheck className="size-4" />,
  C5: <Users className="size-4" />,
  C6: <Shield className="size-4" />,
  C7: <Star className="size-4" />,
};

/* ─── component ───────────────────────────────────────────── */

export const NaacReadinessModule: React.FC<{ role?: Role }> = () => {
  const qc = useQueryClient();
  const [toast, setToast] = useState<string | null>(null);

  const [localScores, setLocalScores] = useState<Record<string, number>>({});
  const [localStrengths, setLocalStrengths] = useState<string[]>([]);
  const [localGaps, setLocalGaps] = useState<string[]>([]);
  const [localPlan, setLocalPlan] = useState<string[]>([]);

  const [newStrength, setNewStrength] = useState("");
  const [newGap, setNewGap] = useState("");
  const [newPlan, setNewPlan] = useState("");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["naac-readiness"],
    queryFn: () => apiFetch("/api/v1/modules/naac-readiness", ScorecardData),
  });

  // Keep edits across rerenders and reset them only when the query returns a new scorecard.
  const [previousData, setPreviousData] = useState<typeof data>(undefined);
  if (data !== previousData) {
    setPreviousData(data);
    if (data) {
      const scores: Record<string, number> = {};
      data.dimensions.forEach((d) => { scores[d.name.slice(0, 2)] = d.score; });
      setLocalScores(scores);
      setLocalStrengths([...data.strengths]);
      setLocalGaps([...data.gaps]);
      setLocalPlan([...data.plan]);
    }
  }

  const liveOverall = useMemo(() => {
    const vals = Object.values(localScores);
    if (!vals.length) return data?.overall ?? 0;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }, [localScores, data?.overall]);

  const grade = gradeFromScore(liveOverall);

  const compliantCount = useMemo(() => {
    if (!data) return 0;
    return data.dimensions.filter((d) => (localScores[d.name.slice(0, 2)] ?? d.score) >= d.target).length;
  }, [data, localScores]);

  const criticalGaps = useMemo(
    () => localGaps.filter((g) => !g.toLowerCase().includes("outside colossusiq")).length,
    [localGaps]
  );

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/modules/naac-readiness", z.any(), {
        method: "PATCH",
        body: {
          dimensions: data?.dimensions.map((d) => ({
            name: d.name,
            score: localScores[d.name.slice(0, 2)] ?? d.score,
            target: d.target,
          })),
          strengths: localStrengths,
          gaps: localGaps,
          plan: localPlan,
        },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["naac-readiness"] });
      showToast("NAAC readiness scorecard saved successfully!");
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : "Failed to save changes.");
    },
  });

  if (isLoading) return <TemplateSkeleton />;
  if (isError || !data) return <LoadError error={error} onRetry={() => { refetch(); }} />;

  return (
    <div className="@container space-y-5">
      {toast && (
        <div className="fixed left-5 sm:left-auto bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm text-surface shadow-2xl animate-in fade-in slide-in-from-bottom-2">
          <Sparkles className="size-4 text-brand shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      <Card className="@min-[66rem]:flex @min-[66rem]:items-center">
        <div className="grid flex-1 grid-cols-2 gap-y-4 py-4 @min-[40rem]:grid-cols-4 @min-[40rem]:divide-x @min-[40rem]:divide-line">
          {[
            { label: "Readiness", value: `${liveOverall}%`, detail: "overall", icon: Target, color: "bg-brand-soft text-brand" },
            { label: "Estimated grade", value: grade.label.split(" ")[0], detail: grade.label.slice(grade.label.indexOf("(") + 1, -1), icon: Award, color: "bg-violet-soft text-violet" },
            { label: "At target", value: `${compliantCount}/${data.dimensions.length}`, detail: "criteria", icon: ShieldCheck, color: "bg-teal-soft text-teal" },
            { label: "Critical gaps", value: criticalGaps, detail: "to address", icon: AlertCircle, color: "bg-rose-soft text-rose" },
          ].map(({ label, value, detail, icon: Icon, color }) => (
            <div key={label} className="flex flex-col items-center gap-1 px-2 text-center @min-[48rem]:flex-row @min-[48rem]:gap-3 @min-[48rem]:px-4 @min-[48rem]:text-left">
              <span className={cn("rounded-xl p-2 sm:p-2.5", color)}><Icon className="size-5" /></span>
              <div>
                <p className="text-xs font-medium text-ink-2 sm:text-sm">{label}</p>
                <span className="text-xl font-bold text-ink sm:text-2xl">{value}</span>
                <span className="block text-xs text-ink-2 @min-[72rem]:ml-2 @min-[72rem]:inline">{detail}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap justify-center gap-2 border-t border-line p-3 @min-[66rem]:border-t-0">
          <Button variant="secondary" onClick={() => refetch()} className="!px-3" title="Refresh from live records">
            <RefreshCw className="size-4" />Refresh
          </Button>
          <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="!px-3">
            <Save className="size-4" />{saveMutation.isPending ? "Saving…" : "Save Changes"}
          </Button>
        </div>
      </Card>

      <div className="grid items-start gap-5 @min-[54rem]:grid-cols-[7fr_5fr]">
        <div className="min-w-0 space-y-5">
          <Card>
            <div className="flex items-center gap-3 border-b border-line p-4 sm:p-5">
              <span className="rounded-xl bg-brand-soft p-2.5 text-brand"><ClipboardList className="size-5" /></span>
              <div>
                <h3 className="font-bold text-ink">Seven Criteria Scorecard</h3>
                <p className="mt-0.5 text-xs text-ink-2">Move a slider to preview how the score and grade change.</p>
              </div>
            </div>
            <div className="divide-y divide-line">
              {data.dimensions.map((dim) => {
                const code = dim.name.slice(0, 2);
                const currentVal = localScores[code] ?? dim.score;
                const atTarget = currentVal >= dim.target;
                const gap = dim.target - currentVal;
                return (
                  <div key={dim.name} className="px-4 py-4 transition-colors hover:bg-brand-soft/20 sm:px-5">
                    <div className="flex items-center gap-3">
                      <span className="rounded-lg bg-brand-soft p-2 text-brand">{CRITERION_ICONS[code]}</span>
                      <h4 className="flex-1 text-sm font-semibold text-ink [overflow-wrap:anywhere]">
                        <span className="mr-2 text-xs font-bold text-ink-3">{code}</span>{dim.name.slice(2).trim()}
                      </h4>
                      <span className="text-xl font-bold tabular-nums text-ink">{currentVal}%</span>
                    </div>
                    <div className="relative my-1 flex h-8 items-center">
                      <div aria-hidden="true" className="pointer-events-none absolute inset-x-2">
                        <div className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink-2 ring-2 ring-surface h-3.5 w-0.5" style={{ left: `${dim.target}%` }} />
                      </div>
                      <input type="range" min={0} max={100} value={currentVal}
                        aria-label={dim.name} aria-valuetext={`${currentVal}%, target ${dim.target}%`}
                        onChange={(e) => setLocalScores((prev) => ({ ...prev, [code]: Number(e.target.value) }))}
                        className="w-full cursor-pointer accent-[var(--brand-2)] h-8" />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span className={cn("rounded-md px-2 py-1 font-semibold", atTarget ? "bg-teal-soft text-teal" : gap <= 10 ? "bg-amber-soft text-amber" : "bg-rose-soft text-rose")}>
                        {atTarget ? "On target" : `${gap} ${gap === 1 ? "point" : "points"} below target`}
                      </span>
                      <span className="flex items-center gap-1.5 font-medium text-ink-2"><Target className="size-3.5" />Target {dim.target}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
          {/* Grade Scale */}
          <Card className="p-4 sm:p-5">
            <div className="flex items-center gap-2 pb-2.5 border-b border-line mb-3">
              <TrendingUp className="size-4 text-brand" /><h3 className="text-base font-bold text-ink">NAAC Grade Scale</h3>
            </div>
            <div className="space-y-1.5">
              {([
                { min: 85, max: 100, grade: "A++", label: "Outstanding",    tone: "teal"    },
                { min: 75, max: 84,  grade: "A+",  label: "Excellent",      tone: "teal"    },
                { min: 65, max: 74,  grade: "A",   label: "Very Good",      tone: "sky"     },
                { min: 55, max: 64,  grade: "B++", label: "Good",           tone: "sky"     },
                { min: 50, max: 54,  grade: "B+",  label: "Satisfactory",   tone: "amber"   },
                { min: 45, max: 49,  grade: "B",   label: "Adequate",       tone: "amber"   },
                { min: 0,  max: 44,  grade: "C",   label: "Below Standard", tone: "neutral" },
              ] as const).map((row) => {
                const active = liveOverall >= row.min && liveOverall <= row.max;
                return (
                  <div key={row.grade} className={cn("grid grid-cols-[1fr_1fr_2fr] items-center rounded-lg px-2.5 py-2 text-sm", active ? "bg-brand-soft font-bold text-brand" : "text-ink-3")}>
                    <span className="font-mono">{row.min}–{row.max}</span>
                    <span className="font-bold">{row.grade}</span>
                    <span className="text-right">{row.label}</span>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
        <div className="min-w-0 space-y-5">
          {/* Strengths */}
          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between pb-2.5 border-b border-line mb-3">
              <div className="flex items-center gap-2"><CheckCircle2 className="size-5 text-teal" /><h3 className="text-base font-bold text-ink">Strengths</h3></div>
              <span className="text-xs text-teal font-semibold">{localStrengths.length} recorded</span>
            </div>
            <div className="space-y-2">
              {localStrengths.map((s, idx) => (
                <div key={idx} className="flex items-start justify-between gap-2 rounded-lg bg-teal-soft/20 border border-teal/20 p-3 text-[13px] text-ink">
                  <span className="leading-relaxed [overflow-wrap:anywhere]">{s}</span>
                  <button aria-label={`Remove strength ${idx + 1}`} onClick={() => setLocalStrengths((prev) => prev.filter((_, i) => i !== idx))} className="text-ink-3 hover:text-rose -mr-1 -mt-1 rounded-md p-1.5 hover:bg-rose-soft transition shrink-0"><X className="size-4" /></button>
                </div>
              ))}
              {localStrengths.length === 0 && <p className="text-xs text-ink-3 italic py-1">No criteria at target yet.</p>}
              <div className="flex items-center gap-1.5 pt-1">
                <input type="text" aria-label="New strength" value={newStrength} onChange={(e) => setNewStrength(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && newStrength.trim()) { e.preventDefault(); setLocalStrengths((prev) => [...prev, newStrength.trim()]); setNewStrength(""); } }}
                  placeholder="Add a strength…" className={cn(inputClass, "min-w-0 text-sm")} />
                <Button aria-label="Add strength" variant="secondary" onClick={() => { if (newStrength.trim()) { setLocalStrengths((prev) => [...prev, newStrength.trim()]); setNewStrength(""); } }} className="!px-3 !bg-brand-soft !text-brand"><Plus className="size-4" /></Button>
              </div>
            </div>
          </Card>

          {/* Gaps */}
          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between pb-2.5 border-b border-line mb-3">
              <div className="flex items-center gap-2"><AlertCircle className="size-5 text-rose" /><h3 className="text-base font-bold text-ink">Evidence Gaps</h3></div>
              <span className="text-xs text-rose font-semibold">{localGaps.length} gaps</span>
            </div>
            <div className="space-y-2">
              {localGaps.map((g, idx) => (
                <div key={idx} className={cn("flex items-start justify-between gap-2 rounded-lg border p-3 text-[13px]", g.toLowerCase().includes("outside colossusiq") ? "bg-surface-2/40 border-line text-ink-3" : "bg-rose-soft/30 border-transparent text-ink")}>
                  <span className="leading-relaxed [overflow-wrap:anywhere]">{g}</span>
                  <button aria-label={`Remove evidence gap ${idx + 1}`} onClick={() => setLocalGaps((prev) => prev.filter((_, i) => i !== idx))} className="text-ink-3 hover:text-rose -mr-1 -mt-1 rounded-md p-1.5 hover:bg-rose-soft transition shrink-0"><X className="size-4" /></button>
                </div>
              ))}
              <div className="flex items-center gap-1.5 pt-1">
                <input type="text" aria-label="New evidence gap" value={newGap} onChange={(e) => setNewGap(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && newGap.trim()) { e.preventDefault(); setLocalGaps((prev) => [...prev, newGap.trim()]); setNewGap(""); } }}
                  placeholder="Flag an evidence gap…" className={cn(inputClass, "min-w-0 text-sm")} />
                <Button aria-label="Add evidence gap" variant="secondary" onClick={() => { if (newGap.trim()) { setLocalGaps((prev) => [...prev, newGap.trim()]); setNewGap(""); } }} className="!px-3 !bg-brand-soft !text-brand"><Plus className="size-4" /></Button>
              </div>
            </div>
          </Card>

          {/* Action Plan */}
          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between pb-2.5 border-b border-line mb-3">
              <div className="flex items-center gap-2"><Target className="size-5 text-brand" /><h3 className="text-base font-bold text-ink">Action Plan</h3></div>
              <span className="text-xs text-brand font-semibold">{localPlan.length} actions</span>
            </div>
            <div className="space-y-2">
              {localPlan.map((action, idx) => (
                <div key={idx} className="flex items-start justify-between gap-2 rounded-lg bg-surface-2 border border-line p-3 text-[13px] text-ink">
                  <div className="flex items-start gap-2">
                    <span className="rounded bg-brand text-white size-4 flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5">{idx + 1}</span>
                    <span className="leading-relaxed [overflow-wrap:anywhere]">{action}</span>
                  </div>
                  <button aria-label={`Remove action ${idx + 1}`} onClick={() => setLocalPlan((prev) => prev.filter((_, i) => i !== idx))} className="text-ink-3 hover:text-rose -mr-1 -mt-1 rounded-md p-1.5 hover:bg-rose-soft transition shrink-0"><X className="size-4" /></button>
                </div>
              ))}
              <div className="flex items-center gap-1.5 pt-1">
                <input type="text" aria-label="New action" value={newPlan} onChange={(e) => setNewPlan(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && newPlan.trim()) { e.preventDefault(); setLocalPlan((prev) => [...prev, newPlan.trim()]); setNewPlan(""); } }}
                  placeholder="Add an action item…" className={cn(inputClass, "min-w-0 text-sm")} />
                <Button aria-label="Add action" variant="secondary" onClick={() => { if (newPlan.trim()) { setLocalPlan((prev) => [...prev, newPlan.trim()]); setNewPlan(""); } }} className="!px-3 !bg-brand-soft !text-brand"><Plus className="size-4" /></Button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};
