"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Award,
  BookOpen,
  Check,
  Flame,
  HelpCircle,
  Lock,
  Medal,
  Sparkles,
  Target,
  Trophy,
} from "lucide-react";
import { useState } from "react";
import { LoadError } from "@/components/ui/load-error";
import {
  Badge as Pill,
  Button,
  Card,
  EmptyState,
  Progress,
  Skeleton,
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api/client";
import { AchievementsOverview, BADGE_GROUPS, type Badge } from "@/lib/api/achievements-schemas";
import { cn } from "@/lib/utils";
import { Modal } from "./assignments-shared";

const KEY = ["achievements"] as const;
const fmt = (n: number) => n.toLocaleString("en-IN");
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });

const TONE_BG: Record<Badge["tone"], string> = {
  brand: "bg-brand-soft text-brand",
  gold: "bg-gold-soft text-amber",
  teal: "bg-teal-soft text-teal",
  rose: "bg-rose-soft text-rose",
  amber: "bg-amber-soft text-amber",
  sky: "bg-sky-soft text-sky",
};

type SectionTab = "badges" | "activity" | "leaderboard";
type BadgeFilter = "all" | "earned" | "locked";

export function AchievementsModule() {
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => apiFetch("/api/v1/achievements", AchievementsOverview),
    staleTime: 0,
    refetchOnMount: "always",
  });

  const [section, setSection] = useState<SectionTab>("badges");
  const [filter, setFilter] = useState<BadgeFilter>("all");
  const [selectedBadge, setSelectedBadge] = useState<Badge | null>(null);
  const [showRulesModal, setShowRulesModal] = useState(false);

  if (q.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-12 rounded-xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;

  const d = q.data;
  const earned = d.badges.filter((b) => b.earned);
  const nextUp = d.badges
    .filter((b) => !b.earned)
    .sort((a, b) => b.value / b.target - a.value / a.target)
    .slice(0, 3);
  const levelSpan = Math.max(1, d.nextLevelAt - d.levelFrom);
  const levelPct = Math.max(0, Math.min(100, Math.round(((d.xp - d.levelFrom) / levelSpan) * 100)));
  const shownBadges = d.badges.filter((b) =>
    filter === "all" ? true : filter === "earned" ? b.earned : !b.earned
  );
  const fresh = d.xp === 0;

  const ringRadius = 30;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - levelPct / 100);
  const maxBreakdownXp = Math.max(1, ...d.breakdown.map((r) => r.xp));

  return (
    <div className="space-y-5">
      {/* ── Unified Level, Streak & Summary Card ── */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4 min-w-0">
            {/* Level Progress Ring */}
            <div className="relative flex size-20 shrink-0 items-center justify-center">
              <svg className="size-20 -rotate-90" viewBox="0 0 72 72" aria-hidden>
                <circle
                  cx="36"
                  cy="36"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="5"
                  className="stroke-surface-2"
                />
                <circle
                  cx="36"
                  cy="36"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  className="stroke-brand transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                <span className="text-[9px] font-semibold uppercase tracking-wider text-ink-3">
                  Lvl
                </span>
                <span className="mt-0.5 text-xl font-bold tabular-nums text-ink">{d.level}</span>
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone="brand">{d.levelTitle}</Pill>
                <span className="text-xs text-ink-3 tabular-nums">
                  {levelPct}% to Level {d.level + 1}
                </span>
              </div>
              <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-ink sm:text-3xl">
                {fmt(d.xp)} <span className="text-sm font-medium text-ink-3">XP</span>
              </p>
              <p className="mt-0.5 text-xs text-ink-3 tabular-nums">
                {fmt(Math.max(0, d.nextLevelAt - d.xp))} XP needed for Level {d.level + 1}
              </p>
            </div>
          </div>

          {/* Streak Pill + XP Rules Modal Trigger */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 px-4 py-2.5">
              <Flame
                className={cn("size-6 shrink-0", d.streak.current ? "text-amber" : "text-ink-3")}
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-bold tabular-nums text-ink">
                  {d.streak.current} {d.streak.current === 1 ? "day" : "days"} streak
                </p>
                <p className="text-[11px] text-ink-3">
                  {d.streak.activeToday
                    ? "Active today"
                    : d.streak.current
                    ? "Keep alive today"
                    : "Start today"}{" "}
                  · Best {d.streak.longest}
                </p>
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowRulesModal(true)}
              className="h-9 gap-1.5 text-xs"
            >
              <HelpCircle className="size-3.5 text-brand" />
              XP Rules
            </Button>
          </div>
        </div>

        {/* Integrated 4-Stat Strip */}
        <div className="grid grid-cols-2 divide-y divide-line border-t border-line bg-surface-2/35 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-5 py-3">
            <div className="flex items-center justify-between text-xs text-ink-3">
              <span>Badges Earned</span>
              <Medal className="size-3.5 text-brand" />
            </div>
            <p className="mt-1 text-lg font-bold tabular-nums text-ink">
              {earned.length} <span className="text-xs font-normal text-ink-3">/ {d.badges.length}</span>
            </p>
          </div>

          <div className="px-5 py-3">
            <div className="flex items-center justify-between text-xs text-ink-3">
              <span>Quizzes Passed</span>
              <Check className="size-3.5 text-teal" />
            </div>
            <p className="mt-1 text-lg font-bold tabular-nums text-ink">{d.stats.quizzesPassed}</p>
          </div>

          <div className="px-5 py-3">
            <div className="flex items-center justify-between text-xs text-ink-3">
              <span>Certificates</span>
              <Trophy className="size-3.5 text-amber" />
            </div>
            <p className="mt-1 text-lg font-bold tabular-nums text-ink">{d.stats.certificates}</p>
          </div>

          <div className="px-5 py-3">
            <div className="flex items-center justify-between text-xs text-ink-3">
              <span>Class Rank</span>
              <Target className="size-3.5 text-sky" />
            </div>
            <p className="mt-1 text-lg font-bold tabular-nums text-ink">
              {d.board.rank ? `#${d.board.rank}` : "—"}{" "}
              {d.board.rank ? (
                <span className="text-xs font-normal text-ink-3">of {d.board.of}</span>
              ) : null}
            </p>
          </div>
        </div>
      </Card>

      {fresh && (
        <EmptyState
          title="Your first XP is one quiz away"
          body="Take a quiz from My Quizzes, read a lesson in Courses, or hand in an assignment. Your XP, streak and badges update from what you actually do."
        />
      )}

      {/* ── Section Tabs + Filter Controls ── */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Achievements sections"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-line bg-surface p-1 shadow-xs"
        >
          {(
            [
              { id: "badges", label: "Badges", count: `${earned.length}/${d.badges.length}` },
              { id: "activity", label: "XP Breakdown & Activity", count: String(d.recent.length) },
              {
                id: "leaderboard",
                label: "Class Leaderboard",
                count: d.board.rank ? `#${d.board.rank}` : "—",
              },
            ] as const
          ).map((tab) => {
            const selected = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setSection(tab.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                  selected
                    ? "bg-brand text-white shadow-xs"
                    : "text-ink-2 hover:bg-surface-2 hover:text-ink"
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 text-[10px] tabular-nums",
                    selected ? "bg-white/20 text-white" : "bg-surface-2 text-ink-3"
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {section === "badges" && (
          <div
            className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface p-1 shadow-xs"
            role="tablist"
            aria-label="Filter badges"
          >
            {(["all", "earned", "locked"] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  "rounded-lg px-3 py-1 text-xs font-medium capitalize transition-colors",
                  filter === f
                    ? "bg-surface-2 font-semibold text-ink"
                    : "text-ink-3 hover:text-ink"
                )}
              >
                {f}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ── Tab 1: Badges ── */}
      {section === "badges" && (
        <div className="space-y-5">
          {/* Closest Milestones Strip (only shown on "all" or "locked" when locked badges exist) */}
          {filter !== "earned" && nextUp.length > 0 && (
            <div className="grid gap-3 md:grid-cols-3">
              {nextUp.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBadge(b)}
                  className="rounded-2xl border border-line bg-surface p-4 text-left shadow-card transition-all hover:border-brand/35 hover:shadow-md"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-brand">
                      Closest Milestone
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-ink-2">
                      {b.value}/{b.target}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-ink">{b.title}</p>
                  <p className="mt-0.5 text-xs text-ink-3">{b.description}</p>
                  <Progress
                    value={(b.value / b.target) * 100}
                    tone={b.tone}
                    className="mt-3 h-1.5"
                    label={`${b.title} progress`}
                  />
                </button>
              ))}
            </div>
          )}

          {!shownBadges.length ? (
            <Card className="p-8 text-center">
              <p className="text-sm text-ink-3">
                {filter === "earned"
                  ? "No badges earned yet. Switch to All to see how to unlock your first badge."
                  : "You have earned every badge."}
              </p>
            </Card>
          ) : (
            <div className="space-y-5">
              {BADGE_GROUPS.map((group) => {
                const list = shownBadges.filter((b) => b.group === group);
                if (!list.length) return null;
                return (
                  <section key={group} aria-label={group} className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-3">
                        {group}
                      </h3>
                      <span className="text-[11px] text-ink-3 tabular-nums">
                        {list.filter((b) => b.earned).length}/{list.length} earned
                      </span>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {list.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setSelectedBadge(b)}
                          className={cn(
                            "flex items-start gap-3.5 rounded-2xl border bg-surface p-4 text-left shadow-card transition-all hover:border-brand/35 hover:shadow-md",
                            b.earned ? "border-line" : "border-dashed border-line opacity-85"
                          )}
                        >
                          <div
                            className={cn(
                              "grid size-10 shrink-0 place-items-center rounded-xl",
                              b.earned ? TONE_BG[b.tone] : "bg-surface-2 text-ink-3"
                            )}
                            aria-hidden="true"
                          >
                            {b.earned ? <Medal className="size-5" /> : <Lock className="size-4" />}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-sm font-semibold text-ink">{b.title}</p>
                              {b.earned ? (
                                <Pill tone="teal">Earned</Pill>
                              ) : (
                                <span className="text-[11px] font-medium tabular-nums text-ink-3">
                                  {b.value}/{b.target}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-xs text-ink-3">{b.description}</p>
                            {!b.earned && (
                              <Progress
                                value={(b.value / b.target) * 100}
                                tone={b.tone}
                                className="mt-2.5 h-1.5"
                                label={`${b.title} progress`}
                              />
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Tab 2: XP Breakdown & Recent Activity ── */}
      {section === "activity" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-ink">Where Your XP Came From</h3>
                <p className="text-xs text-ink-3">Computed live across all portal activities</p>
              </div>
              <BookOpen className="size-4 text-brand" />
            </div>

            <div className="space-y-3.5">
              {d.breakdown.map((r) => (
                <div key={r.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-ink">
                      {r.label} <span className="text-ink-3">({r.count})</span>
                    </span>
                    <span className="font-semibold tabular-nums text-ink">{fmt(r.xp)} XP</span>
                  </div>
                  <Progress
                    value={r.xp > 0 ? Math.max(4, Math.round((r.xp / maxBreakdownXp) * 100)) : 0}
                    tone="brand"
                    className="h-1.5"
                  />
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-ink">Recent XP Activity</h3>
                <p className="text-xs text-ink-3">Latest verified milestones</p>
              </div>
              <Sparkles className="size-4 text-teal" />
            </div>

            {!d.recent.length ? (
              <p className="py-6 text-center text-xs text-ink-3">No activity recorded yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {d.recent.map((e, i) => (
                  <li
                    key={`${e.at}-${i}`}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-ink">{e.label}</span>
                      <span className="text-[11px] text-ink-3">{when(e.at)}</span>
                    </span>
                    <Pill tone="teal">+{e.xp} XP</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* ── Tab 3: Class Leaderboard ── */}
      {section === "leaderboard" && (
        <Card className="p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-ink">Class Leaderboard</h3>
            <p className="text-xs text-ink-3">
              Ranked by learning XP (quizzes, certificates, and lessons). Classmates stay anonymous.
            </p>
          </div>

          {!d.board.top.length ? (
            <p className="py-6 text-center text-xs text-ink-3">
              Nobody in your college has earned learning XP yet. Be the first.
            </p>
          ) : (
            <ol className="space-y-2">
              {d.board.top.map((t, i) => (
                <li
                  key={`${t.rank}-${i}`}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-4 py-3 text-sm",
                    t.you ? "border border-brand/25 bg-brand-soft" : "bg-surface-2/60"
                  )}
                >
                  <span className="w-8 shrink-0 font-bold tabular-nums text-ink">#{t.rank}</span>
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">
                    {t.you ? "You" : "Classmate"}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-ink">
                    {fmt(t.xp)} XP
                  </span>
                </li>
              ))}
            </ol>
          )}

          {d.board.toNext !== null && (
            <p className="text-xs text-ink-3">
              Earn <span className="font-semibold text-ink">{fmt(d.board.toNext)}</span> more
              learning XP to move up a rank.
            </p>
          )}
        </Card>
      )}

      {/* ── Badge Detail Modal ── */}
      {selectedBadge && (
        <Modal title={selectedBadge.title} onClose={() => setSelectedBadge(null)}>
          <div className="space-y-4">
            <div className="flex items-center gap-3.5">
              <div
                className={cn(
                  "grid size-12 shrink-0 place-items-center rounded-2xl",
                  selectedBadge.earned ? TONE_BG[selectedBadge.tone] : "bg-surface-2 text-ink-3"
                )}
              >
                {selectedBadge.earned ? (
                  <Award className="size-6" />
                ) : (
                  <Lock className="size-5" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <Pill tone={selectedBadge.earned ? "teal" : "neutral"}>
                    {selectedBadge.earned ? "Unlocked" : "In Progress"}
                  </Pill>
                  <span className="text-xs text-ink-3">{selectedBadge.group}</span>
                </div>
                <p className="mt-1 text-sm text-ink-2">{selectedBadge.description}</p>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-surface-2/50 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink-2">Milestone Progress</span>
                <span className="font-bold tabular-nums text-ink">
                  {selectedBadge.value} / {selectedBadge.target}
                </span>
              </div>
              <Progress
                value={(selectedBadge.value / selectedBadge.target) * 100}
                tone={selectedBadge.earned ? "teal" : selectedBadge.tone}
              />
            </div>

            <div className="flex justify-end border-t border-line pt-3">
              <Button variant="secondary" size="sm" onClick={() => setSelectedBadge(null)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── XP Rules Modal ── */}
      {showRulesModal && (
        <Modal title="How XP & Streaks Are Earned" onClose={() => setShowRulesModal(false)}>
          <div className="space-y-4">
            <ul className="divide-y divide-line text-xs">
              {d.rules.map((r) => (
                <li key={r.label} className="flex items-center justify-between gap-3 py-2">
                  <span className="text-ink-2">{r.label}</span>
                  <Pill tone="brand">+{r.xp} XP</Pill>
                </li>
              ))}
            </ul>
            <p className="rounded-xl bg-surface-2/60 p-3 text-[11px] text-ink-3">
              A streak day counts whenever you attempt a quiz, complete exam prep, or hand in an assignment (India Standard Time).
            </p>
            <div className="flex justify-end border-t border-line pt-3">
              <Button variant="secondary" size="sm" onClick={() => setShowRulesModal(false)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
