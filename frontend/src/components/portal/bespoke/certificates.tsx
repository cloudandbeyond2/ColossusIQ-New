"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState } from "react";
import { z } from "zod";
import { apiFetch } from "@/lib/api/client";
import { CertificateRow } from "@/lib/api/learning-schemas";
import { KIND_INFO, MyAwards } from "@/lib/api/certificate-schemas";
import { CertificateSheet } from "@/components/certificate/certificate-sheet";
import { useOrigin } from "./certificate-authority";
import { TemplateSkeleton } from "@/components/modules/shared";
import { LoadError } from "@/components/ui/load-error";
import { Fi } from "@/components/ui/icon";
import { Badge, Button, Card, CardBody, EmptyState, inputClass } from "@/components/ui/primitives";
import { downloadCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { GradeScale } from "./my-quizzes";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function MyCertificatesModule() {
  const certs = useQuery({ queryKey: ["my-certificates-sheets"], queryFn: () => apiFetch("/api/v1/certificate-desk/mine", MyAwards) });
  const origin = useOrigin();
  const [kind, setKind] = useState<string>("All");
  if (certs.isError) return <LoadError error={certs.error} onRetry={() => void certs.refetch()} />;
  if (certs.isLoading || !certs.data) return <TemplateSkeleton />;
  const kinds = ["All", ...new Set(certs.data.map((c) => KIND_INFO[c.kind].label))];
  const shown = certs.data.filter((c) => kind === "All" || KIND_INFO[c.kind].label === kind);

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
      <div className="space-y-4">
        {certs.data.length ? (
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Certificate type">
            {kinds.map((k) => (
              <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={`rounded-full px-3 py-1 text-xs font-medium ${kind === k ? "bg-brand text-white" : "bg-surface-2 text-ink-2 hover:bg-line"}`}>
                {k}
              </button>
            ))}
          </div>
        ) : null}
        {!certs.data.length ? (
          <EmptyState title="No certificates yet" body="Pass a certificate-enabled quiz or course, or receive one from your Principal, and it appears here." />
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {shown.map((c) => (
              <Card key={c.id} className="card-hover overflow-hidden">
                <Link href={`/verify/${c.id}`} target="_blank" rel="noopener noreferrer" aria-label={`Open certificate ${c.id}`} className="block bg-surface-2 p-3">
                  <div className="overflow-hidden rounded-lg shadow-md ring-1 ring-black/5">
                    <CertificateSheet data={c} verifyUrl={`${origin || "https://your-college"}/verify/${c.id}`} />
                  </div>
                </Link>
                <div className="flex items-start justify-between gap-3 px-5 pt-4">
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-widest text-ink-3">
                      {KIND_INFO[c.kind].heading} {KIND_INFO[c.kind].subtitle}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-sm text-ink-2">{c.statement}</p>
                  </div>
                  {c.status === "revoked" ? <Badge tone="rose">Revoked</Badge> : <Badge tone="teal">Verified</Badge>}
                </div>
                <div className="mt-3 flex flex-wrap gap-3 border-t border-line px-5 py-3 text-sm">
                  <Link href={`/verify/${c.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-brand hover:underline">
                    <Fi name="print" /> View &amp; print
                  </Link>
                  <CopyLink id={c.id} />
                  <span className="ml-auto font-mono text-xs text-ink-3">{c.id}</span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
      <GradeScale />
    </div>
  );
}

function CopyLink({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1.5 font-medium text-ink-2 hover:text-ink"
      onClick={() => {
        void navigator.clipboard?.writeText(`${window.location.origin}/verify/${id}`).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        });
      }}
    >
      <Fi name={copied ? "check" : "link-alt"} /> {copied ? "Copied" : "Copy verification link"}
    </button>
  );
}

export function IssuedCertificatesModule() {
  const certs = useQuery({ queryKey: ["issued-certificates"], queryFn: () => apiFetch("/api/v1/certificates", z.array(CertificateRow)) });
  const [search, setSearch] = useState("");
  const [grade, setGrade] = useState("All");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (certs.data ?? []).filter((c) => (grade === "All" || c.grade === grade) && (!s || `${c.studentName} ${c.title} ${c.id} ${c.department}`.toLowerCase().includes(s)));
  }, [certs.data, search, grade]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * pageSize;
  const paginatedRows = useMemo(() => {
    return rows.slice(start, start + pageSize);
  }, [rows, start, pageSize]);

  if (certs.isError) return <LoadError error={certs.error} onRetry={() => void certs.refetch()} />;
  if (certs.isLoading || !certs.data) return <TemplateSkeleton />;
  const byGrade = ["O", "A+", "A", "B", "C"].map((g) => ({ g, n: certs.data.filter((c) => c.grade === g).length }));
  const showCollege = new Set(certs.data.map((c) => c.collegeId)).size > 1;

  const exportCsv = () => {
    if (!rows.length) return;
    const gradeSlug = grade === "All" ? "" : `-grade-${grade.replace(/\+/g, "plus")}`;
    downloadCsv(`issued-certificates${gradeSlug}-${new Date().toISOString().slice(0, 10)}.csv`, [
      [
        "Certificate ID",
        "Student Name",
        ...(showCollege ? ["College"] : []),
        "Quiz / Course",
        "Course",
        "Department",
        "Marks",
        "Total",
        "Percentage (%)",
        "Grade",
        "Grade Label",
        "Issued Date",
      ],
      ...rows.map((c) => [
        c.id,
        c.studentName,
        ...(showCollege ? [c.collegeName] : []),
        c.title,
        c.course,
        c.department,
        c.marks,
        c.total,
        c.percentage,
        c.grade,
        c.gradeLabel,
        c.issuedAt.slice(0, 10),
      ]),
    ]);
  };

  return (
    <div className="space-y-5">
      {/* Unified Certificate Stats Strip */}
      <Card className="overflow-hidden border-line/70 bg-gradient-to-br from-surface via-surface to-brand/[0.02] shadow-sm">
        <div className="grid grid-cols-2 divide-y divide-line/60 sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
          <button
            type="button"
            onClick={() => {
              setGrade("All");
              setPage(1);
            }}
            className={cn(
              "px-5 py-4 text-left transition-colors hover:bg-brand/5",
              grade === "All" && "bg-brand/[0.04]"
            )}
          >
            <p className="text-[11px] font-medium uppercase tracking-wider text-ink-3">Issued</p>
            <p className="mt-1 text-2xl font-bold tracking-tight text-ink tabular-nums">{certs.data.length}</p>
          </button>

          {byGrade.map((b) => {
            const isSelected = grade === b.g;
            return (
              <button
                key={b.g}
                type="button"
                onClick={() => {
                  setGrade(isSelected ? "All" : b.g);
                  setPage(1);
                }}
                className={cn(
                  "px-5 py-4 text-left transition-colors hover:bg-surface-2/50",
                  isSelected && "bg-brand/[0.05] ring-1 ring-inset ring-brand/25"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-ink-3">Grade {b.g}</p>
                  <Badge
                    tone={b.g === "O" ? "gold" : b.g === "A+" ? "teal" : b.g === "A" ? "brand" : "neutral"}
                    className="text-[10px]"
                  >
                    {b.g}
                  </Badge>
                </div>
                <p className="mt-1 text-2xl font-bold tracking-tight text-ink tabular-nums">{b.n}</p>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="overflow-hidden border-line/70 bg-surface">
        <div className="flex flex-col gap-4 border-b border-line/70 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-ink">Course &amp; quiz certificates</h2>
            <p className="mt-0.5 text-xs text-ink-3">
              Issued automatically when students pass · signed under the Principal&apos;s authority · verifiable by QR at /verify
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <label htmlFor="cert-search" className="sr-only">
              Search certificates
            </label>
            <div className="relative min-w-[210px] flex-1 sm:flex-initial">
              <Fi name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-ink-3" />
              <input
                id="cert-search"
                className="h-9 w-full rounded-xl border border-line/80 bg-surface-2/40 pl-8 pr-8 text-xs text-ink placeholder:text-ink-3 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 sm:w-60"
                placeholder="Search student, quiz or ID..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                maxLength={80}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setPage(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink p-0.5 rounded transition-colors"
                  aria-label="Clear search"
                >
                  <Fi name="cross" className="size-3" />
                </button>
              )}
            </div>

            <label htmlFor="cert-grade" className="sr-only">
              Grade
            </label>
            <select
              id="cert-grade"
              className="h-9 rounded-xl border border-line/80 bg-surface-2/40 px-3 text-xs font-medium text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
              value={grade}
              onChange={(e) => {
                setGrade(e.target.value);
                setPage(1);
              }}
            >
              <option value="All">All Grades</option>
              {["O", "A+", "A", "B", "C"].map((g) => (
                <option key={g} value={g}>Grade {g}</option>
              ))}
            </select>

            {(search || grade !== "All") && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSearch("");
                  setGrade("All");
                  setPage(1);
                }}
                className="text-xs text-ink-3 hover:text-ink"
              >
                Reset
              </Button>
            )}

            <Button size="sm" variant="secondary" onClick={exportCsv} disabled={!rows.length}>
              <Fi name="download" /> Export CSV{rows.length ? ` (${rows.length})` : ""}
            </Button>
          </div>
        </div>

        <CardBody className="p-0">
          {!rows.length ? (
            <div className="p-6">
              <EmptyState title="No certificates" body="Certificates appear here when students pass certificate-enabled quizzes." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-line/70 bg-surface-2/40 text-left text-xs uppercase tracking-wide text-ink-3">
                    <th className="py-3 pl-5 pr-3 font-medium">Certificate</th>
                    <th className="py-3 pr-3 font-medium">Student</th>
                    <th className="py-3 pr-3 font-medium">Quiz</th>
                    <th className="py-3 pr-3 font-medium">Marks</th>
                    <th className="py-3 pr-3 font-medium">Grade</th>
                    <th className="py-3 pr-5 font-medium">Issued</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedRows.map((c) => (
                    <tr key={c.id} className="border-b border-line/60 last:border-0 transition-colors hover:bg-surface-2/30">
                      <td className="py-3.5 pl-5 pr-3">
                        <Link href={`/verify/${c.id}`} target="_blank" rel="noopener noreferrer" className="font-mono text-xs text-brand hover:underline">
                          {c.id}
                        </Link>
                      </td>
                      <td className="py-3 pr-3">
                        <p className="font-medium text-ink">{c.studentName}</p>
                        {showCollege ? <p className="text-xs text-ink-3">{c.collegeName}</p> : null}
                      </td>
                      <td className="py-3 pr-3">
                        <p className="text-ink">{c.title}</p>
                        <p className="text-xs text-ink-3">{c.department}</p>
                      </td>
                      <td className="py-3 pr-3">
                        {c.marks}/{c.total} ({c.percentage}%)
                      </td>
                      <td className="py-3 pr-3">
                        <Badge tone="gold">{c.grade}</Badge>
                      </td>
                      <td className="py-3 text-ink-3">{fmtDate(c.issuedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex flex-col gap-3 border-t border-line/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3 text-xs text-ink-3">
                  <span>
                    Showing {rows.length === 0 ? 0 : start + 1}–{Math.min(start + pageSize, rows.length)} of {rows.length} certificates
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span>Per page:</span>
                    <select
                      aria-label="Certificates per page"
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setPage(1);
                      }}
                      className="rounded-lg border border-line bg-surface px-2 py-1 text-xs text-ink focus:outline-none focus:ring-1 focus:ring-brand"
                    >
                      {[15, 25, 50].map((sz) => (
                        <option key={sz} value={sz}>{sz}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {totalPages > 1 && (
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage <= 1}
                      className="h-8 px-2.5 text-xs gap-1"
                    >
                      <Fi name="angle-left" /> Prev
                    </Button>
                    <span className="text-xs text-ink-2 px-1">
                      Page {currentPage} of {totalPages}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={currentPage >= totalPages}
                      className="h-8 px-2.5 text-xs gap-1"
                    >
                      Next <Fi name="angle-right" />
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
