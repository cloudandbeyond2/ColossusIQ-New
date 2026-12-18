"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import {
  INCORPORATION_STATUSES,
  PATENT_STATUSES,
  STARTUP_DOMAINS,
  STARTUP_STAGES,
  StartupItem,
  StartupPortfolioOverview,
  type CreateStartupInput,
  type IncorporationStatus,
  type PatentStatus,
  type StartupDomain,
  type StartupStage,
  type UpdateStartupInput,
} from "@/lib/api/startup-schemas";
import { MentorNetworkOverview } from "@/lib/api/mentor-network-schemas";
import type { Role } from "@/lib/auth/roles";
import { downloadCsv } from "@/lib/csv";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Badge, Button, Card, EmptyState, Field, inputClass, toneBar } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { domainTone, INCORPORATION_ICON, PATENT_TONE, STARTUP_STAGE_META, STARTUP_STATUS_TONE } from "./incubation-kit";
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

type View = "table" | "cards";
type Status = StartupItem["status"];
const STATUSES: readonly Status[] = ["Active", "Graduated", "On Hold"];

const VIEWS = [
  { id: "table", label: "Table view", icon: "list" },
  { id: "cards", label: "Card view", icon: "apps" },
] as const;

export function StartupsPortfolioModule({ role: _role }: { role?: Role }) {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [search, setSearch] = useState("");
  const [domain, setDomain] = useState("All");
  const [stage, setStage] = useState("All");
  const [legal, setLegal] = useState("All");
  const [status, setStatus] = useState<"All" | Status>("All");
  const [view, setView] = useState<View>("table");

  const [registering, setRegistering] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["incubation-startups"],
    queryFn: () => apiFetch("/api/v1/incubation/startups", StartupPortfolioOverview),
  });
  const mentors = useQuery({
    queryKey: ["incubation-mentors"],
    queryFn: () => apiFetch("/api/v1/incubation/mentors", MentorNetworkOverview),
    staleTime: 60_000,
  });

  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: ["incubation-startups"] });
    void qc.invalidateQueries({ queryKey: ["funding-readiness"] });
    void qc.invalidateQueries({ queryKey: ["home", "incubation"] });
  };

  const createMutation = useMutation({
    mutationFn: (input: CreateStartupInput) => apiFetch("/api/v1/incubation/startups", StartupItem, { method: "POST", body: input }),
    onSuccess: (s) => {
      refreshAll();
      setRegistering(false);
      show(`${s.name} was added to the incubator portfolio.`);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateStartupInput }) => apiFetch(`/api/v1/incubation/startups/${encodeURIComponent(id)}`, StartupItem, { method: "PATCH", body: input }),
    onSuccess: (s) => {
      refreshAll();
      setEditId(null);
      show(`Milestones updated for ${s.name}.`);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/incubation/startups/${encodeURIComponent(id)}`, z.object({ ok: z.boolean() }), { method: "DELETE" }),
    onSuccess: () => {
      refreshAll();
      setRemoveId(null);
      setPreviewId(null);
      show("The startup was removed from the portfolio.");
    },
    onError: (err) => show(errorText(err, "The startup could not be removed."), "error"),
  });

  const all = useMemo(() => query.data?.startups ?? [], [query.data?.startups]);

  const narrowed = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((s) => {
      if (domain !== "All" && s.domain !== domain) return false;
      if (stage !== "All" && s.stage !== stage) return false;
      if (legal !== "All" && s.incorporationStatus !== legal) return false;
      if (!q) return true;
      return [s.name, s.tagline, s.leadFounder, s.assignedMentor, s.department, s.registrationNumber].some((x) => x.toLowerCase().includes(q));
    });
  }, [all, search, domain, stage, legal]);
  const rows = status === "All" ? narrowed : narrowed.filter((s) => s.status === status);
  const statusCount = (st: Status) => narrowed.filter((s) => s.status === st).length;

  const preview = all.find((s) => s.id === previewId) ?? null;
  const editing = all.find((s) => s.id === editId) ?? null;
  const removing = all.find((s) => s.id === removeId) ?? null;
  const mentorNames = (mentors.data?.mentors ?? []).map((m) => m.name);

  const chips = [
    search ? { key: "q", label: `“${search}”`, clear: () => setSearch("") } : null,
    domain !== "All" ? { key: "d", label: domain, clear: () => setDomain("All") } : null,
    stage !== "All" ? { key: "s", label: stage, clear: () => setStage("All") } : null,
    legal !== "All" ? { key: "l", label: legal, clear: () => setLegal("All") } : null,
  ].filter((c): c is { key: string; label: string; clear: () => void } => c !== null);

  const resetFilters = () => {
    setSearch("");
    setDomain("All");
    setStage("All");
    setLegal("All");
    setStatus("All");
  };

  const exportCsv = () => {
    if (!rows.length) return;
    downloadCsv(`campus-startups-portfolio-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Startup Name", "Domain", "Stage", "Incorporation Status", "Registration No", "Lead Founder", "Lead Email", "Department", "Cohort", "Assigned Mentor", "Readiness Score (%)", "Funding Raised", "Revenue (ARR)", "Active Commercial Pilots", "Patent Status", "Status"],
      ...rows.map((s) => [s.name, s.domain, s.stage, s.incorporationStatus, s.registrationNumber, s.leadFounder, s.leadEmail, s.department, s.cohort, s.assignedMentor, s.readinessScore, s.fundingRaised, s.revenue, s.activePilotsCount, s.patentStatus, s.status]),
    ]);
    show(`Downloaded ${rows.length} startup${rows.length === 1 ? "" : "s"} as CSV.`);
  };

  if (query.isPending) return <TemplateSkeleton />;
  if (query.isError) return <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  const data = query.data;

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />
      <datalist id="startup-mentor-names">
        {mentorNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      {/* Overview */}
      <section aria-label="Portfolio overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-5">
        <StatTile label="Startups in portfolio" value={data.totalStartups} note={`${all.filter((s) => s.status === "Active").length} active`} tone="brand" icon="bulb" onClick={resetFilters} active={!chips.length && status === "All"} />
        <StatTile
          label="DPIIT recognised"
          value={data.dpiitRecognizedCount}
          note="Government-recognised startups"
          tone="teal"
          icon="badge-check"
          onClick={() => setLegal(legal === "DPIIT Recognized" ? "All" : "DPIIT Recognized")}
          active={legal === "DPIIT Recognized"}
        />
        <StatTile label="Funding mobilised" value={data.totalFundingMobilized} note="Grants, angels and seed funds" tone="gold" icon="coins" />
        <StatTile
          label="Commercial pilots"
          value={data.activeCommercialPilots}
          note="Live customer and field trials"
          tone="sky"
          icon="handshake"
          onClick={() => setStage(stage === "Commercial Pilot" ? "All" : "Commercial Pilot")}
          active={stage === "Commercial Pilot"}
        />
        <StatTile label="Patents filed" value={data.patentsCount} note="Provisional, published or granted" tone="amber" icon="copyright" />
      </section>

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Filter by status">
                <button type="button" role="tab" aria-selected={status === "All"} onClick={() => setStatus("All")}>
                  All <span className="p-count">{narrowed.length}</span>
                </button>
                {STATUSES.map((st) => (
                  <button key={st} type="button" role="tab" aria-selected={status === st} onClick={() => setStatus(st)}>
                    {st} <span className="p-count">{statusCount(st)}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SearchField id="st-search" label="Search startups" value={search} onChange={setSearch} placeholder="Search name, founder, mentor or registration…" className="flex-[1_1_16rem] @4xl:w-80 @4xl:flex-none" />
              <ViewToggle value={view} onChange={setView} options={VIEWS} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-ink-3">
              <Fi name="filter" /> Filters
            </span>
            <FilterSelect id="st-domain" label="Domain" value={domain} onChange={setDomain} allLabel="All domains" options={STARTUP_DOMAINS} />
            <FilterSelect id="st-stage" label="Stage" value={stage} onChange={setStage} allLabel="All stages" options={STARTUP_STAGES} />
            <FilterSelect id="st-legal" label="Legal structure" value={legal} onChange={setLegal} allLabel="All legal structures" options={INCORPORATION_STATUSES} />
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!rows.length}>
                <Fi name="download" /> Export CSV
              </Button>
              <Button size="sm" onClick={() => setRegistering(true)}>
                <Fi name="plus" /> Register startup
              </Button>
            </span>
          </div>
          {chips.length ? (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
              {chips.map((c) => (
                <FilterChip key={c.key} label={c.label} onRemove={c.clear} />
              ))}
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
              title="No startups in the portfolio yet"
              body="Register a student or faculty venture to track its legal status, funding, pilots and IP."
              action={
                <Button onClick={() => setRegistering(true)}>
                  <Fi name="plus" /> Register startup
                </Button>
              }
            />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No startups match"
              body="Try another status, domain, stage or search term."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  <Fi name="rotate-left" /> Reset filters
                </Button>
              }
            />
          </div>
        ) : view === "cards" ? (
          <div className="grid gap-3 p-3 sm:p-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
            {rows.map((s) => (
              <StartupCard key={s.id} s={s} onOpen={() => setPreviewId(s.id)} onEdit={() => setEditId(s.id)} />
            ))}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto @3xl:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3">Startup</th>
                    <th scope="col" className="px-4 py-3">Stage</th>
                    <th scope="col" className="px-4 py-3">Readiness</th>
                    <th scope="col" className="px-4 py-3">Funding · revenue</th>
                    <th scope="col" className="hidden px-4 py-3 text-right @5xl:table-cell">Pilots</th>
                    <th scope="col" className="hidden px-4 py-3 @6xl:table-cell">IP</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3">
                        <div className="flex min-w-56 max-w-80 items-center gap-3">
                          <PersonAvatar name={s.name} size="sm" />
                          <div className="min-w-0">
                            <button type="button" onClick={() => setPreviewId(s.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                              {s.name}
                            </button>
                            <p className="truncate text-xs text-ink-3" title={s.tagline}>
                              <span className={cn("mr-1 inline-block size-1.5 rounded-full align-middle", toneBar[domainTone(s.domain)])} aria-hidden />
                              {s.domain} · {s.leadFounder}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge tone={STARTUP_STAGE_META[s.stage].tone}>
                          <Fi name={STARTUP_STAGE_META[s.stage].icon} /> {s.stage}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <ScoreMeter value={s.readinessScore} label={`${s.name} readiness`} />
                      </td>
                      <td className="px-4 py-3">
                        <p className="max-w-40 truncate font-medium text-ink">{s.fundingRaised}</p>
                        <p className="max-w-40 truncate text-xs text-ink-3">{s.revenue}</p>
                      </td>
                      <td className="hidden px-4 py-3 text-right tabular-nums text-ink @5xl:table-cell">{s.activePilotsCount}</td>
                      <td className="hidden whitespace-nowrap px-4 py-3 @6xl:table-cell">
                        <Badge tone={PATENT_TONE[s.patentStatus]}>{s.patentStatus}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={STARTUP_STATUS_TONE[s.status]}>{s.status}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" className="p-icon-action" onClick={() => setPreviewId(s.id)} aria-label={`Preview ${s.name}`} title="Preview">
                            <Fi name="eye" />
                          </button>
                          <button type="button" className="p-icon-action" onClick={() => setEditId(s.id)} aria-label={`Update milestones for ${s.name}`} title="Update milestones">
                            <Fi name="pencil" />
                          </button>
                          <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setRemoveId(s.id)} aria-label={`Remove ${s.name}`} title="Remove">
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
              {rows.map((s) => (
                <li key={s.id} className="px-4 py-3.5">
                  <div className="flex items-start gap-3">
                    <PersonAvatar name={s.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => setPreviewId(s.id)} className="block max-w-full truncate text-left font-medium text-ink">
                        {s.name}
                      </button>
                      <p className="truncate text-xs text-ink-3">
                        {s.stage} · {s.fundingRaised}
                      </p>
                    </div>
                    <Badge tone={STARTUP_STATUS_TONE[s.status]}>{s.status}</Badge>
                  </div>
                  <ScoreMeter value={s.readinessScore} className="mt-2.5" label={`${s.name} readiness`} />
                </li>
              ))}
            </ul>
          </>
        )}
        {rows.length ? (
          <p className="border-t border-line px-4 py-3 text-xs text-ink-3">
            Showing <span className="font-semibold text-ink">{rows.length}</span> of <span className="font-semibold text-ink">{all.length}</span> startups
          </p>
        ) : null}
      </Card>

      {/* Preview */}
      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewId(null)} label="Startup profile" icon="bulb" labelledBy="sp-title">
        {preview ? <StartupPreview s={preview} onEdit={() => setEditId(preview.id)} onRemove={() => setRemoveId(preview.id)} /> : null}
      </SideDrawer>

      {/* Register */}
      <FormDialog open={registering} onClose={() => setRegistering(false)} title="Register a startup" description="Admit a student or faculty venture into the incubator portfolio." icon="bulb" size="lg">
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            createMutation.mutate({
              name: String(fd.get("name")),
              tagline: String(fd.get("tagline")),
              registrationNumber: String(fd.get("registrationNumber") || "Incubation in progress"),
              domain: fd.get("domain") as StartupDomain,
              incorporationStatus: fd.get("incorporationStatus") as IncorporationStatus,
              stage: fd.get("stage") as StartupStage,
              leadFounder: String(fd.get("leadFounder")),
              leadEmail: String(fd.get("leadEmail")),
              department: String(fd.get("department")),
              cohort: String(fd.get("cohort") || ""),
              assignedMentor: String(fd.get("assignedMentor") || "Unassigned"),
              readinessScore: Number(fd.get("readinessScore") || 0),
              fundingRaised: String(fd.get("fundingRaised") || "Bootstrapped"),
              revenue: String(fd.get("revenue") || "Pre-revenue"),
              activePilotsCount: Number(fd.get("activePilotsCount") || 0),
              patentStatus: fd.get("patentStatus") as PatentStatus,
              pitchDeckUrl: String(fd.get("pitchDeckUrl") || ""),
              demoUrl: String(fd.get("demoUrl") || ""),
              websiteUrl: String(fd.get("websiteUrl") || ""),
              founders: [{ name: String(fd.get("leadFounder")), role: "Lead Founder / CEO", email: String(fd.get("leadEmail")) }],
            });
          }}
        >
          <div className={dialogBodyClass}>
            <FormError error={createMutation.error} fallback="The startup could not be registered." />
            <FormSection title="Startup">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="Startup name" htmlFor="ns-name">
                  <input id="ns-name" name="name" required minLength={2} placeholder="e.g. AgriSoil Sense" className={inputClass} />
                </Field>
                <Field label="Domain" htmlFor="ns-domain">
                  <select id="ns-domain" name="domain" className={inputClass}>
                    {STARTUP_DOMAINS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Tagline" htmlFor="ns-tagline" hint="The problem it solves and how, in one line.">
                <input id="ns-tagline" name="tagline" required minLength={5} placeholder="Low-cost IoT soil diagnostics with instant NPK readings" className={inputClass} />
              </Field>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="Current stage" htmlFor="ns-stage">
                  <select id="ns-stage" name="stage" defaultValue="MVP Live" className={inputClass}>
                    {STARTUP_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Readiness score" htmlFor="ns-ready" hint="0–100. You can refine it in Funding Readiness.">
                  <input id="ns-ready" type="number" name="readinessScore" min={0} max={100} defaultValue={0} className={inputClass} />
                </Field>
              </div>
            </FormSection>
            <FormSection title="Legal and IP">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="Incorporation status" htmlFor="ns-legal">
                  <select id="ns-legal" name="incorporationStatus" className={inputClass}>
                    {INCORPORATION_STATUSES.map((inc) => (
                      <option key={inc} value={inc}>
                        {inc}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Registration or DPIIT number" htmlFor="ns-reg">
                  <input id="ns-reg" name="registrationNumber" placeholder="e.g. DPIIT-TN-2025-9481 or CIN" className={inputClass} />
                </Field>
              </div>
              <Field label="Patent / IP status" htmlFor="ns-ip">
                <select id="ns-ip" name="patentStatus" className={inputClass}>
                  {PATENT_STATUSES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </Field>
            </FormSection>
            <FormSection title="Founder and support">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="Lead founder" htmlFor="ns-lead">
                  <input id="ns-lead" name="leadFounder" required minLength={2} placeholder="e.g. Anand Kumar" className={inputClass} />
                </Field>
                <Field label="Lead founder email" htmlFor="ns-email">
                  <input id="ns-email" type="email" name="leadEmail" required placeholder="name@college.edu.in" className={inputClass} />
                </Field>
                <Field label="Department" htmlFor="ns-dept">
                  <input id="ns-dept" name="department" required minLength={2} placeholder="e.g. Computer Science & Engineering" className={inputClass} />
                </Field>
                <Field label="Cohort" htmlFor="ns-cohort" hint="Leave blank for this year’s cohort.">
                  <input id="ns-cohort" name="cohort" className={inputClass} />
                </Field>
              </div>
              <Field label="Assigned mentor" htmlFor="ns-mentor">
                <input id="ns-mentor" name="assignedMentor" list="startup-mentor-names" placeholder="Unassigned" className={inputClass} />
              </Field>
            </FormSection>
            <FormSection title="Traction">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <Field label="Funding mobilised" htmlFor="ns-fund">
                  <input id="ns-fund" name="fundingRaised" placeholder="Bootstrapped" className={inputClass} />
                </Field>
                <Field label="Revenue (ARR)" htmlFor="ns-rev">
                  <input id="ns-rev" name="revenue" defaultValue="Pre-revenue" className={inputClass} />
                </Field>
                <Field label="Active pilots" htmlFor="ns-pilots">
                  <input id="ns-pilots" type="number" name="activePilotsCount" min={0} defaultValue={0} className={inputClass} />
                </Field>
              </div>
            </FormSection>
            <FormSection title="Links">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <Field label="Pitch deck" htmlFor="ns-deck">
                  <input id="ns-deck" name="pitchDeckUrl" placeholder="https://…" className={inputClass} />
                </Field>
                <Field label="Live demo" htmlFor="ns-demo">
                  <input id="ns-demo" name="demoUrl" placeholder="https://…" className={inputClass} />
                </Field>
                <Field label="Website" htmlFor="ns-web">
                  <input id="ns-web" name="websiteUrl" placeholder="https://…" className={inputClass} />
                </Field>
              </div>
            </FormSection>
          </div>
          <div className={dialogFooterClass}>
            <Button type="button" variant="secondary" onClick={() => setRegistering(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              <Fi name={createMutation.isPending ? "spinner" : "plus"} className={createMutation.isPending ? "animate-spin" : undefined} /> Register startup
            </Button>
          </div>
        </form>
      </FormDialog>

      {/* Update milestones */}
      <FormDialog open={Boolean(editing)} onClose={() => setEditId(null)} title="Update milestones" description={editing ? `${editing.name} · stage, legal status, traction and IP` : undefined} icon="pencil" size="lg">
        {editing ? (
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              updateMutation.mutate({
                id: editing.id,
                input: {
                  stage: fd.get("stage") as StartupStage,
                  incorporationStatus: fd.get("incorporationStatus") as IncorporationStatus,
                  assignedMentor: String(fd.get("assignedMentor")),
                  readinessScore: Number(fd.get("readinessScore")),
                  fundingRaised: String(fd.get("fundingRaised")),
                  revenue: String(fd.get("revenue")),
                  activePilotsCount: Number(fd.get("activePilotsCount")),
                  patentStatus: fd.get("patentStatus") as PatentStatus,
                  status: fd.get("status") as Status,
                },
              });
            }}
          >
            <div className={dialogBodyClass}>
              <FormError error={updateMutation.error} fallback="The changes could not be saved." />
              <FormSection title="Progress">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Stage" htmlFor="us-stage">
                    <select id="us-stage" name="stage" defaultValue={editing.stage} className={inputClass}>
                      {STARTUP_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Incubator status" htmlFor="us-status">
                    <select id="us-status" name="status" defaultValue={editing.status} className={inputClass}>
                      {STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Readiness score" htmlFor="us-ready">
                    <input id="us-ready" type="number" name="readinessScore" min={0} max={100} defaultValue={editing.readinessScore} className={inputClass} />
                  </Field>
                  <Field label="Assigned mentor" htmlFor="us-mentor">
                    <input id="us-mentor" name="assignedMentor" list="startup-mentor-names" defaultValue={editing.assignedMentor} className={inputClass} />
                  </Field>
                </div>
              </FormSection>
              <FormSection title="Traction">
                <div className="grid gap-3.5 sm:grid-cols-3">
                  <Field label="Funding mobilised" htmlFor="us-fund">
                    <input id="us-fund" name="fundingRaised" defaultValue={editing.fundingRaised} className={inputClass} />
                  </Field>
                  <Field label="Revenue (ARR)" htmlFor="us-rev">
                    <input id="us-rev" name="revenue" defaultValue={editing.revenue} className={inputClass} />
                  </Field>
                  <Field label="Active pilots" htmlFor="us-pilots">
                    <input id="us-pilots" type="number" name="activePilotsCount" min={0} defaultValue={editing.activePilotsCount} className={inputClass} />
                  </Field>
                </div>
              </FormSection>
              <FormSection title="Legal and IP">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Incorporation status" htmlFor="us-legal">
                    <select id="us-legal" name="incorporationStatus" defaultValue={editing.incorporationStatus} className={inputClass}>
                      {INCORPORATION_STATUSES.map((inc) => (
                        <option key={inc} value={inc}>
                          {inc}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Patent / IP status" htmlFor="us-ip">
                    <select id="us-ip" name="patentStatus" defaultValue={editing.patentStatus} className={inputClass}>
                      {PATENT_STATUSES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              </FormSection>
            </div>
            <div className={dialogFooterClass}>
              <Button type="button" variant="secondary" onClick={() => setEditId(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                <Fi name={updateMutation.isPending ? "spinner" : "check"} className={updateMutation.isPending ? "animate-spin" : undefined} /> Save changes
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
        title="Remove this startup?"
        body={
          <>
            <strong className="font-semibold text-ink">{removing?.name}</strong> will be removed from the incubator portfolio. This can’t be undone.
          </>
        }
        confirmLabel="Remove startup"
      />
    </div>
  );
}

function StartupCard({ s, onOpen, onEdit }: { s: StartupItem; onOpen: () => void; onEdit: () => void }) {
  return (
    <article className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs transition-shadow hover:shadow-md">
      <div className="flex items-start gap-3">
        <PersonAvatar name={s.name} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onOpen} className="block max-w-full truncate text-left font-semibold text-ink hover:text-brand">
            {s.name}
          </button>
          <p className="truncate text-xs text-ink-3">
            {s.leadFounder} · {s.department}
          </p>
        </div>
        <Badge tone={STARTUP_STATUS_TONE[s.status]}>{s.status}</Badge>
      </div>
      <p className="mt-2.5 line-clamp-2 text-sm leading-6 text-ink-2">{s.tagline}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge tone={STARTUP_STAGE_META[s.stage].tone}>
          <Fi name={STARTUP_STAGE_META[s.stage].icon} /> {s.stage}
        </Badge>
        <Badge tone={domainTone(s.domain)}>{s.domain}</Badge>
      </div>
      <ScoreMeter value={s.readinessScore} className="mt-3" label={`${s.name} readiness`} />
      <dl className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-surface-2/60 px-3 py-2.5 text-xs">
        <div className="min-w-0">
          <dt className="text-ink-3">Funding</dt>
          <dd className="mt-0.5 truncate font-medium text-ink">{s.fundingRaised}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-ink-3">Revenue</dt>
          <dd className="mt-0.5 truncate font-medium text-ink">{s.revenue}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-ink-3">Pilots</dt>
          <dd className="mt-0.5 font-medium tabular-nums text-ink">{s.activePilotsCount}</dd>
        </div>
      </dl>
      <div className="mt-auto flex gap-2 pt-3">
        <Button variant="secondary" size="sm" onClick={onOpen} className="flex-1">
          <Fi name="eye" /> View
        </Button>
        <Button variant="secondary" size="sm" onClick={onEdit} className="flex-1">
          <Fi name="pencil" /> Update
        </Button>
      </div>
    </article>
  );
}

function StartupPreview({ s, onEdit, onRemove }: { s: StartupItem; onEdit: () => void; onRemove: () => void }) {
  const founders = s.founders.length ? s.founders : [{ name: s.leadFounder, role: "Lead founder", email: s.leadEmail }];
  return (
    <>
      <div className="border-b border-line px-5 py-5">
        <div className="flex items-start gap-3.5">
          <PersonAvatar name={s.name} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 id="sp-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              {s.name}
            </h2>
            <p className="mt-0.5 text-sm leading-6 text-ink-2">{s.tagline}</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Badge tone={STARTUP_STATUS_TONE[s.status]}>{s.status}</Badge>
              <Badge tone={domainTone(s.domain)}>{s.domain}</Badge>
              <Badge tone="neutral">
                <Fi name="calendar" /> {s.cohort}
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
              ["Readiness", `${s.readinessScore}%`],
              ["Funding", s.fundingRaised],
              ["Revenue", s.revenue],
              ["Active pilots", String(s.activePilotsCount)],
            ]}
          />
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Venture stage</h3>
          <StageStepper steps={STARTUP_STAGES} current={STARTUP_STAGES.indexOf(s.stage)} />
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Legal and IP</h3>
          <DetailList
            rows={[
              [
                "Structure",
                <span key="s" className="inline-flex items-center gap-1.5">
                  <Fi name={INCORPORATION_ICON[s.incorporationStatus]} className="text-ink-3" /> {s.incorporationStatus}
                </span>,
              ],
              ["Registration", <span key="r" className="font-mono text-xs">{s.registrationNumber}</span>],
              ["Patent / IP", <Badge key="p" tone={PATENT_TONE[s.patentStatus]}>{s.patentStatus}</Badge>],
            ]}
          />
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Founders</h3>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
            {founders.map((f) => (
              <li key={`${f.name}-${f.role}`} className="flex items-center gap-3 px-3.5 py-2.5">
                <PersonAvatar name={f.name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{f.name}</p>
                  <p className="truncate text-xs text-ink-3">{f.role}</p>
                </div>
                {f.email ? (
                  <a href={`mailto:${f.email}`} className="p-icon-action" aria-label={`Email ${f.name}`} title={f.email}>
                    <Fi name="envelope" />
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Incubator</h3>
          <DetailList
            rows={[
              ["Mentor", s.assignedMentor || "Unassigned"],
              ["Department", s.department],
              ["In the cell since", shortDate(s.campusIncubatedAt)],
            ]}
          />
          {s.pitchDeckUrl || s.demoUrl || s.websiteUrl ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <LinkChip href={s.pitchDeckUrl} icon="presentation">
                Pitch deck
              </LinkChip>
              <LinkChip href={s.demoUrl} icon="play-alt">
                Demo
              </LinkChip>
              <LinkChip href={s.websiteUrl} icon="globe">
                Website
              </LinkChip>
            </div>
          ) : null}
        </section>
      </div>

      <div className={drawerFooterClass}>
        <Button onClick={onEdit}>
          <Fi name="pencil" /> Update milestones
        </Button>
        <Button variant="secondary" onClick={onRemove} className="ui-btn-danger-outline ml-auto">
          <Fi name="trash" /> Remove
        </Button>
      </div>
    </>
  );
}
