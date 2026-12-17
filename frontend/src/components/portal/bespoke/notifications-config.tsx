"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Globe,
  Mail,
  MessageSquare,
  Moon,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Users,
  Volume2,
  Zap,
  Download,
} from "@/components/ui/fi-icons";
import React, { useMemo, useState } from "react";
import { z } from "zod";
import { downloadCsv } from "@/lib/csv";
import { apiFetch, ApiError } from "@/lib/api/client";
import { SettingsData, UpdateSettingsReply } from "@/lib/api/schemas";
import { TemplateSkeleton } from "@/components/modules/shared";
import { LoadError } from "@/components/ui/load-error";
import {
  Badge,
  Button,
  Field,
  inputClass,
  Spinner,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

const DeliveryLogItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  channel: z.enum(["web", "email", "push", "sms", "whatsapp"]),
  targetRole: z.string(),
  dispatchedAt: z.string(),
  status: z.string(),
  reason: z.string().optional(),
});

const TestNotificationReplySchema = z.object({
  delivered: z.boolean(),
  channel: z.string(),
  status: z.string(),
  reason: z.string().optional(),
  notification: z.any().optional(),
});

type ActiveTab = "channels" | "rules" | "quiet" | "simulator" | "logs";

const sections = [
  { id: "channels", label: "Channels", icon: Radio },
  { id: "rules", label: "Event rules", icon: Volume2 },
  { id: "quiet", label: "Quiet hours & limits", icon: Moon },
  { id: "simulator", label: "Live test", icon: Send },
  { id: "logs", label: "Delivery log", icon: Clock },
] as const;

type SwitchProps = {
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
  icon: React.ComponentType<{ className?: string }>;
};

type SettingRowProps = SwitchProps & (
  | { id: string }
  | { channelId: string; badgeText: string; providerName: string; latency: string }
);

function SettingRow(props: SettingRowProps) {
  const { title, description, checked, onToggle, icon: Icon } = props;
  const channel = "channelId" in props ? props : null;
  const id = "id" in props ? props.id : `toggle-${props.channelId}`;

  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={title}
      aria-describedby={`${id}-details`}
      onClick={onToggle}
      className="group flex w-full cursor-pointer items-start gap-3 px-4 py-4 text-left transition-colors hover:bg-brand-soft/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand @md:items-center @md:gap-4 @md:px-5"
    >
      <span className={cn(
        "grid size-10 shrink-0 place-items-center rounded-xl transition-colors",
        checked ? "bg-brand-soft text-brand" : "bg-surface-2 text-ink-2",
      )}>
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-semibold text-ink @md:text-base">{title}</span>
          {channel && <Badge tone="neutral" className="text-[11px]">{channel.badgeText}</Badge>}
        </span>
        <span id={`${id}-details`} className="mt-1 block text-sm leading-5 text-ink-2">{description}</span>
        {channel && (
          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
            <span>{channel.providerName}</span>
            <span className="inline-flex items-center gap-1"><Clock className="size-3" /> Avg. delivery {channel.latency}</span>
          </span>
        )}
      </span>
      <span aria-hidden="true" className="flex shrink-0 flex-col-reverse items-center gap-1.5 @md:flex-row @md:gap-3">
        <span className={cn("text-xs font-semibold", checked ? "text-teal" : "text-ink-2")}>{checked ? "On" : "Off"}</span>
        <span className={cn("inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors", checked ? "bg-teal" : "bg-ink-3")}>
          <span className={cn("size-5 rounded-full bg-white shadow-sm motion-safe:transition-transform", checked && "translate-x-5")} />
        </span>
      </span>
    </button>
  );
}

// ── Main Notifications Config Module ──────────────────────────
export function NotificationsConfigModule() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<ActiveTab>("channels");
  const [toast, setToast] = useState<{ message: string; tone: "teal" | "rose" | "brand" | "amber" } | null>(null);

  // Simulator Form State
  const [testTitle, setTestTitle] = useState("Internal Assessment Hall Ticket Released");
  const [testBody, setTestBody] = useState("Odd semester hall tickets are ready for download in your academic portal.");
  const [testChannel, setTestChannel] = useState<"web" | "email" | "push" | "sms" | "whatsapp">("web");
  const [testTone, setTestTone] = useState<"brand" | "teal" | "amber" | "rose">("brand");
  const [testRole, setTestRole] = useState<"student" | "faculty" | "institution" | "all">("student");

  // Query settings data
  const moduleQuery = useQuery({
    queryKey: ["module", "notifications-config"],
    queryFn: () => apiFetch("/api/v1/modules/notifications-config", SettingsData),
  });

  // Query delivery logs
  const logsQuery = useQuery({
    queryKey: ["notifications", "delivery-log"],
    queryFn: () => apiFetch("/api/v1/notifications/delivery-log", z.array(DeliveryLogItemSchema)),
  });

  // Extract initial values from query
  const initialValues = useMemo(() => {
    if (!moduleQuery.data?.sections) return {};
    const map: Record<string, string | boolean> = {};
    for (const section of moduleQuery.data.sections) {
      for (const field of section.fields) {
        map[field.id] = field.value;
      }
    }
    return map;
  }, [moduleQuery.data]);

  const [previousSettings, setPreviousSettings] = useState(moduleQuery.data);
  const [values, setValues] = useState<Record<string, string | boolean>>(initialValues);

  // Reset the draft only when a new, non-empty settings snapshot arrives.
  if (previousSettings !== moduleQuery.data) {
    setPreviousSettings(moduleQuery.data);
    if (Object.keys(initialValues).length > 0) setValues(initialValues);
  }

  const dirty = useMemo(() => {
    if (Object.keys(values).length === 0 || Object.keys(initialValues).length === 0) return false;
    return JSON.stringify(values) !== JSON.stringify(initialValues);
  }, [values, initialValues]);

  const toggle = (key: string, defaultVal = true) => {
    setValues((prev) => ({
      ...prev,
      [key]: prev[key] === undefined ? !defaultVal : !prev[key],
    }));
  };

  const setSelect = (key: string, val: string) => {
    setValues((prev) => ({
      ...prev,
      [key]: val,
    }));
  };

  // Save Settings Mutation
  const saveMutation = useMutation({
    mutationFn: async (payload: Record<string, string | boolean>) => {
      return apiFetch("/api/v1/modules/notifications-config", UpdateSettingsReply, {
        method: "PUT",
        body: { values: payload },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["module", "notifications-config"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
      setToast({ message: "Notification policies saved and propagated across campus.", tone: "teal" });
    },
    onError: (err) => {
      setToast({ message: err instanceof ApiError ? err.message : "Failed to save notification policies.", tone: "rose" });
    },
  });

  // Send Test Notification Mutation
  const testMutation = useMutation({
    mutationFn: async (payload: {
      title: string;
      body: string;
      channel: string;
      tone: string;
      role: string;
    }) => {
      return apiFetch("/api/v1/notifications/test", TestNotificationReplySchema, {
        method: "POST",
        body: payload,
      });
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["notifications"] });
      qc.invalidateQueries({ queryKey: ["notifications", "delivery-log"] });
      if (data.delivered) {
        setToast({
          message: `Dispatched test alert via ${testChannel.toUpperCase()}! Look at your top header notification bell.`,
          tone: "teal",
        });
      } else {
        setToast({
          message: data.reason || `Channel '${testChannel}' is currently turned OFF in your notification rules.`,
          tone: "amber",
        });
      }
    },
    onError: (err) => {
      setToast({
        message: err instanceof ApiError ? err.message : "Failed to dispatch test notification.",
        tone: "rose",
      });
    },
  });

  if (moduleQuery.isLoading) return <TemplateSkeleton />;
  if (moduleQuery.error) return <LoadError error={moduleQuery.error} onRetry={() => moduleQuery.refetch()} />;

  const isChannelActive = (id: string, defaultVal = true) => {
    return values[id] === undefined ? defaultVal : Boolean(values[id]);
  };

  const activeChannelsCount = [
    isChannelActive("web", true),
    isChannelActive("email", true),
    isChannelActive("push", true),
    isChannelActive("sms", false),
    isChannelActive("whatsapp", false),
  ].filter(Boolean).length;

  const currentQuietSchedule = String(values["quiet"] || "22:00–07:00");
  const currentExamSchedule = String(values["exam"] || "7 days and 1 day before");
  const currentFrequencyCap = String(values["frequency-cap"] || "10 per day");

  return (
    <div className="@container min-w-0 space-y-5">
      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={cn(
            "fixed bottom-4 right-4 max-w-[calc(100vw-2rem)] z-50 flex items-center gap-3 rounded-2xl border px-5 py-3.5 shadow-xl transition-all duration-300 animate-in fade-in slide-in-from-bottom-5",
            toast.tone === "teal" && "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 backdrop-blur-md",
            toast.tone === "rose" && "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 backdrop-blur-md",
            toast.tone === "amber" && "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 backdrop-blur-md",
            toast.tone === "brand" && "border-brand/30 bg-brand/10 text-brand backdrop-blur-md",
          )}
        >
          {toast.tone === "teal" && <CheckCircle2 className="size-5 shrink-0 text-emerald-500" />}
          {toast.tone === "rose" && <AlertTriangle className="size-5 shrink-0 text-rose-500" />}
          {toast.tone === "amber" && <AlertCircle className="size-5 shrink-0 text-amber-500" />}
          {toast.tone === "brand" && <Sparkles className="size-5 shrink-0 text-brand" />}
          <span className="text-sm font-medium">{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            className="ml-2 rounded-lg p-1 text-ink-3 hover:bg-surface-2 hover:text-ink"
            aria-label="Dismiss alert"
          >
            ✕
          </button>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-3 @min-[48rem]:grid-cols-4">
        {[
          { label: "In-app alerts", value: isChannelActive("web", true) ? "Active (0ms)" : "Suspended", icon: Bell, tone: "bg-teal-soft text-teal" },
          { label: "Quiet hours", value: currentQuietSchedule, icon: Moon, tone: "bg-brand-soft text-brand" },
          { label: "Exam reminders", value: currentExamSchedule, icon: BellRing, tone: "bg-amber-soft text-amber" },
          { label: "Daily limit per student", value: currentFrequencyCap, icon: BellOff, tone: "bg-sky-soft text-sky" },
        ].map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="rounded-2xl border border-line bg-surface p-3 shadow-sm @md:p-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-ink-2">
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", tone)}><Icon className="size-4" /></span>
              {label}
            </dt>
            <dd className="mt-2 text-base font-semibold leading-snug text-ink tabular-nums [overflow-wrap:anywhere] @md:text-lg">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div role="group" aria-label="Notification settings" className="flex flex-wrap gap-1">
          {sections.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={cn(
                "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand",
                activeTab === id ? "bg-brand text-on-brand shadow-sm" : "text-ink-2 hover:bg-brand-soft hover:text-brand",
              )}
            >
              <Icon className="size-4" />
              {label}
              {(id === "channels" || id === "logs") && (
                <span className="rounded-full bg-current/10 px-1.5 py-0.5 text-xs tabular-nums">
                  {id === "channels" ? `${activeChannelsCount}/5` : logsQuery.data?.length ?? 0}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {dirty && (
            <Button variant="secondary" size="sm" onClick={() => setValues(initialValues)} disabled={saveMutation.isPending}>
              <RotateCcw className="size-3.5" /> Revert
            </Button>
          )}
          <Button
            variant={dirty ? "primary" : "secondary"}
            size="md"
            onClick={() => saveMutation.mutate(values)}
            disabled={saveMutation.isPending || !dirty}
            className="gap-2 disabled:opacity-100!"
          >
            {saveMutation.isPending ? (
              <><Spinner className="size-4" /> Saving…</>
            ) : dirty ? (
              <><Save className="size-4" /> Save changes</>
            ) : (
              <><Check className="size-4 text-teal" /> All changes saved</>
            )}
          </Button>
        </div>
      </div>

      {/* Tab 1: Channels */}
      {activeTab === "channels" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-ink">Delivery channels</h2>
            <p className="mt-1 text-sm text-ink-2">Choose where notifications can be sent. Turning off a channel blocks it for all events.</p>
          </div>

          <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
            <SettingRow
              title="In-app alerts"
              channelId="web"
              description="Show alerts in the notification bell, badges and pop-ups on desktop and mobile."
              checked={isChannelActive("web", true)}
              onToggle={() => toggle("web", true)}
              icon={Bell}
              badgeText="Zero Cost"
              providerName="ColossusIQ WebSocket Push"
              latency="< 50ms"
            />

            <SettingRow
              title="Campus email"
              channelId="email"
              description="Send official notices, fee receipts and marks by email."
              checked={isChannelActive("email", true)}
              onToggle={() => toggle("email", true)}
              icon={Mail}
              badgeText="Recommended"
              providerName="SendGrid Campus Pro"
              latency="~ 1.2s"
            />

            <SettingRow
              title="Mobile push"
              channelId="push"
              description="Send alerts that open directly in the Android or iOS app."
              checked={isChannelActive("push", true)}
              onToggle={() => toggle("push", true)}
              icon={Smartphone}
              badgeText="High Engagement"
              providerName="Firebase Cloud Messaging (FCM)"
              latency="~ 350ms"
            />

            <SettingRow
              title="SMS"
              channelId="sms"
              description="Text emergency alerts, one-time passwords and urgent fee reminders."
              checked={isChannelActive("sms", false)}
              onToggle={() => toggle("sms", false)}
              icon={MessageSquare}
              badgeText="DLT Compliant"
              providerName="Twilio / ValueFirst"
              latency="~ 3.5s"
            />

            <SettingRow
              title="WhatsApp Business"
              channelId="whatsapp"
              description="Use approved WhatsApp templates for student queries, exam dates and counselling."
              checked={isChannelActive("whatsapp", false)}
              onToggle={() => toggle("whatsapp", false)}
              icon={Globe}
              badgeText="Meta Cloud API"
              providerName="Meta Business Cloud Gateway"
              latency="~ 800ms"
            />
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5 flex items-start gap-4">
            <div className="size-9 rounded-xl bg-brand/10 border border-brand/20 flex items-center justify-center text-brand shrink-0 mt-0.5">
              <Zap className="size-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink">How backup delivery works</p>
              <p className="text-sm text-ink-2 mt-1 leading-relaxed">
                If a student leaves an urgent push alert unopened for 15 minutes, ColossusIQ sends an email instead. SMS is reserved for critical reminders.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Rules */}
      {activeTab === "rules" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-ink">Event rules</h2>
            <p className="text-sm text-ink-2 mt-1">
              Choose which events send alerts and when students receive exam reminders.
            </p>
          </div>

          <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
            {/* Exam Reminders Select */}
            <div className="flex flex-col justify-between gap-4 p-4 @md:px-5 @min-[44rem]:flex-row @min-[44rem]:items-center">
              <div className="flex items-start gap-3.5">
                <div className="size-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 shrink-0 mt-0.5">
                  <BellRing className="size-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-ink">Exam reminders and hall tickets</p>
                  <p className="text-sm text-ink-2 mt-0.5">
                    Notify registered students before internal and end-semester exams.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <select
                  aria-label="Exam reminder schedule"
                  value={String(values["exam"] || "7 days and 1 day before")}
                  onChange={(e) => setSelect("exam", e.target.value)}
                  className={cn(inputClass, "min-w-0 text-sm font-medium @min-[44rem]:w-72!")}
                >
                  <option value="Off">Off (Suppress Exam Alerts)</option>
                  <option value="1 day before">1 day before exam</option>
                  <option value="7 days and 1 day before">7 days and 1 day before (Recommended)</option>
                </select>
              </div>
            </div>

            {/* Attendance Rule */}
            <SettingRow
              title="Attendance below 75%"
              description="Warn students and their faculty mentors when attendance falls below the threshold."
              checked={values["attendance"] === undefined ? true : Boolean(values["attendance"])}
              onToggle={() => toggle("attendance", true)}
              id="attendance-rule"
              icon={AlertTriangle}
            />

            {/* Fee Due Rule */}
            <SettingRow
              title="Fee reminders"
              description="Remind students 14 days, 7 days and 1 day before fees are due."
              checked={values["fees"] === undefined ? true : Boolean(values["fees"])}
              onToggle={() => toggle("fees", true)}
              id="fees-rule"
              icon={Zap}
            />

            {/* Placement Rule */}
            <SettingRow
              title="Placements and internships"
              description="Notifies eligible final-year and pre-final-year students when new corporate recruitment drives open."
              checked={values["placement"] === undefined ? true : Boolean(values["placement"])}
              onToggle={() => toggle("placement", true)}
              id="placement-rule"
              icon={Radio}
            />

            {/* Digest Rule */}
            <SettingRow
              title="Weekly summary for faculty and HODs"
              description="Send course progress, pending AI evaluations and department attendance every Monday morning."
              checked={values["digest"] === undefined ? true : Boolean(values["digest"])}
              onToggle={() => toggle("digest", true)}
              id="digest-rule"
              icon={Users}
            />

            {/* Emergency Broadcast Rule */}
            <SettingRow
              title="Emergency alerts during quiet hours"
              description="High-severity safety alerts, holiday declarations, and emergency advisories bypass student quiet hours."
              checked={values["emergency"] === undefined ? true : Boolean(values["emergency"])}
              onToggle={() => toggle("emergency", true)}
              id="emergency-rule"
              icon={ShieldAlert}
            />
          </div>
        </div>
      )}

      {/* Tab 3: Quiet Hours & Throttling */}
      {activeTab === "quiet" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-ink">Quiet hours and daily limits</h2>
            <p className="text-sm text-ink-2 mt-1">
              Set when to pause routine alerts and how many messages each student can receive.
            </p>
          </div>

          <div className="grid grid-cols-1 @min-[44rem]:grid-cols-2 gap-5">
            {/* Quiet Hours Card */}
            <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                  <Moon className="size-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ink">Quiet hours</h3>
                  <p className="text-xs text-ink-3">Silences non-critical push notifications and SMS</p>
                </div>
              </div>

              <Field htmlFor="quiet-window" label="Active Quiet Hours Window" hint="Alerts queued during this window dispatch at 07:05 AM.">
                <select
                  id="quiet-window"
                  value={String(values["quiet"] || "22:00–07:00")}
                  onChange={(e) => setSelect("quiet", e.target.value)}
                  className={cn(inputClass, "w-full text-sm font-medium mt-1")}
                >
                  <option value="None">None (Deliver Immediately 24/7)</option>
                  <option value="22:00–07:00">22:00 – 07:00 (Standard Campus Policy)</option>
                  <option value="21:00–08:00">21:00 – 08:00 (Extended Rest Period)</option>
                  <option value="23:00–06:00">23:00 – 06:00 (Minimal Night Window)</option>
                </select>
              </Field>

              <div className="rounded-xl border border-line/70 bg-surface-2/50 p-4 text-xs text-ink-3 leading-relaxed">
                <strong className="text-ink">Quiet Hour Behavior:</strong> General announcements, quiz feedback, and placement notices are held in the delivery queue. Security warnings and Emergency broadcasts bypass quiet hours automatically.
              </div>
            </div>

            {/* Frequency Cap Card */}
            <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-brand/10 border border-brand/20 flex items-center justify-center text-brand">
                  <BellOff className="size-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ink">Daily limit</h3>
                  <p className="text-xs text-ink-3">Maximum notifications delivered to any single student</p>
                </div>
              </div>

              <Field htmlFor="freq-cap" label="Maximum Daily Messages" hint="Batches non-urgent messages into daily digests once limit is reached.">
                <select
                  id="freq-cap"
                  value={String(values["frequency-cap"] || "10 per day")}
                  onChange={(e) => setSelect("frequency-cap", e.target.value)}
                  className={cn(inputClass, "w-full text-sm font-medium mt-1")}
                >
                  <option value="5 per day">5 per day (Strict)</option>
                  <option value="10 per day">10 per day (Recommended)</option>
                  <option value="20 per day">20 per day (Relaxed)</option>
                  <option value="Unlimited">Unlimited</option>
                </select>
              </Field>

              <div className="rounded-xl border border-line/70 bg-surface-2/50 p-4 text-xs text-ink-3 leading-relaxed">
                <strong className="text-ink">Batching Strategy:</strong> When a student hits their daily cap, lower-priority reminders (like library notices or club invites) merge into a single evening digest summary.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Simulator & Live Dispatcher */}
      {activeTab === "simulator" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-ink">Send a live test</h2>
              <p className="text-sm text-ink-2 mt-1">
                Preview the message and check the audience before sending. Live tests use the active notification rules.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <span className="size-2 rounded-full bg-emerald-500 animate-pulse" /> Live Bell Link Active
            </span>
          </div>

          <div className="grid grid-cols-1 @min-[60rem]:grid-cols-12 gap-6">
            {/* Composer Form */}
            <div className="@min-[60rem]:col-span-7 rounded-3xl border border-line bg-surface p-6 space-y-5">
              <h3 className="text-base font-bold text-ink flex items-center gap-2">
                <Send className="size-4 text-brand" /> Compose Test Notification
              </h3>

              <Field htmlFor="test-title" label="Notification Title" hint="Clear, actionable heading (e.g. Exam Alert, Fee Reminder)">
                <input
                  id="test-title"
                  type="text"
                  value={testTitle}
                  onChange={(e) => setTestTitle(e.target.value)}
                  className={cn(inputClass, "w-full text-sm")}
                  placeholder="e.g. DBMS Unit Test Results Published"
                />
              </Field>

              <Field htmlFor="test-body" label="Message Body" hint="Detailed alert body visible in notification drawers and push cards.">
                <textarea
                  id="test-body"
                  rows={3}
                  value={testBody}
                  onChange={(e) => setTestBody(e.target.value)}
                  className={cn(inputClass, "w-full text-sm leading-relaxed resize-none")}
                  placeholder="e.g. Your evaluation for DBMS Unit Test 2 has been graded. Review marks and model answers now."
                />
              </Field>

              <div className="grid grid-cols-1 @min-[32rem]:grid-cols-3 gap-4">
                <Field htmlFor="test-channel" label="Delivery Channel">
                  <select
                    id="test-channel"
                    value={testChannel}
                    onChange={(e) => setTestChannel(e.target.value as typeof testChannel)}
                    className={cn(inputClass, "w-full text-sm")}
                  >
                    <option value="web">In-app / Web Bell</option>
                    <option value="email">Campus Email</option>
                    <option value="push">Mobile Push</option>
                    <option value="sms">SMS Gateway</option>
                    <option value="whatsapp">WhatsApp Alerts</option>
                  </select>
                </Field>

                <Field htmlFor="test-tone" label="Tone / Priority">
                  <select
                    id="test-tone"
                    value={testTone}
                    onChange={(e) => setTestTone(e.target.value as typeof testTone)}
                    className={cn(inputClass, "w-full text-sm")}
                  >
                    <option value="brand">Brand (Informational)</option>
                    <option value="teal">Teal (Success / Update)</option>
                    <option value="amber">Amber (Warning / Due)</option>
                    <option value="rose">Rose (Urgent / Security)</option>
                  </select>
                </Field>

                <Field htmlFor="test-role" label="Target Audience">
                  <select
                    id="test-role"
                    value={testRole}
                    onChange={(e) => setTestRole(e.target.value as typeof testRole)}
                    className={cn(inputClass, "w-full text-sm")}
                  >
                    <option value="student">Student Cohort</option>
                    <option value="faculty">Faculty Members</option>
                    <option value="institution">Principal / Management</option>
                    <option value="all">All Campus Roles</option>
                  </select>
                </Field>
              </div>

              {/* Status Warning if selected channel is disabled */}
              {!isChannelActive(testChannel, testChannel === "web" || testChannel === "email" || testChannel === "push") && (
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3">
                  <AlertCircle className="size-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-800 dark:text-amber-200">
                    <strong>Channel disabled.</strong> A test sent via <code>{testChannel.toUpperCase()}</code> will be marked <em>Blocked by Channel Rule</em>.
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-between">
                <p className="text-xs text-ink-3">Dispatches instantly with full audit trail logging.</p>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() =>
                    testMutation.mutate({
                      title: testTitle,
                      body: testBody,
                      channel: testChannel,
                      tone: testTone,
                      role: testRole,
                    })
                  }
                  disabled={testMutation.isPending || !testTitle.trim()}
                  className="gap-2 shadow-md"
                >
                  {testMutation.isPending ? (
                    <>
                      <Spinner className="size-4" /> Routing…
                    </>
                  ) : (
                    <>
                      <Send className="size-4" /> Send Test Alert
                    </>
                  )}
                </Button>
              </div>
            </div>

            {/* Live Visual Preview */}
            <div className="@min-[60rem]:col-span-5 space-y-4">
              <h3 className="text-base font-bold text-ink flex items-center gap-2">
                <Eye className="size-4 text-brand" /> Recipient Live Preview
              </h3>

              {/* Notification Bell Dropdown Item Preview */}
              <div className="rounded-3xl border border-line bg-surface p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between border-b border-line/60 pb-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-3">
                    Notification bell preview
                  </span>
                  <Badge tone={testTone}>{testTone.toUpperCase()}</Badge>
                </div>

                <div className="flex items-start gap-3.5 rounded-2xl border border-line/80 bg-surface-2/40 p-4 transition-all">
                  <div
                    className={cn(
                      "size-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 border",
                      testTone === "brand" && "bg-brand/10 border-brand/20 text-brand",
                      testTone === "teal" && "bg-emerald-500/10 border-emerald-500/20 text-emerald-600",
                      testTone === "amber" && "bg-amber-500/10 border-amber-500/20 text-amber-600",
                      testTone === "rose" && "bg-rose-500/10 border-rose-500/20 text-rose-600",
                    )}
                  >
                    <Bell className="size-4.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm font-bold text-ink truncate">{testTitle || "Notification Title"}</p>
                      <span className="text-[10px] text-ink-3 whitespace-nowrap ml-2">Just now</span>
                    </div>
                    <p className="mt-1 text-xs text-ink-2 leading-relaxed line-clamp-3">
                      {testBody || "Notification body text will appear here."}
                    </p>
                    <div className="mt-2.5 flex items-center gap-2">
                      <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[10px] font-mono text-ink-3">
                        via {testChannel.toUpperCase()}
                      </span>
                      <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[10px] text-ink-3">
                        Audience: {testRole}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Mobile Push Banner Preview */}
                <div className="rounded-2xl border border-line/70 bg-ink/5 dark:bg-white/5 p-4 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-ink-3">
                    <span className="font-semibold flex items-center gap-1.5">
                      <Smartphone className="size-3.5" /> ColossusIQ Student App
                    </span>
                    <span>now</span>
                  </div>
                  <p className="text-xs font-semibold text-ink">{testTitle}</p>
                  <p className="text-[11px] text-ink-3 leading-snug line-clamp-2">{testBody}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Delivery Logs */}
      {activeTab === "logs" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-ink">Delivery log</h2>
              <p className="text-sm text-ink-2 mt-1">
                Review recent messages, who they were sent to and whether delivery succeeded.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={!(logsQuery.data?.length)}
                onClick={() =>
                  downloadCsv(`notification-logs-${new Date().toISOString().slice(0, 10)}.csv`, [
                    ["Title", "Body", "Channel", "Target Role", "Dispatched At", "Status", "Reason"],
                    ...(logsQuery.data ?? []).map((log) => [
                      log.title,
                      log.body,
                      log.channel.toUpperCase(),
                      log.targetRole,
                      log.dispatchedAt,
                      log.status,
                      log.reason ?? "",
                    ]),
                  ])
                }
                className="gap-2 text-xs"
              >
                <Download className="size-3.5" /> Export CSV
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => logsQuery.refetch()}
                disabled={logsQuery.isFetching}
                className="gap-2 text-xs"
              >
                <RefreshCw className={cn("size-3.5", logsQuery.isFetching && "animate-spin")} /> Refresh Log
              </Button>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[42rem] text-left text-sm">
                <thead className="border-b border-line bg-surface-2/60 text-ink-3 uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="py-3 px-4">Event / Title</th>
                    <th className="py-3 px-4">Channel</th>
                    <th className="py-3 px-4">Target Role</th>
                    <th className="py-3 px-4">Dispatched At</th>
                    <th className="py-3 px-4">Delivery Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {logsQuery.isLoading ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-ink-3">
                        <Spinner className="size-5 mx-auto mb-2" /> Loading recent dispatch logs…
                      </td>
                    </tr>
                  ) : (logsQuery.data?.length ?? 0) === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-ink-3">
                        No recent deliveries. Send a message from Live test to see it here.
                      </td>
                    </tr>
                  ) : (
                    logsQuery.data?.map((log) => (
                      <tr key={log.id} className="hover:bg-surface-2/30 transition-colors">
                        <td className="py-3 px-4 max-w-xs">
                          <p className="font-semibold text-ink truncate">{log.title}</p>
                          <p className="text-[11px] text-ink-3 truncate mt-0.5">{log.body}</p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[11px] font-mono text-ink">
                            {log.channel.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap capitalize text-ink-2">
                          {log.targetRole}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-ink-3">
                          {log.dispatchedAt}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {log.status === "Delivered" ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="size-3" /> Delivered
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              <AlertCircle className="size-3" /> {log.status}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
