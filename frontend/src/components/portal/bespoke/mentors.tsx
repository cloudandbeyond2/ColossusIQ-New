"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import {
  MENTOR_AVAILABILITY,
  MENTOR_TYPES,
  MentorItem,
  MentorNetworkOverview,
  type AssignMentorInput,
  type InviteMentorInput,
  type LogSessionInput,
  type MentorAvailability,
  type MentorType,
} from "@/lib/api/mentor-network-schemas";
import { IncubationPipelineOverview } from "@/lib/api/incubation-schemas";
import type { Role } from "@/lib/auth/roles";
import { downloadCsv } from "@/lib/csv";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Badge, Button, Card, EmptyState, Field, inputClass, toneClasses } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { AVAILABILITY_META, MENTOR_TYPE_TONE } from "./incubation-kit";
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
  SearchField,
  shortDate,
  StatTile,
  Toast,
  useToast,
  ViewToggle,
} from "./portal-kit";

type View = "table" | "cards";

const VIEWS = [
  { id: "table", label: "Table view", icon: "list" },
  { id: "cards", label: "Card view", icon: "apps" },
] as const;

const EXPERTISE_SUGGESTIONS = [
  "AgriTech",
  "HealthTech",
  "CleanTech & IoT",
  "AI & DeepTech",
  "Embedded Systems",
  "Full Stack & Cloud",
  "Fundraising & Pitching",
  "Patent & IP Strategy",
  "Product Market Fit",
  "Go-To-Market",
  "B2B SaaS",
  "Hardware Prototyping",
];

const DURATIONS = [30, 45, 60, 90, 120] as const;

export function MentorNetworkModule({ role: _role }: { role?: Role }) {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [search, setSearch] = useState("");
  const [type, setType] = useState("All");
  const [availability, setAvailability] = useState<"All" | MentorAvailability>("All");
  const [view, setView] = useState<View>("table");

  const [inviting, setInviting] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [pairId, setPairId] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["incubation-mentors"],
    queryFn: () => apiFetch("/api/v1/incubation/mentors", MentorNetworkOverview),
  });
  // Same key and URL as the Pipeline screen's default cohort, so the venture list is shared.
  const pipeline = useQuery({
    queryKey: ["incubation-pipeline", ""],
    queryFn: () => apiFetch("/api/v1/incubation-pipeline?cohort=", IncubationPipelineOverview),
  });

  const refreshMentors = (alsoPipeline = false) => {
    void qc.invalidateQueries({ queryKey: ["incubation-mentors"] });
    void qc.invalidateQueries({ queryKey: ["home", "incubation"] });
    if (alsoPipeline) void qc.invalidateQueries({ queryKey: ["incubation-pipeline"] });
  };

  const inviteMutation = useMutation({
    mutationFn: (body: InviteMentorInput) => apiFetch("/api/v1/incubation/mentors", MentorItem, { method: "POST", body }),
    onSuccess: (m) => {
      refreshMentors();
      setInviting(false);
      show(`${m.name} was invited to the mentor network.`);
    },
  });

  const assignMutation = useMutation({
    mutationFn: ({ mentorId, input }: { mentorId: string; input: AssignMentorInput }) =>
      apiFetch(`/api/v1/incubation/mentors/${encodeURIComponent(mentorId)}/assign`, MentorItem, { method: "POST", body: input }),
    onSuccess: (m, vars) => {
      refreshMentors(true);
      setPairId(null);
      show(`${m.name} now mentors ${vars.input.ventureName}.`);
    },
  });

  const unassignMutation = useMutation({
    mutationFn: ({ mentorId, ventureId }: { mentorId: string; ventureId: string }) =>
      apiFetch(`/api/v1/incubation/mentors/${encodeURIComponent(mentorId)}/unassign`, MentorItem, { method: "POST", body: { ventureId } }),
    onSuccess: (m) => {
      refreshMentors(true);
      show(`Pairing ended for ${m.name}.`);
    },
    onError: (err) => show(errorText(err, "The pairing could not be ended."), "error"),
  });

  const sessionMutation = useMutation({
    mutationFn: ({ mentorId, input }: { mentorId: string; input: LogSessionInput }) =>
      apiFetch(`/api/v1/incubation/mentors/${encodeURIComponent(mentorId)}/session`, MentorItem, { method: "POST", body: input }),
    onSuccess: (m) => {
      refreshMentors();
      setSessionId(null);
      show(`Session logged for ${m.name}. ${m.sessionsCompleted} in total.`);
    },
  });

  const availabilityMutation = useMutation({
    mutationFn: ({ mentorId, availability: next }: { mentorId: string; availability: MentorAvailability }) =>
      apiFetch(`/api/v1/incubation/mentors/${encodeURIComponent(mentorId)}`, MentorItem, { method: "PATCH", body: { availability: next } }),
    onSuccess: (m) => {
      refreshMentors();
      show(`${m.name} is now ${m.availability.toLowerCase()}.`);
    },
    onError: (err) => show(errorText(err, "Availability could not be updated."), "error"),
  });

  const deleteMutation = useMutation({
    mutationFn: (mentorId: string) => apiFetch(`/api/v1/incubation/mentors/${encodeURIComponent(mentorId)}`, z.object({ ok: z.boolean() }), { method: "DELETE" }),
    onSuccess: () => {
      refreshMentors(true);
      setRemoveId(null);
      setPreviewId(null);
      show("The mentor was removed from the network.");
    },
    onError: (err) => show(errorText(err, "The mentor could not be removed."), "error"),
  });

  const all = useMemo(() => query.data?.mentors ?? [], [query.data?.mentors]);

  const narrowed = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((m) => {
      if (type !== "All" && m.type !== type) return false;
      if (!q) return true;
      return [m.name, m.company, m.designation, ...m.expertise, ...m.assignedVentures.map((v) => v.ventureName)].some((s) => s.toLowerCase().includes(q));
    });
  }, [all, search, type]);
  const rows = availability === "All" ? narrowed : narrowed.filter((m) => m.availability === availability);
  const availCount = (a: MentorAvailability) => narrowed.filter((m) => m.availability === a).length;

  const preview = all.find((m) => m.id === previewId) ?? null;
  const pairing = all.find((m) => m.id === pairId) ?? null;
  const logging = all.find((m) => m.id === sessionId) ?? null;
  const removing = all.find((m) => m.id === removeId) ?? null;
  const ventures = pipeline.data?.ventures ?? [];

  const resetFilters = () => {
    setSearch("");
    setType("All");
    setAvailability("All");
  };

  const setAvail = (m: MentorItem, next: MentorAvailability) => {
    if (m.availability !== next) availabilityMutation.mutate({ mentorId: m.id, availability: next });
  };

  const exportCsv = () => {
    if (!rows.length) return;
    downloadCsv(`mentor-network-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Mentor Name", "Designation", "Organization", "Category", "Expertise", "Email", "Phone", "Availability", "Active Ventures Assigned", "Sessions Completed", "Rating"],
      ...rows.map((m) => [m.name, m.designation, m.company, m.type, m.expertise.join(", "), m.email, m.phone, m.availability, m.assignedVentures.map((v) => v.ventureName).join(", "), m.sessionsCompleted, m.rating ?? ""]),
    ]);
    show(`Downloaded ${rows.length} mentor${rows.length === 1 ? "" : "s"} as CSV.`);
  };

  if (query.isPending) return <TemplateSkeleton />;
  if (query.isError) return <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  const { totalMentors, availableCount, activeAssignmentsCount, totalSessionsConducted, averageRating } = query.data;

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      {/* Overview */}
      <section aria-label="Mentor network overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-5">
        <StatTile label="Mentors" value={totalMentors} note="Empanelled advisors" tone="brand" icon="users-alt" onClick={resetFilters} active={!search && type === "All" && availability === "All"} />
        <StatTile
          label="Available now"
          value={availableCount}
          note="Ready for a new venture"
          tone="teal"
          icon="check-circle"
          onClick={() => setAvailability(availability === "Available" ? "All" : "Available")}
          active={availability === "Available"}
        />
        <StatTile label="Active pairings" value={activeAssignmentsCount} note="Ventures being guided" tone="sky" icon="handshake" />
        <StatTile label="Sessions logged" value={totalSessionsConducted} note="One-to-one advisory meetings" tone="amber" icon="calendar-clock" />
        <StatTile label="Average rating" value={averageRating ?? "—"} note="Founder feedback, out of 5" tone="gold" icon="star" />
      </section>

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Filter by availability">
                <button type="button" role="tab" aria-selected={availability === "All"} onClick={() => setAvailability("All")}>
                  All <span className="p-count">{narrowed.length}</span>
                </button>
                {MENTOR_AVAILABILITY.map((a) => (
                  <button key={a} type="button" role="tab" aria-selected={availability === a} onClick={() => setAvailability(a)}>
                    {a} <span className="p-count">{availCount(a)}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SearchField id="mn-search" label="Search mentors" value={search} onChange={setSearch} placeholder="Search name, company, expertise or venture…" className="flex-[1_1_16rem] @4xl:w-80 @4xl:flex-none" />
              <ViewToggle value={view} onChange={setView} options={VIEWS} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect id="mn-type" label="Category" value={type} onChange={setType} allLabel="All categories" options={MENTOR_TYPES} />
            {search || type !== "All" ? (
              <span className="flex flex-wrap items-center gap-1.5">
                {search ? <FilterChip label={`“${search}”`} onRemove={() => setSearch("")} /> : null}
                {type !== "All" ? <FilterChip label={type} onRemove={() => setType("All")} /> : null}
              </span>
            ) : null}
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!rows.length}>
                <Fi name="download" /> Export CSV
              </Button>
              <Button size="sm" onClick={() => setInviting(true)}>
                <Fi name="user-add" /> Invite mentor
              </Button>
            </span>
          </div>
        </div>

        {/* Content */}
        {all.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No mentors yet"
              body="Invite industry founders, alumni, faculty specialists, investors and IP experts to guide the ventures in the cell."
              action={
                <Button onClick={() => setInviting(true)}>
                  <Fi name="user-add" /> Invite mentor
                </Button>
              }
            />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No mentors match"
              body="Try another availability, category or search term."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  <Fi name="rotate-left" /> Reset filters
                </Button>
              }
            />
          </div>
        ) : view === "cards" ? (
          <div className="grid gap-3 p-3 sm:p-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
            {rows.map((m) => (
              <MentorCard key={m.id} m={m} onOpen={() => setPreviewId(m.id)} onPair={() => setPairId(m.id)} onLog={() => setSessionId(m.id)} />
            ))}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto @3xl:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3">Mentor</th>
                    <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Category</th>
                    <th scope="col" className="hidden px-4 py-3 @6xl:table-cell">Expertise</th>
                    <th scope="col" className="px-4 py-3">Ventures</th>
                    <th scope="col" className="px-4 py-3 text-right">Sessions</th>
                    <th scope="col" className="px-4 py-3 text-right">Rating</th>
                    <th scope="col" className="px-4 py-3">Availability</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3">
                        <div className="flex min-w-52 max-w-72 items-center gap-3">
                          <PersonAvatar name={m.name} size="sm" />
                          <div className="min-w-0">
                            <button type="button" onClick={() => setPreviewId(m.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                              {m.name}
                            </button>
                            <p className="truncate text-xs text-ink-3">
                              {m.designation} · {m.company}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="hidden whitespace-nowrap px-4 py-3 @5xl:table-cell">
                        <Badge tone={MENTOR_TYPE_TONE[m.type]}>{m.type}</Badge>
                      </td>
                      <td className="hidden px-4 py-3 @6xl:table-cell">
                        <TagList tags={m.expertise} max={2} />
                      </td>
                      <td className="px-4 py-3">
                        {m.assignedVentures.length ? (
                          <span className="block max-w-48 truncate text-ink" title={m.assignedVentures.map((v) => v.ventureName).join(", ")}>
                            {m.assignedVentures[0]?.ventureName}
                            {m.assignedVentures.length > 1 ? <span className="text-ink-3"> +{m.assignedVentures.length - 1}</span> : null}
                          </span>
                        ) : (
                          <span className="text-xs text-ink-3">None yet</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink">{m.sessionsCompleted}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink">
                        {m.rating !== null ? (
                          <span className="inline-flex items-center gap-1">
                            <Fi name="star" className="text-[11px] text-gold" /> {m.rating}
                          </span>
                        ) : (
                          <span className="text-ink-3">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <AvailabilityPill value={m.availability} onChange={(next) => setAvail(m, next)} label={`Availability for ${m.name}`} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" className="p-icon-action" onClick={() => setPreviewId(m.id)} aria-label={`Preview ${m.name}`} title="Preview">
                            <Fi name="eye" />
                          </button>
                          <button type="button" className="p-icon-action" onClick={() => setPairId(m.id)} aria-label={`Pair ${m.name} with a venture`} title="Pair with a venture">
                            <Fi name="handshake" />
                          </button>
                          <button type="button" className="p-icon-action" onClick={() => setSessionId(m.id)} aria-label={`Log a session for ${m.name}`} title="Log a session">
                            <Fi name="calendar-plus" />
                          </button>
                          <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setRemoveId(m.id)} aria-label={`Remove ${m.name}`} title="Remove">
                            <Fi name="trash" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line @3xl:hidden">
              {rows.map((m) => (
                <li key={m.id} className="px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <PersonAvatar name={m.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => setPreviewId(m.id)} className="block max-w-full truncate text-left font-medium text-ink">
                        {m.name}
                      </button>
                      <p className="truncate text-xs text-ink-3">
                        {m.company} · {m.assignedVentures.length} venture{m.assignedVentures.length === 1 ? "" : "s"}
                      </p>
                    </div>
                    <Badge tone={AVAILABILITY_META[m.availability].tone}>{m.availability}</Badge>
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setPairId(m.id)} className="flex-1">
                      <Fi name="handshake" /> Pair
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setSessionId(m.id)} className="flex-1">
                      <Fi name="calendar-plus" /> Log session
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        {rows.length ? (
          <p className="border-t border-line px-4 py-3 text-xs text-ink-3">
            Showing <span className="font-semibold text-ink">{rows.length}</span> of <span className="font-semibold text-ink">{all.length}</span> mentors
          </p>
        ) : null}
      </Card>

      {/* Preview */}
      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewId(null)} label="Mentor profile" icon="handshake" labelledBy="mp-title">
        {preview ? (
          <MentorPreview
            m={preview}
            busy={availabilityMutation.isPending || unassignMutation.isPending}
            onAvailability={(next) => setAvail(preview, next)}
            onUnassign={(ventureId) => unassignMutation.mutate({ mentorId: preview.id, ventureId })}
            onPair={() => setPairId(preview.id)}
            onLog={() => setSessionId(preview.id)}
            onRemove={() => setRemoveId(preview.id)}
          />
        ) : null}
      </SideDrawer>

      {/* Invite */}
      <FormDialog open={inviting} onClose={() => setInviting(false)} title="Invite a mentor" description="Add an industry founder, alumnus, faculty specialist, investor or IP expert to the network." icon="user-add" size="lg">
        <InviteForm busy={inviteMutation.isPending} error={inviteMutation.error} onCancel={() => setInviting(false)} onSubmit={(body) => inviteMutation.mutate(body)} />
      </FormDialog>

      {/* Pair */}
      <FormDialog open={Boolean(pairing)} onClose={() => setPairId(null)} title="Pair with a venture" description={pairing ? `Choose a venture for ${pairing.name} to guide.` : undefined} icon="handshake">
        {pairing ? (
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              const id = String(new FormData(e.currentTarget).get("ventureId"));
              const v = ventures.find((x) => x.id === id);
              assignMutation.mutate({ mentorId: pairing.id, input: { ventureId: id, ventureName: v?.name || "Selected Venture", stage: v?.stage || "Idea" } });
            }}
          >
            <div className={dialogBodyClass}>
              <FormError error={assignMutation.error} fallback="The mentor could not be paired." />
              {ventures.length === 0 ? (
                <p className="rounded-xl border border-amber/30 bg-amber-soft/60 px-3.5 py-3 text-sm text-ink">
                  There are no ventures in the current pipeline cohort yet. Add one in the Incubation Pipeline first.
                </p>
              ) : (
                <Field label="Venture" htmlFor="pr-venture" hint="Ventures this mentor already guides are marked.">
                  <select id="pr-venture" name="ventureId" required className={inputClass}>
                    {ventures.map((v) => {
                      const already = pairing.assignedVentures.some((a) => a.ventureId === v.id);
                      return (
                        <option key={v.id} value={v.id} disabled={already}>
                          {v.name} · {v.stage} · {v.domain}
                          {already ? " (already paired)" : ""}
                        </option>
                      );
                    })}
                  </select>
                </Field>
              )}
              <div>
                <p className="mb-2 text-sm font-medium text-ink">{pairing.name}’s expertise</p>
                <TagList tags={pairing.expertise} />
              </div>
            </div>
            <div className={dialogFooterClass}>
              <Button type="button" variant="secondary" onClick={() => setPairId(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={assignMutation.isPending || ventures.length === 0}>
                <Fi name={assignMutation.isPending ? "spinner" : "handshake"} className={assignMutation.isPending ? "animate-spin" : undefined} /> Confirm pairing
              </Button>
            </div>
          </form>
        ) : null}
      </FormDialog>

      {/* Log session */}
      <FormDialog open={Boolean(logging)} onClose={() => setSessionId(null)} title="Log an advisory session" description={logging ? `Mentor: ${logging.name}` : undefined} icon="calendar-plus">
        {logging ? (
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              sessionMutation.mutate({
                mentorId: logging.id,
                input: {
                  ventureName: String(fd.get("ventureName")),
                  topic: String(fd.get("topic")),
                  notes: String(fd.get("notes")),
                  durationMinutes: Number(fd.get("duration") || 60),
                },
              });
            }}
          >
            <div className={dialogBodyClass}>
              <FormError error={sessionMutation.error} fallback="The session could not be logged." />
              <Field label="Venture advised" htmlFor="ls-venture" hint={logging.assignedVentures.length ? undefined : "This mentor has no paired ventures yet, so every pipeline venture is listed."}>
                <select id="ls-venture" name="ventureName" required className={inputClass}>
                  {logging.assignedVentures.length
                    ? logging.assignedVentures.map((v) => (
                        <option key={v.ventureId} value={v.ventureName}>
                          {v.ventureName} ({v.stage})
                        </option>
                      ))
                    : ventures.map((v) => (
                        <option key={v.id} value={v.name}>
                          {v.name}
                        </option>
                      ))}
                </select>
              </Field>
              <Field label="Topic or milestone reviewed" htmlFor="ls-topic">
                <input id="ls-topic" name="topic" required minLength={3} placeholder="e.g. Unit economics and customer discovery" className={inputClass} />
              </Field>
              <fieldset>
                <legend className="mb-2 text-sm font-medium text-ink">Duration</legend>
                <div className="flex flex-wrap gap-2">
                  {DURATIONS.map((d) => (
                    <label key={d} className="cursor-pointer">
                      <input type="radio" name="duration" value={d} defaultChecked={d === 60} className="peer sr-only" />
                      <span className="inline-flex h-9 items-center rounded-lg border border-line px-3 text-sm text-ink-2 transition-colors peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:font-medium peer-checked:text-brand peer-focus-visible:ring-4 peer-focus-visible:ring-brand/15 hover:bg-surface-2">
                        {d < 60 ? `${d} min` : d === 60 ? "1 hour" : `${d / 60} hours`}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <Field label="Guidance and action items" htmlFor="ls-notes">
                <textarea id="ls-notes" name="notes" rows={4} required minLength={5} placeholder="Advice given, homework for the founders, next check-in date…" className={inputClass} />
              </Field>
            </div>
            <div className={dialogFooterClass}>
              <Button type="button" variant="secondary" onClick={() => setSessionId(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={sessionMutation.isPending || (!logging.assignedVentures.length && !ventures.length)}>
                <Fi name={sessionMutation.isPending ? "spinner" : "check"} className={sessionMutation.isPending ? "animate-spin" : undefined} /> Log session
              </Button>
            </div>
          </form>
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoveId(null)}
        onConfirm={() => removing && deleteMutation.mutate(removing.id)}
        busy={deleteMutation.isPending}
        title="Remove this mentor?"
        body={
          <>
            <strong className="font-semibold text-ink">{removing?.name}</strong> will be removed from the mentor network. This can’t be undone.
            {removing?.assignedVentures.length ? ` They currently guide ${removing.assignedVentures.length} venture${removing.assignedVentures.length === 1 ? "" : "s"}.` : ""}
          </>
        }
        confirmLabel="Remove mentor"
      />
    </div>
  );
}

function TagList({ tags, max }: { tags: string[]; max?: number }) {
  const shown = max ? tags.slice(0, max) : tags;
  return (
    <span className="flex flex-wrap gap-1">
      {shown.map((t) => (
        <span key={t} className="rounded-md border border-line bg-surface-2/60 px-1.5 py-0.5 text-[11px] font-medium text-ink-2">
          {t}
        </span>
      ))}
      {max && tags.length > max ? <span className="px-1 text-[11px] text-ink-3" title={tags.slice(max).join(", ")}>+{tags.length - max}</span> : null}
    </span>
  );
}

function AvailabilityPill({ value, onChange, label }: { value: MentorAvailability; onChange: (v: MentorAvailability) => void; label: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as MentorAvailability)}
      className={cn("h-8 cursor-pointer rounded-full border border-transparent px-3 pr-7 text-xs font-medium outline-none transition focus-visible:ring-4 focus-visible:ring-brand/15", toneClasses[AVAILABILITY_META[value].tone])}
    >
      {MENTOR_AVAILABILITY.map((a) => (
        <option key={a} value={a}>
          {a}
        </option>
      ))}
    </select>
  );
}

function MentorCard({ m, onOpen, onPair, onLog }: { m: MentorItem; onOpen: () => void; onPair: () => void; onLog: () => void }) {
  return (
    <article className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs transition-shadow hover:shadow-md">
      <div className="flex items-start gap-3">
        <PersonAvatar name={m.name} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onOpen} className="block max-w-full truncate text-left font-semibold text-ink hover:text-brand">
            {m.name}
          </button>
          <p className="truncate text-xs text-ink-3">{m.designation}</p>
          <p className="truncate text-xs text-ink-3">{m.company}</p>
        </div>
        {m.rating !== null ? (
          <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-ink">
            <Fi name="star" className="text-xs text-gold" /> {m.rating}
          </span>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone={MENTOR_TYPE_TONE[m.type]}>{m.type}</Badge>
        <Badge tone={AVAILABILITY_META[m.availability].tone}>
          <Fi name={AVAILABILITY_META[m.availability].icon} /> {m.availability}
        </Badge>
      </div>
      <div className="mt-3">
        <TagList tags={m.expertise} max={4} />
      </div>
      <div className="mt-3 rounded-lg bg-surface-2/60 px-3 py-2.5 text-xs">
        <p className="flex items-center justify-between text-ink-3">
          <span>Guiding</span>
          <span>{m.sessionsCompleted} sessions</span>
        </p>
        <p className="mt-1 truncate font-medium text-ink">{m.assignedVentures.length ? m.assignedVentures.map((v) => v.ventureName).join(", ") : "No ventures yet"}</p>
      </div>
      <div className="mt-auto flex gap-2 pt-3">
        <Button variant="secondary" size="sm" onClick={onPair} className="flex-1">
          <Fi name="handshake" /> Pair
        </Button>
        <Button variant="secondary" size="sm" onClick={onLog} className="flex-1">
          <Fi name="calendar-plus" /> Log session
        </Button>
      </div>
    </article>
  );
}

function MentorPreview({
  m,
  busy,
  onAvailability,
  onUnassign,
  onPair,
  onLog,
  onRemove,
}: {
  m: MentorItem;
  busy: boolean;
  onAvailability: (next: MentorAvailability) => void;
  onUnassign: (ventureId: string) => void;
  onPair: () => void;
  onLog: () => void;
  onRemove: () => void;
}) {
  return (
    <>
      <div className="border-b border-line px-5 py-5">
        <div className="flex items-start gap-3.5">
          <PersonAvatar name={m.name} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 id="mp-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              {m.name}
            </h2>
            <p className="mt-0.5 text-sm text-ink-2">{m.designation}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3">
              <Fi name="building" /> {m.company}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Badge tone={MENTOR_TYPE_TONE[m.type]}>{m.type}</Badge>
              {m.status !== "Active" ? <Badge tone="amber">{m.status}</Badge> : null}
            </div>
          </div>
        </div>
      </div>

      <div className={drawerBodyClass}>
        <section>
          <h3 className="eyebrow mb-2.5">At a glance</h3>
          <Glance
            items={[
              ["Ventures", String(m.assignedVentures.length)],
              ["Sessions", String(m.sessionsCompleted)],
              ["Rating", m.rating !== null ? `${m.rating} / 5` : "—"],
              ["Joined", shortDate(m.joinedDate)],
            ]}
          />
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Availability</h3>
          <div className="p-segment w-full" role="radiogroup" aria-label="Availability">
            {MENTOR_AVAILABILITY.map((a) => (
              <button key={a} type="button" role="radio" aria-checked={m.availability === a} onClick={() => !busy && onAvailability(a)} className="flex-1 justify-center">
                <Fi name={AVAILABILITY_META[a].icon} /> {a}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5 flex items-center justify-between">
            Ventures guided
            <button type="button" onClick={onPair} className="inline-flex items-center gap-1 text-xs font-medium normal-case tracking-normal text-brand hover:underline">
              <Fi name="plus" className="text-[10px]" /> Pair another
            </button>
          </h3>
          {m.assignedVentures.length ? (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
              {m.assignedVentures.map((v) => (
                <li key={v.ventureId} className="flex items-center gap-3 px-3.5 py-2.5">
                  <PersonAvatar name={v.ventureName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{v.ventureName}</p>
                    <p className="truncate text-xs text-ink-3">{v.stage}</p>
                  </div>
                  <button type="button" className="p-icon-action" data-tone="danger" disabled={busy} onClick={() => onUnassign(v.ventureId)} aria-label={`End pairing with ${v.ventureName}`} title="End pairing">
                    <Fi name="link-slash" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-line px-3.5 py-3 text-sm text-ink-3">Not paired with a venture yet.</p>
          )}
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Expertise</h3>
          <TagList tags={m.expertise} />
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Contact</h3>
          <DetailList
            rows={[
              [
                "Email",
                <a key="e" href={`mailto:${m.email}`} className="text-brand hover:underline">
                  {m.email}
                </a>,
              ],
              [
                "Phone",
                m.phone ? (
                  <a key="p" href={`tel:${m.phone.replace(/[^\d+]/g, "")}`} className="text-brand hover:underline">
                    {m.phone}
                  </a>
                ) : (
                  ""
                ),
              ],
            ]}
          />
          {m.linkedinUrl ? (
            <div className="mt-3">
              <LinkChip href={m.linkedinUrl} icon="link-alt">
                Professional profile
              </LinkChip>
            </div>
          ) : null}
        </section>
      </div>

      <div className={drawerFooterClass}>
        <Button onClick={onLog}>
          <Fi name="calendar-plus" /> Log session
        </Button>
        <Button variant="secondary" onClick={onPair}>
          <Fi name="handshake" /> Pair
        </Button>
        <Button variant="secondary" onClick={onRemove} className="ui-btn-danger-outline ml-auto">
          <Fi name="trash" /> Remove
        </Button>
      </div>
    </>
  );
}

function InviteForm({ busy, error, onCancel, onSubmit }: { busy: boolean; error: unknown; onCancel: () => void; onSubmit: (body: InviteMentorInput) => void }) {
  const [expertise, setExpertise] = useState("");
  const picked = expertise
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const toggle = (tag: string) => {
    const has = picked.some((t) => t.toLowerCase() === tag.toLowerCase());
    setExpertise((has ? picked.filter((t) => t.toLowerCase() !== tag.toLowerCase()) : [...picked, tag]).join(", "));
  };

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        onSubmit({
          name: String(fd.get("name")),
          designation: String(fd.get("designation")),
          company: String(fd.get("company")),
          type: (fd.get("type") as MentorType) || "Industry Founder",
          expertise: picked.length ? picked : ["Startup Guidance"],
          email: String(fd.get("email")),
          phone: String(fd.get("phone") || ""),
          linkedinUrl: String(fd.get("linkedinUrl") || ""),
          availability: (fd.get("availability") as MentorAvailability) || "Available",
        });
      }}
    >
      <div className={dialogBodyClass}>
        <FormError error={error} fallback="The mentor could not be invited." />
        <FormSection title="Mentor">
          <Field label="Full name" htmlFor="im-name">
            <input id="im-name" name="name" required minLength={2} placeholder="e.g. Dr. Anandhi Subramanian" className={inputClass} />
          </Field>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Designation" htmlFor="im-role">
              <input id="im-role" name="designation" required minLength={2} placeholder="Founder & CEO" className={inputClass} />
            </Field>
            <Field label="Organisation" htmlFor="im-org">
              <input id="im-org" name="company" required minLength={2} placeholder="Company, university or fund" className={inputClass} />
            </Field>
            <Field label="Category" htmlFor="im-type">
              <select id="im-type" name="type" className={inputClass}>
                {MENTOR_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Availability" htmlFor="im-avail">
              <select id="im-avail" name="availability" className={inputClass}>
                {MENTOR_AVAILABILITY.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </FormSection>
        <FormSection title="Expertise">
          <Field label="Areas of expertise" htmlFor="im-exp" hint="Separate with commas, or pick from the suggestions below.">
            <input id="im-exp" name="expertise" required value={expertise} onChange={(e) => setExpertise(e.target.value)} placeholder="AI/ML, HealthTech, Patent filing" className={inputClass} />
          </Field>
          <div className="flex flex-wrap gap-1.5" aria-label="Suggested expertise">
            {EXPERTISE_SUGGESTIONS.map((tag) => {
              const on = picked.some((t) => t.toLowerCase() === tag.toLowerCase());
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(tag)}
                  className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors", on ? "border-brand/30 bg-brand-soft text-brand" : "border-line text-ink-2 hover:bg-surface-2")}
                >
                  <Fi name={on ? "check" : "plus"} className="text-[10px]" /> {tag}
                </button>
              );
            })}
          </div>
        </FormSection>
        <FormSection title="Contact">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Email" htmlFor="im-email">
              <input id="im-email" name="email" type="email" required placeholder="mentor@company.com" className={inputClass} />
            </Field>
            <Field label="Phone or WhatsApp" htmlFor="im-phone">
              <input id="im-phone" name="phone" type="tel" placeholder="+91 98401 23456" className={inputClass} />
            </Field>
          </div>
          <Field label="Professional profile link" htmlFor="im-link">
            <input id="im-link" name="linkedinUrl" placeholder="https://…" className={inputClass} />
          </Field>
        </FormSection>
      </div>
      <div className={dialogFooterClass}>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          <Fi name={busy ? "spinner" : "user-add"} className={busy ? "animate-spin" : undefined} /> Invite mentor
        </Button>
      </div>
    </form>
  );
}
