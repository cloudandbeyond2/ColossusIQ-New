"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  Flame,
  Mail,
  MessageSquare,
  Mic,
  Presentation,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { apiFetch, ApiError } from "@/lib/api/client";
import {
  COMM_DIMENSIONS,
  COMM_MODES,
  CommOverview,
  CommPracticeAttempt,
  type CommMode,
} from "@/lib/api/communication-schemas";
import { ChartView } from "@/components/charts/chart-card";
import { LoadError } from "@/components/ui/load-error";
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
  toneClasses,
  toneForScore,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

const QUERY_KEY = ["communication"] as const;

const MODE_ICON: Record<CommMode, typeof Presentation> = {
  Presentation,
  "Public Speaking": Mic,
  "Workplace Email": Mail,
  "Workplace Conversation": MessageSquare,
};

const SHORT_DIM_LABEL: Record<(typeof COMM_DIMENSIONS)[number], string> = {
  "Grammar & Syntax": "Grammar",
  "Vocabulary & Terminology": "Vocabulary",
  "Fluency & Pacing": "Fluency",
  "Structure (STAR format)": "Structure",
  "Filler Word Control": "Filler Control",
};

const PracticeResponse = z.object({
  attempt: CommPracticeAttempt,
  overview: CommOverview,
});

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function CommunicationModule() {
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => apiFetch("/api/v1/communication", CommOverview),
  });

  if (query.isPending) {
    return (
      <div className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <Skeleton className="h-[340px]" />
          <Skeleton className="h-[340px]" />
        </div>
        <Skeleton className="h-[320px]" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  }

  return <CommunicationStudio data={query.data} />;
}

function CommunicationStudio({ data }: { data: CommOverview }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<CommMode>("Presentation");
  const [customTopic, setCustomTopic] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [responseText, setResponseText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedAttempt, setSelectedAttempt] = useState<CommPracticeAttempt | null>(null);

  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!timerRunning) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    timerRef.current = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [timerRunning]);

  const activePrompt = useMemo(
    () => data.prompts.find((p) => p.mode === mode) ?? data.prompts[0]!,
    [data.prompts, mode],
  );

  const submitMutation = useMutation({
    mutationFn: (payload: {
      mode: CommMode;
      promptTitle: string;
      promptText: string;
      responseText: string;
      durationSec?: number;
    }) => apiFetch("/api/v1/communication/practice", PracticeResponse, { method: "POST", body: payload }),
    onSuccess: (res) => {
      qc.setQueryData(QUERY_KEY, res.overview);
      setSelectedAttempt(res.attempt);
      setResponseText("");
      setTimerRunning(false);
      setElapsedSec(0);
      setFormError(null);
    },
    onError: (e) => {
      setFormError(e instanceof ApiError ? e.message : "Could not evaluate response.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/communication/history/${encodeURIComponent(id)}`, CommOverview, { method: "DELETE" }),
    onSuccess: (next, deletedId) => {
      qc.setQueryData(QUERY_KEY, next);
      if (selectedAttempt?.id === deletedId) {
        setSelectedAttempt(next.history[0] ?? null);
      }
    },
  });

  const handleModeChange = (nextMode: CommMode) => {
    setMode(nextMode);
    setCustomTopic(false);
    setFormError(null);
    setTimerRunning(false);
    setElapsedSec(0);
  };

  const wordCount = useMemo(
    () => (responseText.trim() ? responseText.trim().split(/\s+/).filter(Boolean).length : 0),
    [responseText],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const trimmed = responseText.trim();
    if (trimmed.length < 20) {
      setFormError("Write at least 20 characters to evaluate your response.");
      return;
    }
    const promptTitle = customTopic ? customTitle.trim() || `${mode} Custom Drill` : activePrompt.title;
    const promptText = customTopic ? `Custom ${mode} practice: ${promptTitle}` : activePrompt.prompt;

    submitMutation.mutate({
      mode,
      promptTitle,
      promptText,
      responseText: trimmed,
      durationSec: elapsedSec > 0 ? elapsedSec : undefined,
    });
  };

  const radar = useMemo(
    () => ({
      type: "radar" as const,
      title: data.headline,
      xKey: "name",
      series: ["Current", "Target"],
      data: data.dimensions.map((d) => ({ name: d.name, Current: d.score, Target: d.target })),
    }),
    [data.dimensions, data.headline],
  );

  const displayedAttempt = selectedAttempt ?? data.history[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Row 1: Radar + Dimensions */}
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader title={data.headline} subtitle="Current vs. target communication profile" />
          <div className="px-3 pb-4">
            <ChartView spec={radar} height={290} />
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Dimensions"
            subtitle={data.hasActivity ? `Overall ${data.overall}%` : "No drills recorded yet"}
            action={
              data.hasActivity ? (
                <div className="flex items-center gap-1.5">
                  {data.streakDays > 0 && (
                    <Badge tone="teal" className="gap-1">
                      <Flame className="size-3" /> {data.streakDays}d streak
                    </Badge>
                  )}
                  <Badge tone="neutral">{data.sessionsCount} drills</Badge>
                </div>
              ) : null
            }
          />
          <CardBody className="space-y-4">
            {data.dimensions.map((d) => (
              <div key={d.name}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-ink">{d.name}</span>
                  <span className="tabular-nums text-ink-2">
                    {d.score}
                    <span className="text-ink-3"> / target {d.target}</span>
                  </span>
                </div>
                <div className="relative">
                  <Progress
                    value={d.score}
                    tone={!data.hasActivity ? "neutral" : d.score >= d.target ? "teal" : toneForScore(d.score)}
                    label={d.name}
                  />
                  <span className="absolute -top-0.5 h-3 w-0.5 bg-ink" style={{ left: `${d.target}%` }} aria-hidden />
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      {/* Row 2: Practice Studio + Evaluation Feedback */}
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader
            title="Practice Studio"
            subtitle="Choose a format, write or time your response, and get instant feedback."
          />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {COMM_MODES.map((m) => {
                const Icon = MODE_ICON[m];
                const active = m === mode;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleModeChange(m)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors",
                      active
                        ? "border-brand bg-brand text-white"
                        : "border-line bg-surface text-ink-2 hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    <Icon className="size-3.5" /> {m}
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-line bg-surface-2/60 p-3.5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-ink">
                  {customTopic ? "Custom Topic" : activePrompt.title}
                </span>
                <button
                  type="button"
                  onClick={() => setCustomTopic((v) => !v)}
                  className="text-xs font-medium text-brand hover:underline"
                >
                  {customTopic ? "Use suggested prompt" : "Custom topic"}
                </button>
              </div>
              {customTopic ? (
                <input
                  type="text"
                  className={cn(inputClass, "mt-2")}
                  placeholder={`Enter your ${mode.toLowerCase()} topic...`}
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                />
              ) : (
                <p className="mt-1 text-ink-2">{activePrompt.prompt}</p>
              )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <Field
                label={mode === "Workplace Email" ? "Email draft" : "Your response"}
                htmlFor="comm-response"
                error={formError ?? undefined}
              >
                <textarea
                  id="comm-response"
                  rows={5}
                  className={cn(inputClass, "min-h-[132px] resize-y py-2.5")}
                  placeholder={
                    mode === "Workplace Email"
                      ? "Dear Dr. Meena,\n\nI am writing to share an update on..."
                      : "First, the main challenge our team faced was..."
                  }
                  value={responseText}
                  onChange={(e) => setResponseText(e.target.value)}
                />
              </Field>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs text-ink-3">
                  <span className="tabular-nums">
                    {wordCount} / ~{activePrompt.targetWords} words
                  </span>
                  {mode !== "Workplace Email" && (
                    <button
                      type="button"
                      onClick={() => setTimerRunning((r) => !r)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium transition-colors",
                        timerRunning
                          ? "border-rose/40 bg-rose-soft text-rose"
                          : "border-line bg-surface text-ink-2 hover:bg-surface-2",
                      )}
                    >
                      {timerRunning ? <Square className="size-3" /> : <Clock className="size-3" />}
                      {timerRunning
                        ? `Stop (${fmtTime(elapsedSec)})`
                        : elapsedSec > 0
                          ? `Resume (${fmtTime(elapsedSec)})`
                          : "Time speaking"}
                    </button>
                  )}
                </div>

                <Button type="submit" disabled={submitMutation.isPending}>
                  {submitMutation.isPending ? <Spinner /> : <Sparkles className="size-4" />}
                  {submitMutation.isPending ? "Evaluating..." : "Evaluate & Save"}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={displayedAttempt ? `Feedback · ${displayedAttempt.mode}` : "Evaluation Feedback"}
            subtitle={
              displayedAttempt
                ? `${displayedAttempt.promptTitle} · ${displayedAttempt.wordCount} words`
                : "Submit a response to view detailed scores"
            }
            action={
              displayedAttempt ? (
                <Badge tone={toneForScore(displayedAttempt.overall)}>{displayedAttempt.overall}%</Badge>
              ) : null
            }
          />
          <CardBody>
            {!displayedAttempt ? (
              <EmptyState
                title="Ready when you are"
                body="Pick a mode, write your response, and click Evaluate & Save."
              />
            ) : (
              <div className="space-y-4 text-sm">
                <p className="rounded-xl border border-line bg-surface-2/50 p-3 text-ink-2">
                  {displayedAttempt.feedback}
                </p>

                <div className="flex flex-wrap gap-2">
                  {COMM_DIMENSIONS.map((dim) => {
                    const score = displayedAttempt.dimensions[dim] ?? 0;
                    return (
                      <div
                        key={dim}
                        className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs"
                      >
                        <span className="text-ink-2">{SHORT_DIM_LABEL[dim]}</span>
                        <span className="font-semibold tabular-nums text-ink">{score}%</span>
                      </div>
                    );
                  })}
                </div>

                {displayedAttempt.fillersFound.length > 0 && (
                  <p className="text-xs text-amber">
                    Fillers spotted: <span className="font-medium">{displayedAttempt.fillersFound.join(", ")}</span>
                  </p>
                )}

                {displayedAttempt.improvedSample && (
                  <div className="rounded-xl border border-teal/30 bg-teal-soft/40 p-3 text-xs">
                    <div className="mb-1 font-semibold text-teal">Polished Sample</div>
                    <p className="whitespace-pre-line text-ink-2">{displayedAttempt.improvedSample}</p>
                  </div>
                )}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Row 3: Strengths, Gaps & Improvement Plan */}
      <div className="grid gap-6 md:grid-cols-3">
        <ListCard title="Strengths" items={data.strengths} tone="teal" />
        <ListCard title="Gaps" items={data.gaps} tone="amber" />
        <ListCard title="Improvement plan" items={data.plan} tone="brand" numbered />
      </div>

      {/* Row 4: Recent Practice History (compact) */}
      {data.history.length > 0 && (
        <Card>
          <CardHeader title="Recent Practice Sessions" subtitle="Select a session to inspect its feedback" />
          <CardBody>
            <div className="space-y-2">
              {data.history.slice(0, 5).map((item) => {
                const active = displayedAttempt?.id === item.id;
                return (
                  <div
                    key={item.id}
                    className={cn(
                      "group flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2 transition-colors",
                      active ? "border-brand bg-brand-soft/35" : "border-line bg-surface hover:bg-surface-2/60",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedAttempt(item)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <Badge tone="neutral" className="shrink-0 text-[11px]">
                        {item.mode}
                      </Badge>
                      <span className="truncate text-sm font-medium text-ink">{item.promptTitle}</span>
                      <span className="hidden shrink-0 text-xs text-ink-3 sm:inline">
                        {item.wordCount} words
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge tone={toneForScore(item.overall)}>{item.overall}%</Badge>
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(item.id)}
                        disabled={deleteMutation.isPending}
                        aria-label={`Delete ${item.promptTitle}`}
                        className="inline-flex size-7 items-center justify-center rounded-lg text-ink-3 hover:bg-rose-soft hover:text-rose sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

function ListCard({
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
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody>
        <ul className="space-y-2.5">
          {items.map((it, i) => (
            <li key={it} className="flex gap-2.5 text-sm text-ink-2">
              <span
                className={cn(
                  "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                  toneClasses[tone],
                )}
              >
                {numbered ? i + 1 : <CheckCircle2 className="size-3.5" aria-hidden />}
              </span>
              {it}
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
