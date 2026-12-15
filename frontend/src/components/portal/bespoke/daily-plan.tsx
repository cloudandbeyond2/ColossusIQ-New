"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  Clock,
  Edit3,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api/client";
import {
  DAILY_BLOCK_CATEGORIES,
  DailyPlanOverview,
  type DailyBlockCategory,
  type DailyPlanPreferences,
  type DailyRoutineBlock,
  type DailyRoutineDay,
} from "@/lib/api/daily-plan-schemas";
import { LoadError } from "@/components/ui/load-error";
import { Notice } from "@/components/ui/notices";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Progress,
  Skeleton,
  Spinner,
  inputClass,
  toneBar,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

const QUERY_KEY = ["daily-plan"] as const;

type FilterGroup = "all" | "academics" | "study" | "activities";

const FILTER_GROUPS: Array<{ id: FilterGroup; label: string; tags?: ReadonlySet<DailyBlockCategory> }> = [
  { id: "all", label: "All" },
  { id: "academics", label: "Classes & Exams", tags: new Set(["Class", "Lab", "Exam"]) },
  { id: "study", label: "Study & Tasks", tags: new Set(["Study", "Revision", "Assignment", "Project"]) },
  { id: "activities", label: "Clubs, Sports & Life", tags: new Set(["Club", "Sports", "Event", "Career", "Wellness", "Break", "Custom"]) },
];

function fmtDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function fmtIndianTime(hhmm: string): string {
  const [hRaw = 0, mRaw = 0] = hhmm.split(":").map(Number);
  const period = hRaw >= 12 ? "PM" : "AM";
  const h12 = hRaw % 12 || 12;
  return `${h12}:${String(mRaw).padStart(2, "0")} ${period}`;
}

function fmtIndianDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function blockState(
  block: DailyRoutineBlock,
  isToday: boolean,
  nowTime: string,
  nextBlockId: string | null,
): "now" | "next" | "past" | "upcoming" {
  if (!isToday) return "upcoming";
  if (block.time <= nowTime && nowTime < block.endTime) return "now";
  if (block.id === nextBlockId) return "next";
  if (block.endTime <= nowTime) return "past";
  return "upcoming";
}

export function DailyPlanModule() {
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => apiFetch("/api/v1/daily-plan", DailyPlanOverview),
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });

  if (query.isPending) {
    return (
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Skeleton className="h-[460px]" />
        <Skeleton className="h-[320px]" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  }

  return <DailyPlanBoard data={query.data} isFetching={query.isFetching} onRefresh={() => void query.refetch()} />;
}

function DailyPlanBoard({
  data,
  isFetching,
  onRefresh,
}: {
  data: DailyPlanOverview;
  isFetching: boolean;
  onRefresh: () => void;
}) {
  const qc = useQueryClient();
  const [selectedDate, setSelectedDate] = useState<string>(data.todayDate);
  const [viewMode, setViewMode] = useState<"day" | "week">("day");
  const [filter, setFilter] = useState<FilterGroup>("all");
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingBlock, setEditingBlock] = useState<DailyRoutineBlock | null>(null);
  const [showPrefs, setShowPrefs] = useState(false);

  const [blockForm, setBlockForm] = useState<{
    time: string;
    durationMin: string;
    title: string;
    subtitle: string;
    category: DailyBlockCategory;
  }>({
    time: "18:00",
    durationMin: "45",
    title: "",
    subtitle: "",
    category: "Custom",
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [prefsForm, setPrefsForm] = useState<DailyPlanPreferences>(data.preferences);
  const [prefsSaved, setPrefsSaved] = useState(false);

  const activeDay: DailyRoutineDay = useMemo(
    () => data.days.find((d) => d.date === selectedDate) ?? data.days[0]!,
    [data.days, selectedDate],
  );

  const setOverview = (next: DailyPlanOverview) => qc.setQueryData(QUERY_KEY, next);

  const toggleMutation = useMutation({
    mutationFn: (payload: { date: string; blockId: string; done: boolean; studyTaskId?: string }) =>
      apiFetch("/api/v1/daily-plan/toggle", DailyPlanOverview, { method: "PATCH", body: payload }),
    onSuccess: setOverview,
  });

  const addMutation = useMutation({
    mutationFn: (payload: {
      date: string;
      time: string;
      durationMin: number;
      title: string;
      subtitle?: string;
      category: DailyBlockCategory;
    }) => apiFetch("/api/v1/daily-plan/blocks", DailyPlanOverview, { method: "POST", body: payload }),
    onSuccess: (next) => {
      setOverview(next);
      setShowAddForm(false);
      setFormError(null);
      setBlockForm({ time: "18:00", durationMin: "45", title: "", subtitle: "", category: "Custom" });
    },
    onError: (e) => setFormError(e instanceof ApiError ? e.message : "Could not save block."),
  });

  const editMutation = useMutation({
    mutationFn: (payload: {
      date: string;
      id: string;
      time: string;
      durationMin: number;
      title: string;
      subtitle?: string;
      category: DailyBlockCategory;
    }) => apiFetch("/api/v1/daily-plan/blocks", DailyPlanOverview, { method: "PATCH", body: payload }),
    onSuccess: (next) => {
      setOverview(next);
      setEditingBlock(null);
      setShowAddForm(false);
      setFormError(null);
      setBlockForm({ time: "18:00", durationMin: "45", title: "", subtitle: "", category: "Custom" });
    },
    onError: (e) => setFormError(e instanceof ApiError ? e.message : "Could not update block."),
  });

  const removeMutation = useMutation({
    mutationFn: (payload: { date: string; blockId: string; custom?: boolean }) =>
      apiFetch("/api/v1/daily-plan/blocks", DailyPlanOverview, { method: "DELETE", body: payload }),
    onSuccess: setOverview,
  });

  const resetDayMutation = useMutation({
    mutationFn: (date: string) =>
      apiFetch("/api/v1/daily-plan/reset-day", DailyPlanOverview, { method: "POST", body: { date } }),
    onSuccess: setOverview,
  });

  const prefsMutation = useMutation({
    mutationFn: (payload: DailyPlanPreferences) =>
      apiFetch("/api/v1/daily-plan/preferences", DailyPlanOverview, { method: "PUT", body: payload }),
    onSuccess: (next) => {
      setOverview(next);
      setPrefsForm(next.preferences);
      setPrefsSaved(true);
      setTimeout(() => setPrefsSaved(false), 2500);
    },
  });

  const activeFilterTags = FILTER_GROUPS.find((g) => g.id === filter)?.tags;
  const filterItems = (items: DailyRoutineBlock[]) =>
    activeFilterTags ? items.filter((b) => activeFilterTags.has(b.tag)) : items;

  const openCreateForm = () => {
    setEditingBlock(null);
    setFormError(null);
    setBlockForm({ time: "18:00", durationMin: "45", title: "", subtitle: "", category: "Custom" });
    setShowAddForm((prev) => !prev);
  };

  const openEditForm = (block: DailyRoutineBlock) => {
    setEditingBlock(block);
    setFormError(null);
    setBlockForm({
      time: block.time,
      durationMin: String(block.durationMin),
      title: block.title,
      subtitle: block.subtitle ?? "",
      category: block.tag,
    });
    setShowAddForm(true);
  };

  const submitBlock = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const title = blockForm.title.trim();
    const durationMin = Number(blockForm.durationMin);
    if (title.length < 2) {
      setFormError("Please enter a short title (at least 2 characters).");
      return;
    }
    if (!Number.isInteger(durationMin) || durationMin < 10 || durationMin > 480) {
      setFormError("Duration must be between 10 and 480 minutes.");
      return;
    }

    if (editingBlock) {
      editMutation.mutate({
        date: activeDay.date,
        id: editingBlock.id,
        time: blockForm.time,
        durationMin,
        title,
        subtitle: blockForm.subtitle.trim() || undefined,
        category: blockForm.category,
      });
    } else {
      addMutation.mutate({
        date: activeDay.date,
        time: blockForm.time,
        durationMin,
        title,
        subtitle: blockForm.subtitle.trim() || undefined,
        category: blockForm.category,
      });
    }
  };

  const todayPct = data.summary.todayTotal
    ? Math.round((data.summary.todayDone / data.summary.todayTotal) * 100)
    : 0;

  return (
    <div className="space-y-5">
      {/* Compact Top Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTER_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setFilter(g.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                filter === g.id
                  ? "border-brand bg-brand text-white"
                  : "border-line bg-surface text-ink-2 hover:bg-surface-2 hover:text-ink",
              )}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden text-xs text-ink-3 sm:inline">IST · {fmtIndianTime(data.nowTime)}</span>
          <div className="flex items-center rounded-xl border border-line bg-surface p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("day")}
              className={cn(
                "rounded-lg px-2.5 py-1 font-medium transition-colors",
                viewMode === "day" ? "bg-surface-2 text-ink" : "text-ink-3 hover:text-ink",
              )}
            >
              Day
            </button>
            <button
              type="button"
              onClick={() => setViewMode("week")}
              className={cn(
                "rounded-lg px-2.5 py-1 font-medium transition-colors",
                viewMode === "week" ? "bg-surface-2 text-ink" : "text-ink-3 hover:text-ink",
              )}
            >
              7-Day
            </button>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setShowPrefs((v) => !v)} title="Routine Preferences">
            <SlidersHorizontal className="size-3.5" /> Preferences
          </Button>
          <Button size="sm" variant="secondary" onClick={onRefresh} disabled={isFetching} title="Sync schedule">
            <RefreshCw className={cn("size-3.5", isFetching && "animate-spin")} />
          </Button>
          <Button size="sm" onClick={openCreateForm}>
            <Plus className="size-3.5" /> Add Block
          </Button>
        </div>
      </div>

      {/* Preferences Drawer (only when toggled) */}
      {showPrefs && (
        <Card>
          <CardHeader
            title="Routine Preferences"
            subtitle="Customize your wake/sleep window and daily study mix."
            action={
              <button
                type="button"
                onClick={() => setShowPrefs(false)}
                className="rounded-lg p-1 text-ink-3 hover:bg-surface-2 hover:text-ink"
                aria-label="Close preferences"
              >
                <X className="size-4" />
              </button>
            }
          />
          <CardBody>
            <form
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                prefsMutation.mutate(prefsForm);
              }}
            >
              <Field label="Wake-up time" htmlFor="dp-wake">
                <input
                  id="dp-wake"
                  type="time"
                  className={inputClass}
                  value={prefsForm.wakeTime}
                  onChange={(e) => setPrefsForm({ ...prefsForm, wakeTime: e.target.value })}
                />
              </Field>
              <Field label="Sleep wind-down" htmlFor="dp-sleep">
                <input
                  id="dp-sleep"
                  type="time"
                  className={inputClass}
                  value={prefsForm.sleepTime}
                  onChange={(e) => setPrefsForm({ ...prefsForm, sleepTime: e.target.value })}
                />
              </Field>
              <Field label="Study goal (hrs/day)" htmlFor="dp-study-hrs">
                <input
                  id="dp-study-hrs"
                  type="number"
                  min={1}
                  max={8}
                  className={inputClass}
                  value={prefsForm.studyGoalHours}
                  onChange={(e) => setPrefsForm({ ...prefsForm, studyGoalHours: Number(e.target.value) || 3 })}
                />
              </Field>
              <div className="flex flex-col gap-2 text-xs font-medium text-ink">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={prefsForm.includeWellness}
                    onChange={(e) => setPrefsForm({ ...prefsForm, includeWellness: e.target.checked })}
                    className="size-4 accent-teal"
                  />
                  Include morning wellness
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={prefsForm.includeCareer}
                    onChange={(e) => setPrefsForm({ ...prefsForm, includeCareer: e.target.checked })}
                    className="size-4 accent-teal"
                  />
                  Include career drills
                </label>
              </div>
              <div className="flex items-center gap-2">
                <Button type="submit" size="sm" disabled={prefsMutation.isPending}>
                  {prefsMutation.isPending ? <Spinner /> : null}
                  Save
                </Button>
                {prefsSaved && <span className="text-xs font-medium text-teal">Saved</span>}
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      {/* Add / Edit Custom Block Form (only when toggled) */}
      {showAddForm && (
        <Card className="border-brand/30">
          <CardHeader
            title={editingBlock ? "Edit Custom Block" : `Add Block · ${activeDay.shortLabel}`}
            subtitle={fmtIndianDate(activeDay.date)}
            action={
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(false);
                  setEditingBlock(null);
                }}
                className="rounded-lg p-1 text-ink-3 hover:bg-surface-2 hover:text-ink"
                aria-label="Close form"
              >
                <X className="size-4" />
              </button>
            }
          />
          <CardBody>
            <form onSubmit={submitBlock} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
              <Field label="Start time" htmlFor="blk-time">
                <input
                  id="blk-time"
                  type="time"
                  className={inputClass}
                  value={blockForm.time}
                  onChange={(e) => setBlockForm({ ...blockForm, time: e.target.value })}
                  required
                />
              </Field>
              <Field label="Duration (min)" htmlFor="blk-dur">
                <input
                  id="blk-dur"
                  type="number"
                  min={10}
                  max={480}
                  step={5}
                  className={inputClass}
                  value={blockForm.durationMin}
                  onChange={(e) => setBlockForm({ ...blockForm, durationMin: e.target.value })}
                  required
                />
              </Field>
              <Field label="Category" htmlFor="blk-cat">
                <select
                  id="blk-cat"
                  className={inputClass}
                  value={blockForm.category}
                  onChange={(e) => setBlockForm({ ...blockForm, category: e.target.value as DailyBlockCategory })}
                >
                  {DAILY_BLOCK_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="sm:col-span-2 lg:col-span-3">
                <Field label="Title" htmlFor="blk-title" error={formError ?? undefined}>
                  <input
                    id="blk-title"
                    type="text"
                    placeholder="e.g., Revise OS Deadlocks or Gym"
                    className={inputClass}
                    value={blockForm.title}
                    onChange={(e) => setBlockForm({ ...blockForm, title: e.target.value })}
                    required
                  />
                </Field>
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <Field label="Notes (optional)" htmlFor="blk-sub">
                  <input
                    id="blk-sub"
                    type="text"
                    placeholder="Location or focus notes"
                    className={inputClass}
                    value={blockForm.subtitle}
                    onChange={(e) => setBlockForm({ ...blockForm, subtitle: e.target.value })}
                  />
                </Field>
              </div>
              <div className="flex items-end gap-2 lg:col-span-2">
                <Button type="submit" disabled={addMutation.isPending || editMutation.isPending}>
                  {addMutation.isPending || editMutation.isPending ? <Spinner /> : null}
                  {editingBlock ? "Save Changes" : "Add to Schedule"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowAddForm(false);
                    setEditingBlock(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      {/* Main Schedule + Clean Right Sidebar */}
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          {viewMode === "day" ? (
            <>
              {/* 7-Day Selector Tabs */}
              <div className="flex gap-2 overflow-x-auto pb-1">
                {data.days.map((d) => {
                  const active = d.date === activeDay.date;
                  const doneCount = d.items.filter((b) => b.done).length;
                  return (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => setSelectedDate(d.date)}
                      className={cn(
                        "flex min-w-[96px] shrink-0 flex-col items-start rounded-xl border px-3 py-2 text-left transition-all",
                        active
                          ? "border-brand bg-brand-soft/60 shadow-xs"
                          : "border-line bg-surface hover:bg-surface-2",
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className={cn("text-xs font-semibold", active ? "text-brand" : "text-ink")}>
                          {d.shortLabel}
                        </span>
                        {d.examToday ? (
                          <span className="size-2 rounded-full bg-rose" title={`Exam: ${d.examToday}`} />
                        ) : d.isHoliday ? (
                          <span className="size-2 rounded-full bg-teal" title={`Holiday: ${d.holidayName}`} />
                        ) : null}
                      </div>
                      <span className="mt-0.5 text-[11px] text-ink-3 tabular-nums">
                        {doneCount}/{d.items.length}
                      </span>
                    </button>
                  );
                })}
              </div>

              <DayScheduleCard
                day={activeDay}
                items={filterItems(activeDay.items)}
                isToday={activeDay.date === data.todayDate}
                nowTime={data.nowTime}
                isMutating={toggleMutation.isPending || removeMutation.isPending}
                onToggle={(block) =>
                  toggleMutation.mutate({
                    date: activeDay.date,
                    blockId: block.id,
                    done: !block.done,
                    studyTaskId: block.studyTaskId,
                  })
                }
                onEdit={openEditForm}
                onRemove={(block) =>
                  removeMutation.mutate({
                    date: activeDay.date,
                    blockId: block.id,
                    custom: block.custom,
                  })
                }
                onRestoreDefaults={() => resetDayMutation.mutate(activeDay.date)}
                isRestoring={resetDayMutation.isPending}
              />
            </>
          ) : (
            <div className="space-y-5">
              {data.days.map((d) => (
                <DayScheduleCard
                  key={d.date}
                  day={d}
                  items={filterItems(d.items)}
                  isToday={d.date === data.todayDate}
                  nowTime={data.nowTime}
                  isMutating={toggleMutation.isPending || removeMutation.isPending}
                  onToggle={(block) =>
                    toggleMutation.mutate({
                      date: d.date,
                      blockId: block.id,
                      done: !block.done,
                      studyTaskId: block.studyTaskId,
                    })
                  }
                  onEdit={(block) => {
                    setSelectedDate(d.date);
                    openEditForm(block);
                  }}
                  onRemove={(block) =>
                    removeMutation.mutate({
                      date: d.date,
                      blockId: block.id,
                      custom: block.custom,
                    })
                  }
                  onRestoreDefaults={() => resetDayMutation.mutate(d.date)}
                  isRestoring={resetDayMutation.isPending}
                />
              ))}
            </div>
          )}
        </div>

        {/* Clean, Focused Right Sidebar */}
        <div className="space-y-4">
          <Card>
            <CardBody className="space-y-4 p-4">
              <div>
                <div className="flex items-center justify-between text-xs font-medium text-ink-3">
                  <span>Today&apos;s Progress</span>
                  <span className="font-semibold text-teal tabular-nums">
                    {data.summary.todayDone}/{data.summary.todayTotal} · {fmtDuration(data.summary.todayMinutes)}
                  </span>
                </div>
                <Progress value={todayPct} tone="teal" className="mt-2" label="Today routine completion" />
              </div>

              {data.summary.nextExam && (
                <div className="border-t border-line pt-3">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Next Exam</span>
                  <p className="mt-0.5 text-sm font-semibold text-ink">{data.summary.nextExam.title}</p>
                  <p className="text-xs font-medium text-amber">
                    {data.summary.nextExam.daysAway === 0
                      ? "Scheduled today"
                      : `In ${data.summary.nextExam.daysAway} day${data.summary.nextExam.daysAway === 1 ? "" : "s"} · ${fmtIndianDate(data.summary.nextExam.date)}`}
                  </p>
                </div>
              )}

              {data.summary.pendingAssignments > 0 && (
                <div className="flex items-center justify-between border-t border-line pt-3 text-xs">
                  <span className="text-ink-2">
                    <strong className="text-ink">{data.summary.pendingAssignments}</strong> pending assignment
                    {data.summary.pendingAssignments === 1 ? "" : "s"}
                  </span>
                  <Link href="/student/assignments" className="inline-flex items-center gap-0.5 font-medium text-brand hover:underline">
                    Open <ArrowUpRight className="size-3" />
                  </Link>
                </div>
              )}

              {data.summary.weakestTopic && data.summary.weakestTopic.mastery > 0 && (
                <div className="border-t border-line pt-3 text-xs">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Revision Priority</span>
                  <p className="mt-0.5 font-medium text-ink">
                    {data.summary.weakestTopic.topic} ({data.summary.weakestTopic.subject})
                  </p>
                  <p className="text-ink-3">{data.summary.weakestTopic.mastery}% mastery</p>
                </div>
              )}
            </CardBody>
          </Card>

          {data.tips.map((tip) => (
            <Notice key={tip} tone="sky">
              {tip}
            </Notice>
          ))}
        </div>
      </div>
    </div>
  );
}

function DayScheduleCard({
  day,
  items,
  isToday,
  nowTime,
  isMutating,
  onToggle,
  onEdit,
  onRemove,
  onRestoreDefaults,
  isRestoring,
}: {
  day: DailyRoutineDay;
  items: DailyRoutineBlock[];
  isToday: boolean;
  nowTime: string;
  isMutating: boolean;
  onToggle: (block: DailyRoutineBlock) => void;
  onEdit: (block: DailyRoutineBlock) => void;
  onRemove: (block: DailyRoutineBlock) => void;
  onRestoreDefaults: () => void;
  isRestoring: boolean;
}) {
  const nextBlockId = useMemo(() => {
    if (!isToday) return null;
    return items.find((b) => !b.done && b.time > nowTime)?.id ?? null;
  }, [isToday, items, nowTime]);

  const doneCount = day.items.filter((b) => b.done).length;

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span>{day.label}</span>
            {day.isHoliday && (
              <Badge tone="teal">Holiday{day.holidayName ? `: ${day.holidayName}` : ""}</Badge>
            )}
            {day.examToday && <Badge tone="rose">Exam: {day.examToday}</Badge>}
            {day.isWeekend && !day.isHoliday && <Badge tone="neutral">Weekend</Badge>}
          </span>
        }
        subtitle={`${doneCount} of ${day.items.length} completed`}
        action={
          <Button
            size="sm"
            variant="ghost"
            onClick={onRestoreDefaults}
            disabled={isRestoring}
            title="Restore dismissed blocks for this day"
            className="text-xs text-ink-3"
          >
            <RotateCcw className="size-3.5" /> Restore
          </Button>
        }
      />
      <CardBody>
        {items.length === 0 ? (
          <EmptyState
            title="No matching blocks"
            body="Try clearing the category filter or add a custom block."
          />
        ) : (
          <ol className="space-y-2">
            {items.map((it) => {
              const state = blockState(it, isToday, nowTime, nextBlockId);
              return (
                <li
                  key={it.id}
                  className={cn(
                    "group flex items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-all sm:items-center",
                    it.done
                      ? "border-line/70 bg-surface-2/50 opacity-70"
                      : state === "now"
                        ? "border-brand bg-brand-soft/35"
                        : "border-line bg-surface hover:border-brand/30",
                  )}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={it.done}
                    aria-label={`Mark ${it.title} as ${it.done ? "incomplete" : "complete"}`}
                    disabled={isMutating}
                    onClick={() => onToggle(it)}
                    className={cn(
                      "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors sm:mt-0",
                      it.done
                        ? "border-teal bg-teal text-white"
                        : "border-line bg-surface hover:border-brand",
                    )}
                  >
                    {it.done ? <Check className="size-3.5 stroke-[2.5]" /> : null}
                  </button>

                  <div className="w-24 shrink-0 text-xs tabular-nums">
                    <div className="font-semibold text-ink">{fmtIndianTime(it.time)}</div>
                    <div className="inline-flex items-center gap-1 text-[11px] text-ink-3">
                      <Clock className="size-3" /> {fmtDuration(it.durationMin)}
                    </div>
                  </div>

                  <span className={cn("h-7 w-1 shrink-0 rounded-full", toneBar[it.tone])} aria-hidden />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {it.href ? (
                        <Link
                          href={it.href}
                          className={cn(
                            "text-sm font-medium hover:text-brand hover:underline",
                            it.done ? "line-through text-ink-3" : "text-ink",
                          )}
                        >
                          {it.title}
                        </Link>
                      ) : (
                        <span
                          className={cn(
                            "text-sm font-medium",
                            it.done ? "line-through text-ink-3" : "text-ink",
                          )}
                        >
                          {it.title}
                        </span>
                      )}
                      {state === "now" && !it.done && (
                        <Badge tone="brand" className="text-[10px]">
                          Now
                        </Badge>
                      )}
                      {state === "next" && !it.done && (
                        <Badge tone="sky" className="text-[10px]">
                          Up next
                        </Badge>
                      )}
                    </div>
                    {it.subtitle && <p className="mt-0.5 text-xs text-ink-3">{it.subtitle}</p>}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <Badge tone={it.tone} className="hidden sm:inline-flex">
                      {it.tag}
                    </Badge>
                    {it.custom && (
                      <button
                        type="button"
                        onClick={() => onEdit(it)}
                        title="Edit block"
                        className="inline-flex size-7 items-center justify-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                      >
                        <Edit3 className="size-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemove(it)}
                      disabled={isMutating}
                      title={it.custom ? "Delete custom block" : "Dismiss block"}
                      aria-label={`Remove ${it.title}`}
                      className="inline-flex size-7 items-center justify-center rounded-lg text-ink-3 hover:bg-rose-soft hover:text-rose sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardBody>
    </Card>
  );
}
