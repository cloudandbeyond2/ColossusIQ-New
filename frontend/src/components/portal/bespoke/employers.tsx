"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { z } from "zod";
import { LoadError } from "@/components/ui/load-error";
import { SideDrawer } from "@/components/ui/side-drawer";
import { Badge, Button, buttonClass, Card, EmptyState, Field, Skeleton, inputClass } from "@/components/ui/primitives";
import { Fi } from "@/components/ui/icon";
import { apiFetch } from "@/lib/api/client";
import { downloadCsv } from "@/lib/csv";
import {
  EMPLOYER_SECTORS,
  EMPLOYER_TIERS,
  EmployerItem,
  EmployerOverview,
  MOU_STATUSES,
  type EmployerBody,
  type EmployerSector,
  type EmployerTier,
  type MouStatus,
} from "@/lib/api/employer-schemas";
import type { Tone } from "@/lib/api/schemas";
import { cn } from "@/lib/utils";
import { problemOf } from "./assignments-shared";
import { dayText, EMPLOYER_TIER_TONE, lpa, MOU_TONE } from "./placement-kit";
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
  FormSection,
  Glance,
  LinkChip,
  Pager,
  PersonAvatar,
  SearchField,
  StatTile,
  Toast,
  useToast,
  ViewToggle,
} from "./portal-kit";

const KEY = ["employers"] as const;
const Ok = z.object({ ok: z.boolean() });
const PAGE_SIZE = 12;

type View = "table" | "cards";
const VIEWS = [
  { id: "table", label: "Table view", icon: "list" },
  { id: "cards", label: "Card view", icon: "apps" },
] as const;

/** Whether an MoU end date has passed or falls within the next 60 days. */
function mouAlert(iso: string): { label: string; tone: Tone } | null {
  if (!iso) return null;
  const end = new Date(`${iso}T00:00:00`).getTime();
  if (Number.isNaN(end)) return null;
  const days = Math.ceil((end - Date.now()) / 86_400_000);
  if (days < 0) return { label: "MoU expired", tone: "rose" };
  if (days <= 60) return { label: `Expires in ${days} day${days === 1 ? "" : "s"}`, tone: "amber" };
  return null;
}

const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

export function EmployersModule() {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const q = useQuery({ queryKey: KEY, queryFn: () => apiFetch("/api/v1/employers", EmployerOverview), staleTime: 0, refetchOnMount: "always" });

  const [search, setSearch] = useState("");
  const [tier, setTier] = useState<"all" | EmployerTier>("all");
  const [sector, setSector] = useState("All");
  const [mou, setMou] = useState("All");
  const [view, setView] = useState<View>("table");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<{ employer: EmployerItem | null } | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: KEY });
    void qc.invalidateQueries({ queryKey: ["placement-jobs-overview"] });
  };

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/employers/${encodeURIComponent(id)}`, Ok, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setRemoveId(null);
      setPreviewId(null);
      show("The employer was removed from the directory.");
    },
    onError: (err) => show(errorText(err, "Could not remove the employer record. Try again."), "error"),
  });

  const all = useMemo(() => q.data?.items ?? [], [q.data?.items]);
  const narrowed = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return all.filter(
      (e) =>
        (sector === "All" || e.sector === sector) &&
        (mou === "All" || e.mouStatus === mou) &&
        (!needle || `${e.company} ${e.contactName} ${e.location} ${e.contactDesignation}`.toLowerCase().includes(needle)),
    );
  }, [all, search, sector, mou]);
  const items = tier === "all" ? narrowed : narrowed.filter((e) => e.tier === tier);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const paged = items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  if (q.isPending) {
    return (
      <div className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;

  const o = q.data;
  const preview = all.find((e) => e.id === previewId) ?? null;
  const removing = all.find((e) => e.id === removeId) ?? null;
  const filtered = Boolean(search) || sector !== "All" || mou !== "All";
  const expiring = all.filter((e) => e.mouStatus !== "None" && mouAlert(e.mouValidUntil)).length;

  const go = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const resetFilters = () =>
    go(() => {
      setSearch("");
      setTier("all");
      setSector("All");
      setMou("All");
    });

  const exportCsv = () => {
    if (!items.length) return;
    downloadCsv("campus-employers-directory.csv", [
      ["Company", "Sector", "Tier", "Location", "HR Contact", "Designation", "Email", "Phone", "MoU Status", "MoU Valid Until", "3-Yr Hires", "Avg CTC (LPA)", "Highest CTC (LPA)", "Next Drive"],
      ...items.map((e) => [e.company, e.sector, e.tier, e.location, e.contactName, e.contactDesignation, e.contactEmail, e.contactPhone, e.mouStatus, e.mouValidUntil, e.totalHires, e.averagePackage, e.highestPackage, e.nextDriveDate]),
    ]);
    show(`Downloaded ${items.length} employer${items.length === 1 ? "" : "s"} as CSV.`);
  };

  const actions = (e: EmployerItem) => (
    <div className="flex items-center justify-end gap-1">
      <button type="button" className="p-icon-action" onClick={() => setPreviewId(e.id)} aria-label={`Preview ${e.company}`} title="Preview">
        <Fi name="eye" />
      </button>
      {o.canEdit ? (
        <>
          <button type="button" className="p-icon-action" onClick={() => setForm({ employer: e })} aria-label={`Edit ${e.company}`} title="Edit">
            <Fi name="pencil" />
          </button>
          <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setRemoveId(e.id)} aria-label={`Delete ${e.company}`} title="Delete">
            <Fi name="trash" />
          </button>
        </>
      ) : null}
    </div>
  );

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      {/* Overview */}
      <section aria-label="Employer overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[48rem]:grid-cols-3 @min-[80rem]:grid-cols-6">
        <StatTile label="Employers" value={o.summary.totalEmployers} note="Registered corporate partners" tone="brand" icon="building" onClick={resetFilters} active={!filtered && tier === "all"} />
        <StatTile label="Active partners" value={o.summary.activePartners} note="Tier-1, preferred and active" tone="teal" icon="handshake" />
        <StatTile label="Tier-1 partners" value={o.summary.tier1Count} note="Marquee relationships" tone="gold" icon="star" onClick={() => go(() => setTier(tier === "Tier-1 Partner" ? "all" : "Tier-1 Partner"))} active={tier === "Tier-1 Partner"} />
        <StatTile
          label="Active MoUs"
          value={o.summary.activeMous}
          note={expiring ? `${expiring} expiring or expired` : "Signed agreements"}
          tone="sky"
          icon="document-signed"
          onClick={() => go(() => setMou(mou === "Active MoU" ? "All" : "Active MoU"))}
          active={mou === "Active MoU"}
        />
        <StatTile label="3-year hires" value={o.summary.totalHires3Yr} note="Students hired" tone="amber" icon="users-alt" />
        <StatTile label="Average CTC" value={lpa(o.summary.averagePackage)} note="Across hiring partners" tone="rose" icon="coins" />
      </section>

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Filter by partnership tier">
                <button type="button" role="tab" aria-selected={tier === "all"} onClick={() => go(() => setTier("all"))}>
                  All <span className="p-count">{narrowed.length}</span>
                </button>
                {EMPLOYER_TIERS.map((t) => (
                  <button key={t} type="button" role="tab" aria-selected={tier === t} onClick={() => go(() => setTier(t))}>
                    {t} <span className="p-count">{narrowed.filter((e) => e.tier === t).length}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SearchField id="employer-search" label="Search employers" value={search} onChange={(v) => go(() => setSearch(v))} placeholder="Search company, contact or location…" className="flex-[1_1_16rem] @4xl:w-72 @4xl:flex-none" />
              <ViewToggle value={view} onChange={setView} options={VIEWS} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect id="employer-sector" label="Sector" value={sector} onChange={(v) => go(() => setSector(v))} allLabel="All sectors" options={EMPLOYER_SECTORS} />
            <FilterSelect id="employer-mou" label="MoU status" value={mou} onChange={(v) => go(() => setMou(v))} allLabel="All MoU statuses" options={MOU_STATUSES} />
            {filtered ? (
              <span className="flex flex-wrap items-center gap-1.5">
                {search ? <FilterChip label={`“${search}”`} onRemove={() => go(() => setSearch(""))} /> : null}
                {sector !== "All" ? <FilterChip label={sector} onRemove={() => go(() => setSector("All"))} /> : null}
                {mou !== "All" ? <FilterChip label={mou} onRemove={() => go(() => setMou("All"))} /> : null}
              </span>
            ) : null}
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!items.length}>
                <Fi name="download" /> Export CSV
              </Button>
              {o.canEdit ? (
                <Button size="sm" onClick={() => setForm({ employer: null })}>
                  <Fi name="plus" /> Add employer
                </Button>
              ) : null}
            </span>
          </div>
        </div>

        {/* Content */}
        {o.items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No employers yet"
              body={o.canEdit ? "Add your college’s recruiter relationships, MoU details and past hiring records." : "The placement office hasn’t registered any employers yet."}
              action={
                o.canEdit ? (
                  <Button onClick={() => setForm({ employer: null })}>
                    <Fi name="plus" /> Add employer
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching employers"
              body="Try another tier, sector, MoU status or search term."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  <Fi name="rotate-left" /> Reset filters
                </Button>
              }
            />
          </div>
        ) : view === "cards" ? (
          <div className="grid gap-3 p-3 sm:p-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
            {paged.map((e) => (
              <EmployerCard key={e.id} e={e} onOpen={() => setPreviewId(e.id)} actions={actions(e)} />
            ))}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto @3xl:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3">Company</th>
                    <th scope="col" className="px-4 py-3">Tier</th>
                    <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Contact</th>
                    <th scope="col" className="px-4 py-3">MoU</th>
                    <th scope="col" className="px-4 py-3 text-right">3-yr hires</th>
                    <th scope="col" className="hidden px-4 py-3 text-right @6xl:table-cell">Avg · highest CTC</th>
                    <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Next drive</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {paged.map((e) => {
                    const alert = e.mouStatus !== "None" ? mouAlert(e.mouValidUntil) : null;
                    return (
                      <tr key={e.id}>
                        <td className="px-4 py-3">
                          <div className="flex min-w-52 max-w-72 items-center gap-3">
                            <PersonAvatar name={e.company} size="sm" />
                            <div className="min-w-0">
                              <button type="button" onClick={() => setPreviewId(e.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                                {e.company}
                              </button>
                              <p className="truncate text-xs text-ink-3">
                                {e.sector} · {e.location}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge tone={EMPLOYER_TIER_TONE[e.tier]}>{e.tier}</Badge>
                        </td>
                        <td className="hidden px-4 py-3 @5xl:table-cell">
                          <p className="max-w-48 truncate text-ink">{e.contactName}</p>
                          <a href={`mailto:${e.contactEmail}`} className="block max-w-48 truncate text-xs text-brand hover:underline">
                            {e.contactEmail}
                          </a>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge tone={MOU_TONE[e.mouStatus]}>{e.mouStatus}</Badge>
                          {alert ? (
                            <p className={cn("mt-1 text-[11px]", alert.tone === "rose" ? "text-rose" : "text-amber")}>{alert.label}</p>
                          ) : e.mouValidUntil ? (
                            <p className="mt-1 text-[11px] text-ink-3">Until {dayText(e.mouValidUntil)}</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-ink">{e.totalHires}</td>
                        <td className="hidden whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink-2 @6xl:table-cell">
                          {lpa(e.averagePackage)} <span className="text-ink-3">·</span> {lpa(e.highestPackage)}
                        </td>
                        <td className="hidden whitespace-nowrap px-4 py-3 @5xl:table-cell">
                          {e.nextDriveDate ? <span className="text-ink">{dayText(e.nextDriveDate)}</span> : <span className="text-xs text-ink-3">{e.lastDriveDate ? `Last ${dayText(e.lastDriveDate)}` : "None planned"}</span>}
                        </td>
                        <td className="px-4 py-3">{actions(e)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line @3xl:hidden">
              {paged.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => setPreviewId(e.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                    <PersonAvatar name={e.company} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{e.company}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {e.totalHires} hires · {e.mouStatus}
                      </span>
                    </span>
                    <Badge tone={EMPLOYER_TIER_TONE[e.tier]}>{e.tier}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Pager page={current} pageSize={PAGE_SIZE} total={items.length} noun="employers" onPage={setPage} />
      </Card>

      {/* Preview */}
      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewId(null)} label="Employer profile" icon="building" labelledBy="ep-title">
        {preview ? <EmployerPreview e={preview} canEdit={o.canEdit} onEdit={() => setForm({ employer: preview })} onRemove={() => setRemoveId(preview.id)} /> : null}
      </SideDrawer>

      <FormDialog
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.employer ? `Edit ${form.employer.company}` : "Add an employer"}
        description={form?.employer ? "Update the relationship, contact and hiring record." : "Record a recruiter relationship: partnership tier, MoU, contact and past hiring."}
        icon={form?.employer ? "pencil" : "building"}
        size="lg"
      >
        {form ? (
          <EmployerForm
            employer={form.employer}
            onClose={() => setForm(null)}
            onSaved={(e, created) => {
              setForm(null);
              refresh();
              show(created ? `${e.company} was added to the directory.` : `Changes to ${e.company} were saved.`);
            }}
          />
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoveId(null)}
        onConfirm={() => removing && deleteMutation.mutate(removing.id)}
        busy={deleteMutation.isPending}
        title="Remove this employer?"
        body={
          <>
            The relationship record for <strong className="font-semibold text-ink">{removing?.company}</strong>, with its hiring totals and contact details, will be removed from the directory. This can’t be undone.
          </>
        }
        confirmLabel="Remove employer"
      />
    </div>
  );
}

function EmployerCard({ e, onOpen, actions }: { e: EmployerItem; onOpen: () => void; actions: ReactNode }) {
  const alert = e.mouStatus !== "None" ? mouAlert(e.mouValidUntil) : null;
  return (
    <article className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs transition-shadow hover:shadow-md">
      <div className="flex items-start gap-3">
        <PersonAvatar name={e.company} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onOpen} className="block max-w-full truncate text-left font-semibold text-ink hover:text-brand">
            {e.company}
          </button>
          <p className="flex items-center gap-1 truncate text-xs text-ink-3">
            <Fi name="marker" /> {e.location}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone={EMPLOYER_TIER_TONE[e.tier]}>{e.tier}</Badge>
            <Badge tone="neutral">{e.sector}</Badge>
          </div>
        </div>
      </div>
      <div className="mt-3 rounded-lg bg-surface-2/60 px-3 py-2.5 text-xs">
        <p className="flex items-center justify-between gap-2">
          <span className="truncate font-medium text-ink">{e.contactName}</span>
          <span className="truncate text-ink-3">{e.contactDesignation}</span>
        </p>
        <a href={`mailto:${e.contactEmail}`} className="mt-1 block truncate text-brand hover:underline">
          {e.contactEmail}
        </a>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
        {[
          ["3-yr hires", String(e.totalHires)],
          ["Avg CTC", lpa(e.averagePackage)],
          ["Highest", lpa(e.highestPackage)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-line px-2 py-2">
            <dt className="text-ink-3">{k}</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto pt-3">
        <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
            <Badge tone={alert?.tone ?? MOU_TONE[e.mouStatus]}>{alert?.label ?? e.mouStatus}</Badge>
            {e.nextDriveDate ? <span className="truncate text-[11px] text-brand">Next drive {dayText(e.nextDriveDate)}</span> : null}
          </span>
          {actions}
        </div>
      </div>
    </article>
  );
}

function EmployerPreview({ e, canEdit, onEdit, onRemove }: { e: EmployerItem; canEdit: boolean; onEdit: () => void; onRemove: () => void }) {
  const alert = e.mouStatus !== "None" ? mouAlert(e.mouValidUntil) : null;
  return (
    <>
      <div className="border-b border-line px-5 py-5">
        <div className="flex items-start gap-3.5">
          <PersonAvatar name={e.company} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 id="ep-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              {e.company}
            </h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-ink-2">
              <Fi name="marker" className="text-ink-3" /> {e.location}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Badge tone={EMPLOYER_TIER_TONE[e.tier]}>{e.tier}</Badge>
              <Badge tone="neutral">{e.sector}</Badge>
            </div>
          </div>
        </div>
      </div>

      <div className={drawerBodyClass}>
        <section>
          <h3 className="eyebrow mb-2.5">Campus hiring record</h3>
          <Glance
            items={[
              ["3-year hires", String(e.totalHires)],
              ["Average CTC", lpa(e.averagePackage)],
              ["Highest CTC", lpa(e.highestPackage)],
              ["Next drive", e.nextDriveDate ? dayText(e.nextDriveDate) : "None planned"],
            ]}
          />
          {e.lastDriveDate ? <p className="mt-2 text-xs text-ink-3">Last drive on {dayText(e.lastDriveDate)}.</p> : null}
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">Memorandum of understanding</h3>
          <div className={cn("rounded-xl border px-3.5 py-3", alert?.tone === "rose" ? "border-rose/25 bg-rose-soft/40" : alert ? "border-amber/25 bg-amber-soft/40" : "border-line")}>
            <div className="flex items-center justify-between gap-2">
              <Badge tone={MOU_TONE[e.mouStatus]}>{e.mouStatus}</Badge>
              {alert ? <span className={cn("text-xs font-medium", alert.tone === "rose" ? "text-rose" : "text-amber")}>{alert.label}</span> : null}
            </div>
            <p className="mt-2 text-sm text-ink-2">{e.mouValidUntil ? `Valid until ${dayText(e.mouValidUntil)}.` : "No end date recorded."}</p>
          </div>
        </section>

        <section>
          <h3 className="eyebrow mb-2.5">University relations contact</h3>
          <DetailList
            rows={[
              ["Name", e.contactName],
              ["Designation", e.contactDesignation],
              [
                "Email",
                <a key="e" href={`mailto:${e.contactEmail}`} className="text-brand hover:underline">
                  {e.contactEmail}
                </a>,
              ],
              [
                "Phone",
                e.contactPhone ? (
                  <a key="p" href={telHref(e.contactPhone)} className="text-brand hover:underline">
                    {e.contactPhone}
                  </a>
                ) : (
                  ""
                ),
              ],
            ]}
          />
          {e.contactLinkedin || e.website ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {e.website ? (
                <LinkChip href={e.website} icon="globe">
                  Careers page
                </LinkChip>
              ) : null}
              {e.contactLinkedin ? (
                <LinkChip href={e.contactLinkedin} icon="link-alt">
                  Contact’s profile
                </LinkChip>
              ) : null}
            </div>
          ) : null}
        </section>

        {e.notes ? (
          <section>
            <h3 className="eyebrow mb-2.5">Relationship notes</h3>
            <p className="whitespace-pre-wrap rounded-xl bg-surface-2/60 px-3.5 py-3 text-sm leading-6 text-ink-2">{e.notes}</p>
          </section>
        ) : null}
      </div>

      <div className={drawerFooterClass}>
        {canEdit ? (
          <Button onClick={onEdit}>
            <Fi name="pencil" /> Edit
          </Button>
        ) : null}
        <a href={`mailto:${e.contactEmail}`} className={buttonClass("secondary")}>
          <Fi name="envelope" /> Email contact
        </a>
        {canEdit ? (
          <Button variant="secondary" onClick={onRemove} className="ui-btn-danger-outline ml-auto">
            <Fi name="trash" /> Remove
          </Button>
        ) : null}
      </div>
    </>
  );
}

/* ───────────────────────────── add / edit ───────────────────────────── */
interface FormState {
  company: string;
  sector: EmployerSector;
  tier: EmployerTier;
  website: string;
  location: string;
  contactName: string;
  contactDesignation: string;
  contactEmail: string;
  contactPhone: string;
  contactLinkedin: string;
  mouStatus: MouStatus;
  mouValidUntil: string;
  totalHires: string;
  averagePackage: string;
  highestPackage: string;
  lastDriveDate: string;
  nextDriveDate: string;
  notes: string;
}

const fromEmployer = (e: EmployerItem | null): FormState => ({
  company: e?.company ?? "",
  sector: e?.sector ?? "IT & Software",
  tier: e?.tier ?? "Active",
  website: e?.website ?? "",
  location: e?.location ?? "",
  contactName: e?.contactName ?? "",
  contactDesignation: e?.contactDesignation ?? "University Relations Lead",
  contactEmail: e?.contactEmail ?? "",
  contactPhone: e?.contactPhone ?? "",
  contactLinkedin: e?.contactLinkedin ?? "",
  mouStatus: e?.mouStatus ?? "None",
  mouValidUntil: e?.mouValidUntil ?? "",
  totalHires: e?.totalHires ? String(e.totalHires) : "0",
  averagePackage: e?.averagePackage ? String(e.averagePackage) : "",
  highestPackage: e?.highestPackage ? String(e.highestPackage) : "",
  lastDriveDate: e?.lastDriveDate ?? "",
  nextDriveDate: e?.nextDriveDate ?? "",
  notes: e?.notes ?? "",
});

const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

function EmployerForm({ employer, onClose, onSaved }: { employer: EmployerItem | null; onClose: () => void; onSaved: (e: EmployerItem, created: boolean) => void }) {
  const [f, setF] = useState<FormState>(() => fromEmployer(employer));
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((x) => ({ ...x, [k]: v }));

  const save = useMutation({
    mutationFn: () => {
      const body: EmployerBody = {
        company: f.company,
        sector: f.sector,
        tier: f.tier,
        website: f.website,
        location: f.location,
        contactName: f.contactName,
        contactDesignation: f.contactDesignation,
        contactEmail: f.contactEmail,
        contactPhone: f.contactPhone,
        contactLinkedin: f.contactLinkedin,
        mouStatus: f.mouStatus,
        mouValidUntil: f.mouValidUntil,
        totalHires: Math.round(num(f.totalHires)),
        averagePackage: num(f.averagePackage),
        highestPackage: num(f.highestPackage),
        lastDriveDate: f.lastDriveDate,
        nextDriveDate: f.nextDriveDate,
        notes: f.notes,
      };
      return apiFetch(employer ? `/api/v1/employers/${encodeURIComponent(employer.id)}` : "/api/v1/employers", EmployerItem, { method: employer ? "PUT" : "POST", body });
    },
    onSuccess: (e) => onSaved(e, !employer),
  });
  const { fields, message } = problemOf(save.error, "Could not save the employer details. Try again.");

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className={dialogBodyClass}>
        {message ? (
          <p className="rounded-xl border border-rose/20 bg-rose-soft px-3.5 py-2.5 text-sm text-rose" role="alert">
            {message}
          </p>
        ) : null}

        <FormSection title="Company">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Company name" htmlFor="emp-company" error={fields.company}>
              <input id="emp-company" className={inputClass} value={f.company} maxLength={100} placeholder="e.g. Zoho Corporation" onChange={(e) => set("company", e.target.value)} required />
            </Field>
            <Field label="Sector" htmlFor="emp-sector" error={fields.sector}>
              <select id="emp-sector" className={inputClass} value={f.sector} onChange={(e) => set("sector", e.target.value as EmployerSector)}>
                {EMPLOYER_SECTORS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Location or headquarters" htmlFor="emp-location" error={fields.location}>
              <input id="emp-location" className={inputClass} value={f.location} maxLength={100} placeholder="e.g. Chennai, Tamil Nadu" onChange={(e) => set("location", e.target.value)} required />
            </Field>
            <Field label="Careers page (optional)" htmlFor="emp-site" error={fields.website}>
              <input id="emp-site" type="url" className={inputClass} value={f.website} maxLength={200} placeholder="https://company.com/careers" onChange={(e) => set("website", e.target.value)} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Relationship">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Partnership tier" htmlFor="emp-tier" error={fields.tier}>
              <select id="emp-tier" className={inputClass} value={f.tier} onChange={(e) => set("tier", e.target.value as EmployerTier)}>
                {EMPLOYER_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Next drive (optional)" htmlFor="emp-nextdrive" error={fields.nextDriveDate}>
              <input id="emp-nextdrive" type="date" className={inputClass} value={f.nextDriveDate} onChange={(e) => set("nextDriveDate", e.target.value)} />
            </Field>
            <Field label="MoU status" htmlFor="emp-mou" error={fields.mouStatus}>
              <select id="emp-mou" className={inputClass} value={f.mouStatus} onChange={(e) => set("mouStatus", e.target.value as MouStatus)}>
                {MOU_STATUSES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="MoU valid until (optional)" htmlFor="emp-moudate" error={fields.mouValidUntil}>
              <input id="emp-moudate" type="date" className={inputClass} value={f.mouValidUntil} onChange={(e) => set("mouValidUntil", e.target.value)} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="University relations contact">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="Contact person" htmlFor="emp-cname" error={fields.contactName}>
              <input id="emp-cname" className={inputClass} value={f.contactName} maxLength={100} placeholder="e.g. Anandita Sen" onChange={(e) => set("contactName", e.target.value)} required />
            </Field>
            <Field label="Designation" htmlFor="emp-cdesig" error={fields.contactDesignation}>
              <input id="emp-cdesig" className={inputClass} value={f.contactDesignation} maxLength={100} placeholder="e.g. Head of University Relations" onChange={(e) => set("contactDesignation", e.target.value)} required />
            </Field>
            <Field label="Email" htmlFor="emp-cemail" error={fields.contactEmail}>
              <input id="emp-cemail" type="email" className={inputClass} value={f.contactEmail} maxLength={120} placeholder="recruiter@company.com" onChange={(e) => set("contactEmail", e.target.value)} required />
            </Field>
            <Field label="Phone (optional)" htmlFor="emp-cphone" error={fields.contactPhone}>
              <input id="emp-cphone" type="tel" className={inputClass} value={f.contactPhone} maxLength={25} placeholder="+91 98840 12345" onChange={(e) => set("contactPhone", e.target.value)} />
            </Field>
          </div>
          <Field label="Professional profile link (optional)" htmlFor="emp-clinkedin" error={fields.contactLinkedin}>
            <input id="emp-clinkedin" type="url" className={inputClass} value={f.contactLinkedin} maxLength={200} placeholder="https://…" onChange={(e) => set("contactLinkedin", e.target.value)} />
          </Field>
        </FormSection>

        <FormSection title="Hiring record">
          <div className="grid gap-3.5 sm:grid-cols-3">
            <Field label="Hires in the last 3 years" htmlFor="emp-hires" error={fields.totalHires}>
              <input id="emp-hires" type="number" min={0} max={50000} className={inputClass} value={f.totalHires} onChange={(e) => set("totalHires", e.target.value)} />
            </Field>
            <Field label="Average package (LPA)" htmlFor="emp-avgpkg" error={fields.averagePackage}>
              <input id="emp-avgpkg" type="number" min={0} max={500} step="0.1" className={inputClass} value={f.averagePackage} placeholder="12.5" onChange={(e) => set("averagePackage", e.target.value)} />
            </Field>
            <Field label="Highest package (LPA)" htmlFor="emp-highpkg" error={fields.highestPackage}>
              <input id="emp-highpkg" type="number" min={0} max={500} step="0.1" className={inputClass} value={f.highestPackage} placeholder="18.0" onChange={(e) => set("highestPackage", e.target.value)} />
            </Field>
          </div>
        </FormSection>

        <Field label="Relationship notes (optional)" htmlFor="emp-notes" error={fields.notes}>
          <textarea
            id="emp-notes"
            rows={3}
            maxLength={1500}
            className={inputClass}
            placeholder="Discussion points, target departments, student feedback or recruiter preferences…"
            value={f.notes}
            onChange={(e) => set("notes", e.target.value)}
          />
        </Field>
      </div>
      <div className={dialogFooterClass}>
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          <Fi name={save.isPending ? "spinner" : "check"} className={save.isPending ? "animate-spin" : undefined} /> {save.isPending ? "Saving…" : employer ? "Save changes" : "Add employer"}
        </Button>
      </div>
    </form>
  );
}
