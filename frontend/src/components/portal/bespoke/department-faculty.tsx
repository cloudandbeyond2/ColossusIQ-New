"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ChangeEvent, type ReactNode } from "react";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import type { Role } from "@/lib/auth/roles";
import { ALL_DEPARTMENTS } from "@/config/streams";
import { downloadCsv } from "@/lib/csv";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, EmptyState, Field, Skeleton, Spinner, inputClass } from "@/components/ui/primitives";
import { SideDrawer } from "@/components/ui/side-drawer";
import { cn } from "@/lib/utils";
import {
  ConfirmDialog,
  DetailList,
  FilterChip,
  FilterSelect,
  FormDialog,
  FormError,
  FormSection,
  Glance,
  Pager,
  PersonAvatar,
  ScoreMeter,
  SearchField,
  StatTile,
  Toast,
  ViewToggle,
  dialogBodyClass,
  dialogFooterClass,
  drawerBodyClass,
  drawerFooterClass,
  errorText,
  useToast,
} from "./portal-kit";

export interface FacultyItem {
  id: string;
  name: string;
  designation: "Professor" | "Associate Professor" | "Assistant Professor";
  department: string;
  email?: string;
  phone?: string;
  load: number;
  development: number;
  ai: "High" | "Medium" | "Starting";
}

const FacultyItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  designation: z.string().transform((v): FacultyItem["designation"] => {
    if (v === "Professor" || v === "Associate Professor" || v === "Assistant Professor") return v;
    return "Assistant Professor";
  }),
  department: z.string().default("CSE"),
  email: z.string().optional(),
  phone: z.string().optional(),
  load: z.number(),
  development: z.number(),
  ai: z.string().transform((v): FacultyItem["ai"] => {
    if (v === "High" || v === "Medium") return v;
    return "Starting";
  }),
});

const FacultyListSchema = z.object({
  faculty: z.array(FacultyItemSchema),
  total: z.number().optional(),
});

const DESIGNATIONS = ["Professor", "Associate Professor", "Assistant Professor"] as const;
const AI_LEVELS = ["High", "Medium", "Starting"] as const;
const AI_TONE = { High: "teal", Medium: "amber", Starting: "sky" } as const;
const PAGE_SIZE = 12;

const VIEWS = [
  { id: "table", label: "Table view", icon: "list" },
  { id: "cards", label: "Card view", icon: "apps" },
] as const;

type View = (typeof VIEWS)[number]["id"];
type Sort = "name" | "load" | "development";

const SORTS: ReadonlyArray<{ value: Sort; label: string }> = [
  { value: "load", label: "Highest load first" },
  { value: "development", label: "Lowest development first" },
];

interface FacultyFormData {
  name: string;
  designation: FacultyItem["designation"];
  department: string;
  email: string;
  phone: string;
  load: number;
  development: number;
  ai: FacultyItem["ai"];
}

const EMPTY_FORM: FacultyFormData = {
  name: "",
  designation: "Assistant Professor",
  department: "Computer Science & Engineering",
  email: "",
  phone: "",
  load: 12,
  development: 50,
  ai: "Starting",
};

const mean = (list: FacultyItem[], pick: (f: FacultyItem) => number) => (list.length ? Math.round(list.reduce((a, f) => a + pick(f), 0) / list.length) : 0);

/** Department → Faculty: the teaching team, with a quick preview, add/edit form and CSV export. */
export function DepartmentFacultyModule({ role }: { role: Role }) {
  const qc = useQueryClient();
  const { toast, show, dismiss } = useToast();
  const [search, setSearch] = useState("");
  const [designation, setDesignation] = useState<FacultyItem["designation"] | "all">("all");
  const [ai, setAi] = useState("All");
  const [department, setDepartment] = useState("All");
  const [sort, setSort] = useState<string>("name");
  const [view, setView] = useState<View>("table");
  const [page, setPage] = useState(1);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [form, setForm] = useState<{ faculty: FacultyItem | null } | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);

  // The whole list is loaded once and filtered here, so every tab can show its count.
  const q = useQuery({
    queryKey: ["faculty-list", ""],
    queryFn: () => apiFetch("/api/v1/faculty", FacultyListSchema),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["faculty-list"] });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/v1/faculty/${id}`, z.any(), { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setRemoveId(null);
      setPreviewId(null);
      show("Faculty member removed");
    },
    onError: (err) => show(errorText(err, "Failed to delete faculty"), "error"),
  });

  const all = useMemo(() => q.data?.faculty ?? [], [q.data?.faculty]);
  const departments = useMemo(() => [...new Set(all.map((f) => f.department))].sort((a, b) => a.localeCompare(b)), [all]);
  const narrowed = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return all
      .filter(
        (f) =>
          (department === "All" || f.department === department) &&
          (ai === "All" || f.ai === ai) &&
          (!needle || `${f.name} ${f.designation} ${f.department} ${f.email ?? ""}`.toLowerCase().includes(needle)),
      )
      .sort((a, b) => (sort === "load" ? b.load - a.load : sort === "development" ? a.development - b.development : 0) || a.name.localeCompare(b.name));
  }, [all, search, department, ai, sort]);

  if (q.isPending) {
    return (
      <div className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;

  const canManage = role === "hod" || role === "institution" || role === "admin";
  const items = designation === "all" ? narrowed : narrowed.filter((f) => f.designation === designation);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const paged = items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const preview = all.find((f) => f.id === previewId) ?? null;
  const removing = all.find((f) => f.id === removeId) ?? null;
  const filtered = Boolean(search) || department !== "All" || ai !== "All";
  const highAi = all.filter((f) => f.ai === "High").length;

  const go = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const resetFilters = () =>
    go(() => {
      setSearch("");
      setDesignation("all");
      setDepartment("All");
      setAi("All");
    });

  const exportCsv = () => {
    if (!items.length) return;
    downloadCsv("department-faculty.csv", [
      ["Name", "Designation", "Department", "Email", "Phone", "Teaching load (hrs/wk)", "Skill development (%)", "AI adoption"],
      ...items.map((f) => [f.name, f.designation, f.department, f.email ?? "", f.phone ?? "", f.load, f.development, f.ai]),
    ]);
    show(`Downloaded ${items.length} faculty record${items.length === 1 ? "" : "s"} as CSV.`);
  };

  const actions = (f: FacultyItem) => (
    <div className="flex items-center justify-end gap-1">
      <button type="button" className="p-icon-action" onClick={() => setPreviewId(f.id)} aria-label={`Preview ${f.name}`} title="Preview">
        <Fi name="eye" />
      </button>
      {canManage ? (
        <>
          <button type="button" className="p-icon-action" onClick={() => setForm({ faculty: f })} aria-label={`Edit ${f.name}`} title="Edit">
            <Fi name="pencil" />
          </button>
          <button type="button" className="p-icon-action" data-tone="danger" onClick={() => setRemoveId(f.id)} aria-label={`Remove ${f.name}`} title="Remove">
            <Fi name="trash" />
          </button>
        </>
      ) : null}
    </div>
  );

  const addButton = (
    <Button size="sm" onClick={() => setForm({ faculty: null })}>
      <Fi name="user-add" /> Add faculty
    </Button>
  );

  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />

      <section aria-label="Faculty overview" className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[56rem]:grid-cols-4">
        <StatTile label="Faculty" value={all.length} note={departments.length > 1 ? `Across ${departments.length} departments` : (departments[0] ?? "No records yet")} tone="brand" icon="users-alt" onClick={resetFilters} active={!filtered && designation === "all"} />
        <StatTile label="Average teaching load" value={all.length ? mean(all, (f) => f.load) : "—"} note="Hours per week" tone="sky" icon="clock" />
        <StatTile label="Average skill development" value={all.length ? `${mean(all, (f) => f.development)}%` : "—"} note="Across all faculty" tone="teal" icon="chart-line-up" />
        <StatTile label="High AI adoption" value={highAi} note={all.length ? `${Math.round((highAi / all.length) * 100)}% of faculty` : "No records yet"} tone="gold" icon="sparkles" onClick={() => go(() => setAi(ai === "High" ? "All" : "High"))} active={ai === "High"} />
      </section>

      <Card className="overflow-hidden">
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-center @4xl:justify-between">
            <div className="overflow-x-auto">
              <div className="p-segment" role="tablist" aria-label="Filter by designation">
                <button type="button" role="tab" aria-selected={designation === "all"} onClick={() => go(() => setDesignation("all"))}>
                  All <span className="p-count">{narrowed.length}</span>
                </button>
                {DESIGNATIONS.map((d) => (
                  <button key={d} type="button" role="tab" aria-selected={designation === d} onClick={() => go(() => setDesignation(d))}>
                    {d} <span className="p-count">{narrowed.filter((f) => f.designation === d).length}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SearchField id="fac-search" label="Search faculty" value={search} onChange={(v) => go(() => setSearch(v))} placeholder="Search name, email or department…" className="flex-[1_1_16rem] @4xl:w-72 @4xl:flex-none" />
              <ViewToggle value={view} onChange={setView} options={VIEWS} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {departments.length > 1 ? <FilterSelect id="fac-department" label="Department" value={department} onChange={(v) => go(() => setDepartment(v))} allLabel="All departments" options={departments} /> : null}
            <FilterSelect id="fac-ai-filter" label="AI adoption" value={ai} onChange={(v) => go(() => setAi(v))} allLabel="All AI levels" options={AI_LEVELS} />
            <FilterSelect id="fac-sort" label="Sort by" value={sort} onChange={(v) => go(() => setSort(v))} allLabel="Name A–Z" allValue="name" options={SORTS} />
            {filtered ? (
              <span className="flex flex-wrap items-center gap-1.5">
                {search ? <FilterChip label={`“${search}”`} onRemove={() => go(() => setSearch(""))} /> : null}
                {department !== "All" ? <FilterChip label={department} onRemove={() => go(() => setDepartment("All"))} /> : null}
                {ai !== "All" ? <FilterChip label={`${ai} AI adoption`} onRemove={() => go(() => setAi("All"))} /> : null}
              </span>
            ) : null}
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={exportCsv} disabled={!items.length}>
                <Fi name="download" /> Export CSV
              </Button>
              {canManage ? addButton : null}
            </span>
          </div>
        </div>

        {all.length === 0 ? (
          <div className="p-6">
            <EmptyState title="No faculty yet" body="Add your teaching team to track load, development and AI adoption." action={canManage ? addButton : undefined} />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching faculty"
              body="Try another designation, department, AI level or search term."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  <Fi name="rotate-left" /> Reset filters
                </Button>
              }
            />
          </div>
        ) : view === "cards" ? (
          <div className="grid gap-3 p-3 sm:p-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
            {paged.map((f) => (
              <FacultyCard key={f.id} f={f} onOpen={() => setPreviewId(f.id)} actions={actions(f)} />
            ))}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto @3xl:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3">Faculty</th>
                    <th scope="col" className="px-4 py-3">Designation</th>
                    <th scope="col" className="hidden px-4 py-3 @5xl:table-cell">Department</th>
                    <th scope="col" className="px-4 py-3 text-right">Load (hrs/wk)</th>
                    <th scope="col" className="px-4 py-3">Skill development</th>
                    <th scope="col" className="px-4 py-3">AI adoption</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {paged.map((f) => (
                    <tr key={f.id}>
                      <td className="px-4 py-3">
                        <div className="flex min-w-48 max-w-72 items-center gap-3">
                          <PersonAvatar name={f.name} size="sm" />
                          <div className="min-w-0">
                            <button type="button" onClick={() => setPreviewId(f.id)} className="block max-w-full truncate text-left font-medium text-ink hover:text-brand">
                              {f.name}
                            </button>
                            {f.email ? <p className="truncate text-xs text-ink-3">{f.email}</p> : null}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-2">{f.designation}</td>
                      <td className="hidden max-w-56 truncate px-4 py-3 text-ink-2 @5xl:table-cell">{f.department}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-ink">{f.load}</td>
                      <td className="px-4 py-3">
                        <ScoreMeter value={f.development} label={`${f.name} skill development`} />
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={AI_TONE[f.ai]}>{f.ai}</Badge>
                      </td>
                      <td className="px-4 py-3">{actions(f)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line @3xl:hidden">
              {paged.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => setPreviewId(f.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60">
                    <PersonAvatar name={f.name} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{f.name}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {f.designation} · {f.load} hrs/wk
                      </span>
                    </span>
                    <Badge tone={AI_TONE[f.ai]}>{f.ai}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Pager page={current} pageSize={PAGE_SIZE} total={items.length} noun="faculty" onPage={setPage} />
      </Card>

      <SideDrawer open={Boolean(preview)} onClose={() => setPreviewId(null)} label="Faculty profile" icon="user" labelledBy="fp-title">
        {preview ? <FacultyPreview f={preview} canManage={canManage} onEdit={() => setForm({ faculty: preview })} onRemove={() => setRemoveId(preview.id)} /> : null}
      </SideDrawer>

      <FormDialog
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.faculty ? `Edit ${form.faculty.name}` : "Add a faculty member"}
        description={form?.faculty ? "Update their role, contact details and workload." : "Record their role, contact details and workload."}
        icon={form?.faculty ? "pencil" : "user-add"}
        size="lg"
      >
        {form ? (
          <FacultyForm
            faculty={form.faculty}
            onClose={() => setForm(null)}
            onSaved={(created) => {
              setForm(null);
              refresh();
              show(created ? "Faculty member added successfully" : "Faculty member updated successfully");
            }}
          />
        ) : null}
      </FormDialog>

      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoveId(null)}
        onConfirm={() => removing && deleteMutation.mutate(removing.id)}
        busy={deleteMutation.isPending}
        title="Remove this faculty member?"
        body={
          <>
            <strong className="font-semibold text-ink">{removing?.name}</strong> will be removed from the faculty directory. This can’t be undone.
          </>
        }
        confirmLabel="Remove faculty"
      />
    </div>
  );
}

function FacultyCard({ f, onOpen, actions }: { f: FacultyItem; onOpen: () => void; actions: ReactNode }) {
  return (
    <article className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs transition-shadow hover:shadow-md">
      <div className="flex items-start gap-3">
        <PersonAvatar name={f.name} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onOpen} className="block max-w-full truncate text-left font-semibold text-ink hover:text-brand">
            {f.name}
          </button>
          <p className="truncate text-xs text-ink-3">{f.designation}</p>
        </div>
        <Badge tone={AI_TONE[f.ai]}>{f.ai} AI</Badge>
      </div>
      <p className="mt-3 truncate text-xs text-ink-2">{f.department}</p>
      <dl className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-ink-3">Teaching load</dt>
          <dd className="font-semibold tabular-nums text-ink">{f.load} hrs/wk</dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-ink-3">Skill development</dt>
          <dd>
            <ScoreMeter value={f.development} label={`${f.name} skill development`} />
          </dd>
        </div>
      </dl>
      <div className="mt-3 flex justify-end border-t border-line pt-2">{actions}</div>
    </article>
  );
}

function FacultyPreview({ f, canManage, onEdit, onRemove }: { f: FacultyItem; canManage: boolean; onEdit: () => void; onRemove: () => void }) {
  return (
    <>
      <div className={drawerBodyClass}>
        <div className="flex items-start gap-3">
          <PersonAvatar name={f.name} size="lg" />
          <div className="min-w-0">
            <h2 id="fp-title" className="text-lg font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
              {f.name}
            </h2>
            <p className="text-sm text-ink-3">{f.designation}</p>
            <div className="mt-2">
              <Badge tone={AI_TONE[f.ai]}>{f.ai} AI adoption</Badge>
            </div>
          </div>
        </div>
        <Glance
          items={[
            ["Teaching load", `${f.load} hrs/wk`],
            ["Development", `${f.development}%`],
            ["AI adoption", f.ai],
          ]}
        />
        <section>
          <h3 className="eyebrow mb-2">Contact</h3>
          <DetailList
            rows={[
              ["Department", f.department],
              [
                "Email",
                f.email ? (
                  <a key="email" href={`mailto:${f.email}`} className="font-medium text-brand [overflow-wrap:anywhere] hover:underline">
                    {f.email}
                  </a>
                ) : (
                  "—"
                ),
              ],
              [
                "Phone",
                f.phone ? (
                  <a key="phone" href={`tel:${f.phone.replace(/[^\d+]/g, "")}`} className="font-medium text-brand hover:underline">
                    {f.phone}
                  </a>
                ) : (
                  "—"
                ),
              ],
            ]}
          />
        </section>
      </div>
      {canManage ? (
        <div className={drawerFooterClass}>
          <Button onClick={onEdit}>
            <Fi name="pencil" /> Edit
          </Button>
          <Button variant="secondary" className="ui-btn-danger-outline ml-auto" onClick={onRemove}>
            <Fi name="trash" /> Remove
          </Button>
        </div>
      ) : null}
    </>
  );
}

function FacultyForm({ faculty, onClose, onSaved }: { faculty: FacultyItem | null; onClose: () => void; onSaved: (created: boolean) => void }) {
  const [form, setForm] = useState<FacultyFormData>(
    faculty
      ? {
          name: faculty.name,
          designation: faculty.designation,
          department: faculty.department,
          email: faculty.email ?? "",
          phone: faculty.phone ?? "",
          load: faculty.load,
          development: faculty.development,
          ai: faculty.ai,
        }
      : EMPTY_FORM,
  );
  const save = useMutation({
    mutationFn: (body: FacultyFormData) =>
      faculty ? apiFetch(`/api/v1/faculty/${faculty.id}`, z.any(), { method: "PUT", body }) : apiFetch("/api/v1/faculty", z.any(), { method: "POST", body }),
    onSuccess: () => onSaved(!faculty),
  });

  const setStr = (k: keyof FacultyFormData) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((p) => ({ ...p, [k]: e.target.value }));
  const setNum = (k: keyof FacultyFormData) => (e: ChangeEvent<HTMLInputElement>) => setForm((p) => ({ ...p, [k]: Number(e.target.value) }));
  // Older records can hold a short department name that isn't in the standard list; keep it selectable.
  const departments = ALL_DEPARTMENTS.includes(form.department) ? ALL_DEPARTMENTS : [form.department, ...ALL_DEPARTMENTS];

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(form);
      }}
    >
      <div className={cn(dialogBodyClass, "space-y-6!")}>
        {save.isError ? <FormError error={save.error} fallback={faculty ? "Failed to update faculty" : "Failed to add faculty"} /> : null}
        <FormSection title="Role">
          <Field label="Full name" htmlFor="ff-name">
            <input id="ff-name" className={inputClass} value={form.name} onChange={setStr("name")} placeholder="Dr. Jane Smith" required maxLength={120} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Designation" htmlFor="ff-desg">
              <select id="ff-desg" className={inputClass} value={form.designation} onChange={setStr("designation")}>
                {DESIGNATIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Department" htmlFor="ff-dept">
              <select id="ff-dept" className={inputClass} value={form.department} onChange={setStr("department")}>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </FormSection>
        <FormSection title="Contact (optional)">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email" htmlFor="ff-email">
              <input id="ff-email" type="email" className={inputClass} value={form.email} onChange={setStr("email")} placeholder="faculty@campus.edu" maxLength={120} />
            </Field>
            <Field label="Phone" htmlFor="ff-phone">
              <input id="ff-phone" type="tel" className={inputClass} value={form.phone} onChange={setStr("phone")} placeholder="+91 9876543210" maxLength={20} />
            </Field>
          </div>
        </FormSection>
        <FormSection title="Workload and development">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Teaching load (hrs/wk)" htmlFor="ff-load">
              <input id="ff-load" type="number" min={1} max={40} className={inputClass} value={form.load} onChange={setNum("load")} required />
            </Field>
            <Field label="Skill development (%)" htmlFor="ff-dev">
              <input id="ff-dev" type="number" min={0} max={100} className={inputClass} value={form.development} onChange={setNum("development")} />
            </Field>
            <Field label="AI adoption" htmlFor="ff-ai">
              <select id="ff-ai" className={inputClass} value={form.ai} onChange={setStr("ai")}>
                {AI_LEVELS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </FormSection>
      </div>
      <div className={dialogFooterClass}>
        <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? <Spinner /> : <Fi name="check" />} {faculty ? "Save changes" : "Add faculty"}
        </Button>
      </div>
    </form>
  );
}
