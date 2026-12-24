"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, ExternalLink, Pencil, Plus, Printer, Search, ShieldCheck, Trash2 } from "@/components/ui/fi-icons";
import { Fi } from "@/components/ui/icon";
import { useRef, useState } from "react";
import { z } from "zod";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, CardBody, EmptyState, Field, Skeleton, Spinner, inputClass } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api/client";
import { EXPERIENCE_CATEGORIES, ExperienceItem, ExperienceOverview, type ExperienceStatus } from "@/lib/api/experience-schemas";
import { SideDrawer } from "@/components/ui/side-drawer";
import { cn } from "@/lib/utils";
import { Modal, problemOf } from "./assignments-shared";
import { GoldSeal } from "@/components/certificate/seals";
import { printCertificate } from "@/lib/certificate-print";
import {
  ConfirmDialog,
  DetailList,
  FilterChip,
  FilterSelect,
  FormDialog,
  LinkChip,
  Pager,
  PersonAvatar,
  SearchField,
  StatTile,
  Toast,
  dialogBodyClass,
  dialogFooterClass,
  drawerBodyClass,
  drawerFooterClass,
  errorText,
  useToast,
} from "./portal-kit";

const KEY = ["experience"] as const;
const PAGE_SIZE = 12;
const ExperienceOverviewOk = z.object({ ok: z.boolean() });
const TONE: Record<ExperienceStatus, "teal" | "amber" | "rose"> = { Verified: "teal", Pending: "amber", Rejected: "rose" };
const STATUS_LABEL: Record<ExperienceStatus, string> = { Verified: "Verified", Pending: "Waiting for verification", Rejected: "Needs changes" };
const date = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export function ExperienceModule() {
  const q = useQuery({ queryKey: KEY, queryFn: () => apiFetch("/api/v1/experience", ExperienceOverview), staleTime: 0, refetchOnMount: "always" });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;
  return q.data.canReview ? <Review data={q.data} /> : <Mine data={q.data} />;
}

function Tiles({ s, labels }: { s: ExperienceOverview["summary"]; labels: [string, string, string, string] }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-4">
        <StatTile label={labels[0]} value={s.total} tone="brand" icon="medal" />
        <StatTile label={labels[1]} value={s.verified} tone="teal" icon="shield-check" />
        <StatTile label={labels[2]} value={s.pending} tone="amber" icon="clock" />
        <StatTile label={labels[3]} value={s.rejected} tone="rose" icon="rotate-left" />
      </div>
    </div>
  );
}

/* ───────────────────────────── student ───────────────────────────── */
function Mine({ data }: { data: ExperienceOverview }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [category, setCategory] = useState("All");
  const [status, setStatus] = useState<"All" | ExperienceStatus>("All");
  const [editing, setEditing] = useState<ExperienceItem | "new" | null>(null);
  const [removing, setRemoving] = useState<ExperienceItem | null>(null);
  const [viewingCertificate, setViewingCertificate] = useState<ExperienceItem | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/experience/${encodeURIComponent(id)}`, ExperienceOverviewOk, { method: "DELETE" }),
    onSuccess: () => {
      setRemoving(null);
      void qc.invalidateQueries({ queryKey: KEY });
    },
  });
  const shown = data.items.filter((x) => (category === "All" || x.category === category) && (status === "All" || x.status === status) && `${x.title} ${x.organisation} ${x.role}`.toLowerCase().includes(text.trim().toLowerCase()));

  return (
    <div className="space-y-6">
      <Tiles s={data.summary} labels={["Activities", "Verified", "Waiting", "Need changes"]} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div className="relative min-w-50 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
            <input aria-label="Search activities" className={cn(inputClass, "pl-9")} placeholder="Search your activities…" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <select aria-label="Category" className={cn(inputClass, "w-auto")} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option>All</option>
            {EXPERIENCE_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select aria-label="Status" className={cn(inputClass, "w-auto")} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="All">Any status</option>
            <option value="Verified">Verified</option>
            <option value="Pending">Waiting</option>
            <option value="Rejected">Needs changes</option>
          </select>
          <Button onClick={() => setEditing("new")}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add activity
          </Button>
        </div>
        <CardBody className="p-0">
          {!data.items.length ? (
            <div className="p-6">
              <EmptyState title="Your passport is empty" body="Add volunteering, leadership roles, competitions, conferences or club work. A faculty member verifies each one, and verified entries are what employers can trust." />
            </div>
          ) : !shown.length ? (
            <p className="p-6 text-sm text-ink-3">Nothing matches those filters.</p>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((x) => (
                <li key={x.id} className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-start">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-ink">{x.title}</p>
                      <Badge tone="neutral">{x.category}</Badge>
                    </div>
                    <p className="mt-0.5 text-sm text-ink-2">{[x.role, x.organisation].filter(Boolean).join(" · ") || "No role or organisation added"}</p>
                    <p className="text-xs text-ink-3">{x.period}</p>
                    {x.description ? <p className="mt-2 text-sm text-ink-2">{x.description}</p> : null}
                    <div className="mt-2 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setViewingCertificate(x)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-brand hover:bg-surface-2 transition cursor-pointer"
                      >
                        <Award className="size-3.5" aria-hidden="true" />
                        View Certificate
                      </button>
                      {x.link ? (
                        <a href={x.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-brand hover:underline">
                          External Link <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      ) : null}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Badge tone={TONE[x.status]}>{STATUS_LABEL[x.status]}</Badge>
                      {x.status === "Verified" ? (
                        <span className="text-xs text-ink-3">
                          by {x.reviewerName} ({x.reviewerRole}){x.reviewedAt ? `, ${date(x.reviewedAt)}` : ""}
                        </span>
                      ) : null}
                    </div>
                    {x.status === "Rejected" && x.reviewNote ? (
                      <p className="mt-2 rounded-lg bg-amber-soft px-3 py-2 text-sm text-ink-2">
                        <span className="font-medium">{x.reviewerName} says:</span> {x.reviewNote}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="secondary" onClick={() => setEditing(x)}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                    </Button>
                    <Button size="sm" variant="ghost" className="text-rose hover:bg-rose-soft" aria-label={`Delete ${x.title}`} onClick={() => setRemoving(x)}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
      {editing ? <ActivityDialog item={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
      {removing ? (
        <Modal title="Remove this activity?" onClose={() => setRemoving(null)}>
          <p className="text-sm text-ink-2">
            “{removing.title}” will be removed from your passport{removing.status === "Verified" ? ", including its verification" : ""}. This cannot be undone.
          </p>
          {remove.isError ? (
            <p role="alert" className="mt-3 text-sm text-rose">
              Could not remove it. Try again.
            </p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRemoving(null)}>
              Keep it
            </Button>
            <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(removing.id)}>
              {remove.isPending ? <Spinner /> : null} Remove
            </Button>
          </div>
        </Modal>
      ) : null}
      {viewingCertificate ? <EvidenceCertificateModal item={viewingCertificate} onClose={() => setViewingCertificate(null)} /> : null}
    </div>
  );
}


function ActivityDialog({ item, onClose }: { item: ExperienceItem | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    title: item?.title ?? "",
    category: item?.category ?? EXPERIENCE_CATEGORIES[0]!,
    organisation: item?.organisation ?? "",
    role: item?.role ?? "",
    startMonth: item?.startMonth ?? "",
    endMonth: item?.endMonth ?? "",
    ongoing: item ? item.endMonth === null : false,
    description: item?.description ?? "",
    link: item?.link ?? "",
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () =>
      apiFetch(item ? `/api/v1/experience/${encodeURIComponent(item.id)}` : "/api/v1/experience", ExperienceItem, {
        method: item ? "PUT" : "POST",
        body: { title: f.title, category: f.category, organisation: f.organisation, role: f.role, startMonth: f.startMonth, endMonth: f.ongoing ? null : f.endMonth || f.startMonth, description: f.description, link: f.link },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      onClose();
    },
  });
  const { fields, message } = problemOf(save.error, "Could not save. Try again.");
  const resets = item && item.status !== "Pending";
  return (
    <Modal title={item ? "Edit activity" : "Add an activity"} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Field label="What did you do?" htmlFor="ex-title" error={fields.title}>
          <input id="ex-title" className={inputClass} maxLength={120} required value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Blood donation camp coordinator" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="ex-cat" error={fields.category}>
            <select id="ex-cat" className={inputClass} value={f.category} onChange={(e) => set("category", e.target.value as typeof f.category)}>
              {EXPERIENCE_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Your role" htmlFor="ex-role" error={fields.role}>
            <input id="ex-role" className={inputClass} maxLength={100} value={f.role} onChange={(e) => set("role", e.target.value)} placeholder="e.g. Volunteer, Team lead" />
          </Field>
        </div>
        <Field label="Organisation or event" htmlFor="ex-org" error={fields.organisation}>
          <input id="ex-org" className={inputClass} maxLength={120} value={f.organisation} onChange={(e) => set("organisation", e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Started" htmlFor="ex-start" error={fields.startMonth}>
            <input id="ex-start" type="month" required max={currentMonth()} className={inputClass} value={f.startMonth} onChange={(e) => set("startMonth", e.target.value)} />
          </Field>
          <Field label="Ended" htmlFor="ex-end" error={fields.endMonth}>
            <input id="ex-end" type="month" disabled={f.ongoing} min={f.startMonth || undefined} max={currentMonth()} className={inputClass} value={f.ongoing ? "" : f.endMonth} onChange={(e) => set("endMonth", e.target.value)} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" className="accent-brand" checked={f.ongoing} onChange={(e) => set("ongoing", e.target.checked)} /> I am still doing this
        </label>
        <Field label="What did you achieve? (optional)" htmlFor="ex-desc" error={fields.description} hint="Numbers help: people reached, funds raised, position won.">
          <textarea id="ex-desc" rows={3} maxLength={1000} className={inputClass} value={f.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <Field label="Evidence link (optional)" htmlFor="ex-link" error={fields.link} hint="A certificate, event page or post the verifier can open.">
          <input id="ex-link" type="url" maxLength={500} className={inputClass} value={f.link} onChange={(e) => set("link", e.target.value)} placeholder="https://" />
        </Field>
        {resets ? <p className="rounded-lg bg-amber-soft px-3 py-2 text-sm text-ink-2">Saving changes sends this activity back for verification.</p> : null}
        {message ? (
          <p role="alert" className="text-sm text-rose">
            {message}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? <Spinner /> : null} {item ? "Save changes" : "Add to passport"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ───────────────────────────── faculty / HOD ───────────────────────────── */
const REVIEW_LABEL: Record<ExperienceStatus, string> = { Verified: "Verified", Pending: "To verify", Rejected: "Sent back" };

function Review({ data }: { data: ExperienceOverview }) {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [tab, setTab] = useState<"Pending" | "Verified" | "Rejected" | "All">("Pending");
  const [category, setCategory] = useState("All");
  const [text, setText] = useState("");
  const [page, setPage] = useState(1);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<{ item: ExperienceItem; decision: "Verified" | "Rejected" } | null>(null);
  const [removing, setRemoving] = useState<ExperienceItem | null>(null);
  const [viewingCertificate, setViewingCertificate] = useState<ExperienceItem | null>(null);

  const removeMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/experience/${encodeURIComponent(id)}`, ExperienceOverviewOk, { method: "DELETE" }),
    onSuccess: () => {
      setRemoving(null);
      setPreviewId(null);
      void qc.invalidateQueries({ queryKey: KEY });
      show("Activity deleted.");
    },
    onError: (err) => show(errorText(err, "Could not delete it. Try again."), "error"),
  });

  const needle = text.trim().toLowerCase();
  const matched = data.items.filter((x) => (category === "All" || x.category === category) && `${x.studentName} ${x.rollNo} ${x.title} ${x.organisation} ${x.role}`.toLowerCase().includes(needle));
  const shown = tab === "All" ? matched : matched.filter((x) => x.status === tab);
  const current = Math.min(page, Math.max(1, Math.ceil(shown.length / PAGE_SIZE)));
  const paged = shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const preview = data.items.find((x) => x.id === previewId) ?? null;
  const filtered = Boolean(text) || category !== "All";

  const go = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const tabs = [
    ["Pending", "To verify"],
    ["Verified", "Verified"],
    ["Rejected", "Sent back"],
    ["All", "All"],
  ] as const;

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />
      <Tiles s={data.summary} labels={["Activities in college", "Verified", "Waiting for you", "Sent back"]} />
      <Card className="overflow-hidden">
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Status">
                {tabs.map(([t, label]) => (
                  <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => go(() => setTab(t))}>
                    {label} <span className="p-count">{t === "All" ? matched.length : matched.filter((x) => x.status === t).length}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SearchField id="ex-search" label="Search activities" value={text} onChange={(v) => go(() => setText(v))} placeholder="Search student or activity…" className="flex-[1_1_16rem] @4xl:w-72 @4xl:flex-none" />
              <FilterSelect id="ex-category" label="Category" value={category} onChange={(v) => go(() => setCategory(v))} allLabel="All categories" options={EXPERIENCE_CATEGORIES} />
            </div>
          </div>
          {filtered ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {text ? <FilterChip label={`“${text}”`} onRemove={() => go(() => setText(""))} /> : null}
              {category !== "All" ? <FilterChip label={category} onRemove={() => go(() => setCategory("All"))} /> : null}
            </div>
          ) : null}
        </div>

        {!shown.length ? (
          <div className="p-6">
            <EmptyState
              title={filtered ? "No matching activities" : tab === "Pending" ? "Nothing to verify" : tab === "Verified" ? "No verified activities yet" : tab === "Rejected" ? "Nothing sent back" : "No activities yet"}
              body={filtered ? "Try another category, status or search term." : "Activities that students submit appear here for verification."}
              action={
                filtered ? (
                  <Button
                    variant="secondary"
                    onClick={() =>
                      go(() => {
                        setText("");
                        setCategory("All");
                      })
                    }
                  >
                    <Fi name="rotate-left" /> Reset filters
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto @3xl:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-2/60 text-xs font-medium text-ink-2">
                  <tr>
                    <th scope="col" className="px-4 py-3">Student</th>
                    <th scope="col" className="px-4 py-3">Activity</th>
                    <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Category</th>
                    <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Submitted</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {paged.map((x) => (
                    <tr key={x.id}>
                      <td className="px-4 py-3">
                        <div className="flex min-w-40 max-w-60 items-center gap-3">
                          <PersonAvatar name={x.studentName || "Student"} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink">{x.studentName}</p>
                            {x.rollNo ? <p className="truncate text-xs text-ink-3">{x.rollNo}</p> : null}
                          </div>
                        </div>
                      </td>
                      <td className="max-w-72 px-4 py-3">
                        <button type="button" onClick={() => setPreviewId(x.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                          {x.title}
                        </button>
                        <p className="truncate text-xs text-ink-3">{[x.role, x.organisation].filter(Boolean).join(" · ") || x.period}</p>
                      </td>
                      <td className="hidden px-4 py-3 text-ink-2 @5xl:table-cell">{x.category}</td>
                      <td className="hidden whitespace-nowrap px-4 py-3 text-ink-2 @5xl:table-cell">{date(x.createdAt)}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge tone={TONE[x.status]}>{REVIEW_LABEL[x.status]}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {x.status !== "Verified" ? (
                            <Button size="sm" onClick={() => setDeciding({ item: x, decision: "Verified" })}>
                              Verify
                            </Button>
                          ) : null}
                          <button type="button" className="p-icon-action" onClick={() => setPreviewId(x.id)} aria-label={`Preview ${x.title}`} title="Preview">
                            <Fi name="eye" />
                          </button>
                          <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setRemoving(x)} aria-label={`Delete ${x.title}`} title="Delete">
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
              {paged.map((x) => (
                <li key={x.id}>
                  <button type="button" onClick={() => setPreviewId(x.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                    <PersonAvatar name={x.studentName || "Student"} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{x.title}</span>
                      <span className="block truncate text-xs text-ink-3">{x.studentName}</span>
                    </span>
                    <Badge tone={TONE[x.status]}>{REVIEW_LABEL[x.status]}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Pager page={current} pageSize={PAGE_SIZE} total={shown.length} noun="activities" onPage={setPage} />
      </Card>

      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewId(null)} label="Activity details" icon="medal" labelledBy="ex-preview">
        {preview ? (
          <>
            <div className={drawerBodyClass}>
              <div>
                <Badge tone={TONE[preview.status]}>{REVIEW_LABEL[preview.status]}</Badge>
                <h2 id="ex-preview" className="mt-2 text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                  {preview.title}
                </h2>
                <p className="text-sm text-ink-3">
                  {preview.studentName}
                  {preview.rollNo ? ` · ${preview.rollNo}` : ""}
                </p>
              </div>
              <DetailList
                rows={[
                  ["Category", preview.category],
                  ["Role", preview.role],
                  ["Organisation", preview.organisation],
                  ["Period", preview.period],
                  ["Submitted", date(preview.createdAt)],
                  ["Reviewed by", preview.status !== "Pending" && preview.reviewedAt ? `${preview.reviewerName} (${preview.reviewerRole}), ${date(preview.reviewedAt)}` : ""],
                  ["Review note", preview.reviewNote ?? ""],
                ]}
              />
              {preview.description ? (
                <section>
                  <h3 className="eyebrow mb-2">What they achieved</h3>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{preview.description}</p>
                </section>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {preview.link ? (
                  <LinkChip href={preview.link} icon="link-alt">
                    Open evidence
                  </LinkChip>
                ) : (
                  <p className="text-sm text-ink-3">No evidence link was added.</p>
                )}
              </div>
            </div>
            <div className={drawerFooterClass}>
              {preview.status !== "Verified" ? (
                <Button onClick={() => setDeciding({ item: preview, decision: "Verified" })}>
                  <Fi name="check" /> Verify
                </Button>
              ) : null}
              {preview.status !== "Rejected" ? (
                <Button variant="secondary" onClick={() => setDeciding({ item: preview, decision: "Rejected" })}>
                  <Fi name="rotate-left" /> Send back
                </Button>
              ) : null}
              <Button
                variant="secondary"
                onClick={() => {
                  setPreviewId(null);
                  setViewingCertificate(preview);
                }}
              >
                <Fi name="diploma" /> Certificate
              </Button>
            </div>
          </>
        ) : null}
      </SideDrawer>

      {deciding ? (
        <DecisionDialog
          {...deciding}
          onClose={() => setDeciding(null)}
          onSaved={() => {
            show(deciding.decision === "Verified" ? "Activity verified." : "Sent back to the student.");
            setPreviewId(null);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && removeMutation.mutate(removing.id)}
        busy={removeMutation.isPending}
        title="Delete this activity?"
        body={
          <>
            <strong className="font-semibold text-ink">{removing?.title}</strong>, submitted by {removing?.studentName}, will be deleted. This can’t be undone.
          </>
        }
        confirmLabel="Delete activity"
      />

      {viewingCertificate ? <EvidenceCertificateModal item={viewingCertificate} onClose={() => setViewingCertificate(null)} /> : null}
    </div>
  );
}

function DecisionDialog({ item, decision, onClose, onSaved }: { item: ExperienceItem; decision: "Verified" | "Rejected"; onClose: () => void; onSaved: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const save = useMutation({
    mutationFn: () => apiFetch(`/api/v1/experience/${encodeURIComponent(item.id)}/review`, ExperienceItem, { method: "POST", body: { decision, note } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      onSaved();
      onClose();
    },
  });
  const { fields, message } = problemOf(save.error, "Could not save your decision. Try again.");
  const verify = decision === "Verified";
  return (
    <FormDialog open onClose={onClose} title={verify ? "Verify this activity" : "Send back to the student"} description={`${item.studentName}: ${item.title} (${item.period})`} icon={verify ? "badge-check" : "rotate-left"} tone={verify ? "teal" : "amber"}>
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className={dialogBodyClass}>
          <Field label={verify ? "Note for the student (optional)" : "What should the student fix?"} htmlFor="ex-note" error={fields.note}>
            <textarea id="ex-note" rows={3} maxLength={500} required={!verify} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {message ? (
            <p role="alert" className="text-sm text-rose">
              {message}
            </p>
          ) : null}
        </div>
        <div className={dialogFooterClass}>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? <Spinner /> : <Fi name={verify ? "check" : "paper-plane"} />} {verify ? "Verify" : "Send back"}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}

function EvidenceCertificateModal({ item, onClose }: { item: ExperienceItem; onClose: () => void }) {
  const year = item.reviewedAt ? new Date(item.reviewedAt).getFullYear().toString() : new Date().getFullYear().toString();
  const uid = item.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 8);
  const certId = `EXP-${item.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 8).toUpperCase()}`;
  const certRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    const title = `${certId} - Certificate of Experience - ${item.studentName || "Student"}`;
    if (certRef.current) {
      printCertificate(certRef.current, title);
    } else {
      const prev = document.title;
      document.title = title;
      window.print();
      setTimeout(() => {
        document.title = prev;
      }, 1000);
    }
  };

  return (
    <Modal title="Evidence Certificate" onClose={onClose} wide>
      <div className="space-y-5 print:space-y-0">
        {/* Certificate Display Sheet */}
        <div
          ref={certRef}
          className="print-area relative overflow-hidden rounded-2xl border-2 border-amber-500/30 bg-linear-to-br from-amber-50/70 via-surface to-amber-100/40 p-6 sm:p-8 shadow-inner print:m-0 print:w-full print:border-2 print:border-amber-600/40 print:rounded-2xl print:p-8"
        >
          {/* Decorative Corner Borders */}
          <div className="pointer-events-none absolute inset-2.5 rounded-xl border border-amber-600/20" />
          <div className="pointer-events-none absolute inset-3.5 rounded-lg border border-amber-600/10" />

          {/* Header */}
          <div className="relative z-10 text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold tracking-wider text-amber-800 uppercase">
              <Award className="size-3.5" />
              Institutional Experience Credential
            </div>
            <h2 className="mt-3 font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Certificate of Experience
            </h2>
            <p className="mt-1 font-mono text-[11px] font-medium tracking-wider text-ink-3 uppercase">
              Official Credential Record · ID: {certId}
            </p>
          </div>

          {/* Recipient */}
          <div className="relative z-10 mt-6 text-center">
            <p className="text-xs uppercase tracking-widest text-ink-3">This is certified to</p>
            <h3 className="mt-1 font-serif text-2xl font-bold text-ink sm:text-3xl">
              {item.studentName || "Student"}
            </h3>
            {item.rollNo ? (
              <p className="mt-1 font-mono text-xs font-medium text-ink-2">
                Roll / Registration No: <span className="text-ink font-semibold">{item.rollNo}</span>
              </p>
            ) : null}
          </div>

          {/* Body */}
          <div className="relative z-10 mt-6 rounded-xl border border-line/70 bg-surface/90 p-5 shadow-xs backdrop-blur-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Activity & Achievement</p>
                <h4 className="text-base font-bold text-ink">{item.title}</h4>
              </div>
              <Badge tone="neutral">{item.category}</Badge>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
              <div>
                <span className="text-ink-3">Role / Contribution:</span>{" "}
                <span className="font-semibold text-ink">{item.role || "Participant"}</span>
              </div>
              <div>
                <span className="text-ink-3">Host Organisation:</span>{" "}
                <span className="font-semibold text-ink">{item.organisation || "Academic Institution / Society"}</span>
              </div>
              <div>
                <span className="text-ink-3">Tenure / Period:</span>{" "}
                <span className="font-semibold text-ink">{item.period}</span>
              </div>
              <div>
                <span className="text-ink-3">Verification Status:</span>{" "}
                <Badge tone={TONE[item.status]}>
                  {item.status === "Verified" ? "Verified & Authenticated" : item.status === "Pending" ? "Pending Faculty Verification" : "Returned for Changes"}
                </Badge>
              </div>
            </div>

            {item.description ? (
              <div className="mt-3.5 border-t border-line/60 pt-3">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                  Key Achievement / Impact
                </p>
                <p className="text-xs leading-relaxed text-ink-2">{item.description}</p>
              </div>
            ) : null}
          </div>

          {/* Footer Seals & Verification */}
          <div className="relative z-10 mt-6 flex flex-col items-center justify-between gap-4 border-t border-amber-600/20 pt-4 sm:flex-row">
            <div className="text-center sm:text-left">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal">
                <ShieldCheck className="size-4" />
                {item.status === "Verified" ? "Authenticated Faculty Verification" : "Pending Verification"}
              </div>
              <p className="mt-0.5 text-[11px] text-ink-3">
                {item.reviewedAt ? `Verified on ${date(item.reviewedAt)}` : `Recorded on ${date(item.createdAt)}`}
              </p>
            </div>

            {item.status === "Verified" && (
              <div className="flex items-center justify-center">
                <GoldSeal uid={uid} year={year} className="h-16 w-16" />
              </div>
            )}

            <div className="text-center sm:text-right text-xs">
              <div className="font-semibold text-ink">
                {item.reviewerName || "Faculty Verification Authority"}
              </div>
              <div className="text-[11px] text-ink-3">
                {item.reviewerRole || "Department Evaluator"}
              </div>
              {item.reviewNote ? (
                <div className="mt-1 text-[11px] italic text-ink-2">“{item.reviewNote}”</div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Evidence Link / Attachment Section */}
        <div className="rounded-xl border border-line bg-surface-2/60 p-4 print:hidden">
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-ink-3">
            Submitted Proof & External Evidence
          </h4>
          {item.link ? (
            <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <p className="break-all text-xs font-medium text-ink">{item.link}</p>
                <p className="mt-0.5 text-[11px] text-ink-3">External evidence link provided by student during submission</p>
              </div>
              <a
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-brand/90"
              >
                <ExternalLink className="size-3.5" />
                Open External Proof
              </a>
            </div>
          ) : (
            <p className="text-xs text-ink-3">
              No external web URL was attached to this activity. Verification is authenticated via institutional activity records and faculty attestation.
            </p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3 print:hidden">
          <Button variant="secondary" onClick={handlePrint} className="gap-1.5 text-xs">
            <Printer className="size-3.5" /> Print Certificate
          </Button>
          <Button onClick={onClose} className="text-xs">
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
