"use client";

import { useState, useMemo } from "react";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, UserPlus, Trash2, Edit3, Phone, Mail, AlertCircle, Download } from "@/components/ui/fi-icons";
import { apiFetch } from "@/lib/api/client";
import { CollegeOptions } from "@/lib/api/schemas";
import type { Role } from "@/lib/auth/roles";
import { Badge, Button, Card, Field, IconChip, Spinner, inputClass } from "@/components/ui/primitives";
import { Fi } from "@/components/ui/icon";
import { TemplateSkeleton } from "@/components/modules/shared";

import { downloadCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { ConfirmDialog, DialogLayer, Toast, useToast } from "./portal-kit";

/* ── Types ──────────────────────────────────────────── */

const STAFF_ROLES = [
  "HOD", "Faculty", "Lab Assistant", "Admin Staff",
  "Librarian", "Counselor", "Placement Officer", "Other",
] as const;
type StaffRole = typeof STAFF_ROLES[number];

const STAFF_STATUSES = ["Active", "On Leave", "Inactive"] as const;
type StaffStatus = typeof STAFF_STATUSES[number];

interface StaffMember {
  id: string;
  name: string;
  staffId: string;
  role: StaffRole;
  department: string;
  email?: string;
  phone?: string;
  status: StaffStatus;
  joinedDate?: string;
  qualifications?: string;
  collegeId?: string;
}

const StaffMemberSchema = z.object({
  id: z.string(),
  name: z.string(),
  staffId: z.string().default(""),
  role: z.string().transform((v): StaffRole =>
    STAFF_ROLES.includes(v as StaffRole) ? (v as StaffRole) : "Other"
  ),
  department: z.string().default(""),
  email: z.string().optional(),
  phone: z.string().optional(),
  status: z.string().transform((v): StaffStatus =>
    STAFF_STATUSES.includes(v as StaffStatus) ? (v as StaffStatus) : "Active"
  ),
  joinedDate: z.string().optional(),
  qualifications: z.string().optional(),
  collegeId: z.string().optional(),
});

const StaffListSchema = z.union([
  z.object({ staff: z.array(StaffMemberSchema), total: z.number().optional() }).passthrough().transform((r) => ({ staff: r.staff, total: r.total ?? r.staff.length })),
  z.object({ data: z.array(StaffMemberSchema) }).passthrough().transform((r) => ({ staff: r.data, total: r.data.length })),
  z.array(StaffMemberSchema).transform((arr) => ({ staff: arr, total: arr.length })),
  z.unknown().transform(() => ({ staff: [] as StaffMember[], total: 0 })),
]);

type StaffForm = Omit<StaffMember, "id">;

const EMPTY_FORM: StaffForm = {
  name: "", staffId: "", role: "Faculty", department: "",
  email: "", phone: "", status: "Active", joinedDate: "", qualifications: "", collegeId: "",
};

/* ── Demo data ───────────────────────────────────────── */

const DEMO_STAFF: StaffMember[] = [
  { id: "1", name: "Dr. Meena Rajesh", staffId: "STF001", role: "HOD", department: "CSE", email: "meena@college.edu", phone: "9876543210", status: "Active", joinedDate: "2018-06-01", qualifications: "PhD Computer Science" },
  { id: "2", name: "Prof. Kiran Suresh", staffId: "STF002", role: "Faculty", department: "CSE", email: "kiran@college.edu", phone: "9876543211", status: "Active", joinedDate: "2020-07-15", qualifications: "M.Tech CSE" },
  { id: "3", name: "Ms. Priya Thangam", staffId: "STF003", role: "Faculty", department: "CSE", email: "priya@college.edu", status: "On Leave", joinedDate: "2021-08-01", qualifications: "M.Sc CS" },
  { id: "4", name: "Mr. Anand Velmurugan", staffId: "STF004", role: "Lab Assistant", department: "CSE", phone: "9876543213", status: "Active", joinedDate: "2019-01-10" },
  { id: "5", name: "Ms. Lakshmi Devi", staffId: "STF005", role: "Admin Staff", department: "CSE", email: "lakshmi@college.edu", status: "Active", joinedDate: "2017-03-20" },
];

/* ── Helpers ─────────────────────────────────────────── */

export function generateNextStaffId(staffList: StaffMember[] = []): string {
  let max = 0;
  for (const s of staffList) {
    if (!s.staffId) continue;
    const match = s.staffId.match(/STF-?(\d+)/i) ?? s.staffId.match(/(\d+)/);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > max) max = num;
    }
  }
  return `STF${String(max + 1).padStart(3, "0")}`;
}

function statusBadge(status: StaffStatus) {
  return <Badge tone={status === "Active" ? "teal" : status === "On Leave" ? "amber" : "neutral"}>{status}</Badge>;
}

function roleBadge(role: StaffRole) {
  return <Badge tone={role === "HOD" ? "brand" : role === "Faculty" ? "sky" : "neutral"}>{role}</Badge>;
}

function staffInitials(name: string) {
  return name
    .replace(/^(Dr\.|Prof\.|Mr\.|Ms\.|Mrs\.)\s*/i, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

/* ── Modal ───────────────────────────────────────────── */

function StaffModal({
  initial,
  nextStaffId,
  colleges,
  onClose,
  onSave,
  saving,
}: {
  initial: StaffForm;
  nextStaffId?: string;
  colleges?: Array<{ id: string; name: string }>;
  onClose: () => void;
  onSave: (f: StaffForm) => void;
  saving: boolean;
}) {
  const isEditing = Boolean(initial.name);
  const [form, setForm] = useState<StaffForm>(() => ({
    ...initial,
    staffId: isEditing ? initial.staffId : (initial.staffId || nextStaffId || "STF001"),
    collegeId: initial.collegeId || colleges?.[0]?.id || "",
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = (k: keyof StaffForm, v: string) => {
    setForm((p) => ({ ...p, [k]: v }));
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!isEditing && colleges && colleges.length > 0 && !form.collegeId?.trim()) {
      errs.collegeId = "Choose a college before adding a staff member";
    }
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      errs.name = "Full name is required";
    } else if (trimmedName.length < 2) {
      errs.name = "Full name must be at least 2 characters";
    } else if (trimmedName.length > 80) {
      errs.name = "Full name must be 80 characters or fewer";
    }

    if (!form.staffId.trim()) {
      errs.staffId = "Staff ID is required";
    }

    if (form.phone && form.phone.trim()) {
      const digits = form.phone.trim().replace(/\D/g, "");
      if (digits.length !== 10) {
        errs.phone = "Phone number must be exactly 10 digits";
      } else if (!/^[6-9]\d{9}$/.test(digits)) {
        errs.phone = "Enter a valid 10-digit mobile number (starts with 6, 7, 8, or 9)";
      }
    }

    if (form.email && form.email.trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(form.email.trim())) {
        errs.email = "Enter a valid email address (e.g. name@college.edu)";
      }
    }

    if (form.joinedDate && form.joinedDate.trim()) {
      const d = new Date(form.joinedDate);
      if (isNaN(d.getTime())) {
        errs.joinedDate = "Enter a valid date";
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = () => {
    if (!validate()) return;
    onSave(form);
  };

  return (
    <DialogLayer onClose={onClose} label={initial.name ? "Edit staff member" : "Add staff member"}>
      <Card className="w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-base">{initial.name ? "Edit Staff Member" : "Add Staff Member"}</h3>
          <button type="button" onClick={onClose} className="p-icon-action" aria-label="Close"><Fi name="cross-small" className="text-base" /></button>
        </div>

        {!isEditing && colleges && colleges.length > 0 && (
          <Field label="College *" htmlFor="staff-college" error={errors.collegeId}>
            <select
              id="staff-college"
              className={inputClass}
              aria-invalid={Boolean(errors.collegeId)}
              value={form.collegeId ?? ""}
              onChange={(e) => {
                set("collegeId", e.target.value);
                if (errors.collegeId) setErrors((p) => ({ ...p, collegeId: "" }));
              }}
            >
              <option value="">Choose college...</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.id})
                </option>
              ))}
            </select>
          </Field>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Full Name *" htmlFor="staff-name" error={errors.name}>
            <input
              id="staff-name"
              className={inputClass}
              aria-invalid={Boolean(errors.name)}
              maxLength={80}
              value={form.name}
              onChange={(e) => {
                set("name", e.target.value);
                if (errors.name) setErrors((p) => ({ ...p, name: "" }));
              }}
              placeholder="Dr. Name"
            />
          </Field>
          <Field label="Staff ID *" htmlFor="staff-id" hint={isEditing ? undefined : "Auto-generated sequentially"} error={errors.staffId}>
            <div className="relative">
              <input
                id="staff-id"
                className={cn(inputClass, !isEditing && "font-mono font-semibold bg-surface-2 pr-16 text-brand")}
                aria-invalid={Boolean(errors.staffId)}
                value={form.staffId}
                onChange={(e) => {
                  set("staffId", e.target.value);
                  if (errors.staffId) setErrors((p) => ({ ...p, staffId: "" }));
                }}
                readOnly={!isEditing}
                placeholder="STF001"
              />
              {!isEditing && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-brand bg-brand-soft px-2 py-0.5 rounded-full border border-brand/20">
                  Auto
                </span>
              )}
            </div>
          </Field>
          <Field label="Role *" htmlFor="staff-role">
            <select id="staff-role" className={inputClass} value={form.role} onChange={(e) => set("role", e.target.value)}>
              {STAFF_ROLES.map((r) => <option key={r}>{r}</option>)}
            </select>
          </Field>
          <Field label="Department" htmlFor="staff-dept">
            <input id="staff-dept" className={inputClass} maxLength={60} value={form.department} onChange={(e) => set("department", e.target.value)} placeholder="CSE" />
          </Field>
          <Field label="Email" htmlFor="staff-email" error={errors.email}>
            <input
              id="staff-email"
              className={inputClass}
              aria-invalid={Boolean(errors.email)}
              type="email"
              value={form.email ?? ""}
              onChange={(e) => {
                set("email", e.target.value);
                if (errors.email) setErrors((p) => ({ ...p, email: "" }));
              }}
              placeholder="staff@college.edu"
            />
          </Field>
          <Field label="Phone" htmlFor="staff-phone" error={errors.phone} hint={errors.phone ? undefined : "10-digit mobile number"}>
            <input
              id="staff-phone"
              className={inputClass}
              aria-invalid={Boolean(errors.phone)}
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={form.phone ?? ""}
              onChange={(e) => {
                const numericOnly = e.target.value.replace(/\D/g, "").slice(0, 10);
                set("phone", numericOnly);
                if (errors.phone) setErrors((p) => ({ ...p, phone: "" }));
              }}
              placeholder="9876543210"
            />
          </Field>
          <Field label="Status" htmlFor="staff-status">
            <select id="staff-status" className={inputClass} value={form.status} onChange={(e) => set("status", e.target.value)}>
              {STAFF_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Date Joined" htmlFor="staff-joined" error={errors.joinedDate}>
            <input
              id="staff-joined"
              className={inputClass}
              aria-invalid={Boolean(errors.joinedDate)}
              type="date"
              value={form.joinedDate ?? ""}
              onChange={(e) => {
                set("joinedDate", e.target.value);
                if (errors.joinedDate) setErrors((p) => ({ ...p, joinedDate: "" }));
              }}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Qualifications" htmlFor="staff-qual">
              <input id="staff-qual" className={inputClass} maxLength={100} value={form.qualifications ?? ""} onChange={(e) => set("qualifications", e.target.value)} placeholder="PhD, M.Tech..." />
            </Field>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Spinner className="h-4 w-4 mr-2" /> : null}
            {initial.name ? "Save Changes" : "Add Member"}
          </Button>
        </div>
      </Card>
    </DialogLayer>
  );
}

/* ── Main component ──────────────────────────────────── */

export function StaffModule({ role }: { role: Role }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<StaffRole | "All">("All");
  const [statusFilter, setStatusFilter] = useState<StaffStatus | "All">("All");
  const [modal, setModal] = useState<{ open: boolean; editing: StaffMember | null }>({ open: false, editing: null });
  const { toast, show, dismiss } = useToast();
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  const showToast = (msg: string, ok = true) => show(msg, ok ? "ok" : "error");

  const { data: sessionData } = useQuery<{ college?: string }>({
    queryKey: ["auth-session"],
    queryFn: () => apiFetch("/api/v1/auth/session", z.any()),
    staleTime: 60_000,
  });

  const isPlatformScope = sessionData?.college === "all";
  const { data: collegeOptions } = useQuery({
    queryKey: ["colleges", "options", "staff"],
    queryFn: () => apiFetch("/api/v1/colleges/options", CollegeOptions),
    enabled: isPlatformScope,
    staleTime: 60_000,
  });

  const { data, isPending, isError } = useQuery({
    queryKey: ["staff", role],
    queryFn: () => apiFetch("/api/v1/modules/staff", StaffListSchema),
    staleTime: 60_000,
  });

  const [localStaff, setLocalStaff] = useState<StaffMember[]>(DEMO_STAFF);
  const staff: StaffMember[] = useMemo(() => data ? (data.staff ?? []) : (isError ? localStaff : []), [data, isError, localStaff]);
  const nextStaffId = useMemo(() => generateNextStaffId(staff), [staff]);

  const saveMutation = useMutation({
    mutationFn: (payload: StaffForm & { id?: string }) =>
      apiFetch(payload.id ? `/api/v1/modules/staff/${payload.id}` : "/api/v1/modules/staff", z.any(), {
        method: payload.id ? "PUT" : "POST",
        body: payload,
      }),
    onSuccess: (res, payload) => {
      setLocalStaff((prev) => {
        if (payload.id) {
          return prev.map((s) => (s.id === payload.id ? { ...s, ...payload } : s));
        }
        const created: StaffMember = {
          ...payload,
          id: res?.staff?.id ? String(res.staff.id) : res?.id ? String(res.id) : String(Date.now()),
          staffId: res?.staff?.staffId ? String(res.staff.staffId) : payload.staffId || generateNextStaffId(prev),
        };
        return [...prev, created];
      });
      void qc.invalidateQueries({ queryKey: ["staff"] });
      setModal({ open: false, editing: null });
      showToast(modal.editing ? "Staff member updated." : "Staff member added.");
    },
    onError: (err) => showToast(err instanceof Error ? err.message : "Could not save. Please try again.", false),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/modules/staff/${id}`, z.any(), { method: "DELETE" }),
    onSuccess: (_, id) => {
      setLocalStaff((prev) => prev.filter((s) => s.id !== id));
      void qc.invalidateQueries({ queryKey: ["staff"] });
      showToast("Staff member removed.");
    },
    onError: (err) => showToast(err instanceof Error ? err.message : "Delete failed.", false),
  });

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return staff.filter((s) => {
      if (roleFilter !== "All" && s.role !== roleFilter) return false;
      if (statusFilter !== "All" && s.status !== statusFilter) return false;
      if (q && !s.name.toLowerCase().includes(q) && !s.staffId.toLowerCase().includes(q) && !s.department.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [staff, search, roleFilter, statusFilter]);

  const stats = useMemo(() => ({
    total: staff.length,
    active: staff.filter((s) => s.status === "Active").length,
    onLeave: staff.filter((s) => s.status === "On Leave").length,
  }), [staff]);

  if (isPending) return <TemplateSkeleton />;

  return (
    <div className="space-y-5 pb-10">
      {/* Toast */}
      <Toast toast={toast} onDismiss={dismiss} />
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && deleteMutation.mutate(removing.id, { onSettled: () => setRemoving(null) })}
        busy={deleteMutation.isPending}
        title="Remove this staff member?"
        body={
          <>
            <strong className="font-semibold text-ink">{removing?.name}</strong> will be removed from the staff list. This can’t be undone.
          </>
        }
        confirmLabel="Remove staff member"
      />

      {/* Summary */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { label: "Total staff", value: stats.total, icon: "users", tone: "brand" as const, filter: "All" as const },
          { label: "Active", value: stats.active, icon: "user-check", tone: "teal" as const, filter: "Active" as const },
          { label: "On leave", value: stats.onLeave, icon: "user-time", tone: "amber" as const, filter: "On Leave" as const },
        ].map((s) => {
          const active = statusFilter === s.filter;
          return (
            <button
              key={s.label}
              type="button"
              onClick={() => setStatusFilter(s.filter as typeof statusFilter)}
              aria-pressed={active}
              className={cn(
                "flex items-center gap-3 rounded-2xl border bg-surface p-4 text-left shadow-card transition-colors",
                active ? "border-brand/40 ring-4 ring-brand/10" : "border-line hover:border-brand/25",
              )}
            >
              <IconChip tone={s.tone}>
                <Fi name={s.icon} />
              </IconChip>
              <span>
                <span className="block text-xs font-medium text-ink-3">{s.label}</span>
                <span className="block text-2xl font-semibold leading-tight tabular-nums text-ink">{s.value}</span>
              </span>
            </button>
          );
        })}
      </div>

      <Card className="overflow-hidden">
        {/* Toolbar: one row of search, filters and actions */}
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
          <div className="relative min-w-0 flex-[1_1_16rem]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <label htmlFor="staff-search" className="sr-only">Search staff</label>
            <input
              id="staff-search"
              type="search"
              className={cn(inputClass, "h-10 py-0 pl-9!")}
              placeholder="Search by name, ID or department…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <label htmlFor="staff-role-filter" className="sr-only">Filter by role</label>
          <select id="staff-role-filter" className={cn(inputClass, "h-10 w-auto! py-0")} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)}>
            <option value="All">All roles</option>
            {STAFF_ROLES.map((r) => <option key={r}>{r}</option>)}
          </select>
          <label htmlFor="staff-status-filter" className="sr-only">Filter by status</label>
          <select id="staff-status-filter" className={cn(inputClass, "h-10 w-auto! py-0")} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
            <option value="All">All statuses</option>
            {STAFF_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={filtered.length === 0}
              onClick={() =>
                downloadCsv(`staff-${new Date().toISOString().slice(0, 10)}.csv`, [
                  ["Staff ID", "Name", "Role", "Department", "Email", "Phone", "Qualifications", "Status", "Joined Date"],
                  ...filtered.map((s) => [
                    s.staffId,
                    s.name,
                    s.role,
                    s.department,
                    s.email ?? "",
                    s.phone ?? "",
                    s.qualifications ?? "",
                    s.status,
                    s.joinedDate ?? "",
                  ]),
                ])
              }
            >
              <Download className="size-4" /> Export CSV
            </Button>
            <Button onClick={() => setModal({ open: true, editing: null })}>
              <UserPlus className="size-4" /> Add staff
            </Button>
          </div>
        </div>

        {isError && (
          <p className="flex items-center gap-2 border-b border-line bg-amber-soft/60 px-4 py-2 text-xs text-ink-2">
            <AlertCircle className="size-3.5 text-amber" /> Showing demo data — could not connect to server.
          </p>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Role</th>
                <th className="hidden px-4 py-3 sm:table-cell">Contact</th>
                <th className="hidden px-4 py-3 md:table-cell">Qualifications</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3">
                    <div className="flex min-w-52 items-center gap-3">
                      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand">
                        {staffInitials(s.name) || <Fi name="user" />}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{s.name}</p>
                        <p className="mt-0.5 truncate text-xs text-ink-3">
                          <span className="font-mono">{s.staffId}</span>
                          {s.department ? ` · ${s.department}` : ""}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">{roleBadge(s.role)}</td>
                  <td className="hidden px-4 py-3 sm:table-cell">
                    <div className="space-y-1 text-xs text-ink-2">
                      {s.email && (
                        <p className="flex items-center gap-1.5">
                          <Mail className="size-3 text-ink-3" /> {s.email}
                        </p>
                      )}
                      {s.phone && (
                        <p className="flex items-center gap-1.5">
                          <Phone className="size-3 text-ink-3" /> {s.phone}
                        </p>
                      )}
                      {!s.email && !s.phone ? <span className="text-ink-3">—</span> : null}
                    </div>
                  </td>
                  <td className="hidden max-w-56 px-4 py-3 text-xs text-ink-2 md:table-cell">{s.qualifications ?? "—"}</td>
                  <td className="px-4 py-3">{statusBadge(s.status)}</td>
                  <td className="px-3 py-3">
                    <div className="flex justify-end gap-0.5">
                      <button
                        type="button"
                        onClick={() => setModal({ open: true, editing: s })}
                        className="p-icon-action grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"
                        aria-label={`Edit ${s.name}`}
                        title="Edit"
                      >
                        <Edit3 className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRemoving(s)}
                        className="p-icon-action grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-rose-soft hover:text-rose"
                        data-tone="danger"
                        aria-label={`Remove ${s.name}`}
                        title="Remove"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <span className="grid size-11 place-items-center rounded-xl bg-surface-2 text-lg text-ink-3">
                <Fi name="users" />
              </span>
              <p className="text-sm font-medium text-ink">No staff members match the current filters</p>
              <p className="text-xs text-ink-3">Try another name, role or status.</p>
            </div>
          )}
        </div>

        <div className="border-t border-line bg-surface-2/40 px-4 py-3 text-sm text-ink-3">
          Showing <span className="font-semibold tabular-nums text-ink">{filtered.length}</span> of{" "}
          <span className="font-semibold tabular-nums text-ink">{staff.length}</span> staff members
        </div>
      </Card>

      {/* Modal */}
      {modal.open && (
        <StaffModal
          initial={modal.editing ? { ...modal.editing } : EMPTY_FORM}
          nextStaffId={nextStaffId}
          colleges={isPlatformScope ? collegeOptions?.colleges : undefined}
          onClose={() => setModal({ open: false, editing: null })}
          onSave={(form) => saveMutation.mutate(modal.editing ? { ...form, id: modal.editing.id } : form)}
          saving={saveMutation.isPending}
        />
      )}
    </div>
  );
}
