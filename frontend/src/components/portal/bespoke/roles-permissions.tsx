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
        <div className="flex min-w-0 flex-auto flex-wrap items-center gap-x-3 gap-y-2">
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

      <div className="grid items-start gap-4 @min-[55rem]:grid-cols-[18rem_minmax(0,1fr)]">
        <section aria-labelledby="roles-heading" className="rounded-2xl border border-line bg-surface p-2 shadow-sm">
          <div className="flex items-center justify-between px-3 py-2.5">
            <h2 id="roles-heading" className="font-semibold text-ink">Choose a role</h2>
            <Badge tone="neutral">{data.roles.length} roles</Badge>
          </div>
          <div className="grid gap-1.5 @min-[18rem]:grid-cols-2 @min-[42rem]:grid-cols-4 @min-[55rem]:grid-cols-1">
            {data.roles.map((r) => {
              const on = r.id === role.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelected(r.id)}
                  aria-pressed={on}
                  aria-controls="role-details"
                  title={r.description}
                  className={cn(
                    "relative flex min-w-0 items-center gap-2.5 rounded-xl border p-2.5 @min-[18rem]:@max-[55rem]:flex-col @min-[18rem]:@max-[55rem]:items-start text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand",
                    on ? "border-brand/35 bg-brand-soft shadow-[inset_3px_0_var(--brand)]" : "border-transparent hover:border-line hover:bg-surface-2/60",
                  )}
                >
                  <IconChip tone={TONES[r.id]} className={cn("size-9! text-base!", on && "bg-brand! text-on-brand!")}>
                    <Fi name={ICONS[r.id]} />
                  </IconChip>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm font-semibold leading-snug", on ? "text-brand" : "text-ink")}>{r.label}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs leading-5 tabular-nums text-ink-2">
                      <span>{r.users.total} user{r.users.total === 1 ? "" : "s"}</span>
                      <span>{r.permissions.length} permissions</span>
                      {r.users.invited ? <span className="text-sky">{r.users.invited} invited</span> : null}
                    </span>
                    <span className="block text-xs tabular-nums text-ink-2">{r.modules.open}/{r.modules.granted} modules open</span>
                  </span>
                  {on && <Fi name="check" className="shrink-0 text-sm text-brand @min-[18rem]:@max-[55rem]:absolute @min-[18rem]:@max-[55rem]:top-3 @min-[18rem]:@max-[55rem]:right-3" />}
                </button>
              );
            })}
          </div>
        </section>
        <RoleDetail role={role} canManageUsers={data.canManageUsers} />
      </div>

      <Card className="overflow-hidden shadow-sm!">
        <CardHeader
          className="flex-wrap gap-y-4"
          title={<span className="flex items-center gap-2 text-lg"><Fi name="apps" className="text-brand" />Permission matrix</span>}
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
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm text-ink-2 hover:bg-surface-2 has-checked:border-brand/40 has-checked:bg-brand-soft has-checked:text-brand">
              <input type="checkbox" className="size-4 shrink-0 accent-brand" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} />
              Show only permissions for {role.label}
            </label>
            <span className="text-xs tabular-nums text-ink-2" aria-live="polite">
              {visible.length} of {data.permissions.length} permissions
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3 text-xs text-ink-2">
            <Badge tone="brand"><Fi name={ICONS[role.id]} /> {role.label}</Badge>
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5"><Fi name="check" className="text-teal" /> Allowed</span>
              <span className="inline-flex items-center gap-1.5"><Fi name="minus-small" /> Not allowed</span>
            </div>
          </div>
          <div className="max-h-[65dvh] overflow-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand" role="region" aria-label="Compare permissions by role" tabIndex={0}>
            <table className="ui-table-raw w-full min-w-[54rem] border-separate border-spacing-0 text-sm">
              <thead className="sticky top-0 z-20">
                <tr className="bg-surface-2 text-xs text-ink-2">
                  <th scope="col" className="sticky left-0 z-10 w-36 border-r border-line bg-surface-2 px-3 py-3 text-left font-semibold @2xl:w-56 @2xl:px-5">
                    Permission
                  </th>
                  {data.roles.map((r) => (
                    <th key={r.id} scope="col" className={cn("px-2 py-3 text-center font-semibold", r.id === role.id ? "bg-brand text-on-brand" : "bg-surface-2")}>
                      {SHORT[r.id]}
                      <span className="mt-1 block text-[11px] font-normal tabular-nums">{r.users.total} user{r.users.total === 1 ? "" : "s"}</span>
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
                        <span className="sticky left-3 inline-flex items-center gap-2 @2xl:left-5">{g}<span className="font-normal text-ink-2">({rows.length})</span></span>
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
                            <td key={r.id} className={cn("border-b border-line px-2 py-2.5 text-center", r.id === role.id && "bg-brand-soft/70 group-hover:bg-brand-soft")}>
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

      <Card className="shadow-sm!">
        <CardHeader title={<span className="flex items-center gap-2 text-base"><Fi name="time-past" className="text-brand" />Recent role and access changes</span>} subtitle="From the audit log" />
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
    <Card id="role-details" className="@container min-w-0 overflow-hidden shadow-sm!">
      <div className="relative isolate overflow-hidden bg-linear-to-br from-[#19244e] via-[#303e86] to-[#5146a4] p-5 text-white @md:p-6">
        <Fi name="shield-check" className="pointer-events-none absolute -right-6 -bottom-10 -z-10 text-[13rem] text-white/[0.06]" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/15 text-xl ring-1 ring-white/20">
              <Fi name={ICONS[role.id]} />
            </span>
            <div aria-live="polite">
              <p className="text-xs font-medium text-indigo-100">Selected role</p>
              <h2 className="text-xl font-semibold tracking-tight">{role.label}</h2>
            </div>
          </div>
          {canManageUsers && (
            <LinkButton href="users" size="sm" variant="secondary">
              <Fi name="user-lock" /> Users
            </LinkButton>
          )}
        </div>
        <p className="mt-3 max-w-prose text-sm leading-relaxed text-indigo-50">{role.description}</p>
        <dl className="mt-5 grid grid-cols-3 border-t border-white/20 pt-4">
          {[
            ["Users", users.total],
            ["Permissions", role.permissions.length],
            ["Open modules", `${modules.open}/${modules.granted}`],
          ].map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse justify-end gap-1 px-2 first:pl-0 last:pr-0 not-first:border-l not-first:border-white/20 @md:px-5">
              <dt className="text-xs text-indigo-100 [overflow-wrap:anywhere]">{label}</dt>
              <dd className="text-xl font-semibold leading-none tabular-nums @md:text-2xl">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <CardBody className="grid gap-5 @min-[34rem]:grid-cols-2">
        <section aria-label="Accounts" className="min-w-0">
          <h3 className="text-sm font-semibold text-ink"><Fi name="users" className="mr-2 text-brand" />Accounts</h3>
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums text-ink-2">
            <span>{users.active} active</span>
            <span>{users.invited} invited</span>
            <span>{users.suspended} suspended</span>
            {users.mfaOff ? <span className="text-amber">{users.mfaOff} without MFA</span> : null}
          </p>
          {role.members.length ? (
            <ul className="mt-3 divide-y divide-line">
              {role.members.map((m, idx) => (
                <li key={`${m.name}-${m.department}-${idx}`} className="flex items-center justify-between gap-2 py-2.5 text-sm">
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

        <section aria-label="Modules" className="min-w-0 border-t border-line pt-4 @min-[34rem]:border-t-0 @min-[34rem]:border-l @min-[34rem]:pt-0 @min-[34rem]:pl-5">
          <h3 className="text-sm font-semibold text-ink">
            <Fi name="apps" className="mr-2 text-teal" />Modules open: {modules.open} of {modules.granted}
          </h3>
          <ul className="mt-4 grid gap-3">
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

        <section aria-label="Closed modules" className="col-span-full min-w-0 border-t border-line pt-4">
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
            <p className="mt-3 flex items-center gap-2 rounded-xl bg-teal-soft p-3 text-sm text-teal"><Fi name="check-circle" />All modules granted to this role are open.</p>
          )}
        </section>
      </CardBody>
    </Card>
  );
}
