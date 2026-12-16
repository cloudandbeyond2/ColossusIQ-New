"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpDown, RefreshCw } from "@/components/ui/fi-icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api/client";
import { DriveOverview, meetsDrive, packageText } from "@/lib/api/drive-schemas";
import { ReadinessBoard, type Readiness } from "@/lib/api/learning-schemas";
import { toCsv } from "@/lib/csv";
import { LIVE_REFRESH_MS, PLACEMENT_KEYS } from "@/lib/placement-cache";
import { TemplateSkeleton } from "@/components/modules/shared";
import { Fi } from "@/components/ui/icon";
import { Badge, Button, Card, EmptyState, Progress, inputClass, toneForScore } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { Tone } from "@/lib/api/schemas";

const STATUS_TONE: Record<Readiness["status"], Tone> = { "Placement ready": "teal", "Almost ready": "amber", "Needs work": "rose" };
const PAGE = 100;

type SortKey = "name" | "quizAverage" | "certificates" | "aptitude" | "interview" | "resume" | "total";
const COLUMNS: Array<{ key: SortKey; label: string }> = [
  { key: "name", label: "Student" },
  { key: "quizAverage", label: "Quiz avg" },
  { key: "certificates", label: "Certs" },
  { key: "aptitude", label: "Aptitude" },
  { key: "interview", label: "Interview" },
  { key: "resume", label: "Resume" },
  { key: "total", label: "Total" },
];

const dateText = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * The placement officer's readiness board. It re-checks every 30 seconds and when the tab is shown again, so a student
 * finishing a quiz or a drive being saved shows up without a reload, and any open or upcoming drive can be picked to
 * see exactly who meets its rules.
 */
export function PlacementBoardModule() {
  const q = useQuery({
    queryKey: PLACEMENT_KEYS.board,
    queryFn: () => apiFetch("/api/v1/placement/board", ReadinessBoard),
    refetchInterval: LIVE_REFRESH_MS,
    refetchOnWindowFocus: true,
    refetchOnMount: "always",
    staleTime: 0,
  });
  const dq = useQuery({
    queryKey: PLACEMENT_KEYS.drives,
    queryFn: () => apiFetch("/api/v1/drives", DriveOverview),
    refetchInterval: LIVE_REFRESH_MS,
    refetchOnWindowFocus: true,
    staleTime: 0,
    retry: false,
  });
  const pathname = usePathname() ?? "";
  const isAdminPath = pathname.startsWith("/admin");
  const canOpenDrives = pathname.startsWith("/placement") || isAdminPath;

  const [status, setStatus] = useState<"All" | Readiness["status"]>("All");
  const [dept, setDept] = useState("All");
  const [search, setSearch] = useState("");
  const [driveId, setDriveId] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "total", dir: "desc" });
  const [limit, setLimit] = useState(PAGE);

  const drives = useMemo(() => (dq.data?.items ?? []).filter((d) => d.status !== "Cancelled" && d.status !== "Completed"), [dq.data]);
  // A drive that was completed, cancelled or deleted while it was selected stops filtering.
  const drive = drives.find((d) => d.id === driveId);

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    const list = (q.data?.rows ?? []).filter(
      (r) => (status === "All" || r.status === status) && (dept === "All" || r.department === dept) && (!s || r.name.toLowerCase().includes(s)) && (!drive || meetsDrive(drive, r)),
    );
    const sign = sort.dir === "asc" ? 1 : -1;
    return list.sort((a, b) => sign * (sort.key === "name" ? a.name.localeCompare(b.name) : a[sort.key] - b[sort.key]) || b.total - a.total || a.name.localeCompare(b.name));
  }, [q.data, status, dept, search, drive, sort]);

  if (q.isLoading) return <TemplateSkeleton />;
  if (!q.data) return <EmptyState title="Board unavailable" body={q.error instanceof ApiError ? q.error.message : undefined} />;
  const all = q.data.rows;
  const rules = q.data.rules;
  const count = (s: Readiness["status"]) => all.filter((r) => r.status === s).length;
  const average = all.length ? Math.round(all.reduce((n, r) => n + r.total, 0) / all.length) : 0;
  const depts = [...new Set(all.map((r) => r.department))].sort();
  const multiCollege = new Set(all.map((r) => r.collegeId)).size > 1;
  const shown = rows.slice(0, limit);

  const toggleSort = (key: SortKey) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === "desc" ? "asc" : "desc" } : { key, dir: key === "name" ? "asc" : "desc" }));
    setLimit(PAGE);
  };

  const exportCsv = () => {
    const csv = toCsv([
      ["Name", "Roll no (masked)", ...(multiCollege ? ["College"] : []), "Department", "Quiz avg %", "Certificates", "Aptitude", "Interview", "Resume", "Total", "Status"],
      ...rows.map((r) => [r.name, r.rollNo, ...(multiCollege ? [r.collegeName ?? ""] : []), r.department, r.quizAverage, r.certificates, r.aptitude, r.interview, r.resume, r.total, r.status]),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `placement-shortlist${drive ? `-${slug(drive.company)}` : ""}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const refreshNow = () => {
    void q.refetch();
    void dq.refetch();
  };
  const busy = q.isFetching || dq.isFetching;

  return (
    <div className="@container space-y-4">
      <div className="grid grid-cols-2 gap-3 @min-[53rem]:grid-cols-5">
        {[
          { label: "Students tracked", value: String(all.length), icon: "users", color: "bg-white/15 text-white", primary: true },
          { label: "Placement ready", value: String(count("Placement ready")), icon: "badge-check", color: "bg-teal-soft text-teal" },
          { label: "Almost ready", value: String(count("Almost ready")), icon: "hourglass-end", color: "bg-amber-soft text-amber" },
          { label: "Needs work", value: String(count("Needs work")), icon: "triangle-warning", color: "bg-rose-soft text-rose" },
          { label: "Average total", value: all.length ? String(average) : "–", icon: "chart-line-up", color: "bg-brand-soft text-brand" },
        ].map((k) => (
          <Card key={k.label} className={cn("flex items-center gap-2.5 p-3 @5xl:gap-3 @5xl:p-4",
            k.primary && "col-span-2 border-transparent bg-brand-gradient text-white @min-[53rem]:col-span-1")}>
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-xl @5xl:size-10", k.color)}>
              <Fi name={k.icon} />
            </span>
            <div>
              <p className={cn("text-xs font-medium @5xl:text-sm", k.primary ? "text-indigo-100" : "text-ink-2")}>{k.label}</p>
              <p className={cn("mt-1 text-2xl font-semibold leading-tight tabular-nums", !k.primary && "text-ink")}>{k.value}</p>
            </div>
          </Card>
        ))}
      </div>
      <section className="flex items-start gap-3 rounded-2xl border border-brand/15 bg-brand-soft/40 p-4 text-ink-2">
        <Fi name="target" className="mt-0.5 text-brand" />
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <h2 className="w-full text-sm font-semibold text-ink @3xl:mr-1 @3xl:w-auto">Placement readiness criteria</h2>
            {[`Total ≥ ${rules.minTotal}`, `Quiz average ≥ ${rules.minQuizAverage}%`, `Certificates ≥ ${rules.minCertificates}`, `Mock interview ≥ ${rules.minInterview}`].map((rule) => (
              <span key={rule} className="rounded-lg bg-surface px-2 py-1 font-medium text-ink ring-1 ring-brand/10">{rule}</span>
            ))}
          </div>
          <p className="mt-2 text-xs leading-relaxed">Score weights · Quiz 35% · Certificates 20% · Aptitude 15% · Interview 15% · Resume 15%</p>
        </div>
      </section>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 @3xl:px-5">
          <div>
            <h2 className="font-semibold text-ink">Student readiness</h2>
            <p className="mt-1 text-xs text-ink-2">Roll numbers are masked. Export only what a drive needs.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 flex items-center gap-1.5 text-xs text-ink-3" aria-live="polite">
              <span className="size-2 rounded-full bg-teal" />
              Live · updated {new Date(q.dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </span>
            <Button variant="secondary" onClick={refreshNow} disabled={busy}>
              <RefreshCw className={cn("size-3.5", busy && "animate-spin")} aria-hidden /> Refresh
            </Button>
            <Button onClick={exportCsv} disabled={!rows.length}>
              <Fi name="download" /> Export shortlist (CSV)
            </Button>
          </div>
        </div>
        <div className={cn("grid gap-3 p-4 @min-[20rem]:grid-cols-2 @3xl:px-5", drives.length ? "@4xl:grid-cols-[1.15fr_0.85fr_1fr_1.15fr]" : "@3xl:grid-cols-3")}>
          <div className={cn("min-w-0 @min-[20rem]:col-span-2 @md:col-span-1", !drives.length && "@md:col-span-2 @3xl:col-span-1")}>
            <label htmlFor="pb-search" className="mb-1.5 block text-xs font-medium text-ink-2">
              Search students
            </label>
            <div className="relative">
              <Fi name="search" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3" />
              <input
                id="pb-search"
                className={cn(inputClass, "pl-10!")}
                placeholder="Search by name…"
                maxLength={80}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setLimit(PAGE);
                }}
              />
            </div>
          </div>
          <div className="min-w-0">
            <label htmlFor="pb-status" className="mb-1.5 block text-xs font-medium text-ink-2">
              Status
            </label>
            <select id="pb-status" className={cn(inputClass, "truncate")} value={status} onChange={(e) => (setStatus(e.target.value as typeof status), setLimit(PAGE))}>
              {["All", "Placement ready", "Almost ready", "Needs work"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="pb-dept" className="mb-1.5 block text-xs font-medium text-ink-2">
              Department
            </label>
            <select id="pb-dept" className={cn(inputClass, "truncate")} value={dept} onChange={(e) => (setDept(e.target.value), setLimit(PAGE))}>
              <option>All</option>
              {depts.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </div>
          {drives.length ? (
            <div className="min-w-0 @min-[20rem]:col-span-2 @md:col-span-1">
              <label htmlFor="pb-drive" className="mb-1.5 block text-xs font-medium text-ink-2">
                Eligible for drive
              </label>
              <select id="pb-drive" className={cn(inputClass, "truncate")} value={drive?.id ?? ""} onChange={(e) => (setDriveId(e.target.value), setLimit(PAGE))}>
                <option value="">Any drive</option>
                {drives.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.company} · {d.role} · {dateText(d.date)} ({d.eligible} eligible)
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        {drive ? (
          <div className="mx-4 mb-4 rounded-xl bg-brand-soft p-4 text-sm text-ink-2">
            <p className="font-medium text-ink">
              Eligible for {drive.company} · {drive.role}
            </p>
            <p className="mt-0.5">
              {drive.departments.length ? drive.departments.join(", ") : "All departments"} · readiness {drive.minReadiness ? `${drive.minReadiness}+` : "any"} · {packageText(drive.packageMin, drive.packageMax)} ·{" "}
              {drive.registered} registered
              {canOpenDrives ? (
                <>
                  {" · "}
                  <Link href={isAdminPath ? "/admin/drives" : "/placement/drives"} className="font-medium text-brand hover:underline">
                    Open drive
                  </Link>
                </>
              ) : null}
            </p>
          </div>
        ) : null}

        {rows.length === 0 ? (
          <div className="p-4"><EmptyState title="No students match" body={all.length ? "Try a different status, department or drive." : "Students appear here once they take quizzes or earn certificates."} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="block w-full text-sm @4xl:table">
              <thead className="block @4xl:table-header-group">
                <tr className="flex flex-wrap items-center gap-1.5 border-y border-line bg-surface-2/80 p-3 text-left text-xs text-ink-2 @4xl:table-row">
                  {COLUMNS.map((c) => (
                    <th key={c.key} className="font-medium @4xl:px-2 @4xl:py-3 @4xl:first:pl-5" aria-sort={sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                      <button type="button" onClick={() => toggleSort(c.key)} className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-line bg-surface px-1.5 py-1.5 hover:text-brand @4xl:border-0 @4xl:bg-transparent @4xl:p-0",
                        sort.key === c.key && "border-brand bg-brand-soft font-semibold text-brand")}>
                        {c.label}
                        {sort.key === c.key ? sort.dir === "asc" ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden /> : <ArrowUpDown className="size-3 opacity-60" aria-hidden />}
                      </button>
                    </th>
                  ))}
                  <th className="hidden px-2 py-3 font-medium @4xl:table-cell">Status</th>
                </tr>
              </thead>
              <tbody className="block @4xl:table-row-group">
                {shown.map((r) => (
                  <tr key={r.studentSub} className="grid grid-cols-3 items-center gap-3 border-b border-line p-4 align-middle last:border-0 hover:bg-brand-soft/25 @xl:grid-cols-6 @4xl:table-row">
                    <td className="col-span-full min-w-0 [overflow-wrap:anywhere] @4xl:max-w-60 @4xl:py-4 @4xl:pr-3 @4xl:pl-5">
                      <p className="font-semibold text-ink">{r.name}</p>
                      <p className="mt-1 text-xs text-ink-2">
                        {r.rollNo} · {r.department}
                        {multiCollege ? ` · ${r.collegeName}` : ""}
                      </p>
                    </td>
                    <td className="font-medium tabular-nums text-ink-2 @4xl:px-2"><span className="block text-xs text-ink-3 @4xl:hidden">Quiz avg</span>{r.quizAverage}%</td>
                    <td className="font-medium tabular-nums text-ink-2 @4xl:px-2"><span className="block text-xs text-ink-3 @4xl:hidden">Certs</span>{r.certificates}</td>
                    <td className="font-medium tabular-nums text-ink-2 @4xl:px-2"><span className="block text-xs text-ink-3 @4xl:hidden">Aptitude</span>{r.aptitude}</td>
                    <td className="font-medium tabular-nums text-ink-2 @4xl:px-2"><span className="block text-xs text-ink-3 @4xl:hidden">Interview</span>{r.interview}</td>
                    <td className="font-medium tabular-nums text-ink-2 @4xl:px-2"><span className="block text-xs text-ink-3 @4xl:hidden">Resume</span>{r.resume}</td>
                    <td className="@4xl:px-2">
                      <span className="block text-xs text-ink-3 @4xl:hidden">Total</span>
                      <div className="flex items-center gap-1.5">
                        <span className="w-7 font-semibold tabular-nums text-ink">{r.total}</span>
                        <Progress value={r.total} tone={toneForScore(r.total)} className="w-12! @5xl:w-16!" label={`${r.name} total`} />
                      </div>
                    </td>
                    <td className="col-span-full @4xl:max-w-44 @4xl:py-3 @4xl:pr-4 @4xl:pl-2">
                      <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>
                      {r.gaps.length ? <p className="mt-1 text-xs text-ink-2">{r.gaps[0]}</p> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 text-xs text-ink-2">
          <span>
            Showing {shown.length} of {rows.length}
            {rows.length !== all.length ? ` (filtered from ${all.length})` : ""}
          </span>
          {rows.length > shown.length ? (
            <Button variant="secondary" onClick={() => setLimit((n) => n + PAGE)}>
              Show {Math.min(PAGE, rows.length - shown.length)} more
            </Button>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
