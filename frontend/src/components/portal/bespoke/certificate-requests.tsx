"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AwardForm, emptyAward, previewSheet } from "@/components/certificate/award-form";
import { CertificateSheet } from "@/components/certificate/certificate-sheet";
import { Fi } from "@/components/ui/icon";
import { LoadError } from "@/components/ui/load-error";
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, LinkButton, Skeleton, Spinner } from "@/components/ui/primitives";
import { ApiError, apiFetch } from "@/lib/api/client";
import { AwardRow, DeskOverview, KIND_INFO, type AwardBody } from "@/lib/api/certificate-schemas";
import { useOrigin } from "./certificate-authority";
import { FilterSelect, Toast, errorText, useToast } from "./portal-kit";

const KEY = ["certificate-desk"] as const;
const TONE = { Pending: "amber", Issued: "teal", Rejected: "neutral", Revoked: "rose" } as const;

/** Certificate Requests (faculty, HOD): ask the Principal to issue a certificate, and follow its status. */
export function CertificateRequestsModule() {
  const q = useQuery({ queryKey: KEY, queryFn: () => apiFetch("/api/v1/certificate-desk", DeskOverview) });
  const qc = useQueryClient();
  const origin = useOrigin();
  const [draft, setDraft] = useState<AwardBody>(emptyAward());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { toast, show, dismiss } = useToast();
  const [tab, setTab] = useState<"new" | "mine">("new");
  const [status, setStatus] = useState("All");
  const send = useMutation({
    mutationFn: (b: AwardBody) => apiFetch("/api/v1/certificate-desk/awards", AwardRow, { method: "POST", body: b }),
    onSuccess: (r) => {
      setDraft(emptyAward());
      setErrors({});
      show(`Sent to the Principal: a certificate of ${KIND_INFO[r.kind].label.toLowerCase()} for ${r.recipientName}.`);
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.fields);
      show(errorText(e, "Could not send the request."), "error");
    },
  });
  if (q.isPending) return <Skeleton className="h-[600px]" />;
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  const awards = status === "All" ? d.awards : d.awards.filter((a) => a.status === status);
  return (
    <div className="@container space-y-6">
      <Toast toast={toast} onDismiss={dismiss} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="p-segment" role="tablist" aria-label="Certificate requests">
          <button type="button" role="tab" aria-selected={tab === "new"} onClick={() => setTab("new")}>
            <Fi name="plus" /> New request
          </button>
          <button type="button" role="tab" aria-selected={tab === "mine"} onClick={() => setTab("mine")}>
            <Fi name="document-signed" /> My requests <span className="p-count">{d.awards.length}</span>
          </button>
        </div>
        <p className="flex items-center gap-2 text-sm text-ink-3">
          <Fi name="shield-check" className="text-brand" /> Checked and signed by {d.profile.principalName}
        </p>
      </div>

      {tab === "new" ? (
        <div className="grid items-start gap-6 @5xl:grid-cols-[minmax(0,27rem)_1fr]">
          <Card>
            <CardHeader title="Certificate details" subtitle="Once approved, it reaches the student’s portal and can be verified online." />
            <CardBody>
              <form
                className="space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  send.mutate(draft);
                }}
              >
                <AwardForm value={draft} onChange={setDraft} students={d.students} errors={errors} />
                <Button type="submit" className="w-full" disabled={send.isPending}>
                  {send.isPending ? <Spinner /> : <Fi name="paper-plane" />} Send to the Principal
                </Button>
              </form>
            </CardBody>
          </Card>
          <section aria-label="Certificate preview" className="space-y-2 @5xl:sticky @5xl:top-20">
            <p className="flex items-center gap-2 text-sm font-medium text-ink-2">
              <Fi name="eye" /> Live preview
            </p>
            <div className="overflow-hidden rounded-xl shadow-xl ring-1 ring-black/5">
              <CertificateSheet data={previewSheet(draft, d.profile)} verifyUrl={`${origin || "https://your-college"}/verify/CIQ-0000-PREVIEW`} />
            </div>
          </section>
        </div>
      ) : (
        <Card className="overflow-hidden">
          {d.awards.length ? (
            <div className="border-b border-line p-3 sm:p-4">
              <FilterSelect id="award-status" label="Status" value={status} onChange={setStatus} allLabel="All statuses" options={Object.keys(TONE)} />
            </div>
          ) : null}
          {!awards.length ? (
            <div className="p-6">
              <EmptyState
                title={d.awards.length ? "No matching requests" : "No requests yet"}
                body={d.awards.length ? "Try another status." : "Requests you send to the Principal appear here with their status."}
                action={
                  d.awards.length ? (
                    <Button variant="secondary" onClick={() => setStatus("All")}>
                      <Fi name="rotate-left" /> Show all
                    </Button>
                  ) : (
                    <Button onClick={() => setTab("new")}>
                      <Fi name="plus" /> New request
                    </Button>
                  )
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[38rem] text-left text-sm">
                <thead className="bg-surface-2/60 text-xs font-medium text-ink-2">
                  <tr>
                    <th scope="col" className="px-4 py-3">Student</th>
                    <th scope="col" className="px-4 py-3">Certificate</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Principal’s note</th>
                    <th scope="col" className="px-4 py-3 text-right">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {awards.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-medium text-ink">{a.recipientName}</td>
                      <td className="px-4 py-3 text-ink-2">
                        {KIND_INFO[a.kind].label}
                        {a.eventName ? <span className="block text-xs text-ink-3">{a.eventName}</span> : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge tone={TONE[a.status]}>{a.status}</Badge>
                      </td>
                      <td className="max-w-64 px-4 py-3 text-ink-2">{a.decisionNote || "—"}</td>
                      <td className="px-4 py-3 text-right">
                        {a.publicId ? (
                          <LinkButton href={`/verify/${a.publicId}`} target="_blank" rel="noopener noreferrer" variant="secondary" size="sm">
                            <Fi name="eye" /> View
                          </LinkButton>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
