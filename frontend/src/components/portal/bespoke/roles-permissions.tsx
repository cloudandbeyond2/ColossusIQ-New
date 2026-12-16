"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "@/components/ui/fi-icons";
import { useMemo, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api/client";
import { RolesOverview, type ModuleClosedReason, type RoleRow } from "@/lib/api/roles-schemas";
import type { Role } from "@/lib/auth/roles";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notices";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, IconChip, LinkButton, Progress, inputClass } from "@/components/ui/primitives";
import { downloadCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import type { Tone } from "@/lib/api/schemas";

const SHORT: Record<Role, string> = {
  student: "Student",
  faculty: "Faculty",
  hod: "HOD",
  placement: "Placement",
  incubation: "Incubation",
  institution: "Principal",
  recruiter: "Recruiter",
  admin: "Admin",
};
const TONES: Record<Role, Tone> = { student: "brand", faculty: "gold", hod: "teal", placement: "sky", incubation: "amber", institution: "rose", recruiter: "neutral", admin: "brand" };
const ICONS: Record<Role, string> = {
  student: "user-graduate",
  faculty: "chalkboard-user",
  hod: "users-alt",
  placement: "briefcase",
  incubation: "rocket-lunch",
  institution: "school",
  recruiter: "handshake",
  admin: "shield-check",
};
const STATUS_TONE: Record<string, Tone> = { Active: "teal", Invited: "sky", Suspended: "rose" };
const REASON: Record<ModuleClosedReason, string> = {
  role: "Switched off in Module Control",
  college: "Module group is off for this college",
  stream: "Not part of this college's stream",
};
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

/**
 * Roles & Permissions. The matrix is the set of permissions the API enforces; beside it are the live facts: who holds
 * each role now, which modules each role can really open, and the latest role and access changes. It re-checks every
 * 30 seconds and whenever the tab is shown again.
 */
export function RolesPermissionsModule() {
  const q = useQuery({
    queryKey: ["roles-permissions"],
    queryFn: () => apiFetch("/api/v1/roles-permissions", RolesOverview),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    refetchOnMount: "always",
    staleTime: 0,
  });
  const [selected, setSelected] = useState<Role>("institution");
  const [search, setSearch] = useState("");
  const [onlySelected, setOnlySelected] = useState(false);

  const data = q.data;
  const role = data?.roles.find((r) => r.id === selected) ?? data?.roles[0];
  const sets = useMemo(() => new Map((data?.roles ?? []).map((r) => [r.id, new Set(r.permissions)])), [data]);
  const visible = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (data?.permissions ?? []).filter((p) => (!s || p.label.toLowerCase().includes(s) || p.key.includes(s)) && (!onlySelected || !role || sets.get(role.id)?.has(p.key)));
  }, [data, search, onlySelected, role, sets]);

  if (q.isLoading) return <TemplateSkeleton />;
  if (!data || !role) return <EmptyState title="Roles unavailable" body={q.error instanceof ApiError ? q.error.message : undefined} />;

  const busy = q.isFetching;

  return (
    <div className="@container space-y-5 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-xs text-ink-2" aria-live="polite">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
          <span className="flex items-center gap-2 text-sm font-semibold text-ink [overflow-wrap:anywhere]"><Fi name="school" className="text-brand" />{data.scopeLabel}</span>
          <Badge tone="teal"><span className="size-1.5 rounded-full bg-teal" /> Live</Badge>
          <span>Updated {new Date(q.dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
          </span>
        </div>
        <Button variant="secondary" size="sm" className="h-9" onClick={() => void q.refetch()} disabled={busy}>
          <RefreshCw className={cn("size-3.5", busy && "animate-spin")} aria-hidden /> Refresh
        </Button>
      </div>

      {data.flags.length ? (
        <div className="grid gap-3 @min-[48rem]:grid-cols-2">
          {data.flags.map((f, i) => (
            <Notice key={`${f.title}-${i}`} tone={f.tone === "amber" || f.tone === "rose" ? "amber" : f.tone === "teal" ? "teal" : "sky"}>
              <b className="text-ink">{f.title}.</b> {f.body}
            </Notice>
          ))}
        </div>
      ) : null}

      <section aria-labelledby="roles-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="roles-heading" className="text-base font-semibold text-ink">Roles</h2>
          <p className="text-xs text-ink-2">Select a role to review its access below.</p>
        </div>
        <div className="grid grid-cols-1 gap-3 @min-[30rem]:grid-cols-2 @min-[58rem]:grid-cols-4">
          {data.roles.map((r) => {
            const on = r.id === role.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelected(r.id)}
                aria-pressed={on}
                className={cn(
                  "flex min-w-0 flex-col gap-2.5 rounded-2xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                  on ? "border-transparent bg-linear-to-br from-[#252b60] to-[#484598] text-white shadow-md shadow-brand/15"
                    : "border-line bg-surface text-ink hover:border-brand/50 hover:bg-brand-soft/20",
                )}
              >
                <div className="flex w-full items-center gap-2.5">
                  <IconChip tone={TONES[r.id]} className={cn("size-9! rounded-xl! text-base!", on && "bg-white/15! text-[#ffdc88]!")}>
                    <Fi name={ICONS[r.id]} />
                  </IconChip>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug">{r.label}</p>
                    <p className={cn("mt-0.5 text-xs tabular-nums", on ? "text-indigo-100" : "text-ink-2")}>
                      {r.permissions.length} permissions
                    </p>
                  </div>
                  {on && <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#ffdc88] text-[11px] text-[#23234d]"><Fi name="check" /></span>}
                </div>
                <p className={cn("text-xs leading-5", on ? "text-indigo-100" : "text-ink-2")}>{r.description}</p>
                <div className={cn("mt-auto flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t pt-2.5 text-xs tabular-nums",
                  on ? "border-white/20 text-indigo-100" : "border-line text-ink-2")}>
                  <span><b className={on ? "text-white" : "text-ink"}>{r.users.total}</b> user{r.users.total === 1 ? "" : "s"}</span>
                  <span><b className={on ? "text-white" : "text-ink"}>{r.modules.open}/{r.modules.granted}</b> modules open</span>
                  {r.users.invited ? <span className={on ? "text-[#ffdc88]" : "text-sky"}>{r.users.invited} invited</span> : null}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <RoleDetail role={role} canManageUsers={data.canManageUsers} />

      <Card className="overflow-hidden shadow-none!">
        <CardHeader
          className="flex-wrap"
          title={<span className="flex items-center gap-2"><Fi name="apps" className="text-brand" />Permission matrix</span>}
          subtitle="The API checks permissions on every request. Unavailable actions are hidden."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={!visible.length}
                onClick={() =>
                  downloadCsv(`roles-permissions-${new Date().toISOString().slice(0, 10)}.csv`, [
                    ["Group", "Permission", "Key", ...data.roles.map((r) => SHORT[r.id])],
                    ...visible.map((p) => [
                      p.group,
                      p.label,
                      p.key,
                      ...data.roles.map((r) => (sets.get(r.id)?.has(p.key) ? "Yes" : "No")),
                    ]),
                  ])
                }
              >
                <Fi name="download" /> Export CSV
              </Button>
              {data.canManageUsers ? (
                <LinkButton href="users" size="sm" variant="primary">
                  <Fi name="user-lock" /> Manage users
                </LinkButton>
              ) : null}
            </div>
          }
        />
        <CardBody className="p-0! pt-4!">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 pb-4">
            <label htmlFor="rp-search" className="sr-only">
              Search permissions
            </label>
            <div className="relative min-w-0 flex-[1_1_16rem]">
              <Fi name="search" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
              <input id="rp-search" className={cn(inputClass, "pl-10!")} placeholder="Search permissions" maxLength={60} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-2">
              <input type="checkbox" className="size-4 shrink-0 accent-brand" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} />
              Only what {role.label} can do
            </label>
            <span className="text-xs text-ink-3">
              {visible.length} of {data.permissions.length} permissions
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3 text-xs text-ink-2">
            <span className="font-medium text-brand">Selected role · {role.label}</span>
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5"><Fi name="check" className="text-teal" /> Allowed</span>
              <span className="inline-flex items-center gap-1.5"><Fi name="minus-small" /> Not allowed</span>
            </div>
          </div>
          <div className="max-h-[65dvh] overflow-auto" role="region" aria-label="Compare permissions by role" tabIndex={0}>
            <table className="ui-table-raw w-full min-w-[54rem] border-separate border-spacing-0 text-sm">
              <thead className="sticky top-0 z-20">
                <tr className="bg-surface-2 text-xs text-ink-2">
                  <th scope="col" className="sticky left-0 z-10 w-36 border-r border-line bg-surface-2 px-3 py-3 text-left font-semibold @2xl:w-56 @2xl:px-5">
                    Permission
                  </th>
                  {data.roles.map((r) => (
                    <th key={r.id} scope="col" className={cn("px-2 py-3 text-center font-semibold", r.id === role.id ? "bg-brand-soft text-brand shadow-[inset_0_3px_0_var(--brand)]" : "bg-surface-2")}>
                      {SHORT[r.id]}
                      <span className="mt-0.5 block text-[11px] font-normal text-ink-2">{r.users.total} user{r.users.total === 1 ? "" : "s"}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              {data.groups.map((g) => {
                const rows = visible.filter((p) => p.group === g);
                if (!rows.length) return null;
                return (
                  <tbody key={g}>
                    <tr>
                      <th colSpan={data.roles.length + 1} scope="colgroup" className="border-y border-line bg-brand-soft/50 py-2 text-left text-xs font-semibold text-brand">
                        <span className="sticky left-3 @2xl:left-5">{g}</span>
                      </th>
                    </tr>
                    {rows.map((p) => (
                      <tr key={p.key} className="group hover:bg-surface-2/40">
                        <th scope="row" className="sticky left-0 z-10 border-r border-b border-line bg-surface px-3 py-2.5 text-left text-xs font-medium group-hover:bg-surface-2 @2xl:px-5 @2xl:text-sm">
                          <span className="text-ink">{p.label}</span>
                          <span className="mt-0.5 block font-mono text-[11px] font-normal text-ink-3 [overflow-wrap:anywhere]">{p.key}</span>
                        </th>
                        {data.roles.map((r) => {
                          const has = sets.get(r.id)?.has(p.key) ?? false;
                          return (
                            <td key={r.id} className={cn("border-b border-line px-2 py-2.5 text-center", r.id === role.id && "bg-brand-soft/60")}>
                              <span
                                className={cn("inline-flex size-6 items-center justify-center rounded-full text-xs", has ? "bg-teal-soft text-teal" : "text-ink-3")}
                                aria-label={has ? `${r.label}: allowed` : `${r.label}: not allowed`}
                              >
                                <Fi name={has ? "check" : "minus-small"} />
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                );
              })}
            </table>
            {visible.length === 0 ? <p className="px-5 py-8 text-center text-sm text-ink-3">No permission matches your search.</p> : null}
          </div>
        </CardBody>
      </Card>

      <Card className="shadow-none!">
        <CardHeader title="Recent role and access changes" subtitle="From the audit log" />
        <CardBody>
          {data.recent.length === 0 ? (
            <p className="text-sm text-ink-3">No role or access changes recorded yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {data.recent.map((a, i) => (
                <li key={`${a.at}-${i}`} className="flex flex-wrap items-baseline justify-between gap-2 py-3 text-sm [overflow-wrap:anywhere]">
                  <span className="min-w-0">
                    <span className="font-medium text-ink">{a.action}</span>
                    <span className="text-ink-3"> · {a.target}</span>
                  </span>
                  <span className="text-xs text-ink-3">
                    {a.actor} · {when(a.at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Notice tone="teal">
        Role changes take effect on the user&apos;s next request and are written to the audit log. Only Platform Admins can grant the Platform Admin role — the API rejects any other attempt.
      </Notice>
    </div>
  );
}

function RoleDetail({ role, canManageUsers }: { role: RoleRow; canManageUsers: boolean }) {
  const { users, modules } = role;
  return (
    <Card className="overflow-hidden shadow-none!">
      <CardHeader
        className="flex-wrap border-b border-line bg-brand-soft/40 pb-4"
        title={<span className="flex items-center gap-2 text-brand"><Fi name={ICONS[role.id]} />{role.label}</span>}
        subtitle={role.description}
        action={
          canManageUsers ? (
            <LinkButton href="users" size="sm" variant="secondary">
              <Fi name="user-lock" /> Users
            </LinkButton>
          ) : undefined
        }
      />
      <CardBody className="grid grid-cols-1 gap-5 @min-[52rem]:grid-cols-3">
        <section aria-label="Accounts" className="min-w-0">
          <h3 className="text-sm font-semibold text-ink"><Fi name="users" className="mr-2 text-brand" />Accounts</h3>
          <p className="mt-1 text-xs text-ink-3">
            {users.active} active · {users.invited} invited · {users.suspended} suspended{users.mfaOff ? ` · ${users.mfaOff} without MFA` : ""}
          </p>
          {role.members.length ? (
            <ul className="mt-3 space-y-2">
              {role.members.map((m, idx) => (
                <li key={`${m.name}-${m.department}-${idx}`} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0">
                    <span className="block text-ink [overflow-wrap:anywhere]">{m.name}</span>
                    {m.department ? <span className="block text-xs text-ink-2 [overflow-wrap:anywhere]">{m.department}</span> : null}
                  </span>
                  <Badge tone={STATUS_TONE[m.status] ?? "neutral"}>{m.status}</Badge>
                </li>
              ))}
              {users.total > role.members.length ? <li className="text-xs text-ink-3">and {users.total - role.members.length} more</li> : null}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-3">No accounts hold this role{role.id === "student" ? " here. Students sign in from their own records" : ""}.</p>
          )}
        </section>

        <section aria-label="Modules" className="min-w-0 border-y border-line py-4 @min-[52rem]:border-x @min-[52rem]:border-y-0 @min-[52rem]:px-5 @min-[52rem]:py-0">
          <h3 className="text-sm font-semibold text-ink">
            <Fi name="apps" className="mr-2 text-teal" />Modules open: {modules.open} of {modules.granted}
          </h3>
          <ul className="mt-3 grid gap-3 @md:grid-cols-2 @min-[52rem]:grid-cols-1">
            {modules.byGroup.map((g) => (
              <li key={g.group}>
                <div className="flex items-center justify-between text-xs text-ink-2">
                  <span>{g.group}</span>
                  <span className="tabular-nums">
                    {g.open}/{g.total}
                  </span>
                </div>
                <Progress value={g.total ? (g.open / g.total) * 100 : 0} tone={g.open === g.total ? "teal" : g.open === 0 ? "rose" : "amber"} className="mt-1" label={`${g.group} modules open`} />
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Closed modules">
          <h3 className="text-sm font-semibold text-ink"><Fi name="lock" className="mr-2 text-amber" />Granted but closed</h3>
          {modules.closed.length ? (
            <ul className="mt-3 max-h-64 divide-y divide-line overflow-y-auto pr-1 [&>li]:py-2">
              {modules.closed.map((m) => (
                <li key={m.slug} className="text-sm">
                  <span className="block text-ink">{m.title}</span>
                  <span className="block text-xs text-ink-3">
                    {m.group} · {REASON[m.reason]}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 rounded-xl bg-teal-soft p-3 text-sm text-teal">Every module this role is granted is open.</p>
          )}
        </section>
      </CardBody>
    </Card>
  );
}
